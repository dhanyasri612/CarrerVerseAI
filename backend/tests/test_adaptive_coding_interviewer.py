"""
Sprint 2 Phase 3 Test Suite: Adaptive Coding Interviewer & Cyra Follow-up Logic.

Tests the five essential Socratic coding feedback behaviors:
  1. Compilation errors -> Probes syntax, types, imports, language mechanics.
  2. Incorrect public outputs -> Probes algorithmic logic and execution tracing.
  3. Hidden edge-case failures -> Probes boundary conditions without revealing hidden test data.
  4. Correct but inefficient solutions -> Probes time/space complexity improvements.
  5. Correct and optimal solutions -> Recognizes demonstrated mastery, resolves gaps, escalates difficulty.

Sprint 1 Invariants & Concurrency Safeguards:
  - Max 2 follow-ups per problem limit with educational guidance on exhaustion.
  - Socratic early-exit on concept resolution.
  - Repeated follow-up prevention.
  - Stale-worker rejection via fencing token (monotonically increasing generation).
  - Grounding Cyra chat in verified sandbox execution results.
"""

from datetime import datetime, timedelta
import json
import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database.database import Base
from app.models.interview_session import InterviewSession
from app.models.role import Role
from app.models.session_submission_lock import SessionSubmissionLock
from app.models.user import User
from app.schemas.code_execution import (
    CodeSubmitRequest,
    PublicTestCaseResult,
)
from app.schemas.interview import CyraChatRequest
from app.services.code_sandbox.adaptive_interviewer import (
    analyze_solution_complexity,
    evaluate_coding_submission_for_cyra,
)
from app.services.code_sandbox.execution_service import (
    _acquire_session_submission_lock,
    _atomic_persist_submission_with_fencing,
    _release_session_submission_lock,
    _renew_session_submission_lock,
    _verify_lock_fencing,
    execute_code_submit,
)
from app.services.code_sandbox.factory import set_sandbox_client
from app.services.code_sandbox.mock_client import MockSandboxClient
from app.services.code_sandbox.problem_repository import get_problem
from app.services.code_sandbox.schemas import (
    BatchExecutionResult,
    ExecutionStatus,
    TestCaseExecutionResult,
)
from app.services.conversational_interview_service import generate_cyra_chat_response


@pytest.fixture
def test_db_setup():
    """Sets up an isolated in-memory SQLite database for testing."""
    engine = create_engine("sqlite:///:memory:", echo=False)
    Base.metadata.create_all(engine)
    TestingSession = sessionmaker(bind=engine)
    db = TestingSession()

    role = Role(id=1, name="candidate")
    user = User(
        id=101,
        name="Candidate One",
        email="candidate1@careerverse.test",
        hashed_password="fakehash123",
        role_id=1,
    )
    active_session = InterviewSession(
        session_id="sess-phase3-101",
        candidate_id=101,
        status="active",
        interview_mode="comprehensive",
        adaptive_state={
            "proficiency_tier": "mid",
            "consecutive_strong": 0,
            "consecutive_struggling": 0,
            "follow_up_depth": 0,
            "unresolved_gaps": [],
            "covered_concepts": [],
        },
    )
    db.add_all([role, user, active_session])
    db.commit()

    yield TestingSession, user, active_session
    db.close()


# ==============================================================================
# 1. COMPILATION ERROR SCENARIO
# ==============================================================================

def test_cyra_probes_compilation_error(test_db_setup):
    """
    Compilation error:
    Cyra probes syntax, types, imports or language knowledge without crashing or revealing hidden data.
    """
    SessionLocal, user, _ = test_db_setup
    db = SessionLocal()
    set_sandbox_client(MockSandboxClient(is_healthy=True))

    bad_syntax_code = "def broken(nums, target:\n    # SIMULATE_COMPILATION_ERROR\n    return [0, 1]"

    req = CodeSubmitRequest(
        session_id="sess-phase3-101",
        problem_id="two-sum",
        code=bad_syntax_code,
        language="python",
    )

    resp = execute_code_submit(db, user, req)

    assert resp.status == "Compilation Error"
    assert resp.cyra_feedback is not None
    assert resp.cyra_feedback.action == "probe_compilation"
    assert "Syntax & Compilation" in resp.cyra_feedback.target_concept
    assert "syntax or type issue" in resp.cyra_feedback.cyra_message.lower()
    assert resp.cyra_feedback.is_follow_up_needed is True
    assert resp.cyra_feedback.follow_up_depth == 1

    # Verify state persistence
    sess = db.query(InterviewSession).filter_by(session_id="sess-phase3-101").first()
    assert "Language Syntax & Compilation" in sess.adaptive_state["unresolved_gaps"][0]
    assert sess.adaptive_state["follow_up_depth"] == 1

    set_sandbox_client(None)
    db.close()


