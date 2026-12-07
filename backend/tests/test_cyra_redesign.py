import pytest
import uuid
from app.database.database import Base
from app.database.session import SessionLocal, engine
from app.models.user import User
from app.models.interview_session import InterviewSession
from app.models.proctoring_event import ProctoringEvent
from app.services.conversational_interview_service import (
    validate_question_for_category,
    _fallback_evaluation,
    _evaluation_payload,
    _final_report_payload,
    complete_interview_session,
    normalize_question_concept,
)
from app.schemas.interview_session import (
    InterviewSessionCreateRequest,
    InterviewQuestionPayload,
)
from app.services.proctoring_service import record_proctoring_event
from app.schemas.proctoring import ProctoringEventCreateRequest


@pytest.fixture
def db():
    Base.metadata.create_all(bind=engine)
    session = SessionLocal()
    try:
        yield session
    finally:
        session.rollback()
        session.close()


@pytest.fixture
def candidate(db):
    user = db.query(User).first()
    if not user:
        user = User(
            email=f"candidate_{uuid.uuid4().hex[:8]}@example.com",
            name="Candidate One",
            hashed_password="hash",
            role_id=1,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    return user


def test_category_validation_rejects_cross_contamination():
    # Frontend interview must reject database indexing questions
    sql_question = "How do you optimize B-Tree index lookups and prevent table scans in PostgreSQL?"
    is_valid, reason = validate_question_for_category(sql_question, "frontend")
    assert not is_valid
    assert "violates frontend category" in reason.lower()

    # Frontend interview must accept React hooks and virtualization questions
    fe_question = "How would you implement virtualized list rendering in React to prevent DOM bloat?"
    is_valid, reason = validate_question_for_category(fe_question, "frontend")
    assert is_valid

    # Backend interview must reject pure CSS layout questions
    css_question = "How do CSS flexbox and grid differ when centering elements in a responsive layout?"
    is_valid, reason = validate_question_for_category(css_question, "backend")
    assert not is_valid

    # Backend interview must accept connection pooling and Redis caching
    be_question = "How do you size a database connection pool and invalidate cache in Redis with FastAPI?"
    is_valid, reason = validate_question_for_category(be_question, "backend")
    assert is_valid


def test_concept_normalization():
    assert normalize_question_concept("How does React useEffect and custom hooks work?") == "frontend:custom_hooks"
    assert normalize_question_concept("Explain B-Tree indexing and query optimization") == "db:indexing_optimization"
    assert normalize_question_concept("How does dynamic programming memoization work?") == "dsa:dynamic_programming"
    assert normalize_question_concept("How do you design a high-throughput rate limiter?") == "sys:rate_limiter"


def test_chromadb_neo4j_misconception_evaluation():
    # Candidate inverts ChromaDB and Neo4j responsibilities
    inverted_answer = (
        "In CareerVerse AI, ChromaDB is used to store relationships between candidate nodes and skill nodes, "
        "while Neo4j is used to perform vector similarity embeddings search."
    )
    question = InterviewQuestionPayload(
        question="How did you use ChromaDB and Neo4j together in CareerVerse AI?",
        topic="ChromaDB and Neo4j Architecture",
    )

    eval_result = _fallback_evaluation(inverted_answer, question, "github")

    # Must NOT silently assign 7
    assert eval_result.score == 3
    assert eval_result.evaluation_status == "evaluated"
    assert len(eval_result.incorrect_statements) > 0
    # Must explicitly mention the misconception
    assert any("ChromaDB" in str(stmt) or "Neo4j" in str(stmt) for stmt in eval_result.incorrect_statements)
    # Must provide correct explanation and better model answer
    assert eval_result.correct_explanation is not None
    assert "vector" in eval_result.correct_explanation.lower()
    assert "graph" in eval_result.correct_explanation.lower()
    assert eval_result.better_example_answer is not None
    assert eval_result.natural_acknowledgment is not None


def test_failed_evaluation_does_not_default_to_seven():
    # An empty or garbage evaluation response should NOT silently return score 7
    payload = _evaluation_payload({})
    assert payload.evaluation_status == "failed"
    assert payload.score is None
    assert payload.score != 7
    assert "Evaluation service could not produce" in payload.score_rationale


def test_duration_to_question_count_mapping():
    req_15 = InterviewSessionCreateRequest(duration_minutes=15)
    assert req_15.total_core_questions == 6

    req_30 = InterviewSessionCreateRequest(duration_minutes=30)
    assert req_30.total_core_questions == 10

    req_45 = InterviewSessionCreateRequest(duration_minutes=45)
    assert req_45.total_core_questions == 16

    req_60 = InterviewSessionCreateRequest(duration_minutes=60)
    assert req_60.total_core_questions == 22


def test_proctoring_event_types_and_escalation(db, candidate):
    # Create session
    session = InterviewSession(
        session_id=f"test-proctor-{uuid.uuid4().hex[:8]}",
        candidate_id=candidate.id,
        interview_mode="frontend",
        status="active",
    )
    db.add(session)
    db.commit()

    # Event 1: First warning -> escalation_level: notice
    res1 = record_proctoring_event(
        db,
        candidate,
        session.session_id,
        ProctoringEventCreateRequest(
            event_type="visibility_hidden",
            metadata={"reason": "tab_hidden"}
        )
    )
    assert res1.action_taken == "warning_issued"
    assert res1.escalation_level == "notice"
    assert res1.warning_count == 1

    # Event 2: Face not detected -> escalation_level: repeated_warning
    res2 = record_proctoring_event(
        db,
        candidate,
        session.session_id,
        ProctoringEventCreateRequest(
            event_type="face_not_detected",
            metadata={"reason": "no_face_in_frame"}
        )
    )
    assert res2.escalation_level == "repeated_warning"
    assert res2.warning_count == 2

    # Event 3: Window blur
    res3 = record_proctoring_event(
        db,
        candidate,
        session.session_id,
        ProctoringEventCreateRequest(
            event_type="window_blur",
            metadata={"note": "focus lost"}
        )
    )
    assert res3.escalation_level == "repeated_warning"
    assert res3.warning_count == 3

    # Event 4: 4th warning -> escalation_level: session_flagged
    res4 = record_proctoring_event(
        db,
        candidate,
        session.session_id,
        ProctoringEventCreateRequest(
            event_type="fullscreen_exit",
            metadata={"reason": "fullscreen_exited"}
        )
    )
    assert res4.escalation_level == "session_flagged"
    assert res4.warning_count == 4


def test_final_report_zero_answers_is_not_evaluated(db, candidate):
    """
    State A Mandate:
    When an interview session is ended with 0 answers submitted, the final report
    MUST be explicitly 'not_evaluated' with overall_score: None, answers_submitted_count: 0,
    and ZERO fabricated strengths or fake scores.
    """
    session = InterviewSession(
        session_id=f"test-zero-ans-{uuid.uuid4().hex[:8]}",
        candidate_id=candidate.id,
        interview_mode="dsa",
        status="active",
        transcript=[
            {
                "question": {"question": "Implement an LRU Cache with O(1) get and put.", "topic": "LRU Cache"},
                "answer": None,
                "evaluation": None,
            }
        ],
        current_question={"question": "Implement an LRU Cache with O(1) get and put."},
    )
    db.add(session)
    db.commit()

    report = _final_report_payload({}, session)

    assert report["evaluation_status"] == "not_evaluated"
    assert report["is_evaluated"] is False
    assert report["is_partial"] is False
    assert report["overall_score"] is None
    assert report["average_question_score"] is None
    assert report["relevance_score"] is None
    assert report["answers_submitted_count"] == 0
    assert report["questions_asked_count"] >= 1
    assert len(report["strengths"]) == 0
    assert "No candidate answers were recorded" in report["overall_interview_summary"]


def test_final_report_partial_evaluates_only_submitted_answers(db, candidate):
    """
    State B Mandate:
    When an interview session has partial answers submitted, the final report
    is labeled 'partial', is_partial: True, and only evaluates the submitted turns.
    """
    session = InterviewSession(
        session_id=f"test-partial-{uuid.uuid4().hex[:8]}",
        candidate_id=candidate.id,
        interview_mode="backend",
        status="active",
        transcript=[
            {
                "question": {"question": "How do you handle idempotency with Stripe webhooks?", "topic": "Webhooks"},
                "answer": "We store the webhook idempotency key in Redis with a 24-hour TTL and run DB mutations in an atomic transaction.",
                "evaluation": {
                    "score": 8.5,
                    "evaluation_status": "evaluated",
                    "strengths": ["Clear use of Redis idempotency keys and atomic DB transactions."],
                    "improvements": ["Could mention DLQ for webhook delivery failures."],
                    "assessment": "Solid architecture.",
                },
            },
            {
                "question": {"question": "How do you configure connection pooling in SQLAlchemy?", "topic": "SQLAlchemy"},
                "answer": "",
                "evaluation": None,
            },
        ],
    )
    db.add(session)
    db.commit()

    report = _final_report_payload({}, session)

    assert report["evaluation_status"] == "partial"
    assert report["is_partial"] is True
    assert report["is_evaluated"] is True
    assert report["answers_submitted_count"] == 1
    assert report["questions_asked_count"] == 2
    assert report["overall_score"] == 8.5
    assert len(report["strengths"]) == 1
    assert "Redis idempotency keys" in report["strengths"][0]


def test_empty_or_whitespace_answer_handling():
    """
    An empty or whitespace answer submitted to evaluation must never be awarded
    positive fabricated scores or default passing grades.
    """
    question = InterviewQuestionPayload(
        question="Explain how virtual DOM reconciliation works in React.",
        topic="React Reconciliation",
    )

    eval_empty = _fallback_evaluation("", question, "frontend")
    assert eval_empty.score <= 1
    assert eval_empty.evaluation_status == "failed"
    assert any("no candidate answer" in s.statement.lower() for s in eval_empty.incorrect_statements)

    eval_spaces = _fallback_evaluation("    ", question, "frontend")
    assert eval_spaces.score <= 1
    assert eval_spaces.evaluation_status == "failed"


def test_cyra_chat_persistence_isolation_and_separation(db, candidate):
    """
    Cyra chat persists session-linked conversation history inside adaptive_state['cyra_chat_history']
    with ownership checks, WITHOUT modifying official transcript, question_number, status, or final_report.
    """
    from unittest.mock import patch, MagicMock
    from fastapi.testclient import TestClient
    from app.main import app
    from app.core.dependencies import get_current_user
    from app.models.user import User

    sess_id = f"test-chat-sep-{uuid.uuid4().hex[:8]}"
    session = InterviewSession(
        session_id=sess_id,
        candidate_id=candidate.id,
        interview_mode="dsa",
        language="ta",
        status="active",
        question_number=2,
        transcript=[{"question": "Initial Q", "answer": "My draft", "evaluation": None}],
        adaptive_state={"proficiency_tier": "mid"},
    )
    db.add(session)
    db.commit()

    other_user = db.query(User).filter(User.id != candidate.id).first()
    if not other_user:
        other_user = User(email=f"other_chat_{uuid.uuid4().hex[:6]}@example.com", name="Other", hashed_password="x", role_id=1)
        db.add(other_user)
        db.commit()
        db.refresh(other_user)

    mock_provider = MagicMock()
    mock_provider.generate_text.return_value = MagicMock(content="Hint 1: Think about monotonic stacks.")

    client = TestClient(app)
    app.dependency_overrides[get_current_user] = lambda: candidate
    try:
        with patch("app.ai.providers.factory.get_model_provider", return_value=mock_provider):
            res = client.post(
                "/ai/career/interview/cyra-chat",
                json={
                    "message": "Give me a hint",
                    "action_type": "hint",
                    "interview_mode": "dsa",
                    "interview_stage": "DSA & Coding · Question 2 of 5",
                    "programming_language": "Python 3",
                    "session_id": sess_id,
                    "language": "ta",
                },
            )
        assert res.status_code == 200
        assert "Hint 1" in res.json()["reply"]

        # History is persisted cleanly
        hist_res = client.get(f"/ai/career/interview/session/{sess_id}/cyra-chat")
        assert hist_res.status_code == 200
        msgs = hist_res.json()["messages"]
        assert len(msgs) == 2
        assert msgs[0]["sender"] == "user"
        assert msgs[1]["sender"] == "cyra"

        # Official interview transcript, question_number, status unchanged
        db.refresh(session)
        assert session.question_number == 2
        assert session.status == "active"
        assert len(session.transcript) == 1
        assert session.final_report is None

        # Other user cannot read or post into candidate's Cyra chat session
        app.dependency_overrides[get_current_user] = lambda: other_user
        assert client.get(f"/ai/career/interview/session/{sess_id}/cyra-chat").status_code == 404
        assert (
            client.post(
                "/ai/career/interview/cyra-chat",
                json={"message": "Peek", "session_id": sess_id},
            ).status_code
            == 404
        )
    finally:
        app.dependency_overrides.clear()


