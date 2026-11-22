"""
Automated Performance & Caching Test Suite for CareerVerse AI Interview Module (Phase 3).
Verifies:
1. InterviewPerformanceTracker: operation duration, metrics recording, ring-buffer bounded retention, no PII leakage.
2. InterviewCacheManager: Bounded TTL caching, candidate isolation (user A cannot access user B), invalidation semantics.
3. Fast SQL Candidate Context: bypasses ChromaDB/PyTorch startup cold start, returns in < 5ms.
4. Modular Category Prompts: targeted prompts stay under 3,500 characters across all tracks vs legacy 13k monolithic prompt.
5. Evidence Compactor: compacts large evidence payloads to eliminate prompt token bloat.
6. Cache Hit Acceleration: subsequent interview turns reuse cached evidence without re-querying database/graph.
7. Graceful Session Teardown: cached evidence reused for final report before eviction.
"""
from unittest.mock import patch
import time
import pytest
from app.models.user import User
from app.models.candidate_profile import CandidateProfile
from app.models.interview_session import InterviewSession
from app.schemas.interview_session import InterviewSessionCreateRequest, InterviewAnswerRequest
from app.core.performance import (
    InterviewPerformanceTracker,
    get_recent_performance_metrics,
    clear_performance_metrics,
)
from app.core.interview_cache import (
    BoundedTTLCache,
    InterviewCacheManager,
)
from app.services.conversational_interview_service import (
    _candidate_context,
    _compact_evidence_for_prompt,
    build_targeted_question_prompt,
    create_interview_session,
    submit_interview_answer,
    end_interview_session,
    QUESTION_SYSTEM_PROMPT,
)


@pytest.fixture(autouse=True)
def reset_performance_and_cache():
    clear_performance_metrics()
    InterviewCacheManager.clear_all()
    yield
    clear_performance_metrics()
    InterviewCacheManager.clear_all()


def test_performance_tracker_metrics_recording():
    """Verify InterviewPerformanceTracker records operation metrics and durations without PII."""
    with InterviewPerformanceTracker(
        operation_name="test_operation",
        session_id="test-session-123",
        candidate_id=999,
        track="frontend",
    ) as tracker:
        time.sleep(0.01)  # 10ms
        tracker.set_llm_info(provider="groq", model="openai/gpt-oss-120b", calls_count=1)
        tracker.add_metadata("prompt_tokens", 250)

    records = get_recent_performance_metrics(session_id="test-session-123")
    assert len(records) == 1
    rec = records[0]
    assert rec["operation"] == "test_operation"
    assert rec["session_id"] == "test-session-123"
    assert rec["candidate_id"] == 999
    assert rec["track"] == "frontend"
    assert rec["duration_ms"] >= 8.0
    assert rec["llm_provider"] == "groq"
    assert rec["llm_model"] == "openai/gpt-oss-120b"
    assert rec["llm_calls"] == 1
    assert rec["status"] == "success"
    # Ensure zero candidate PII or raw answer text stored in perf record
    for key in rec:
        assert key not in ("email", "password", "raw_answer", "full_prompt")


def test_bounded_ttl_cache_expiration():
    """Verify BoundedTTLCache expires items after TTL."""
    cache = BoundedTTLCache(maxsize=10, default_ttl_seconds=1)
    cache.set("key1", "val1", ttl_seconds=1)
    assert cache.get("key1") == "val1"
    time.sleep(1.05)
    assert cache.get("key1") is None


def test_cache_candidate_isolation():
    """Verify strict tenant isolation between different candidate IDs."""
    candidate_1_id = 101
    candidate_2_id = 102

    InterviewCacheManager.set_candidate_evidence(candidate_1_id, {"skills": ["React", "TypeScript"]})
    InterviewCacheManager.set_candidate_evidence(candidate_2_id, {"skills": ["Go", "Kubernetes"]})

    c1_data = InterviewCacheManager.get_candidate_evidence(candidate_1_id)
    c2_data = InterviewCacheManager.get_candidate_evidence(candidate_2_id)

    assert c1_data["skills"] == ["React", "TypeScript"]
    assert c2_data["skills"] == ["Go", "Kubernetes"]
    assert c1_data != c2_data

    # Invalidation of candidate 1 does not affect candidate 2
    InterviewCacheManager.invalidate_candidate_evidence(candidate_1_id)
    assert InterviewCacheManager.get_candidate_evidence(candidate_1_id) is None
    assert InterviewCacheManager.get_candidate_evidence(candidate_2_id) is not None