# ==============================================================================
# 2. INCORRECT PUBLIC OUTPUT SCENARIO
# ==============================================================================

def test_cyra_probes_incorrect_public_output(test_db_setup):
    """
    Incorrect output on public test cases:
    Cyra asks candidate to explain algorithm or trace execution, safely referencing public cases.
    """
    SessionLocal, user, _ = test_db_setup
    db = SessionLocal()
    set_sandbox_client(MockSandboxClient(is_healthy=True))

    wrong_code = "def twoSum(nums, target):\n    # SIMULATE_WRONG_ANSWER\n    return None"

    req = CodeSubmitRequest(
        session_id="sess-phase3-101",
        problem_id="two-sum",
        code=wrong_code,
        language="python",
    )

    resp = execute_code_submit(db, user, req)

    assert resp.status == "Wrong Answer"
    assert resp.cyra_feedback is not None
    assert resp.cyra_feedback.action == "probe_algorithm"
    assert "Algorithmic Logic" in resp.cyra_feedback.target_concept
    assert "step-by-step" in resp.cyra_feedback.cyra_message.lower()
    assert "case #" in resp.cyra_feedback.cyra_message.lower()
    assert resp.cyra_feedback.is_follow_up_needed is True
    assert resp.cyra_feedback.follow_up_depth == 1

    set_sandbox_client(None)
    db.close()


# ==============================================================================
# 3. HIDDEN EDGE-CASE FAILURE SCENARIO (WITH CONFIDENTIALITY)
# ==============================================================================

def test_cyra_probes_hidden_edge_case_failure_without_revealing_secrets(test_db_setup, monkeypatch):
    """
    Hidden edge-case failure:
    Public test cases pass, but hidden edge cases fail.
    Cyra probes boundary conditions without leaking hidden test inputs, outputs, or counts.
    """
    SessionLocal, user, _ = test_db_setup
    db = SessionLocal()

    # Create mock sandbox client that passes public tests (1, 2, 3) but fails hidden tests (4, 5, 6, 7)
    class PartialHiddenFailClient(MockSandboxClient):
        def execute_batch(self, language, code, test_cases, limits=None):
            results = []
            for tc in test_cases:
                if not tc.is_hidden:
                    # Public passes
                    results.append(TestCaseExecutionResult(
                        case_number=tc.id,
                        status=ExecutionStatus.ACCEPTED,
                        passed=True,
                        runtime_ms=15,
                        memory_kb=12000,
                        stdout=tc.expected_output,
                        is_hidden=False,
                        input_text=tc.input_text,
                        expected_output=tc.expected_output,
                    ))
                else:
                    # Hidden fails
                    results.append(TestCaseExecutionResult(
                        case_number=tc.id,
                        status=ExecutionStatus.WRONG_ANSWER,
                        passed=False,
                        runtime_ms=18,
                        memory_kb=12500,
                        stdout="[0, 0]",
                        is_hidden=True,
                        input_text=tc.input_text,
                        expected_output=tc.expected_output,
                    ))
            return BatchExecutionResult(
                overall_status=ExecutionStatus.WRONG_ANSWER,
                results=results,
                passed_count=3,
                total_count=len(test_cases),
                runtime_ms=33,
                memory_kb=12500,
                sandbox_provider="mock",
            )

    set_sandbox_client(PartialHiddenFailClient(is_healthy=True))

    req = CodeSubmitRequest(
        session_id="sess-phase3-101",
        problem_id="two-sum",
        code="def twoSum(nums, target):\n    # Passes samples only\n    if target == 9: return [0, 1]\n    if nums == [3, 2, 4]: return [1, 2]\n    return [0, 1]",
        language="python",
    )

    resp = execute_code_submit(db, user, req)

    assert resp.status == "Wrong Answer"
    assert resp.passed_public_count == 3
    assert resp.hidden_summary.status == "Failed"
    assert resp.hidden_summary.all_passed is False

    # Cyra feedback verification
    assert resp.cyra_feedback is not None
    assert resp.cyra_feedback.action == "probe_edge_cases"
    assert "Boundary & Edge Cases" in resp.cyra_feedback.target_concept
    assert "edge conditions" in resp.cyra_feedback.cyra_message.lower()

    # CONFIDENTIALITY GUARANTEE: Hidden test values must NOT appear in Cyra message or response JSON
    resp_json = resp.model_dump_json()
    assert "-8" not in resp_json
    assert "1000000000" not in resp_json
    assert "[2, 4]" not in resp_json

    set_sandbox_client(None)
    db.close()


