from contextlib import nullcontext
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.schemas.interview_session import InterviewAnswerRequest, InterviewQuestionPayload
from app.services import conversational_interview_service as interview_service


def test_unanswered_request_requires_explicit_flag():
    assert InterviewAnswerRequest(answer="", unanswered=True).unanswered is True
    with pytest.raises(ValidationError):
        InterviewAnswerRequest(answer="")


def test_explicit_skip_advances_without_scoring_or_fabricating_an_answer(monkeypatch):
    class FakeTracker:
        def set_cached(self, _cached):
            pass

    session = SimpleNamespace(
        session_id="session-1",
        candidate_id=1,
        status="active",
        current_question={
            "question": "How do database indexes help?",
            "question_id": "question-1",
            "core_question_index": 1,
            "total_core_questions": 3,
        },
        interview_mode="technical",
        target_role="Backend Engineer",
        focus_topic="Database Indexing",
        adaptive_state={"proficiency_tier": "mid", "consecutive_strong": 1},
        transcript=[],
        question_number=1,
        language="en",
    )
    next_question = InterviewQuestionPayload(
        question="How would you choose an index?",
        question_id="question-2",
        core_question_index=2,
        total_core_questions=3,
    )
    context = SimpleNamespace(context_text="Verified candidate context")
    cache_data = {
        "context": context,
        "context_text": context.context_text,
        "evidence": {},
        "proj_evidence": {},
    }

    monkeypatch.setattr(interview_service, "_get_owned_session", lambda *_: session)
    monkeypatch.setattr(interview_service, "_transcript_payload", lambda current: current.transcript)
    monkeypatch.setattr(interview_service, "_compact_evidence_for_prompt", lambda _: {})
    monkeypatch.setattr(interview_service, "_compact_transcript_for_prompt", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(interview_service, "get_recently_asked_question_texts", lambda *_args, **_kwargs: [])
    monkeypatch.setattr(interview_service, "_generate_question_with_diversity", lambda *_args, **_kwargs: next_question)
    monkeypatch.setattr(interview_service, "_attach_technical_citations", lambda question, _: question)
    monkeypatch.setattr(interview_service, "_init_canonical_question_dict", lambda question: question)
    monkeypatch.setattr(interview_service, "_to_response", lambda current: current)
    monkeypatch.setattr(interview_service, "_provider_json", lambda *_args, **_kwargs: pytest.fail("Skipped questions must not be scored"))
    monkeypatch.setattr(
        interview_service,
        "InterviewPerformanceTracker",
        lambda **_kwargs: nullcontext(FakeTracker()),
    )
    monkeypatch.setattr(interview_service.InterviewCacheManager, "get_session_context", lambda *_: cache_data)

    response = interview_service.submit_interview_answer(
        SimpleNamespace(commit=lambda: None, refresh=lambda _: None),
        SimpleNamespace(id=1),
        session.session_id,
        InterviewAnswerRequest(answer="", unanswered=True),
    )

    recorded = response.transcript[-1]
    assert recorded["answer"] == ""
    assert recorded["unanswered"] is True
    assert recorded["evaluation"]["score"] is None
    assert recorded["evaluation"]["evaluation_status"] == "unavailable"
    assert response.current_question["question"] == next_question.question
    assert response.adaptive_state["proficiency_tier"] == "mid"
