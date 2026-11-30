"""
Execution Service orchestrating isolated code runs, submissions,
session ownership validation, atomic database-backed distributed concurrency locks,
lease renewal, and differential probing protection.

SECURITY INVARIANTS:
  1. Candidate Ownership: Only the candidate who owns the session can execute or submit code.
  2. Session Validity: Code can only be executed within an 'active' interview session.
  3. Distributed Atomic Concurrency Lock: Database-level single-winner atomic lock (via SessionSubmissionLock)
     with per-worker owner tokens, atomic conditional updates for stale takeover, and lease renewal.
  4. Safe Lock Release: Workers can ONLY release their own lock using their unique owner_token.
  5. Hidden Test Confidentiality: Hidden test vectors are NEVER leaked in responses, logs, or error text.
     Candidate-facing responses expose only coarse pass/fail, never exact hidden counts or failure indices.
  6. Probing Protection: 2s cooldown for Run, 5s cooldown for Submit, and 15-submission quota prevent differential attacks.
  7. Outage Fail-Closed: Sandbox outages result in genuine HTTP 503 errors.
  8. Adaptive State Preservation: Coding submissions are associated with question_number without overwriting Sprint 1 state.
"""

from datetime import datetime, timedelta
import logging
import os
import threading
from typing import Any, Dict, List, Optional, Set
import uuid

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.interview_session import InterviewSession
from app.models.session_submission_lock import SessionSubmissionLock
from app.models.user import User
from app.schemas.code_execution import (
    CodeRunRequest,
    CodeRunResponse,
    CodeSubmitRequest,
    CodeSubmitResponse,
    CyraCodingFeedback,
    HiddenTestSummary,
    PublicTestCaseResult,
)
from app.services.code_sandbox.adaptive_interviewer import evaluate_coding_submission_for_cyra
from app.services.code_sandbox.factory import get_sandbox_client
from app.services.code_sandbox.problem_repository import get_problem
from app.services.code_sandbox.schemas import (
    ExecutionStatus,
    SandboxExecutionLimits,
    SandboxLanguage,
    TestCasePayload,
)

logger = logging.getLogger("careerverse.sandbox.execution_service")

# Distributed & Multi-worker locking parameters
LOCK_TIMEOUT_SECONDS = 30.0
RUN_COOLDOWN_SECONDS = 2.0
SUBMISSION_COOLDOWN_SECONDS = 5.0
MAX_SUBMISSIONS_PER_PROBLEM = 15

# Global execution concurrency parameters (serializes cross-session executions in development mode)
SANDBOX_GLOBAL_CONCURRENCY_LIMIT = int(os.getenv("SANDBOX_CONCURRENCY_LIMIT", "1"))
SANDBOX_QUEUE_TIMEOUT_SECONDS = float(os.getenv("SANDBOX_QUEUE_TIMEOUT_SECONDS", "30.0"))
_GLOBAL_SANDBOX_SEMAPHORE = threading.Semaphore(SANDBOX_GLOBAL_CONCURRENCY_LIMIT)


class SandboxExecutionSlot:
    """
    Context manager that acquires the global execution slot for sandbox execution.
    Guarantees:
      1. Cross-session serialization in development mode (configurable concurrency limit).
      2. Safe thread queueing with timeout protection.
      3. Guaranteed release in try...finally, preventing stuck slots on error or timeout.
    """
    def __init__(self, timeout: float = SANDBOX_QUEUE_TIMEOUT_SECONDS):
        self.timeout = timeout
        self.acquired = False

    def __enter__(self):
        self.acquired = _GLOBAL_SANDBOX_SEMAPHORE.acquire(timeout=self.timeout)
        if not self.acquired:
            logger.warning("Sandbox execution queue timeout after %s seconds", self.timeout)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Code execution sandbox queue is currently at capacity. Please try again shortly.",
            )
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        if self.acquired:
            _GLOBAL_SANDBOX_SEMAPHORE.release()
            self.acquired = False

# Thread-safe in-process fallback lock for single-worker synchronization
_ACTIVE_SUBMISSION_SESSIONS: Set[str] = set()
_SUBMISSION_LOCK = threading.Lock()


