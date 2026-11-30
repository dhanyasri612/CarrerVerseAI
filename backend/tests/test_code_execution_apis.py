"""
Sprint 2 Phase 2 Comprehensive Test Suite for Code Execution APIs & Security Invariants.

Verifies:
  1. Distributed Lock Atomicity: Genuinely separate database sessions competing for the same lock.
  2. Lock Ownership & Safe Release: Only the matching owner token can release or renew.
  3. Stale Lock Recovery: Automatic takeover when expires_at has passed.
  4. Lease Renewal: Long-running submission lease extensions.
  5. Rate Limiting: 2-second cooldown on Run, 5-second cooldown on Submit, 15-submission quota.
  6. Hidden Test Confidentiality: Coarse Pass/Fail only; zero counts, inputs, or outputs exposed.
  7. Production Guard: Fail startup/factory if SANDBOX_PROVIDER=mock in production.
  8. Fail-Closed Outages: Unavailable Judge0 raises genuine HTTP 503.
  9. Adaptive State Non-Regression: Sprint 1 conversational metadata preserved on DB commits.
"""

from datetime import datetime, timedelta
import json
import httpx
import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.database.database import Base
from app.models.interview_session import InterviewSession
from app.models.session_submission_lock import SessionSubmissionLock
from app.models.user import User
from app.schemas.code_execution import CodeRunRequest, CodeSubmitRequest
from app.services.code_sandbox import (
    MockSandboxClient,
    get_sandbox_client,
    set_sandbox_client,
)
from app.services.code_sandbox.execution_service import (
    _acquire_session_submission_lock,
    _release_session_submission_lock,
    _renew_session_submission_lock,
    execute_code_run,
    execute_code_submit,
)
from app.models.role import Role
from app.services.code_sandbox.problem_repository import (
    get_problem,
    get_public_problem,
    list_public_problems,
)


@pytest.fixture
def real_db_factory():
    """
    Creates an isolated SQLite in-memory database with real SQL tables,
    enabling tests to instantiate genuinely separate database sessions.
    """
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(bind=engine)

    # Seed role, owner user, other user, and active interview session
    seed_db = SessionLocal()
    role = Role(id=1, name="candidate")
    owner_user = User(
        id=101,
        name="Candidate One",
        email="candidate1@careerverse.test",
        hashed_password="fakehash123",
        role_id=1,
    )
    other_user = User(
        id=202,
        name="Candidate Two",
        email="candidate2@careerverse.test",
        hashed_password="fakehash123",
        role_id=1,
    )
    active_session = InterviewSession(
        session_id="sess-active-101",
        candidate_id=101,
        status="active",
        interview_mode="comprehensive",
        adaptive_state={},
    )
    completed_session = InterviewSession(
        session_id="sess-completed-101",
        candidate_id=101,
        status="completed",
        interview_mode="comprehensive",
        adaptive_state={},
    )
    seed_db.add_all([role, owner_user, other_user, active_session, completed_session])
    seed_db.commit()
    seed_db.close()

    def get_test_context():
        db = SessionLocal()
        u1 = db.query(User).filter_by(id=101).first()
        u2 = db.query(User).filter_by(id=202).first()
        return db, u1, u2

    return SessionLocal, get_test_context


# ==============================================================================
# 1. ATOMIC DISTRIBUTED LOCK TESTS (GENUINELY SEPARATE DB SESSIONS)
# ==============================================================================

def test_atomic_lock_single_winner_across_separate_db_sessions(real_db_factory):
    """
    CRITICAL ATOMICITY TEST:
    Two genuinely independent database sessions/transactions attempt to acquire
    the submission lock for the same interview session.
    Guarantees: Exactly one succeeds; the second receives HTTP 409 Conflict.
    """
    SessionLocal, _ = real_db_factory
    db1 = SessionLocal()
    db2 = SessionLocal()

    session_id = "sess-active-101"

    # Worker 1 acquires lock
    token1 = _acquire_session_submission_lock(db1, session_id)
    assert token1 is not None and len(token1) == 32

    # Worker 2 (separate connection and transaction) attempts acquisition
    with pytest.raises(HTTPException) as excinfo:
        _acquire_session_submission_lock(db2, session_id)

    assert excinfo.value.status_code == 409
    assert "currently in progress" in excinfo.value.detail

    # Cleanup
    _release_session_submission_lock(db1, session_id, token1)
    db1.close()
    db2.close()


