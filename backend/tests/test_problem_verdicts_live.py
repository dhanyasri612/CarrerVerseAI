"""
Sprint 2 Phase 5 Problem-Level Verdict Verification Tests.
Verifies real problem-level tests through the backend API with the live sandbox:
  1. Correct Two Sum solution -> Accepted (all public and hidden pass).
  2. Always incorrect solution (print('wrong')) -> Wrong Answer.
  3. Hardcoded sample hack (passes public cases, fails hidden cases) -> Wrong Answer, hidden_summary.status == "Failed".
  4. Malformed output -> Wrong Answer.
  5. Intentional runtime crash (ZeroDivisionError) -> Runtime Error.
  6. Intentional C++ compilation syntax error -> Compilation Error.
  7. Verification that backend independently performs expected-output evaluation.
"""

import os
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from fastapi import HTTPException

from app.database.database import Base
from app.models.role import Role
from app.models.user import User
from app.models.interview_session import InterviewSession
from app.schemas.code_execution import CodeRunRequest, CodeSubmitRequest
from app.services.code_sandbox.judge0_client import Judge0Client
from app.services.code_sandbox.factory import set_sandbox_client
from app.services.code_sandbox.execution_service import (
    execute_code_run,
    execute_code_submit,
)

LIVE_SANDBOX_URL = os.getenv("JUDGE0_URL", "http://127.0.0.1:2358")


@pytest.fixture
def live_client():
    client = Judge0Client(base_url=LIVE_SANDBOX_URL)
    set_sandbox_client(client)
    yield client
    set_sandbox_client(None)


@pytest.fixture
def test_db_session():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(bind=engine)
    db = SessionLocal()

    role = Role(id=1, name="candidate")
    user = User(
        id=606,
        name="Verdict Candidate",
        email="verdict_candidate@careerverse.test",
        hashed_password="pw",
        role_id=1,
    )
    session = InterviewSession(
        session_id="sess-verdict-live-606",
        candidate_id=606,
        status="active",
        interview_mode="comprehensive",
        adaptive_state={},
    )
    db.add_all([role, user, session])
    db.commit()
    yield db, user, session
    db.close()


def test_verdict_1_correct_two_sum(live_client, test_db_session):
    """Scenario 1: Genuine algorithm correctly solving all public and hidden cases."""
    db, user, session = test_db_session
    solution = (
        "import sys\n"
        "line1 = sys.stdin.readline().strip()\n"
        "nums = [int(x) for x in line1.strip('[]').split(',')]\n"
        "target = int(sys.stdin.readline().strip())\n"
        "for i in range(len(nums)):\n"
        "    for j in range(i+1, len(nums)):\n"
        "        if nums[i] + nums[j] == target:\n"
        "            print(f'[{i}, {j}]')\n"
        "            sys.exit(0)\n"
    )
    req = CodeSubmitRequest(
        session_id=session.session_id,
        problem_id="two-sum",
        language="python",
        code=solution,
    )
    res = execute_code_submit(db, user, req)
    assert res.status == "Accepted"
    assert res.all_passed is True
    assert res.passed_public_count == res.total_public_count
    assert res.hidden_summary.status == "Passed"
    assert res.hidden_summary.all_passed is True


def test_verdict_2_always_wrong_answer(live_client, test_db_session):
    """Scenario 2: Program executes with exit code 0 but always prints incorrect output."""
    db, user, session = test_db_session
    solution = "print('wrong')"
    req = CodeSubmitRequest(
        session_id=session.session_id,
        problem_id="two-sum",
        language="python",
        code=solution,
    )
    res = execute_code_submit(db, user, req)
    assert res.status == "Wrong Answer"
    assert res.all_passed is False
    assert res.passed_public_count == 0
    assert res.hidden_summary.status == "Failed"
    assert res.hidden_summary.all_passed is False


def test_verdict_3_sample_hack_fails_hidden_cases(live_client, test_db_session):
    """
    Scenario 3: Program hardcodes answers to pass public sample cases
    but fails hidden test vectors.
    Verifies that verdict is Wrong Answer and NO hidden test data is disclosed.
    """
    db, user, session = test_db_session
    solution = (
        "import sys\n"
        "line1 = sys.stdin.readline().strip()\n"
        "if line1 == '[2, 7, 11, 15]':\n"
        "    print('[0, 1]')\n"
        "elif line1 == '[3, 2, 4]':\n"
        "    print('[1, 2]')\n"
        "elif line1 == '[3, 3]':\n"
        "    print('[0, 1]')\n"
        "else:\n"
        "    print('wrong')\n"
    )
    req = CodeSubmitRequest(
        session_id=session.session_id,
        problem_id="two-sum",
        language="python",
        code=solution,
    )
    res = execute_code_submit(db, user, req)
    # Passes all 3 public cases
    assert res.passed_public_count == 3
    # Fails hidden cases -> Overall verdict must be Wrong Answer
    assert res.status == "Wrong Answer"
    assert res.all_passed is False
    assert res.hidden_summary.status == "Failed"
    assert res.hidden_summary.all_passed is False

    # Confidentiality Invariants:
    assert not hasattr(res.hidden_summary, "test_cases")
    assert not hasattr(res.hidden_summary, "inputs")
    assert not hasattr(res.hidden_summary, "expected_outputs")
    assert not hasattr(res.hidden_summary, "failed_index")


def test_verdict_4_malformed_output(live_client, test_db_session):
    """Scenario 4: Program outputs malformed garbage output."""
    db, user, session = test_db_session
    solution = "print('<<INVALID JSON OR BRACKETS>>')"
    req = CodeSubmitRequest(
        session_id=session.session_id,
        problem_id="two-sum",
        language="python",
        code=solution,
    )
    res = execute_code_submit(db, user, req)
    assert res.status == "Wrong Answer"
    assert res.all_passed is False


def test_verdict_5_runtime_crash(live_client, test_db_session):
    """Scenario 5: Program triggers an unhandled ZeroDivisionError exception."""
    db, user, session = test_db_session
    solution = "print(1 / 0)"
    req = CodeSubmitRequest(
        session_id=session.session_id,
        problem_id="two-sum",
        language="python",
        code=solution,
    )
    res = execute_code_submit(db, user, req)
    assert res.status == "Runtime Error"
    assert res.all_passed is False


def test_verdict_6_compilation_failure(live_client, test_db_session):
    """Scenario 6: C++ program with intentional syntax error fails compilation."""
    db, user, session = test_db_session
    solution = "#include <iostream>\nint main() { broken syntax; }\n"
    req = CodeSubmitRequest(
        session_id=session.session_id,
        problem_id="two-sum",
        language="cpp",
        code=solution,
    )
    res = execute_code_submit(db, user, req)
    assert res.status == "Compilation Error"
    assert res.all_passed is False
