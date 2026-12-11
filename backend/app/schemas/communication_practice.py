from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


COMMUNICATION_CATEGORIES = {
    "self_introduction",
    "project_explanation",
    "hr_communication",
    "technical_explanation",
    "general_speaking",
    "presentation_practice",
}


SUPPORTED_LANGUAGES = {"en", "ta", "tanglish", "hi", "es", "fr", "de"}


class CommunicationPracticeSessionCreateRequest(BaseModel):
    category: str = Field(..., min_length=2, max_length=50)
    language: str = Field("en", min_length=2, max_length=20)

    @field_validator("category")
    @classmethod
    def validate_category(cls, value: str) -> str:
        value = value.strip().lower()
        if value not in COMMUNICATION_CATEGORIES:
            raise ValueError(
                f"Invalid category '{value}'. Must be one of: {', '.join(sorted(COMMUNICATION_CATEGORIES))}"
            )
        return value

    @field_validator("language")
    @classmethod
    def validate_language(cls, value: str) -> str:
        v = value.strip().lower()
        if "-" in v:
            v = v.split("-")[0]
        if v not in SUPPORTED_LANGUAGES:
            raise ValueError(f"language must be one of: {', '.join(sorted(SUPPORTED_LANGUAGES))}")
        return v


class CommunicationPracticeSessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    category: str
    language: str
    status: str
    created_at: datetime
    completed_at: Optional[datetime] = None


class CommunicationPracticeQuestion(BaseModel):
    question_id: str
    question: str
    category: str
    language: str
    difficulty: str = "medium"
    expected_duration_seconds: int = 60
    guidance_points: List[str] = Field(default_factory=list)
    evaluation_criteria: Dict[str, str] = Field(default_factory=dict)


class CommunicationPracticeAttemptCreateRequest(BaseModel):
    session_id: int
    question_id: str
    transcription: Optional[str] = None
    audio_duration_seconds: Optional[float] = None
    audio_file_path: Optional[str] = None
    audio_file_size: Optional[int] = None


class SpeechMetrics(BaseModel):
    speaking_speed_wpm: Optional[float] = None
    filler_word_count: Optional[int] = None
    filler_words: List[str] = Field(default_factory=list)
    pause_count: Optional[int] = None
    pause_patterns: List[Dict[str, Any]] = Field(default_factory=list)
    sentence_count: Optional[int] = None
    word_count: Optional[int] = None
    completeness_score: Optional[float] = None
    relevance_score: Optional[float] = None
    clarity_score: Optional[float] = None
    organization_score: Optional[float] = None
    technical_accuracy_score: Optional[float] = None
    overall_score: Optional[float] = None


class AICommunicationFeedback(BaseModel):
    strengths: List[str] = Field(default_factory=list)
    improvement_areas: List[str] = Field(default_factory=list)
    specific_examples: List[Dict[str, str]] = Field(default_factory=list)
    suggested_improved_answer: Optional[str] = None
    practical_exercises: List[str] = Field(default_factory=list)
    next_practice_recommendation: Optional[str] = None


class CommunicationPracticeAttemptResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    session_id: int
    user_id: int
    question: str
    question_id: str
    transcription: Optional[str] = None
    audio_duration_seconds: Optional[float] = None
    audio_file_path: Optional[str] = None
    audio_file_size: Optional[int] = None
    speech_metrics: Optional[SpeechMetrics] = None
    ai_feedback: Optional[AICommunicationFeedback] = None
    created_at: datetime


class CommunicationPracticeSessionDetailResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    category: str
    language: str
    status: str
    created_at: datetime
    completed_at: Optional[datetime] = None
    attempts: List[CommunicationPracticeAttemptResponse] = Field(default_factory=list)


class CommunicationProgressSnapshotResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    date: datetime
    total_sessions: int
    total_attempts: int
    avg_speaking_speed_wpm: Optional[float] = None
    avg_filler_word_rate: Optional[float] = None
    avg_completeness_score: Optional[float] = None
    avg_relevance_score: Optional[float] = None
    avg_clarity_score: Optional[float] = None
    avg_organization_score: Optional[float] = None
    avg_overall_score: Optional[float] = None
    strengths: List[str] = Field(default_factory=list)
    improvement_areas: List[str] = Field(default_factory=list)
    category_breakdown: Dict[str, Any] = Field(default_factory=dict)


class CommunicationProgressHistoryResponse(BaseModel):
    snapshots: List[CommunicationProgressSnapshotResponse]
    current_streak_days: int
    total_practice_time_minutes: float
    recent_strengths: List[str]
    recent_improvement_areas: List[str]


class ProjectPresentationQuestionRequest(BaseModel):
    project_id: Optional[int] = None
    repository_id: Optional[int] = None
    focus_areas: List[str] = Field(default_factory=list)
    language: str = Field("en", min_length=2, max_length=20)

    @field_validator("language")
    @classmethod
    def validate_language(cls, value: str) -> str:
        v = value.strip().lower()
        if "-" in v:
            v = v.split("-")[0]
        if v not in SUPPORTED_LANGUAGES:
            raise ValueError(f"language must be one of: {', '.join(sorted(SUPPORTED_LANGUAGES))}")
        return v


class ProjectPresentationQuestionResponse(BaseModel):
    questions: List[CommunicationPracticeQuestion]
    project_context: Optional[Dict[str, Any]] = None


class SpeechAnalysisRequest(BaseModel):
    transcription: str = Field(..., min_length=1, max_length=10000)
    audio_duration_seconds: Optional[float] = None
    question: Optional[str] = None
    category: Optional[str] = None
    language: str = Field("en", min_length=2, max_length=20)

    @field_validator("language")
    @classmethod
    def validate_language(cls, value: str) -> str:
        v = value.strip().lower()
        if "-" in v:
            v = v.split("-")[0]
        if v not in SUPPORTED_LANGUAGES:
            raise ValueError(f"language must be one of: {', '.join(sorted(SUPPORTED_LANGUAGES))}")
        return v


class SpeechAnalysisResponse(BaseModel):
    speech_metrics: SpeechMetrics
    ai_feedback: AICommunicationFeedback


class AudioUploadResponse(BaseModel):
    file_path: str
    file_size: int
    duration_seconds: Optional[float] = None


class TranscribeAudioRequest(BaseModel):
    audio_file_path: str
    language: Optional[str] = None
    prompt: Optional[str] = None

    @field_validator("language")
    @classmethod
    def validate_language(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return value
        v = value.strip().lower()
        if "-" in v:
            v = v.split("-")[0]
        if v not in SUPPORTED_LANGUAGES:
            raise ValueError(f"language must be one of: {', '.join(sorted(SUPPORTED_LANGUAGES))}")
        return v


class TranscribeAudioResponse(BaseModel):
    transcription: str
    language: Optional[str] = None