def test_lock_ownership_prevents_unauthorized_release(real_db_factory):
    """
    CRITICAL LOCK OWNERSHIP TEST:
    A worker or stale process cannot release a lock owned by another worker.
    """
    SessionLocal, _ = real_db_factory
    db1 = SessionLocal()
    db2 = SessionLocal()
    session_id = "sess-active-101"

    token1 = _acquire_session_submission_lock(db1, session_id)

    # Worker 2 tries to release with wrong/stale token
    _release_session_submission_lock(db2, session_id, "fraudulent-token-xyz")

    # Lock must STILL exist in database
    lock_record = db1.query(SessionSubmissionLock).filter_by(session_id=session_id).first()
    assert lock_record is not None
    assert lock_record.owner_token == token1

    # Worker 1 releases with legitimate token
    _release_session_submission_lock(db1, session_id, token1)

    # Lock is now removed
    assert db1.query(SessionSubmissionLock).filter_by(session_id=session_id).first() is None
    db1.close()
    db2.close()


def test_stale_lock_atomic_takeover_after_expiration(real_db_factory):
    """
    CRITICAL STALE RECOVERY TEST:
    When a lock has expired (older than 30s), a second worker atomically
    takes it over via conditional SQL update.
    """
    SessionLocal, _ = real_db_factory
    db1 = SessionLocal()
    db2 = SessionLocal()
    session_id = "sess-active-101"

    token1 = _acquire_session_submission_lock(db1, session_id)

    # Artificially expire worker 1's lock in database
    expired_time = datetime.utcnow() - timedelta(seconds=10)
    db1.query(SessionSubmissionLock).filter_by(session_id=session_id).update({"expires_at": expired_time})
    db1.commit()

    # Worker 2 attempts acquisition -> atomically takes over expired lock
    token2 = _acquire_session_submission_lock(db2, session_id)
    assert token2 is not None
    assert token2 != token1

    # Verify database record now belongs to Worker 2
    lock_record = db2.query(SessionSubmissionLock).filter_by(session_id=session_id).first()
    assert lock_record.owner_token == token2

    # Expired Worker 1 attempts to release with old token -> must NOT delete Worker 2's lock!
    _release_session_submission_lock(db1, session_id, token1)
    assert db2.query(SessionSubmissionLock).filter_by(session_id=session_id).first() is not None

    # Worker 2 legitimately releases
    _release_session_submission_lock(db2, session_id, token2)
    assert db2.query(SessionSubmissionLock).filter_by(session_id=session_id).first() is None
    db1.close()
    db2.close()


def test_lease_renewal_for_long_running_submissions(real_db_factory):
    """
    CRITICAL LEASE RENEWAL TEST:
    Verify that an active worker can extend its lease, while non-owners cannot.
    """
    SessionLocal, _ = real_db_factory
    db1 = SessionLocal()
    db2 = SessionLocal()
    session_id = "sess-active-101"

    token1 = _acquire_session_submission_lock(db1, session_id)

    # Worker 2 cannot renew
    assert _renew_session_submission_lock(db2, session_id, "wrong-token", 60.0) is False

    # Worker 1 legitimately extends lease
    assert _renew_session_submission_lock(db1, session_id, token1, 60.0) is True

    lock_record = db1.query(SessionSubmissionLock).filter_by(session_id=session_id).first()
    assert lock_record.expires_at > datetime.utcnow() + timedelta(seconds=45)

    _release_session_submission_lock(db1, session_id, token1)
    db1.close()
    db2.close()


# ==============================================================================
# 2. RATE LIMITING & QUOTA PROTECTION (RUN & SUBMIT)
# ==============================================================================

def test_run_rate_limiting_cooldown(real_db_factory):
    """Verify that rapid test runs (< 2 seconds) are rate-limited with HTTP 429."""
    SessionLocal, get_test_context = real_db_factory
    db, owner_user, _ = get_test_context()
    set_sandbox_client(MockSandboxClient(is_healthy=True))

    req = CodeRunRequest(
        session_id="sess-active-101",
        problem_id="two-sum",
        code="def twoSum(nums, target): return [0, 1]",
        language="python",
    )

    # First run succeeds
    resp1 = execute_code_run(db, owner_user, req)
    assert resp1.status == "Accepted"

    # Immediate second run triggers HTTP 429
    with pytest.raises(HTTPException) as excinfo:
        execute_code_run(db, owner_user, req)

    assert excinfo.value.status_code == 429
    assert "run rate limit reached" in excinfo.value.detail.lower()

    set_sandbox_client(None)
    db.close()


