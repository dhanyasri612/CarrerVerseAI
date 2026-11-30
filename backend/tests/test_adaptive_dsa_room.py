import os
import sys
import uuid
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database.session import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models.role import Role  # noqa: E402
from app.services.adaptive_dsa_service import _validate_problem_in_sandbox  # noqa: E402


def _ensure_user_role():
    db = SessionLocal()
    try:
        if not db.query(Role).filter(Role.name == "User").first():
            db.add(Role(name="User"))
            db.commit()
    finally:
        db.close()


def _register_and_login(client: TestClient, email: str, name: str = "Student") -> str:
    _ensure_user_role()
    reg = client.post("/auth/register", json={"name": name, "email": email, "password": "Password123!"})
    assert reg.status_code in (200, 201), f"Register failed: {reg.status_code} {reg.text}"
    res = client.post("/auth/login", json={"email": email, "password": "Password123!"})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def test_sandbox_validation_rejects_broken_reference_solution():
    bad_spec = {
        "title": "Broken Sum",
        "description": "Add two numbers",
        "public_test_cases": [{"input": "2 3", "expected_output": "5"}],
        "hidden_test_cases": [{"input": "10 20", "expected_output": "30"}],
        "reference_solution": "print(999999)\n",
    }
    ok, report = _validate_problem_in_sandbox(bad_spec)
    assert ok is False
    assert report["passed"] == 0


def test_adaptive_dsa_full_lifecycle_and_ownership():
    client = TestClient(app)
    uid = uuid.uuid4().hex[:8]
    tok_a = _register_and_login(client, f"dsa_a_{uid}@example.com", "Student A")
    tok_b = _register_and_login(client, f"dsa_b_{uid}@example.com", "Student B")
    headers_a = {"Authorization": f"Bearer {tok_a}"}
    headers_b = {"Authorization": f"Bearer {tok_b}"}

    # 1. Overview & data integrity
    ov = client.get("/ai/dsa-practice/overview", headers=headers_a)
    assert ov.status_code == 200, ov.text
    ov_data = ov.json()
    assert "data_integrity" in ov_data
    assert "verified_solved_problems" in ov_data["data_integrity"]
    assert "reported_aggregate_solved" in ov_data["data_integrity"]
    assert len(ov_data["topic_mastery"]) >= 12

    # 2. Generate validated problem in Mode 1 (learn_unsolved) using real sandbox validation
    # Force deterministic fallback template by raising in get_model_provider so test runs fast & offline-safe
    with patch("app.services.adaptive_dsa_service.get_model_provider", side_effect=RuntimeError("offline test")):
        gen = client.post(
            "/ai/dsa-practice/generate",
            headers=headers_a,
            json={"mode": "learn_unsolved", "topic": "Sliding Window", "difficulty": "Easy"},
        )
    assert gen.status_code == 200, gen.text
    prob = gen.json()
    assert prob["is_ai_generated"] is True
    assert prob["validation_status"] == "validated"
    assert "hidden_test_cases" not in prob
    assert "reference_solution" not in prob
    pid = prob["id"]

    # 3. Ownership isolation: Student B cannot access Student A's problem
    assert client.get(f"/ai/dsa-practice/problems/{pid}", headers=headers_b).status_code == 404
    assert client.post(
        f"/ai/dsa-practice/problems/{pid}/run",
        headers=headers_b,
        json={"language": "python", "code": "print(0)"},
    ).status_code == 404

    # 4. Tutor hint & optimal-solution gating before attempt
    hint_res = client.post(
        f"/ai/dsa-practice/problems/{pid}/tutor",
        headers=headers_a,
        json={"action_type": "hint"},
    )
    assert hint_res.status_code == 200
    assert "Hint" in hint_res.json()["reply"]

    opt_gated = client.post(
        f"/ai/dsa-practice/problems/{pid}/tutor",
        headers=headers_a,
        json={"action_type": "optimal_solution"},
    )
    assert opt_gated.status_code == 200
    assert "at least one attempt" in opt_gated.json()["reply"].lower()

    # 5. Run sample test cases (wrong code)
    run_res = client.post(
        f"/ai/dsa-practice/problems/{pid}/run",
        headers=headers_a,
        json={"language": "python", "code": "print(0)"},
    )
    assert run_res.status_code == 200
    assert run_res.json()["passed_count"] == 0

    # 6. Submit wrong code -> Wrong Answer, mastery confidence decreases / stays low
    sub_bad = client.post(
        f"/ai/dsa-practice/problems/{pid}/submit",
        headers=headers_a,
        json={"language": "python", "code": "print(0)", "hints_used": 1},
    )
    assert sub_bad.status_code == 200
    assert sub_bad.json()["verdict"] == "Wrong Answer"

    # 7. Submit optimal solution -> Accepted, mastery confidence increases
    optimal_code = sub_bad.json()["reference_solution"]
    sub_good = client.post(
        f"/ai/dsa-practice/problems/{pid}/submit",
        headers=headers_a,
        json={"language": "python", "code": optimal_code, "hints_used": 0},
    )
    assert sub_good.status_code == 200
    good_data = sub_good.json()
    assert good_data["verdict"] == "Accepted"
    assert good_data["passed_count"] == good_data["total_count"]
    assert good_data["updated_mastery"]["verified_solved_count"] >= 1
    assert good_data["updated_mastery"]["confidence"] > 0.1

    # 8. Resume problem after refresh -> persists status & attempts
    resumed = client.get(f"/ai/dsa-practice/problems/{pid}", headers=headers_a)
    assert resumed.status_code == 200
    assert resumed.json()["status"] == "solved"
    assert len(resumed.json()["attempts"]) == 2