def _map_language(lang_str: str) -> SandboxLanguage:
    """Safely map arbitrary language strings to SandboxLanguage enum."""
    mapping = {
        "python": SandboxLanguage.PYTHON,
        "python3": SandboxLanguage.PYTHON,
        "py": SandboxLanguage.PYTHON,
        "javascript": SandboxLanguage.JAVASCRIPT,
        "js": SandboxLanguage.JAVASCRIPT,
        "node": SandboxLanguage.JAVASCRIPT,
        "typescript": SandboxLanguage.TYPESCRIPT,
        "ts": SandboxLanguage.TYPESCRIPT,
        "cpp": SandboxLanguage.CPP,
        "c++": SandboxLanguage.CPP,
        "java": SandboxLanguage.JAVA,
    }
    clean = lang_str.strip().lower()
    if clean not in mapping:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported programming language '{lang_str}'. Supported languages: python, javascript, typescript, cpp, java",
        )
    return mapping[clean]


def _validate_session_access(
    db: Session,
    session_id: str,
    current_user: User,
) -> InterviewSession:
    """
    Enforces authentication, candidate ownership, and active session status.
    """
    interview = (
        db.query(InterviewSession)
        .filter(InterviewSession.session_id == session_id)
        .first()
    )
    if not interview:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Interview session '{session_id}' not found.",
        )

    if interview.candidate_id != current_user.id:
        logger.warning(
            "Unauthorized session access attempt: User %s attempted code execution on session %s owned by candidate %s",
            current_user.id,
            session_id,
            interview.candidate_id,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: You are not authorized to run or submit code in this interview session.",
        )

    if interview.status != "active":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot execute code in an inactive interview session (current status: '{interview.status}').",
        )

    return interview


class LockToken(str):
    """
    Subclass of str representing the lock owner token, enhanced with a fencing generation number.
    Ensures 100% backwards-compatibility with string interfaces while providing distributed fencing.
    """
    generation: int

    def __new__(cls, token: str, generation: int = 1):
        instance = super().__new__(cls, token)
        instance.generation = generation
        return instance


def _acquire_session_submission_lock(db: Session, session_id: str) -> LockToken:
    """
    Acquires an atomic database lock using the dedicated SessionSubmissionLock table.
    Guarantees:
      1. Single-winner atomicity across multiple separate database sessions/processes.
      2. Unique owner token assigned to every lock.
      3. Monotonically increasing generation number (fencing token) for stale-worker protection.
      4. Safe atomic conditional takeover of expired/stale locks (> 30s).
    """
    owner_token = uuid.uuid4().hex
    now = datetime.utcnow()
    expires_at = now + timedelta(seconds=LOCK_TIMEOUT_SECONDS)

    # 1. Try atomic INSERT (succeeds if no lock record exists)
    try:
        new_lock = SessionSubmissionLock(
            session_id=session_id,
            owner_token=owner_token,
            generation=1,
            expires_at=expires_at,
            created_at=now,
        )
        db.add(new_lock)
        db.commit()
        return LockToken(owner_token, generation=1)
    except IntegrityError:
        db.rollback()

    # 2. Record exists: Perform single-statement atomic conditional UPDATE on expired locks
    # In SQL: UPDATE ... SET generation = generation + 1 WHERE session_id = :sid AND expires_at <= :now
    # Exactly one competing worker will get rowcount == 1
    updated = (
        db.query(SessionSubmissionLock)
        .filter(
            SessionSubmissionLock.session_id == session_id,
            SessionSubmissionLock.expires_at <= now,
        )
        .update(
            {
                "owner_token": owner_token,
                "expires_at": expires_at,
                "generation": SessionSubmissionLock.generation + 1,
            },
            synchronize_session=False,
        )
    )
    db.commit()

    if updated == 1:
        lock_rec = db.query(SessionSubmissionLock).filter_by(session_id=session_id).first()
        gen = lock_rec.generation if lock_rec else 1
        logger.info("Atomically recovered expired submission lock for session %s (generation=%s)", session_id, gen)
        return LockToken(owner_token, generation=gen)

    # 3. If updated == 0, another worker holds an unexpired lock
    logger.warning("Concurrent submission rejected: session %s actively locked by another worker", session_id)
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="A code submission is currently in progress for this interview session. Please wait for it to complete.",
    )