# ==============================================================================
# 4. CORRECT BUT INEFFICIENT SOLUTION SCENARIO
# ==============================================================================

def test_cyra_probes_correct_but_inefficient_solution(test_db_setup):
    """
    Correct but inefficient solution:
    All tests pass, but static AST detects O(n^2) nested loop for Two Sum.
    Cyra asks candidate how to optimize time/space complexity.
    """
    SessionLocal, user, _ = test_db_setup
    db = SessionLocal()
    set_sandbox_client(MockSandboxClient(is_healthy=True))

    brute_force_code = (
        "def twoSum(nums, target):\n"
        "    for i in range(len(nums)):\n"
        "        for j in range(i + 1, len(nums)):\n"
        "            if nums[i] + nums[j] == target:\n"
        "                return [i, j]\n"
        "    return []\n"
    )

    req = CodeSubmitRequest(
        session_id="sess-phase3-101",
        problem_id="two-sum",
        code=brute_force_code,
        language="python",
    )

    resp = execute_code_submit(db, user, req)

    assert resp.status == "Accepted"
    assert resp.all_passed is True

    # Cyra feedback detects O(n^2) and probes optimization
    assert resp.cyra_feedback is not None
    assert resp.cyra_feedback.action == "probe_optimization"
    assert "Asymptotic Optimization" in resp.cyra_feedback.target_concept
    assert resp.cyra_feedback.complexity_analysis["estimated_time"] == "O(n²)"
    assert resp.cyra_feedback.complexity_analysis["target_optimal_time"] == "O(n)"
    assert "o(n²)" in resp.cyra_feedback.cyra_message.lower()
    assert "optimize" in resp.cyra_feedback.cyra_message.lower()

    set_sandbox_client(None)
    db.close()


# ==============================================================================
# 5. CORRECT AND OPTIMAL SOLUTION SCENARIO
# ==============================================================================

def test_cyra_acknowledges_optimal_solution_and_escalates(test_db_setup):
    """
    Correct and optimal solution:
    All tests pass, static AST confirms O(n) hash map for Two Sum.
    Cyra acknowledges demonstrated mastery, resolves gaps, and escalates difficulty.
    """
    SessionLocal, user, _ = test_db_setup
    db = SessionLocal()
    set_sandbox_client(MockSandboxClient(is_healthy=True))

    # Pre-populate an existing gap to test resolution
    sess = db.query(InterviewSession).filter_by(session_id="sess-phase3-101").first()
    sess.adaptive_state = {
        "proficiency_tier": "mid",
        "consecutive_strong": 0,
        "consecutive_struggling": 0,
        "follow_up_depth": 1,
        "unresolved_gaps": ["Arrays & Hash Maps - Boundary & Edge Cases"],
        "covered_concepts": [],
    }
    db.commit()

    optimal_code = (
        "def twoSum(nums, target):\n"
        "    seen = {}\n"
        "    for i, num in enumerate(nums):\n"
        "        comp = target - num\n"
        "        if comp in seen:\n"
        "            return [seen[comp], i]\n"
        "        seen[num] = i\n"
        "    return []\n"
    )

    req = CodeSubmitRequest(
        session_id="sess-phase3-101",
        problem_id="two-sum",
        code=optimal_code,
        language="python",
    )

    resp = execute_code_submit(db, user, req)

    assert resp.status == "Accepted"
    assert resp.cyra_feedback is not None
    assert resp.cyra_feedback.action == "advance_and_escalate"
    assert resp.cyra_feedback.difficulty_adjustment == "escalate"
    assert resp.cyra_feedback.candidate_proficiency_tier == "senior"
    assert resp.cyra_feedback.is_follow_up_needed is False
    assert resp.cyra_feedback.follow_up_depth == 0
    assert "mastery" in resp.cyra_feedback.cyra_message.lower()

    # Verify gap resolved and concepts covered in database
    sess = db.query(InterviewSession).filter_by(session_id="sess-phase3-101").first()
    assert "Arrays & Hash Maps" in sess.adaptive_state["covered_concepts"]
    assert len(sess.adaptive_state["unresolved_gaps"]) == 0
    assert sess.adaptive_state["proficiency_tier"] == "senior"

    set_sandbox_client(None)
    db.close()