def test_submit_rate_limiting_cooldown(real_db_factory):
    """Verify that rapid submissions (< 5 seconds) are rate-limited with HTTP 429."""
    SessionLocal, get_test_context = real_db_factory
    db, owner_user, _ = get_test_context()
    set_sandbox_client(MockSandboxClient(is_healthy=True))

    req = CodeSubmitRequest(
        session_id="sess-active-101",
        problem_id="two-sum",
        code="def twoSum(nums, target): return [0, 1]",
        language="python",
    )

    # First submission succeeds
    resp1 = execute_code_submit(db, owner_user, req)
    assert resp1.status == "Accepted"

    # Immediate second submission triggers HTTP 429
    with pytest.raises(HTTPException) as excinfo:
        execute_code_submit(db, owner_user, req)

    assert excinfo.value.status_code == 429
    assert "submission rate limit reached" in excinfo.value.detail.lower()

    set_sandbox_client(None)
    db.close()


def test_submission_quota_exceeded_returns_429(real_db_factory):
    """Verify that exceeding 15 submissions for a problem triggers HTTP 429 quota block."""
    SessionLocal, get_test_context = real_db_factory
    db, owner_user, _ = get_test_context()
    set_sandbox_client(MockSandboxClient(is_healthy=True))

    session = db.query(InterviewSession).filter_by(session_id="sess-active-101").first()
    session.adaptive_state = {
        "last_submission_at": (datetime.utcnow() - timedelta(seconds=10)).isoformat(),
        "coding_submissions": [
            {"problem_id": "two-sum", "status": "Wrong Answer", "submission_id": f"sub-{i}"}
            for i in range(15)
        ],
    }
    db.commit()

    req = CodeSubmitRequest(
        session_id="sess-active-101",
        problem_id="two-sum",
        code="def twoSum(nums, target): return [0, 1]",
        language="python",
    )

    with pytest.raises(HTTPException) as excinfo:
        execute_code_submit(db, owner_user, req)

    assert excinfo.value.status_code == 429
    assert "session submission quota exceeded" in excinfo.value.detail.lower()

    set_sandbox_client(None)
    db.close()


# ==============================================================================
# 3. HIDDEN-TEST INFORMATION MINIMIZATION & MASKING
# ==============================================================================

def test_hidden_test_summary_never_reveals_counts_or_inputs(real_db_factory):
    """
    CRITICAL SECURITY TEST:
    Verify that candidate responses expose ONLY coarse pass/fail for hidden tests.
    Exact passed_count, total_count, failure indices, and inputs are completely absent.
    """
    SessionLocal, get_test_context = real_db_factory
    db, owner_user, _ = get_test_context()
    set_sandbox_client(MockSandboxClient(is_healthy=True))

    req = CodeSubmitRequest(
        session_id="sess-active-101",
        problem_id="two-sum",
        code="def twoSum(nums, target): return [0, 1]",
        language="python",
    )

    resp = execute_code_submit(db, owner_user, req)
    resp_dict = resp.model_dump()
    resp_json = json.dumps(resp_dict)

    # Coarse summary only
    assert resp.hidden_summary.all_passed is True
    assert resp.hidden_summary.status == "Passed"

    # Guarantee exact counts are NOT present in candidate hidden summary
    hidden_data = resp_dict["hidden_summary"]
    assert "passed_count" not in hidden_data, "Exact passed_count leaked in hidden summary!"
    assert "total_count" not in hidden_data, "Exact total_count leaked in hidden summary!"
    assert "failure_index" not in hidden_data

    # Guarantee secret hidden test inputs/outputs are nowhere in serialized response
    assert "-8" not in resp_json
    assert "1000000000" not in resp_json
    assert "[2, 4]" not in resp_json

    set_sandbox_client(None)
    db.close()


def test_public_problem_never_leaks_hidden_cases():
    """Verify get_public_problem and list_public_problems strictly omit hidden tests."""
    prob = get_public_problem("two-sum")
    assert prob is not None
    assert len(prob.public_test_cases) == 3
    prob_json = prob.model_dump_json()
    assert "-8" not in prob_json
    assert "1000000000" not in prob_json


# ==============================================================================
# 4. ADAPTIVE STATE PERSISTENCE & SPRINT 1 NON-REGRESSION
# ==============================================================================

