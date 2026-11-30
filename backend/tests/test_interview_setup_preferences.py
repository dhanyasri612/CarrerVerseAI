import pytest
from pydantic import ValidationError

from app.schemas.interview_session import InterviewSessionCreateRequest


def test_duration_suggests_question_count_only_when_count_is_omitted():
    request = InterviewSessionCreateRequest(duration_minutes=45)

    assert request.total_core_questions == 16


def test_explicit_question_count_is_not_overridden_by_duration():
    request = InterviewSessionCreateRequest(
        duration_minutes=45,
        total_core_questions=8,
        interview_mode="comprehensive",
    )

    assert request.total_core_questions == 8


def test_session_personalization_fields_are_validated_and_deduplicated():
    request = InterviewSessionCreateRequest(
        interview_mode="dsa",
        difficulty="hard",
        experience_level="senior",
        question_source="question_bank",
        interviewer_personality="challenging",
        follow_up_depth=2,
        feedback_frequency="final_summary",
        voice_interaction=False,
        profile_sources=["github", "resume", "github"],
        coding_language="dsa_js",
    )

    assert request.profile_sources == ["github", "resume"]
    assert request.follow_up_depth == 2
    assert request.voice_interaction is False


def test_unknown_profile_resource_is_rejected():
    with pytest.raises(ValidationError):
        InterviewSessionCreateRequest(profile_sources=["unknown"])