# ==============================================================================
# 6. SPRINT 1 SOCRATIC MULTI-TURN LIMITS & EDUCATIONAL GUIDANCE
# ==============================================================================

def test_socratic_depth_limit_and_educational_guidance(test_db_setup):
    """
    Max 2 follow-ups per problem rule:
    When a candidate struggles through 2 follow-ups, Cyra attaches educational guidance
    and advances rather than looping indefinitely.
    """
    SessionLocal, user, _ = test_db_setup
    db = SessionLocal()
    set_sandbox_client(MockSandboxClient(is_healthy=True))

    # Pre-set follow_up_depth = 1 (candidate already had 1 follow-up)
    sess = db.query(InterviewSession).filter_by(session_id="sess-phase3-101").first()
    sess.adaptive_state = {
        "proficiency_tier": "mid",
        "consecutive_strong": 0,
        "consecutive_struggling": 1,
        "follow_up_depth": 1,
        "unresolved_gaps": ["Arrays & Hash Maps - Language Syntax"],
        "covered_concepts": [],
    }
    db.commit()

    failing_code = "def twoSum(nums, target):\n    # SIMULATE_WRONG_ANSWER\n    return None"

    req = CodeSubmitRequest(
        session_id="sess-phase3-101",
        problem_id="two-sum",
        code=failing_code,
        language="python",
    )

    resp = execute_code_submit(db, user, req)

    # Reached depth limit (2 follow-ups completed)
    assert resp.cyra_feedback.is_follow_up_needed is False
    assert resp.cyra_feedback.follow_up_depth == 0
    assert resp.cyra_feedback.educational_guidance is not None
    assert "Mastery Insight" in resp.cyra_feedback.educational_guidance
    assert "hash map" in resp.cyra_feedback.educational_guidance.lower()

    # Recheck database
    sess = db.query(InterviewSession).filter_by(session_id="sess-phase3-101").first()
    assert sess.adaptive_state["follow_up_depth"] == 0
    assert "educational_guidance" in sess.adaptive_state

    set_sandbox_client(None)
    db.close()


# ==============================================================================
# 7. STALE-WORKER REJECTION VIA FENCING TOKEN
# ==============================================================================

def test_stale_worker_rejection_via_fencing_token(test_db_setup):
    """
    CRITICAL FENCING SAFEGUARD TEST:
    Worker 1 acquires lock (generation 1).
    Worker 1 pauses/sleeps past lease period.
    Worker 2 takes over expired lock (generation 2).
    Worker 1 resumes and attempts to commit results:
    Fencing check verifies that generation 1 != 2, REJECTING Worker 1's results with HTTP 409!
    Worker 1's outdated results are discarded and never written to adaptive_state.
    """
    SessionLocal, user, _ = test_db_setup
    db1 = SessionLocal()
    db2 = SessionLocal()
    session_id = "sess-phase3-101"

    # Worker 1 acquires lock
    token1 = _acquire_session_submission_lock(db1, session_id)
    assert token1.generation == 1

    # Artificially expire Worker 1's lock in the database
    expired_time = datetime.utcnow() - timedelta(seconds=10)
    db1.query(SessionSubmissionLock).filter_by(session_id=session_id).update({"expires_at": expired_time})
    db1.commit()

    # Worker 2 acquires the expired lock -> generation is incremented to 2!
    token2 = _acquire_session_submission_lock(db2, session_id)
    assert token2.generation == 2
    assert token2 != token1

    # Worker 1 now tries to verify fencing token
    with pytest.raises(HTTPException) as excinfo:
        _verify_lock_fencing(db1, session_id, token1, token1.generation)

    assert excinfo.value.status_code == 409
    assert "fencing violation" in excinfo.value.detail.lower()

    # Cleanup: Worker 2 legitimately releases
    _release_session_submission_lock(db2, session_id, token2, token2.generation)
    db1.close()
    db2.close()