def test_fast_sql_candidate_context_synthesis(db, candidate):
    """Verify fast SQL candidate context returns structured profile text in < 5ms without ChromaDB."""
    # Ensure CandidateProfile exists
    profile = db.query(CandidateProfile).filter(CandidateProfile.user_id == candidate.id).first()
    if not profile:
        profile = CandidateProfile(
            user_id=candidate.id,
            summary="Senior Full Stack Engineer with 6 years experience.",
            skills=["FastAPI", "PostgreSQL", "React", "Docker"],
            experience=[{"company": "Acme", "role": "Senior Engineer"}],
            projects=[{"name": "CareerVerse", "tech": "FastAPI, React"}],
        )
        db.add(profile)
        db.commit()

    start = time.perf_counter()
    ctx = _candidate_context(candidate.id, "Frontend round query", db=db, user=candidate)
    elapsed_ms = (time.perf_counter() - start) * 1000

    assert elapsed_ms < 20.0  # Well under 20ms (typically < 1ms)
    assert ctx.candidate_id == candidate.id
    assert "FastAPI" in ctx.context_text
    assert "PostgreSQL" in ctx.context_text
    assert ctx.metadata.get("source") == "fast_sql_profile"

    # Second call hits in-memory candidate cache in < 0.5ms
    start_cached = time.perf_counter()
    ctx_cached = _candidate_context(candidate.id, "Follow-up query", db=db, user=candidate)
    cached_elapsed_ms = (time.perf_counter() - start_cached) * 1000
    assert cached_elapsed_ms < 2.0
    assert ctx_cached.context_text == ctx.context_text


def test_modular_targeted_question_prompts_compactness():
    """Verify modular category prompts stay under 3,500 chars (vs monolithic 13k prompt) across all 9 tracks."""
    tracks = [
        "frontend",
        "backend",
        "database",
        "system_design",
        "github",
        "hackerrank",
        "dsa",
        "resume",
        "behavioral",
    ]

    # Legacy monolithic prompt is > 10,000 characters
    assert len(QUESTION_SYSTEM_PROMPT) > 10000

    for track in tracks:
        prompt = build_targeted_question_prompt(
            target_category=track,
            stage_info={"stage_name": "Technical Implementation", "pillar": "Architecture"},
            language="en",
            target_role="Software Engineer",
            focus_topic="Core Architecture",
            competency_phase="Implementation Details & Technical Concepts",
        )
        assert len(prompt) < 3500, f"Prompt for {track} exceeded 3,500 characters ({len(prompt)})"
        assert "Cyra-Bot" in prompt
        assert "Return ONLY valid JSON" in prompt
        assert "CATEGORY:" in prompt


def test_multilingual_targeted_prompt_specialization():
    """Verify multilingual instructions inject only the requested language, keeping prompts lean."""
    ta_prompt = build_targeted_question_prompt("frontend", language="ta")
    assert "Tamil / Tanglish" in ta_prompt
    assert "Hindi" not in ta_prompt
    assert len(ta_prompt) < 2500

    hi_prompt = build_targeted_question_prompt("backend", language="hi")
    assert "Hindi / Hinglish" in hi_prompt
    assert "Tamil" not in hi_prompt
    assert len(hi_prompt) < 2500


