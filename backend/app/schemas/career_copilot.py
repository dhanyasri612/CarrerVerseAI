from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


VERIFICATION_TIER = Literal[
    "verified_evidence",
    "self_reported",
    "ai_generated_assessment",
    "missing_or_unavailable",
]


class EvidenceReference(BaseModel):
    source_module: str
    record_id: Optional[str] = None
    title: str
    verification_tier: VERIFICATION_TIER
    summary: str
    timestamp: Optional[str] = None


class SuggestedFutureAction(BaseModel):
    action_type: str
    title: str
    description: str
    requires_confirmation: bool = True
    parameters: Dict[str, Any] = Field(default_factory=dict)


class CopilotContextPreferences(BaseModel):
    preferred_sources: Optional[List[str]] = Field(default=None, max_length=12)
    excluded_sources: Optional[List[str]] = Field(default=None, max_length=12)
    target_role: Optional[str] = Field(default=None, max_length=150)
    include_semantic_search: bool = True
    include_knowledge_graph: bool = True


class CopilotChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000, description="Student question or prompt")
    conversation_id: Optional[str] = Field(None, max_length=64, description="Existing conversation ID for follow-ups")
    language: Optional[str] = Field("en", max_length=16, description="Preferred reply language code")
    context_preferences: Optional[CopilotContextPreferences] = None

    @field_validator("message")
    @classmethod
    def validate_non_blank(cls, v: str) -> str:
        stripped = (v or "").strip()
        if not stripped:
            raise ValueError("Message cannot be empty or whitespace.")
        return stripped


class CopilotConversationMessageRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000, description="Follow-up message")
    language: Optional[str] = Field("en", max_length=16)
    context_preferences: Optional[CopilotContextPreferences] = None

    @field_validator("message")
    @classmethod
    def validate_non_blank(cls, v: str) -> str:
        stripped = (v or "").strip()
        if not stripped:
            raise ValueError("Message cannot be empty or whitespace.")
        return stripped


class CopilotChatResponse(BaseModel):
    assistant_message: str
    conversation_id: str
    message_id: str
    intent: str
    relevant_sources: List[str] = Field(default_factory=list)
    evidence_references: List[EvidenceReference] = Field(default_factory=list)
    context_used: Dict[str, Any] = Field(default_factory=dict)
    limitations: List[str] = Field(default_factory=list)
    suggested_actions: List[SuggestedFutureAction] = Field(default_factory=list)


class CopilotMessageItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    conversation_id: str
    role: str
    content: str
    intent: Optional[str] = None
    relevant_sources: List[str] = Field(default_factory=list)
    evidence_references: List[Dict[str, Any]] = Field(default_factory=list)
    context_used: Dict[str, Any] = Field(default_factory=dict)
    limitations: List[str] = Field(default_factory=list)
    suggested_actions: List[Dict[str, Any]] = Field(default_factory=list)
    created_at: datetime


class CopilotConversationSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    language: str
    last_intent: Optional[str] = None
    message_count: int = 0
    created_at: datetime
    updated_at: datetime


class CopilotConversationDetail(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    language: str
    summary_text: Optional[str] = None
    last_intent: Optional[str] = None
    message_count: int = 0
    created_at: datetime
    updated_at: datetime
    messages: List[CopilotMessageItem] = Field(default_factory=list)
