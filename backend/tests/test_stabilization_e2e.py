"""
End-to-End Stabilization Verification Suite.
Verifies:
  1. Strict category isolation across GitHub (even with tricky focus_topic), DSA, Resume, and Behavioral/HR.
  2. Live language switching (en, ta, tanglish, hi) via PATCH /language without refreshing.
  3. /ai/career/interview/cyra-chat HTTP 200 contract with CyraChatRequest.
  4. /complete idempotency.
  5. GroqProvider 413 fast-fail and 429 circuit breaker.
  6. Measured endpoint latencies.
"""

import time
from types import SimpleNamespace
from unittest.mock import MagicMock
import httpx
import pytest
from fastapi.testclient import TestClient
from groq import APIStatusError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.ai.errors import AIProviderRateLimitError
from app.ai.providers.groq_provider import GroqProvider, _reset_circuit
from app.database.database import Base
from app.core.dependencies import get_current_user, get_db
from app.main import app
from app.models.role import Role
from app.models.user import User


@pytest.fixture
def e2e_client():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(bind=engine)
    db = SessionLocal()

    role = Role(id=1, name="candidate")
    user = User(
        id=901,
        name="Stabilization Tester",
        email="stab@careerverse.test",
        hashed_password="pw",
        role_id=1,
    )
    db.add_all([role, user])
    db.commit()

    def override_get_db():
        try:
            yield db
        finally:
            pass

    def override_get_user():
        return user

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_get_user

    client = TestClient(app)
    yield client
    app.dependency_overrides.clear()
    db.close()


def test_category_isolation_github_never_asks_coin_change(e2e_client):
    """GitHub mode with 'dsa'/'api' in focus_topic must NEVER return Coin Change or LeetCode puzzles."""
    t0 = time.monotonic()
    resp = e2e_client.post(
        "/ai/career/interview/session",
        json={
            "target_role": "Full-Stack Engineer",
            "interview_mode": "github",
            "focus_topic": "Codebase Review: my-dsa-api-repo Architecture",
            "language": "en",
            "total_core_questions": 5,
        },
    )
    create_ms = int((time.monotonic() - t0) * 1000)
    assert resp.status_code == 201, resp.text
    data = resp.json()
    q_text = (data["current_question"]["question"] or "").lower()
    assert "coin" not in q_text
    assert "anagram" not in q_text
    assert "two sum" not in q_text
    assert data["interview_mode"] == "github"

    # Submit partial answer -> follow-up must stay in github
    t1 = time.monotonic()
    ans_resp = e2e_client.post(
        f"/ai/career/interview/session/{data['session_id']}/answer",
        json={"answer": "It uses FastAPI routers and SQLAlchemy models for persistence."},
    )
    ans_ms = int((time.monotonic() - t1) * 1000)
    assert ans_resp.status_code == 200, ans_resp.text
    ans_data = ans_resp.json()
    next_q = (ans_data["current_question"]["question"] or "").lower()
    assert "coin" not in next_q
    assert "anagram" not in next_q
    print(f"\n[LATENCY] github_create={create_ms}ms github_answer={ans_ms}ms")


def test_category_isolation_dsa_resume_behavioral(e2e_client):
    """DSA, Resume, and Behavioral/HR each stay strictly within their domain."""
    for mode, forbidden in [
        ("dsa", ["tell me about a time", "star framework"]),
        ("resume", ["coins representing coins", "group anagrams"]),
        ("behavioral", ["coins representing coins", "write a function"]),
    ]:
        resp = e2e_client.post(
            "/ai/career/interview/session",
            json={
                "target_role": "Software Engineer",
                "interview_mode": mode,
                "language": "en",
                "total_core_questions": 3,
            },
        )
        assert resp.status_code == 201, f"{mode} failed: {resp.text}"
        q_text = (resp.json()["current_question"]["question"] or "").lower()
        for f_word in forbidden:
            assert f_word not in q_text, f"{mode} leaked '{f_word}' in: {q_text}"


def test_live_language_switching_all_languages(e2e_client):
    """Switching en -> tanglish -> ta -> hi -> en translates current_question immediately, preserves question_id, and survives GET restore."""
    resp = e2e_client.post(
        "/ai/career/interview/session",
        json={"target_role": "Backend Engineer", "interview_mode": "github", "language": "en"},
    )
    assert resp.status_code == 201
    sess = resp.json()
    s_id = sess["session_id"]
    orig_q = sess["current_question"]["question"]
    orig_qid = sess["current_question"].get("question_id")
    assert orig_qid

    for lang in ("tanglish", "ta", "ml", "hi", "en"):
        t0 = time.monotonic()
        patch_resp = e2e_client.patch(
            f"/ai/career/interview/session/{s_id}/language",
            json={"language": lang},
        )
        lat_ms = int((time.monotonic() - t0) * 1000)
        assert patch_resp.status_code == 200, patch_resp.text
        updated = patch_resp.json()
        assert updated["language"] == lang
        assert updated["current_question"]["language"] == lang
        assert updated["current_question"].get("question_id") == orig_qid

        q_text = updated["current_question"]["question"]
        if lang == "ta":
            assert any("\u0b80" <= ch <= "\u0bff" for ch in q_text), f"Expected Tamil script in: {q_text}"
        elif lang == "ml":
            assert any("\u0d00" <= ch <= "\u0d7f" for ch in q_text), f"Expected Malayalam script in: {q_text}"
        elif lang == "hi":
            assert any("\u0900" <= ch <= "\u097f" for ch in q_text), f"Expected Hindi script in: {q_text}"
        elif lang == "tanglish":
            assert q_text != orig_q, f"Expected Tanglish translation to differ from English: {q_text}"
        elif lang == "en":
            assert q_text == orig_q, f"Expected English canonical restoration: {q_text}"

        # Verify GET session restoration preserves exact question_id and translated question
        get_resp = e2e_client.get(f"/ai/career/interview/session/{s_id}")
        assert get_resp.status_code == 200
        restored = get_resp.json()
        assert restored["language"] == lang
        assert restored["current_question"].get("question_id") == orig_qid
        assert restored["current_question"]["question"] == q_text

        print(f"[LATENCY] language_switch({lang})={lat_ms}ms")