def _verify_lock_fencing(
    db: Session,
    session_id: str,
    owner_token: str,
    expected_generation: int,
) -> None:
    """
    CRITICAL FENCING TOKEN VALIDATION:
    Verifies that the executing worker still holds the lock and matching generation token.
    If the worker paused/slept beyond lease expiration and another worker took over,
    the generation was incremented and owner_token was replaced.
    In that case, we MUST reject the stale worker's results to prevent corrupting state.
    """
    lock_rec = (
        db.query(SessionSubmissionLock)
        .filter(
            SessionSubmissionLock.session_id == session_id,
            SessionSubmissionLock.owner_token == str(owner_token),
            SessionSubmissionLock.generation == expected_generation,
        )
        .first()
    )
    if not lock_rec:
        logger.warning(
            "Fencing violation rejected for session %s (token=%s, expected_generation=%s). Stale execution discarded.",
            session_id,
            owner_token,
            expected_generation,
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Submission discarded: execution lease expired and lock was reclaimed by another worker (fencing violation).",
        )


def _atomic_persist_submission_with_fencing(
    db: Session,
    session_id: str,
    owner_token: str,
    generation: int,
    submission_record: Dict[str, Any],
    updated_adaptive: Dict[str, Any],
) -> InterviewSession:
    """
    CRITICAL ATOMIC FENCING & PERSISTENCE CONTRACT:
    Guarantees that fencing verification (owner_token + generation + active lease)
    and coding result persistence (interview.adaptive_state) occur as a single atomic
    database transaction.

    Sequence:
      1. Single-statement conditional atomic SQL UPDATE on session_submission_locks:
         UPDATE session_submission_locks
         SET expires_at = :new_exp
         WHERE session_id = :sid
           AND owner_token = :token
           AND generation = :gen
           AND expires_at > :now;
      2. If rowcount == 0:
         Another worker took over (generation was incremented or token replaced),
         or the execution lease expired.
         Rolls back transaction immediately and raises HTTP 409 Conflict.
      3. If rowcount == 1:
         Lock is atomically verified and extended. Within the exact same transaction,
         updates interview_session.adaptive_state and commits.
    """
    now = datetime.utcnow()
    new_exp = now + timedelta(seconds=LOCK_TIMEOUT_SECONDS)

    # 1. Single-statement conditional atomic validation
    verified = (
        db.query(SessionSubmissionLock)
        .filter(
            SessionSubmissionLock.session_id == session_id,
            SessionSubmissionLock.owner_token == str(owner_token),
            SessionSubmissionLock.generation == generation,
            SessionSubmissionLock.expires_at > now,
        )
        .update({"expires_at": new_exp}, synchronize_session=False)
    )

    if verified != 1:
        db.rollback()
        logger.warning(
            "Atomic fencing check FAILED for session %s (token=%s, generation=%s). "
            "Lock was reclaimed by newer generation or lease expired. Submission discarded.",
            session_id,
            owner_token,
            generation,
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Submission discarded: execution lease expired and lock was reclaimed by another worker (atomic fencing violation).",
        )

    # 2. Reload interview session within same transaction and persist state
    interview = db.query(InterviewSession).filter(InterviewSession.session_id == session_id).first()
    if not interview:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Interview session '{session_id}' not found.",
        )

    adaptive_state = dict(interview.adaptive_state or {})
    adaptive_state.update(updated_adaptive)
    adaptive_state["last_submission_at"] = now.isoformat()
    adaptive_state["last_committed_generation"] = generation

    coding_submissions = list(adaptive_state.get("coding_submissions", []))
    coding_submissions.append(submission_record)
    adaptive_state["coding_submissions"] = coding_submissions

    interview.adaptive_state = adaptive_state
    db.commit()
    return interview


def _renew_session_submission_lock(
    db: Session,
    session_id: str,
    owner_token: str,
    extension_seconds: float = 30.0,
    generation: Optional[int] = None,
) -> bool:
    """
    Renews the lease for long-running submissions.
    Guarantees that only the current owner token (and matching generation if provided) can extend the lease.
    """
    new_expires_at = datetime.utcnow() + timedelta(seconds=extension_seconds)
    q = (
        db.query(SessionSubmissionLock)
        .filter(
            SessionSubmissionLock.session_id == session_id,
            SessionSubmissionLock.owner_token == str(owner_token),
        )
    )
    if generation is not None:
        q = q.filter(SessionSubmissionLock.generation == generation)

    updated = q.update(
        {"expires_at": new_expires_at},
        synchronize_session=False,
    )
    db.commit()
    return updated == 1


