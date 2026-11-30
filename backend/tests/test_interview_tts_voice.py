import pytest
from fastapi import HTTPException

from app.routers.ai import _resolve_interview_tts_voice


@pytest.mark.parametrize(
    ("language", "expected_voice"),
    [
        ("en", "en-US-AvaNeural"),
        ("ta", "ta-IN-PallaviNeural"),
        ("tanglish", "ta-IN-PallaviNeural"),
        ("hi", "hi-IN-SwaraNeural"),
    ],
)
def test_interview_tts_uses_language_specific_voice(language, expected_voice):
    voice_name, _ = _resolve_interview_tts_voice(language)
    assert voice_name == expected_voice


def test_interview_tts_rejects_unconfigured_language_instead_of_using_english():
    with pytest.raises(HTTPException) as error:
        _resolve_interview_tts_voice("xx")

    assert error.value.status_code == 422
    assert "No neural voice is configured" in error.value.detail