def test_cyra_chat_200_contract_and_complete_idempotency(e2e_client):
    """Verify /cyra-chat returns HTTP 200 with reply and /complete is idempotent."""
    resp = e2e_client.post(
        "/ai/career/interview/session",
        json={"target_role": "Software Engineer", "interview_mode": "dsa", "language": "tanglish"},
    )
    assert resp.status_code == 201
    s_id = resp.json()["session_id"]

    t0 = time.monotonic()
    chat_resp = e2e_client.post(
        "/ai/career/interview/cyra-chat",
        json={
            "message": "Give me a hint",
            "current_question": "Group Anagrams",
            "role": "Software Engineer",
            "action_type": "hint",
            "language": "tanglish",
            "session_id": s_id,
        },
    )
    chat_ms = int((time.monotonic() - t0) * 1000)
    assert chat_resp.status_code == 200, chat_resp.text
    chat_data = chat_resp.json()
    assert "reply" in chat_data and len(chat_data["reply"]) > 5

    # Complete idempotency
    c1 = e2e_client.post(f"/ai/career/interview/session/{s_id}/complete")
    assert c1.status_code == 200
    assert c1.json()["status"] == "completed"

    c2 = e2e_client.post(f"/ai/career/interview/session/{s_id}/complete")
    assert c2.status_code == 200
    assert c2.json()["status"] == "completed"
    print(f"[LATENCY] cyra_chat={chat_ms}ms")


def test_groq_provider_413_no_retry_and_429_circuit_breaker():
    """Verify GroqProvider aborts immediately on 413 and opens circuit breaker on 429."""
    _reset_circuit()
    provider = GroqProvider(api_key="test-key-not-real", model="llama-3.3-70b-versatile")

    req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    resp_413 = httpx.Response(413, request=req)
    err_413 = APIStatusError("Payload Too Large", response=resp_413, body={"error": {"message": "Too large"}})

    mock_create = MagicMock(side_effect=err_413)
    provider.client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=mock_create)))

    t0 = time.monotonic()
    with pytest.raises(AIProviderRateLimitError):
        provider.generate_text(system_prompt="sys", user_message="msg")
    elapsed = time.monotonic() - t0
    assert mock_create.call_count == 1  # Must NOT retry 413
    assert elapsed < 0.5  # Must NOT sleep 5-6s on 413

    # Now test 429 circuit breaker
    resp_429 = httpx.Response(429, request=req)
    err_429 = APIStatusError("Rate limit", response=resp_429, body={"error": {"message": "Rate limit"}})
    mock_429 = MagicMock(side_effect=err_429)
    provider.client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=mock_429)))

    with pytest.raises(AIProviderRateLimitError):
        provider.generate_text(system_prompt="sys", user_message="msg")

    # Next call should fail immediately via open circuit without calling SDK at all!
    mock_429.reset_mock()
    t1 = time.monotonic()
    with pytest.raises(AIProviderRateLimitError):
        provider.generate_text(system_prompt="sys", user_message="msg")
    assert mock_429.call_count == 0
    assert (time.monotonic() - t1) < 0.05
    _reset_circuit()


def test_answer_coaching_all_categories_caching_and_eval_isolation(e2e_client):
    """Verify 'How should I answer?' coaching works across categories, caches per language, and never inflates evaluation."""
    for mode in ("github", "dsa", "resume", "behavioral"):
        s_resp = e2e_client.post(
            "/ai/career/interview/session",
            json={"target_role": "Software Engineer", "interview_mode": mode, "language": "en"},
        )
        assert s_resp.status_code == 201, f"{mode} create failed: {s_resp.text}"
        s_id = s_resp.json()["session_id"]

        c_en = e2e_client.post(f"/ai/career/interview/session/{s_id}/coaching", json={"language": "en"})
        assert c_en.status_code == 200, c_en.text
        d_en = c_en.json()
        assert d_en["interviewer_expects"]
        assert isinstance(d_en["answer_structure"], list) and len(d_en["answer_structure"]) >= 3
        assert isinstance(d_en["key_points"], list) and len(d_en["key_points"]) >= 1
        assert isinstance(d_en["common_mistakes"], list) and len(d_en["common_mistakes"]) >= 1
        assert d_en["cached"] is False

        # Second call in same language must hit cache cleanly
        c_en_cached = e2e_client.post(f"/ai/career/interview/session/{s_id}/coaching", json={"language": "en"})
        assert c_en_cached.status_code == 200
        assert c_en_cached.json()["cached"] is True

        # Test Tamil coaching + evaluation isolation on GitHub
        if mode == "github":
            c_ta = e2e_client.post(f"/ai/career/interview/session/{s_id}/coaching", json={"language": "ta"})
            assert c_ta.status_code == 200
            assert c_ta.json()["language"] == "ta"

            # Submit an irrelevant/weak answer after viewing coaching; score must reflect candidate's answer only
            ans = e2e_client.post(
                f"/ai/career/interview/session/{s_id}/answer",
                json={"answer": "I am not sure about this."},
            )
            assert ans.status_code == 200
            ev = ans.json().get("latest_evaluation") or {}
            if ev.get("score") is not None:
                assert ev["score"] <= 4, f"Coaching leaked into evaluation score: {ev}"