def _release_session_submission_lock(
    db: Session,
    session_id: str,
    owner_token: Optional[str],
    generation: Optional[int] = None,
) -> None:
    """
    Safely releases the database submission lock ONLY if the releasing worker
    still holds the matching owner_token (and generation). An expired worker cannot release a newer lock.
    """
    if not owner_token:
        return
    try:
        q = db.query(SessionSubmissionLock).filter(
            SessionSubmissionLock.session_id == session_id,
            SessionSubmissionLock.owner_token == str(owner_token),
        )
        if generation is not None:
            q = q.filter(SessionSubmissionLock.generation == generation)
        q.delete(synchronize_session=False)
        db.commit()
    except Exception as exc:
        logger.warning("Error releasing submission lock for session %s: %s", session_id, exc)


def _check_run_rate_limits(db: Session, interview: InterviewSession) -> None:
    """
    Enforces rate limits on test execution (/code/run) to protect sandbox resources.
    2-second cooldown between runs.
    """
    now = datetime.utcnow()
    adaptive_state = interview.adaptive_state or {}
    last_run_str = adaptive_state.get("last_run_at")
    if last_run_str:
        try:
            last_run_time = datetime.fromisoformat(last_run_str)
            elapsed = (now - last_run_time).total_seconds()
            if elapsed < RUN_COOLDOWN_SECONDS:
                cooldown_left = int(RUN_COOLDOWN_SECONDS - elapsed) + 1
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Run rate limit reached: please wait {cooldown_left} second(s) before running test cases again.",
                )
        except (ValueError, TypeError):
            pass

    # Update timestamp
    new_state = dict(adaptive_state)
    new_state["last_run_at"] = now.isoformat()
    interview.adaptive_state = new_state
    db.commit()


def _check_submission_rate_limits(interview: InterviewSession, problem_id: str) -> None:
    """
    Enforces per-session submission quotas and rate limits to prevent
    differential probing of hidden test vectors.
    """
    now = datetime.utcnow()
    adaptive_state = interview.adaptive_state or {}

    # 1. Rate limit cooldown (5 seconds)
    last_sub_str = adaptive_state.get("last_submission_at")
    if last_sub_str:
        try:
            last_sub_time = datetime.fromisoformat(last_sub_str)
            elapsed = (now - last_sub_time).total_seconds()
            if elapsed < SUBMISSION_COOLDOWN_SECONDS:
                cooldown_left = int(SUBMISSION_COOLDOWN_SECONDS - elapsed) + 1
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Submission rate limit reached: please wait {cooldown_left} second(s) before submitting again.",
                )
        except (ValueError, TypeError):
            pass

    # 2. Maximum submissions quota per problem (15 submissions)
    coding_submissions = adaptive_state.get("coding_submissions", [])
    problem_submissions = [
        s for s in coding_submissions
        if isinstance(s, dict) and s.get("problem_id") == problem_id
    ]
    if len(problem_submissions) >= MAX_SUBMISSIONS_PER_PROBLEM:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Session submission quota exceeded: maximum {MAX_SUBMISSIONS_PER_PROBLEM} submissions reached for problem '{problem_id}'.",
        )