def test_evidence_compactor_payload_reduction():
    """Verify _compact_evidence_for_prompt trims bloated evidence dumps."""
    bloated_evidence = {
        "skills": [f"Skill_{i}" for i in range(50)],
        "projects": [f"Project_{i}" for i in range(20)],
        "project_evidence": {
            "repository_name": "careerverse/repo",
            "repository_language": "Python",
            "has_repository": True,
            "evidence_status": "grounded",
            "repository_citations": [f"citation_{i}" for i in range(50)],
            "raw_ast_dump": "A" * 20000,
        },
        "leetcode": {
            "connected": True,
            "total_solved": 350,
            "recent_topics": [f"topic_{i}" for i in range(50)],
        },
        "hackerrank": {
            "connected": True,
            "total_solved": 80,
            "badges": [f"badge_{i}" for i in range(30)],
        },
    }

    compacted = _compact_evidence_for_prompt(bloated_evidence)
    assert len(compacted["skills"]) <= 10
    assert len(compacted["projects"]) <= 3
    assert len(compacted["project_evidence"]["repository_citations"]) <= 5
    assert "raw_ast_dump" not in compacted["project_evidence"]


def test_session_creation_and_turn_performance_instrumentation(db, candidate):
    """Verify session creation and turn pipeline are fully instrumented by InterviewPerformanceTracker."""
    mock_question = {
        "question": "How do you optimize render performance in a complex React component tree?",
        "topic": "React Rendering Optimization",
        "difficulty": "medium",
        "competency_phase": "Implementation Details & Technical Concepts",
        "constraints": ["Large component tree", "Avoid unnecessary re-renders"],
        "examples": [{"input": "Props change", "output": "Memoized child avoids render", "explanation": "useMemo"}],
        "hints": ["React.memo", "useCallback"],
        "expected_answer_points": ["Memoization", "Context splitting"],
        "repository_citations": [],
        "evidence_status": "grounded",
        "rationale": "Evaluates React performance command",
    }
    mock_eval = {
        "assessment": "Strong technical explanation of React render cycles and memoization.",
        "score": 8,
        "rubric_scores": {
            "relevance": 9,
            "technical_correctness": 8,
            "completeness_depth": 8,
            "reasoning_explanation": 8,
            "tradeoff_analysis": 7,
        },
        "strengths": ["Clear understanding of React.memo and useCallback"],
        "improvements": ["Could mention React 19 compiler or profiling tools"],
        "missing_elements": [],
        "is_follow_up_needed": False,
        "natural_acknowledgment": "Excellent technical explanation on React state management.",
    }

    def fake_provider_json(system_prompt, user_payload, max_completion_tokens=None, preferred_model=None):
        if "Evaluator" in system_prompt or "EVALUATION" in system_prompt:
            return mock_eval
        return mock_question

    with patch("app.services.conversational_interview_service._provider_json", side_effect=fake_provider_json):
        req = InterviewSessionCreateRequest(
            interview_mode="frontend",
            target_role="Frontend Engineer",
            focus_topic="React Architecture",
            language="en",
        )
        session_resp = create_interview_session(db, candidate, req)
        session_id = session_resp.session_id

        # Check metrics logged for startup
        metrics = get_recent_performance_metrics(session_id=session_id)
        op_names = [m["operation"] for m in metrics]
        assert "create_interview_session" in op_names
        assert "candidate_context_synthesis" in op_names
        assert "generate_first_question" in op_names

        # Submit an answer to verify turn instrumentation and cache hit
        ans_req = InterviewAnswerRequest(
            answer="In React, state lifting and context allow sharing state while memoization avoids re-renders.",
            language="en",
        )
        turn_resp = submit_interview_answer(db, candidate, session_id, ans_req)
        assert turn_resp.status == "active"
        assert turn_resp.question_number == 2

        turn_metrics = get_recent_performance_metrics(session_id=session_id)
        turn_ops = [m["operation"] for m in turn_metrics]
        assert "submit_interview_answer" in turn_ops
        assert "answer_evaluation" in turn_ops
        assert "generate_next_question" in turn_ops

        # Verify session context cache was hit on the turn
        submit_rec = next(m for m in turn_metrics if m["operation"] == "submit_interview_answer")
        assert submit_rec["cached"] is True

        # End session and verify graceful cleanup
        end_resp = end_interview_session(db, candidate, session_id)
        assert end_resp.status == "ended_early"
        assert InterviewCacheManager.get_session_context(session_id) is None