def test_adaptive_state_persists_and_preserves_sprint1(real_db_factory):
    """
    NON-REGRESSION & PERSISTENCE TEST:
    Verify that adding coding_submissions preserves Sprint 1 adaptive state:
    current_stage, followup_count, difficulty_tier, gap_tracker across real DB sessions.
    """
    SessionLocal, get_test_context = real_db_factory
    db1, owner_user, _ = get_test_context()
    set_sandbox_client(MockSandboxClient(is_healthy=True))

    # Pre-populate Sprint 1 metadata
    session = db1.query(InterviewSession).filter_by(session_id="sess-active-101").first()
    session.adaptive_state = {
        "current_stage": 4,
        "followup_count": 2,
        "difficulty_tier": "hard",
        "gap_tracker": ["Binary Search", "Dynamic Programming"],
        "stage_progression": [True, True, True, False],
        "last_submission_at": (datetime.utcnow() - timedelta(seconds=10)).isoformat(),
    }
    db1.commit()

    req = CodeSubmitRequest(
        session_id="sess-active-101",
        problem_id="two-sum",
        code="def twoSum(nums, target): return [0, 1]",
        language="python",
    )
    resp = execute_code_submit(db1, owner_user, req)
    assert resp.status == "Accepted"
    db1.close()

    # Re-open fresh DB session to prove physical persistence across transactions
    db2 = SessionLocal()
    reloaded_session = db2.query(InterviewSession).filter_by(session_id="sess-active-101").first()
    state = reloaded_session.adaptive_state

    # Sprint 1 keys are 100% intact
    assert state["current_stage"] == 4
    assert state["followup_count"] == 2
    assert state["difficulty_tier"] == "hard"
    assert state["gap_tracker"] == ["Binary Search", "Dynamic Programming"]
    assert state["stage_progression"] == [True, True, True, False]

    # Coding submission entry is saved with rich internal metrics for Cyra
    assert len(state["coding_submissions"]) == 1
    sub = state["coding_submissions"][0]
    assert sub["status"] == "Accepted"
    assert sub["total_passed"] == 7
    assert sub["hidden_passed"] == 4
    assert sub["hidden_total"] == 4
    assert sub["question_number"] == 1

    set_sandbox_client(None)
    db2.close()


def test_cross_candidate_isolation(real_db_factory):
    """Verify Candidate B cannot access Candidate A's session."""
    SessionLocal, get_test_context = real_db_factory
    db, _, other_user = get_test_context()
    set_sandbox_client(MockSandboxClient(is_healthy=True))

    req = CodeSubmitRequest(
        session_id="sess-active-101",
        problem_id="two-sum",
        code="def twoSum(nums, target): return [0, 1]",
        language="python",
    )

    with pytest.raises(HTTPException) as excinfo:
        execute_code_submit(db, other_user, req)

    assert excinfo.value.status_code == 403
    assert "Forbidden" in excinfo.value.detail
    set_sandbox_client(None)
    db.close()


# ==============================================================================
# 5. ENVIRONMENT & OUTAGE FAIL-CLOSED TESTS
# ==============================================================================

def test_production_guard_prevents_mock_mode_startup(monkeypatch):
    """Verify that SANDBOX_PROVIDER=mock in production triggers fatal RuntimeError."""
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("SANDBOX_PROVIDER", "mock")
    set_sandbox_client(None)

    with pytest.raises(RuntimeError) as excinfo:
        get_sandbox_client(force_fresh=True)

    assert "FATAL SECURITY CONFIGURATION ERROR" in str(excinfo.value)

    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setenv("SANDBOX_PROVIDER", "mock")
    set_sandbox_client(None)


def test_judge0_offline_fails_closed_http_503(real_db_factory, monkeypatch):
    """Verify that when Judge0 is offline, execute_code_submit raises HTTP 503."""
    SessionLocal, get_test_context = real_db_factory
    db, owner_user, _ = get_test_context()

    monkeypatch.setenv("SANDBOX_PROVIDER", "judge0")
    monkeypatch.setenv("JUDGE0_URL", "http://unreachable-gateway:2358")
    set_sandbox_client(None)

    def mock_post_fail(self, url, **kwargs):
        raise httpx.ConnectError("Connection refused on port 2358")

    monkeypatch.setattr(httpx.Client, "post", mock_post_fail)

    req = CodeSubmitRequest(
        session_id="sess-active-101",
        problem_id="two-sum",
        code="def twoSum(nums, target): return [0, 1]",
        language="python",
    )

    with pytest.raises(HTTPException) as excinfo:
        execute_code_submit(db, owner_user, req)

    assert excinfo.value.status_code == 503
    assert "unavailable" in excinfo.value.detail.lower() or "unreachable" in excinfo.value.detail.lower()

    set_sandbox_client(None)
    db.close()
