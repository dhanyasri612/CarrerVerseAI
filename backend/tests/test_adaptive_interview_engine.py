import json
import uuid
from datetime import datetime
from types import SimpleNamespace

import pytest
from app.database.database import ensure_interview_session_columns
from app.database.session import SessionLocal
from app.models.interview_session import InterviewSession
from app.models.user import User
from app.schemas.interview_session import (
    InterviewAnswerEvaluation,
    InterviewAnswerRequest,
    InterviewQuestionPayload,
    InterviewSessionResponse,
)
from app.services import conversational_interview_service as service


class AdaptiveFakeAIProvider:
    """Mock AI provider producing deterministic evaluations and adaptive questions."""

    def __init__(self):
        self.call_count = 0
        self.mode = "partial"  # "partial" | "mastery" | "struggling"

    def generate_text(self, *, system_prompt, user_message, temperature=0.2, max_completion_tokens=None, **kwargs):
        self.call_count += 1

        # Final report generation
        if "overall_interview_summary" in system_prompt:
            return SimpleNamespace(
                content=json.dumps({
                    "questions_asked": [{"question": "Describe connection pooling."}],
                    "candidate_answers": ["Pools manage connections."],
                    "strengths": ["Understands basic concept"],
                    "improvement_areas": ["Needs deeper pool sizing and starvation handling"],
                    "skill_areas_demonstrated": ["Database architecture"],
                    "unanswered_or_weak_areas": [],
                    "overall_interview_summary": "Candidate demonstrated solid grasp of connection pools.",
                    "recommended_preparation_areas": ["Advanced connection pooling"],
                }),
                model="fake-adaptive-ai",
            )

        # Answer evaluation
        if "latest_answer" in user_message:
            if self.mode == "mastery":
                return SimpleNamespace(
                    content=json.dumps({
                        "score": 9,
                        "rubric": {
                            "technical_correctness": 9,
                            "completeness_depth": 9,
                            "tradeoff_analysis": 8,
                            "reasoning_explanation": 9,
                        },
                        "assessment": "Thorough, production-grade explanation addressing connection starvation and thread contention.",
                        "strengths": ["Precise connection sizing formula", "Circuit-breaker discussion"],
                        "missing_elements": [],
                        "identified_knowledge_gaps": [],
                        "is_follow_up_needed": False,
                        "difficulty_adjustment": "escalate",
                        "candidate_proficiency_tier": "senior",
                        "natural_acknowledgment": "Outstanding technical explanation on connection pools.",
                    }),
                    model="fake-adaptive-ai",
                )
            elif self.mode == "partial":
                return SimpleNamespace(
                    content=json.dumps({
                        "score": 5,
                        "rubric": {
                            "technical_correctness": 6,
                            "completeness_depth": 4,
                            "tradeoff_analysis": 4,
                            "reasoning_explanation": 5,
                        },
                        "assessment": "Mentioned pool size but omitted timeout behavior and starvation.",
                        "strengths": ["Basic pool sizing mentioned"],
                        "missing_elements": ["connection timeout and starvation mitigation"],
                        "identified_knowledge_gaps": ["connection timeout and starvation mitigation"],
                        "is_follow_up_needed": True,
                        "difficulty_adjustment": "maintain",
                        "candidate_proficiency_tier": "mid",
                        "natural_acknowledgment": "Good starting point on database pools.",
                    }),
                    model="fake-adaptive-ai",
                )
            else:  # struggling
                return SimpleNamespace(
                    content=json.dumps({
                        "score": 3,
                        "rubric": {
                            "technical_correctness": 3,
                            "completeness_depth": 3,
                            "tradeoff_analysis": 2,
                            "reasoning_explanation": 3,
                        },
                        "assessment": "Candidate struggled to explain timeout handling.",
                        "strengths": [],
                        "missing_elements": ["connection starvation handling", "circuit breaking"],
                        "identified_knowledge_gaps": ["connection starvation handling"],
                        "is_follow_up_needed": True,
                        "difficulty_adjustment": "scaffold",
                        "candidate_proficiency_tier": "junior",
                        "educational_guidance": "In production architectures, connection starvation is mitigated by implementing maximum wait queues and connection lease timeouts.",
                        "natural_acknowledgment": "Let's review the architectural principles of connection starvation.",
                    }),
                    model="fake-adaptive-ai",
                )

        # Question generation
        return SimpleNamespace(
            content=json.dumps({
                "question": "How do you configure pool timeouts and handle connection starvation under high concurrency?",
                "question_type": "technical",
                "difficulty": "medium",
                "topic": "Database Architecture & Connection Pools",
                "rationale": "Socratic probe into connection pool starvation and timeout handling.",
                "constraints_and_invariants": ["Zero thread deadlocks", "Configurable wait timeout"],
                "normalized_concept": "database:connection_pooling_starvation",
                "probing_concept": "connection starvation mitigation",
                "follow_up_depth": 1,
                "difficulty_tier": "mid",
                "follow_up_motivation": "Probing depth on connection starvation mitigation",
            }),
            model="fake-adaptive-ai",
        )


