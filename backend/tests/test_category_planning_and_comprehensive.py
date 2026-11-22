from unittest.mock import patch
import pytest
import uuid
from pydantic import ValidationError

from app.database.database import Base
from app.database.session import SessionLocal, engine
from app.models.user import User
from app.models.interview_session import InterviewSession
from app.schemas.interview_session import (
    InterviewSessionCreateRequest,
    InterviewQuestionPayload,
    INTERVIEW_MODES,
)
from app.services.conversational_interview_service import (
    create_interview_session,
    validate_question_for_category,
    calculate_text_similarity,
    normalize_question_concept,
    get_comprehensive_stage_info,
    _fallback_next_question,
    COMPREHENSIVE_7_STAGES,
    CATEGORY_DEFAULT_TOPICS,
)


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
            name="Candidate Test",
            hashed_password="hash",
            role_id=1,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    return user


def test_all_nine_predefined_interview_tracks(db, candidate):
    """Test that all 9 predefined interview tracks map and create sessions cleanly."""
    tracks = [
        ("frontend", "Frontend Engineering & UI Architecture"),
        ("backend", "Backend Engineering & Distributed APIs"),
        ("database", "Database Architecture, SQL & Transactions"),
        ("dsa", "Data Structures & Algorithms"),
        ("system_design", "System Design & Distributed Scalability"),
        ("github", "GitHub Architecture & Codebase Review"),
        ("resume", "Resume Deep Dive & Technical Experience"),
        ("behavioral", "Behavioral & STAR Leadership Round"),
        ("comprehensive", "Comprehensive Full-Stack Onsite Round"),
    ]

    mock_ctx = type("Ctx", (), {"context_text": "Software Engineer profile", "metadata": {}})()
    with patch("app.services.conversational_interview_service._provider_json", side_effect=Exception("Test offline fallback")), \
         patch("app.services.conversational_interview_service._candidate_context", return_value=mock_ctx):
        for mode, expected_topic in tracks:
            req = InterviewSessionCreateRequest(
                interview_mode=mode,
                target_role="Software Engineer",
                language="en",
                total_core_questions=5,
            )
            sess_resp = create_interview_session(db, candidate, req)
            assert sess_resp.interview_mode == mode
            assert sess_resp.status == "active"
            assert sess_resp.current_question is not None
            assert sess_resp.focus_topic == expected_topic
            # Ensure focus topic never silently falls back to System Design for other categories
            if mode != "system_design":
                assert sess_resp.focus_topic != "System Design & Scalability"


def test_invalid_category_rejection():
    """Test that invalid category IDs are rejected with a clear validation error."""
    with pytest.raises(ValidationError) as exc_info:
        InterviewSessionCreateRequest(
            interview_mode="invalid_machine_learning_xyz",
            target_role="Software Engineer",
        )
    assert "Invalid interview category 'invalid_machine_learning_xyz'" in str(exc_info.value)


def test_category_domain_isolation():
    """Test strict positive and negative domain boundaries across frontend, backend, database, and dsa."""
    # 1. Frontend cannot produce DSA or SQL
    dsa_q = "Given an array of strings, group anagrams together in any order."
    valid, reason = validate_question_for_category(dsa_q, "frontend")
    assert not valid
    assert "frontend" in reason.lower()

    sql_q = "Write a SQL query to join orders and users with an explain analyze plan."
    valid, reason = validate_question_for_category(sql_q, "frontend")
    assert not valid

    # Valid frontend question
    fe_q = "How do you diagnose component re-renders using React DevTools, React.memo, and custom hooks?"
    valid, reason = validate_question_for_category(fe_q, "frontend")
    assert valid

    # 2. Backend cannot produce React hooks or CSS layout
    fe_in_be = "How does virtual DOM reconciliation and react hook stale closures work?"
    valid, reason = validate_question_for_category(fe_in_be, "backend")
    assert not valid
    assert "backend" in reason.lower()

    # Valid backend question
    be_q = "How do you size database connection pools and handle asynchronous worker starvation in FastAPI?"
    valid, reason = validate_question_for_category(be_q, "backend")
    assert valid

    # 3. Database cannot produce React hooks or two pointers
    two_ptr = "Using two pointers, find the container with most water."
    valid, reason = validate_question_for_category(two_ptr, "database")
    assert not valid

    db_q = "Explain PostgreSQL transaction isolation levels: Read Committed, Repeatable Read, and Serializable."
    valid, reason = validate_question_for_category(db_q, "database")
    assert valid

    # 4. Behavioral cannot produce coding or SQL functions
    code_in_beh = "Write a function to implement Dijkstra's algorithm in O(E log V) complexity."
    valid, reason = validate_question_for_category(code_in_beh, "behavioral")
    assert not valid

    beh_q = "Tell me about a time when you had a technical disagreement with a teammate. How did you reach consensus?"
    valid, reason = validate_question_for_category(beh_q, "behavioral")
    assert valid