# ==============================================================================
# 8. LEASE RENEWAL VERIFICATION WITH FENCING GENERATION
# ==============================================================================

def test_lease_renewal_requires_matching_generation(test_db_setup):
    """
    Verify that lease renewal requires matching owner token and generation.
    """
    SessionLocal, _, _ = test_db_setup
    db = SessionLocal()
    session_id = "sess-phase3-101"

    token = _acquire_session_submission_lock(db, session_id)

    # Valid renewal with matching token and generation succeeds
    assert _renew_session_submission_lock(db, session_id, token, generation=token.generation, extension_seconds=40.0) is True

    # Renewal with mismatched generation fails
    assert _renew_session_submission_lock(db, session_id, token, generation=999, extension_seconds=40.0) is False

    _release_session_submission_lock(db, session_id, token, token.generation)
    db.close()


# ==============================================================================
# 9. ATOMIC FENCING & RESULT PERSISTENCE SAFEGUARD TEST
# ==============================================================================

def test_atomic_fencing_rejects_stale_worker_at_commit_time(test_db_setup):
    """
    CRITICAL ATOMIC FENCING TEST:
    Verifies that even if a worker resumes right at commit time,
    the single-statement atomic conditional UPDATE on session_submission_locks
    detects that a newer generation took over and REJECTS the commit with HTTP 409,
    preventing any stale write to interview_session.adaptive_state.
    """
    SessionLocal, user, _ = test_db_setup
    db1 = SessionLocal()
    db2 = SessionLocal()
    session_id = "sess-phase3-101"

    # Worker 1 acquires lock (generation 1)
    token1 = _acquire_session_submission_lock(db1, session_id)
    assert token1.generation == 1

    # Simulate Worker 1 pausing; Worker 1's lock expires in database
    expired_time = datetime.utcnow() - timedelta(seconds=10)
    db1.query(SessionSubmissionLock).filter_by(session_id=session_id).update({"expires_at": expired_time})
    db1.commit()

    # Worker 2 takes over expired lock (generation 2)
    token2 = _acquire_session_submission_lock(db2, session_id)
    assert token2.generation == 2

    # Worker 1 resumes and attempts ATOMIC PERSISTENCE with its stale generation (1)
    fake_sub_record = {
        "submission_id": "sub-stale-worker-1",
        "problem_id": "two-sum",
        "status": "Accepted",
    }
    with pytest.raises(HTTPException) as excinfo:
        _atomic_persist_submission_with_fencing(
            db=db1,
            session_id=session_id,
            owner_token=token1,
            generation=token1.generation,  # 1 != 2
            submission_record=fake_sub_record,
            updated_adaptive={"proficiency_tier": "staff"},
        )

    assert excinfo.value.status_code == 409
    assert "atomic fencing violation" in excinfo.value.detail.lower()

    # VERIFY IN DATABASE: Worker 1's stale results were NEVER committed!
    sess = db2.query(InterviewSession).filter_by(session_id=session_id).first()
    adaptive = sess.adaptive_state or {}
    subs = adaptive.get("coding_submissions", [])
    assert not any(s.get("submission_id") == "sub-stale-worker-1" for s in subs)
    assert adaptive.get("proficiency_tier") != "staff"

    # Cleanup
    _release_session_submission_lock(db2, session_id, token2, token2.generation)
    db1.close()
    db2.close()


# ==============================================================================
# 10. CYRA CHAT GROUNDING IN PERSISTED DB EVIDENCE & FABRICATED EVIDENCE REJECTION
# ==============================================================================