def execute_code_run(
    db: Session,
    current_user: User,
    req: CodeRunRequest,
) -> CodeRunResponse:
    """
    Runs candidate code against PUBLIC test cases and optional custom inputs.
    Never executes against hidden test cases. Enforces 2-second rate limits.
    """
    interview = _validate_session_access(db, req.session_id, current_user)
    _check_run_rate_limits(db, interview)
    sandbox_lang = _map_language(req.language)

    problem = get_problem(req.problem_id)
    if not problem:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Problem '{req.problem_id}' not found in assessment catalog.",
        )

    # Compile public test cases only
    test_cases: List[TestCasePayload] = list(problem.public_test_cases)

    # Optional custom test case
    if req.custom_input and req.custom_input.strip():
        test_cases.append(
            TestCasePayload(
                id=len(test_cases) + 1,
                input_text=req.custom_input.strip(),
                expected_output="Custom Case Result",
                is_hidden=False,
            )
        )

    client = get_sandbox_client()
    limits = SandboxExecutionLimits(
        cpu_time_limit_seconds=2.0,
        memory_limit_mb=128,
        max_output_size_bytes=65536,
    )

    with SandboxExecutionSlot():
        batch_res = client.execute_batch(
            language=sandbox_lang,
            code=req.code,
            test_cases=test_cases,
            limits=limits,
        )

    # Handle fail-closed outage with genuine HTTP 503
    if batch_res.overall_status == ExecutionStatus.SERVICE_UNAVAILABLE:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=batch_res.execution_message or "Code execution sandbox service is currently unavailable.",
        )

    public_results = [
        PublicTestCaseResult(
            case_number=tc_res.case_number,
            input_text=tc_res.input_text,
            expected_output=tc_res.expected_output,
            actual_output=tc_res.actual_output or tc_res.stdout,
            passed=tc_res.passed,
            status=tc_res.status.value.replace("_", " ").title(),
            runtime_ms=tc_res.runtime_ms,
            memory_kb=tc_res.memory_kb,
            compile_output=tc_res.compile_output,
            stderr=tc_res.stderr,
            error_message=tc_res.error_message,
        )
        for tc_res in batch_res.results
    ]

    status_str = "Accepted"
    if batch_res.overall_status == ExecutionStatus.COMPILATION_ERROR:
        status_str = "Compilation Error"
    elif batch_res.overall_status == ExecutionStatus.TIME_LIMIT_EXCEEDED:
        status_str = "Time Limit Exceeded"
    elif batch_res.overall_status == ExecutionStatus.MEMORY_LIMIT_EXCEEDED:
        status_str = "Memory Limit Exceeded"
    elif batch_res.overall_status == ExecutionStatus.RUNTIME_ERROR:
        status_str = "Runtime Error"
    elif batch_res.passed_count < len(test_cases):
        status_str = "Wrong Answer"

    return CodeRunResponse(
        status=status_str,
        passed_count=batch_res.passed_count,
        total_count=batch_res.total_count,
        results=public_results,
        runtime_ms=batch_res.runtime_ms,
        memory_kb=batch_res.memory_kb,
        stdout=batch_res.execution_message or "Execution completed.",
        compilation_error=batch_res.compilation_error,
        sandbox_provider=batch_res.sandbox_provider,
    )