def test_comprehensive_seven_stage_sequence():
    """Test the deterministic 7-stage comprehensive sequence."""
    total_q = 7
    stages_seen = []
    transcript = []

    for turn in range(7):
        stage_info = get_comprehensive_stage_info(transcript, total_core_questions=total_q)
        stages_seen.append(stage_info["stage_name"])
        assert stage_info["stage_id"] == turn + 1
        # Mock transcript entry for this stage
        transcript.append({
            "question": {
                "question": f"Question for stage {turn + 1}",
                "stage_id": stage_info["stage_id"],
                "is_follow_up": False,
            },
            "answer": "Candidate answer text.",
        })

    expected_sequence = [
        "Stage 1: Resume and Experience",
        "Stage 2: LeetCode",
        "Stage 3: HackerRank",
        "Stage 4: GitHub Repositories",
        "Stage 5: Candidate Projects",
        "Stage 6: General Technical Interview",
        "Stage 7: HR and STAR Behavioral Interview",
    ]
    assert stages_seen == expected_sequence


def test_missing_evidence_adaptation(db, candidate):
    """Test that missing GitHub or Resume evidence produces explicit limitation notes without hallucinating."""
    session = InterviewSession(
        session_id=str(uuid.uuid4()),
        candidate_id=candidate.id,
        target_role="Software Engineer",
        interview_mode="github",
        focus_topic="GitHub Architecture & Codebase Review",
        language="en",
        question_number=1,
    )
    # Evidence with no connected GitHub repository
    empty_evidence = {"github_repos": [], "project_evidence": {"has_repository": False}}
    q = _fallback_next_question(session, [], empty_evidence)

    assert q is not None
    # Must indicate GitHub is not connected or general technical practice question
    assert "github not connected" in q.question.lower() or "no connected codebase evidence" in q.question.lower() or "general repository standards" in str(q.evidence_source).lower()


def test_missing_resume_adaptation(db, candidate):
    """Test that missing resume produces explicit limitation notes without hallucinating."""
    session = InterviewSession(
        session_id=str(uuid.uuid4()),
        candidate_id=candidate.id,
        target_role="Software Engineer",
        interview_mode="resume",
        focus_topic="Resume Deep Dive & Technical Experience",
        language="en",
        question_number=1,
    )
    empty_evidence = {"skills": [], "projects": [], "certifications": []}
    q = _fallback_next_question(session, [], empty_evidence)

    assert q is not None
    assert "no resume uploaded" in q.question.lower() or "general technical background" in q.question.lower()


def test_paraphrased_duplicate_prevention():
    """Test that paraphrased questions and identical concepts are detected and prevented."""
    q1 = "Given an array of strings strs, group the anagrams together in any order."
    q2 = "Group strings from an input array that are anagrams of one another."

    # Normalized concepts must match
    concept1 = normalize_question_concept(q1, "dsa")
    concept2 = normalize_question_concept(q2, "dsa")
    assert concept1 == concept2 == "dsa:arrays_hash_map"

    # Text similarity must be high
    sim = calculate_text_similarity(q1, q2)
    assert sim >= 0.50


def test_fallback_category_validation(db, candidate):
    """Test that all fallback questions for a given track strictly adhere to the track category."""
    tracks_to_check = ["frontend", "backend", "database", "dsa", "behavioral", "system_design"]

    for track in tracks_to_check:
        session = InterviewSession(
            session_id=str(uuid.uuid4()),
            candidate_id=candidate.id,
            target_role="Software Engineer",
            interview_mode=track,
            focus_topic=CATEGORY_DEFAULT_TOPICS[track],
            language="en",
            question_number=1,
        )
        q = _fallback_next_question(session, [], {})
        assert q is not None
        is_valid, reason = validate_question_for_category(q.question, track)
        assert is_valid, f"Fallback question for {track} failed validation: {reason} (Question: {q.question})"