def test_client_fabricated_coding_evidence_is_ignored_and_db_evidence_authoritative(test_db_setup, monkeypatch):
    """
    CRITICAL SECURITY TEST:
    1. A malicious candidate passes fabricated claims in the request (e.g. status='Accepted', all_passed=True).
    2. The backend interview session in the database actually records status='Wrong Answer'.
    3. Cyra strictly ignores client-supplied claims and queries the authenticated database session,
       grounding her feedback in the real 'Wrong Answer' outcome.
    4. Cross-candidate session access is rejected with HTTP 403 Forbidden.
    """
    SessionLocal, user1, _ = test_db_setup
    db = SessionLocal()

    # Mock the LLM provider to verify the generated system prompt captures authoritative DB evidence
    captured_prompts = []

    class MockLLM:
        def generate_text(self, *, system_prompt, user_message, **kwargs):
            captured_prompts.append(system_prompt)
            from types import SimpleNamespace
            return SimpleNamespace(content="I see from the verified test results that your solution had a Wrong Answer.")

    from app.ai.providers import factory
    monkeypatch.setattr(factory, "get_model_provider", lambda: MockLLM())

    # Create second candidate
    user2 = User(
        id=202,
        name="Candidate Two",
        email="candidate2@careerverse.test",
        hashed_password="fakehash123",
        role_id=1,
    )
    db.add(user2)
    db.commit()

    # In database, Candidate One's session has a verified 'Wrong Answer' submission
    sess = db.query(InterviewSession).filter_by(session_id="sess-phase3-101").first()
    sess.adaptive_state = {
        "coding_submissions": [
            {
                "submission_id": "sub-1",
                "problem_id": "two-sum",
                "status": "Wrong Answer",
                "public_passed": 1,
                "all_hidden_passed": False,
                "runtime_ms": 28,
                "target_concept": "Algorithmic Logic & Invariants",
            }
        ]
    }
    db.commit()

    # Case A: Candidate One sends a chat request with session_id, plus attempted extra fabricated claims
    req1 = CyraChatRequest(
        message="Can you evaluate my Two Sum solution? I believe all tests passed!",
        current_question="Two Sum problem",
        candidate_code="def twoSum(nums, target): return [0, 0]",
        action_type="chat",
        session_id="sess-phase3-101",
    )

    resp1 = generate_cyra_chat_response(req1, user1, db=db)
    assert resp1 is not None
    assert resp1.reply is not None

    # CRITICAL: Verify that the system prompt passed to Cyra contains the verified DB 'Wrong Answer'
    assert len(captured_prompts) > 0
    prompt_str = captured_prompts[-1]
    assert "DATABASE AUTHORITATIVE" in prompt_str
    assert "Wrong Answer" in prompt_str
    assert "Accepted" not in prompt_str

    # Case B: Candidate Two attempts to access Candidate One's session_id -> HTTP 403 Forbidden!
    req2 = CyraChatRequest(
        message="Can you review my code?",
        session_id="sess-phase3-101",  # Owned by user1 (id=101), but called by user2 (id=202)
    )
    with pytest.raises(HTTPException) as excinfo:
        generate_cyra_chat_response(req2, user2, db=db)

    assert excinfo.value.status_code == 403
    assert "Forbidden" in excinfo.value.detail

    db.close()


# ==============================================================================
# 10. STATIC COMPLEXITY ANALYZER UNIT TESTS
# ==============================================================================

def test_static_complexity_analyzer():
    """Verify static complexity analysis without executing code."""
    # Nested loops -> O(n^2)
    nested_py = "def twoSum(nums, target):\n    for i in range(len(nums)):\n        for j in range(i+1, len(nums)):\n            if nums[i]+nums[j]==target: return [i,j]"
    res1 = analyze_solution_complexity(nested_py, "python", "two-sum")
    assert res1["estimated_time"] == "O(n²)"
    assert res1["is_optimal"] is False

    # Single loop with hash map -> O(n)
    optimal_py = "def twoSum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen: return [seen[target-n], i]\n        seen[n] = i"
    res2 = analyze_solution_complexity(optimal_py, "python", "two-sum")
    assert res2["estimated_time"] == "O(n)"
    assert res2["is_optimal"] is True