@pytest.fixture
def test_db_user():
    ensure_interview_session_columns()
    db = SessionLocal()
    user = db.query(User).first()
    if not user:
        from app.models.role import Role
        r = db.query(Role).first()
        if not r:
            r = Role(id=1, name="student")
            db.add(r)
            db.commit()
        user = User(
            name="Adaptive Candidate",
            email=f"adaptive_{uuid.uuid4().hex[:6]}@example.com",
            hashed_password="fakehashpassword123",
            role_id=r.id,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    yield db, user
    db.close()


def test_schema_adaptive_attributes():
    """Verify that Question, Evaluation, and Response schemas have Socratic adaptive fields."""
    q = InterviewQuestionPayload(
        question="How does connection pooling work?",
        follow_up_depth=1,
        probing_concept="connection timeout",
        difficulty_tier="senior",
        follow_up_motivation="Probing depth on connection timeout",
    )
    assert q.follow_up_depth == 1
    assert q.probing_concept == "connection timeout"
    assert q.difficulty_tier == "senior"
    assert q.follow_up_motivation == "Probing depth on connection timeout"

    ev = InterviewAnswerEvaluation(
        assessment="Good overview.",
        score=7,
        identified_knowledge_gaps=["deadlock prevention"],
        difficulty_adjustment="escalate",
        candidate_proficiency_tier="senior",
        educational_guidance="Use two-phase locking or ordered acquisitions.",
    )
    assert ev.identified_knowledge_gaps == ["deadlock prevention"]
    assert ev.difficulty_adjustment == "escalate"
    assert ev.candidate_proficiency_tier == "senior"
    assert "two-phase" in ev.educational_guidance


def test_adaptive_state_persistence_in_database(test_db_user):
    """Verify that adaptive_state JSON persists across database commits and refreshes."""
    db, user = test_db_user
    sess_id = str(uuid.uuid4())
    adaptive_data = {
        "follow_up_depth": 2,
        "probing_concept": "concurrency control",
        "proficiency_tier": "senior",
        "consecutive_strong": 2,
        "consecutive_struggling": 0,
        "covered_concepts": ["REST APIs", "SQL Joins"],
        "unresolved_gaps": ["deadlock isolation"],
    }

    session = InterviewSession(
        session_id=sess_id,
        candidate_id=user.id,
        target_role="Backend Engineer",
        interview_mode="backend",
        language="en",
        question_number=1,
        transcript=[],
        status="active",
        adaptive_state=adaptive_data,
    )
    db.add(session)
    db.commit()
    db.refresh(session)

    # Re-query fresh from database
    loaded = db.query(InterviewSession).filter(InterviewSession.session_id == sess_id).first()
    assert loaded is not None
    assert loaded.adaptive_state["follow_up_depth"] == 2
    assert loaded.adaptive_state["probing_concept"] == "concurrency control"
    assert loaded.adaptive_state["proficiency_tier"] == "senior"
    assert "SQL Joins" in loaded.adaptive_state["covered_concepts"]
    assert "deadlock isolation" in loaded.adaptive_state["unresolved_gaps"]

    # Verify session response mapping
    resp = service._to_response(loaded)
    assert resp.follow_up_depth == 2
    assert resp.probing_concept == "concurrency control"
    assert resp.difficulty_tier == "senior"
    assert resp.covered_concepts == ["REST APIs", "SQL Joins"]
    assert resp.unresolved_gaps == ["deadlock isolation"]


def test_socratic_follow_up_depth_and_progression_limits(test_db_user, monkeypatch):
    """
    Test Socratic Multi-Turn Controller:
    - Incomplete answer triggers Follow-up 1/2 targeting unresolved gap (core question index unchanged).
    - Second incomplete answer triggers Follow-up 2/2 (core question index unchanged).
    - Third answer reaches depth limit (2) -> advances to core question 2 and attaches educational guidance!
    """
    db, user = test_db_user
    fake_provider = AdaptiveFakeAIProvider()
    fake_provider.mode = "partial"
    monkeypatch.setattr(service, "get_model_provider", lambda: fake_provider)

    initial_q = InterviewQuestionPayload(
        question="How do you architect a database connection pool?",
        core_question_index=1,
        total_core_questions=5,
        is_follow_up=False,
        follow_up_depth=0,
        difficulty_tier="mid",
    )
    session = InterviewSession(
        session_id=str(uuid.uuid4()),
        candidate_id=user.id,
        target_role="Backend Engineer",
        interview_mode="backend",
        language="en",
        question_number=1,
        transcript=[],
        status="active",
        current_question=initial_q.model_dump(mode="json"),
        adaptive_state={
            "follow_up_depth": 0,
            "probing_concept": None,
            "proficiency_tier": "mid",
            "consecutive_strong": 0,
            "consecutive_struggling": 0,
            "covered_concepts": [],
            "unresolved_gaps": [],
        },
    )
    db.add(session)
    db.commit()

    # Turn 1: Submit partial answer
    req1 = InterviewAnswerRequest(answer="We maintain a pool of 10 connections to avoid opening new sockets each request.")
    resp1 = service.submit_interview_answer(db, user, session.session_id, req1)

    assert resp1.current_question.is_follow_up is True
    assert resp1.current_question.follow_up_depth == 1
    assert resp1.current_question.core_question_index == 1  # Core question index did NOT advance
    assert resp1.probing_concept is not None
    assert "connection timeout and starvation mitigation" in resp1.unresolved_gaps

    # Turn 2: Submit second partial answer to follow-up 1
    req2 = InterviewAnswerRequest(answer="We set a timeout of 5 seconds when requesting a connection from the pool.")
    resp2 = service.submit_interview_answer(db, user, session.session_id, req2)

    assert resp2.current_question.is_follow_up is True
    assert resp2.current_question.follow_up_depth == 2
    assert resp2.current_question.core_question_index == 1  # Still on core question 1

    # Turn 3: Submit answer to follow-up 2 -> Max follow-up depth reached!
    fake_provider.mode = "struggling"
    req3 = InterviewAnswerRequest(answer="If threads starve we just restart the application pods.")
    resp3 = service.submit_interview_answer(db, user, session.session_id, req3)

    # Core question index advanced to 2; follow-up depth reset to 0
    assert resp3.current_question.core_question_index == 2
    assert resp3.current_question.is_follow_up is False
    assert resp3.current_question.follow_up_depth == 0

    # Prior turn in transcript contains educational guidance
    last_turn = resp3.transcript[-1]
    assert last_turn.evaluation.educational_guidance is not None
    assert "production" in last_turn.evaluation.educational_guidance.lower()


def test_socratic_early_exit_on_concept_resolution(test_db_user, monkeypatch):
    """
    Test that if candidate resolves the probed concept with high competence on Follow-up 1,
    the system immediately advances to the next core question rather than enforcing Follow-up 2.
    """
    db, user = test_db_user
    fake_provider = AdaptiveFakeAIProvider()
    fake_provider.mode = "partial"
    monkeypatch.setattr(service, "get_model_provider", lambda: fake_provider)

    initial_q = InterviewQuestionPayload(
        question="Explain how database connection pools manage load.",
        core_question_index=1,
        total_core_questions=5,
        is_follow_up=False,
        follow_up_depth=0,
    )
    session = InterviewSession(
        session_id=str(uuid.uuid4()),
        candidate_id=user.id,
        target_role="Backend Engineer",
        interview_mode="backend",
        language="en",
        question_number=1,
        transcript=[],
        status="active",
        current_question=initial_q.model_dump(mode="json"),
        adaptive_state={
            "follow_up_depth": 0,
            "probing_concept": None,
            "proficiency_tier": "mid",
            "consecutive_strong": 0,
            "consecutive_struggling": 0,
            "covered_concepts": [],
            "unresolved_gaps": [],
        },
    )
    db.add(session)
    db.commit()

    # Turn 1: Partial answer -> triggers follow-up 1
    req1 = InterviewAnswerRequest(answer="We allocate connections in advance.")
    resp1 = service.submit_interview_answer(db, user, session.session_id, req1)
    assert resp1.current_question.is_follow_up is True
    assert resp1.current_question.follow_up_depth == 1

    # Turn 2: Candidate provides master-level comprehensive answer
    fake_provider.mode = "mastery"
    req2 = InterviewAnswerRequest(
        answer=(
            "To mitigate connection starvation, we configure maximum pool size based on PostgreSQL spindle/core count, "
            "set checkout timeouts to 250ms with fast-fail circuit breakers, and monitor thread queue depth using Prometheus metrics."
        )
    )
    resp2 = service.submit_interview_answer(db, user, session.session_id, req2)

    # Resolved early! Advanced to Core Question 2 immediately
    assert resp2.current_question.core_question_index == 2
    assert resp2.current_question.is_follow_up is False
    assert resp2.current_question.follow_up_depth == 0
    assert "connection timeout and starvation mitigation" in resp2.covered_concepts


def test_comprehensive_stage_retention_during_follow_up(test_db_user, monkeypatch):
    """
    Verify that in Comprehensive Full-Stack Onsite mode, follow-up questions
    retain the active core question's stage_id and stage_name and do NOT prematurely increment stages.
    """
    db, user = test_db_user
    fake_provider = AdaptiveFakeAIProvider()
    fake_provider.mode = "partial"
    monkeypatch.setattr(service, "get_model_provider", lambda: fake_provider)

    initial_q = InterviewQuestionPayload(
        question="Review your resume project: describe the PostgreSQL indexing strategy you deployed.",
        core_question_index=1,
        total_core_questions=7,
        is_follow_up=False,
        follow_up_depth=0,
        stage_id=1,
        stage_name="Resume Deep Dive",
        total_stages=7,
    )
    session = InterviewSession(
        session_id=str(uuid.uuid4()),
        candidate_id=user.id,
        target_role="Full-Stack Engineer",
        interview_mode="comprehensive",
        language="en",
        question_number=1,
        transcript=[],
        status="active",
        current_question=initial_q.model_dump(mode="json"),
        adaptive_state={
            "follow_up_depth": 0,
            "probing_concept": None,
            "proficiency_tier": "mid",
            "consecutive_strong": 0,
            "consecutive_struggling": 0,
            "covered_concepts": [],
            "unresolved_gaps": [],
        },
    )
    db.add(session)
    db.commit()

    req = InterviewAnswerRequest(answer="I created B-tree indexes on foreign keys.")
    resp = service.submit_interview_answer(db, user, session.session_id, req)

    # Follow-up generated
    assert resp.current_question.is_follow_up is True
    # Crucial assertion: Stage must STILL be Stage 1, NOT Stage 2!
    assert resp.current_question.stage_id == 1
    assert resp.current_stage_id == 1
    assert resp.current_question.stage_name == "Resume Deep Dive"