def execute_code_submit(
    db: Session,
    current_user: User,
    req: CodeSubmitRequest,
) -> CodeSubmitResponse:
    """
    Submits candidate code for full evaluation against both public and hidden test cases.
    Guarantees:
      - Atomic database lock (SessionSubmissionLock) with owner tokens and lease renewal.
      - Safe release matching owner token only.
      - Coarse hidden-test result (Passed/Failed only; zero counts, inputs, or outputs exposed).
      - Rate limiting and per-session quotas to prevent differential probing.
      - Adaptive state persistence retaining Sprint 1 conversational metadata.
    """
    interview = _validate_session_access(db, req.session_id, current_user)
    sandbox_lang = _map_language(req.language)

    # 1. Probing protection: Enforce rate limits and problem quotas
    _check_submission_rate_limits(interview, req.problem_id)

    # 2. Acquire atomic database lock with unique token and fencing generation
    owner_token = _acquire_session_submission_lock(db, req.session_id)
    generation = getattr(owner_token, "generation", 1)

    # In-memory sync for single worker
    with _SUBMISSION_LOCK:
        _ACTIVE_SUBMISSION_SESSIONS.add(req.session_id)

    try:
        problem = get_problem(req.problem_id)
        if not problem:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Problem '{req.problem_id}' not found in assessment catalog.",
            )

        # Merge public and hidden test cases for backend execution
        all_test_cases = list(problem.public_test_cases) + list(problem.hidden_test_cases)

        client = get_sandbox_client()
        limits = SandboxExecutionLimits(
            cpu_time_limit_seconds=2.0,
            memory_limit_mb=128,
            max_output_size_bytes=65536,
        )

        # Optional lease renewal for long execution
        _renew_session_submission_lock(db, req.session_id, owner_token, generation=generation, extension_seconds=45.0)

        with SandboxExecutionSlot():
            batch_res = client.execute_batch(
                language=sandbox_lang,
                code=req.code,
                test_cases=all_test_cases,
                limits=limits,
            )

        # Handle fail-closed outage with genuine HTTP 503
        if batch_res.overall_status == ExecutionStatus.SERVICE_UNAVAILABLE:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=batch_res.execution_message or "Code execution sandbox service is currently unavailable.",
            )

        # Segregate public vs hidden results
        public_results: List[PublicTestCaseResult] = []
        hidden_passed_count = 0
        hidden_total_count = len(problem.hidden_test_cases)

        for tc_res in batch_res.results:
            if not tc_res.is_hidden:
                public_results.append(
                    PublicTestCaseResult(
                        case_number=tc_res.case_number,
                        input_text=tc_res.input_text,
                        expected_output=tc_res.expected_output,
                        actual_output=tc_res.actual_output or tc_res.stdout,
                        passed=tc_res.passed,
                        status=tc_res.status.value.replace("_", " ").title(),
                        runtime_ms=tc_res.runtime_ms,
                        memory_kb=tc_res.memory_kb,
                        compile_output=tc_res.compile_output,
                        stderr=tc_res.stderr,
                        error_message=tc_res.error_message,
                    )
                )
            else:
                # Hidden test case: ONLY count passes internally for Cyra
                if tc_res.passed:
                    hidden_passed_count += 1

        public_passed_count = sum(1 for r in public_results if r.passed)
        total_passed = public_passed_count + hidden_passed_count
        total_cases = len(all_test_cases)
        all_public_passed = (public_passed_count == len(public_results)) and (batch_res.overall_status not in (ExecutionStatus.COMPILATION_ERROR, ExecutionStatus.RUNTIME_ERROR))
        all_hidden_passed = (hidden_passed_count == hidden_total_count)
        all_passed = (total_passed == total_cases) and (batch_res.overall_status not in (ExecutionStatus.COMPILATION_ERROR, ExecutionStatus.RUNTIME_ERROR))

        overall_status_str = "Accepted"
        if batch_res.overall_status == ExecutionStatus.COMPILATION_ERROR:
            overall_status_str = "Compilation Error"
        elif batch_res.overall_status == ExecutionStatus.TIME_LIMIT_EXCEEDED:
            overall_status_str = "Time Limit Exceeded"
        elif batch_res.overall_status == ExecutionStatus.MEMORY_LIMIT_EXCEEDED:
            overall_status_str = "Memory Limit Exceeded"
        elif batch_res.overall_status == ExecutionStatus.RUNTIME_ERROR:
            overall_status_str = "Runtime Error"
        elif not all_passed:
            overall_status_str = "Wrong Answer"

        # Candidate-facing coarse hidden summary: NO exact counts, NO failure indices
        hidden_summary = HiddenTestSummary(
            all_passed=all_hidden_passed,
            status="Passed" if all_hidden_passed else "Failed",
        )

        # 3. Evaluate adaptive Cyra feedback based strictly on sandbox execution results
        cyra_feedback, updated_adaptive = evaluate_coding_submission_for_cyra(
            problem=problem,
            batch_res=batch_res,
            public_results=public_results,
            all_public_passed=all_public_passed,
            all_hidden_passed=all_hidden_passed,
            code=req.code,
            language=req.language,
            current_adaptive_state=interview.adaptive_state or {},
        )

        submission_record = {
            "submission_id": f"sub-{len(interview.adaptive_state.get('coding_submissions', [])) + 1 if interview.adaptive_state else 1}",
            "problem_id": req.problem_id,
            "question_number": interview.question_number,
            "language": req.language,
            "status": overall_status_str,
            "total_passed": total_passed,
            "total_cases": total_cases,
            "public_passed": public_passed_count,
            "hidden_passed": hidden_passed_count,
            "hidden_total": hidden_total_count,
            "all_passed": all_passed,
            "all_hidden_passed": all_hidden_passed,
            "runtime_ms": batch_res.runtime_ms,
            "memory_kb": batch_res.memory_kb,
            "submitted_at": datetime.utcnow().isoformat(),
            "cyra_action": cyra_feedback.action,
            "target_concept": cyra_feedback.target_concept,
        }

        # 4. CRITICAL ATOMIC FENCING & RESULT PERSISTENCE
        # Validates fencing and persists interview adaptive state in a single atomic transaction
        _atomic_persist_submission_with_fencing(
            db=db,
            session_id=req.session_id,
            owner_token=owner_token,
            generation=generation,
            submission_record=submission_record,
            updated_adaptive=updated_adaptive,
        )

        return CodeSubmitResponse(
            status=overall_status_str,
            passed_public_count=public_passed_count,
            total_public_count=len(public_results),
            public_results=public_results,
            hidden_summary=hidden_summary,
            all_passed=all_passed,
            runtime_ms=batch_res.runtime_ms,
            memory_kb=batch_res.memory_kb,
            stdout=batch_res.execution_message or "Execution completed.",
            compilation_error=batch_res.compilation_error,
            sandbox_provider=batch_res.sandbox_provider,
            cyra_feedback=cyra_feedback,
        )

    finally:
        _release_session_submission_lock(db, req.session_id, owner_token, generation=generation)
        with _SUBMISSION_LOCK:
            _ACTIVE_SUBMISSION_SESSIONS.discard(req.session_id)
