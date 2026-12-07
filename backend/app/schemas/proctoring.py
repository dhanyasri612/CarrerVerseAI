from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


VALID_PROCTORING_EVENT_TYPES = {
    "visibility_hidden",
    "visibility_visible",
    "window_blur",
    "window_focus",
    "fullscreen_enter",
    "fullscreen_exit",
    "camera_interrupted",
    "camera_restored",
    "camera_permission_denied",
    "mic_interrupted",
    "mic_restored",
    "mic_permission_denied",
    "permission_revoked",
    "face_not_detected",
    "multiple_faces_detected",
    "face_restored",
    "face_detection_unavailable",
    "screenshare_started",
    "screenshare_stopped",
    "connection_offline",
    "connection_online",
    "timing_anomaly",
    "session_paused",
    "session_resumed",
    "editor_focus",
    "editor_blur",
    "editor_paste",
    "editor_code_change",
    "editor_language_change",
    "editor_run",
    "editor_submit",
    "warning_acknowledged",
    "technical_problem_reported",
}


class ProctoringConsentRequest(BaseModel):
    mode: str = Field("standard", description="practice | standard | strict")
    camera_consent: bool = Field(False, description="Candidate consented to camera feed live check")
    mic_consent: bool = Field(False, description="Candidate consented to microphone live check")
    screen_share_consent: bool = Field(False, description="Candidate consented to optional screen share")
    browser_monitoring_consent: bool = Field(False, description="Candidate consented to transparent tab/focus events")
    presence_detection_consent: bool = Field(False, description="Candidate consented to local on-device face presence detection")
    multiple_face_consent: bool = Field(False, description="Candidate consented to local multiple-face alert checks")
    coding_activity_consent: bool = Field(False, description="Candidate consented to coding editor interaction telemetry")
    technical_interruption_ack: bool = Field(True, description="Candidate acknowledged interruption recovery policy")
    unproctored_mode: bool = Field(False, description="True if candidate opted for Practice Mode")
    accommodation_requested: Optional[bool] = Field(False, description="Accessibility accommodation flag")
    accommodation_note: Optional[str] = Field(None, max_length=500)
    device_status: Optional[Dict[str, Any]] = Field(default_factory=dict)
    policy_overrides: Optional[Dict[str, Any]] = Field(default_factory=dict)


class ProctoringSessionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    session_id: str
    candidate_id: int
    mode: str
    monitoring_status: str
    policy_snapshot: Dict[str, Any] = Field(default_factory=dict)
    consent_json: Dict[str, Any] = Field(default_factory=dict)
    device_status_json: Dict[str, Any] = Field(default_factory=dict)
    monitoring_started_at: datetime
    retention_days: int
    retention_expires_at: datetime


class ProctoringEventCreateRequest(BaseModel):
    event_type: str = Field(..., min_length=2, max_length=50, description="Browser or peripheral integrity event type")
    duration_ms: Optional[int] = Field(None, ge=0, le=86400000, description="Duration of interruption in milliseconds")
    metadata: Optional[Dict[str, Any]] = Field(default_factory=dict, description="Neutral contextual details")


class ProctoringEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    event_id: str
    session_id: str
    candidate_id: int
    event_type: str
    severity: str
    rule_severity: Optional[str] = None
    action_taken: str
    duration_ms: Optional[int] = None
    acknowledged: bool = False
    acknowledged_at: Optional[datetime] = None
    warning_count: Optional[int] = None
    escalation_level: Optional[str] = None
    warning_message: Optional[str] = None
    resolution_hint: Optional[str] = None
    metadata_json: Optional[Dict[str, Any]] = Field(default_factory=dict)
    created_at: datetime
    reviewed: bool = False
    reviewer_notes: Optional[str] = None


class ProctoringAcknowledgeRequest(BaseModel):
    event_id: Optional[str] = Field(None, max_length=64)
    note: Optional[str] = Field(None, max_length=300)


class TechnicalProblemReportRequest(BaseModel):
    category: str = Field("hardware", min_length=2, max_length=60, description="camera | microphone | network | accessibility | browser | other")
    description: str = Field(..., min_length=3, max_length=800)


class ProctoringSummaryResponse(BaseModel):
    session_id: str
    candidate_id: int
    proctoring_mode: str = "standard"
    unproctored: bool = False
    monitoring_status: str = "active"
    interview_start_time: Optional[datetime] = None
    interview_end_time: Optional[datetime] = None
    monitoring_duration_seconds: int = 0
    monitoring_coverage_pct: float = 100.0
    total_events: int = 0
    warning_count: int = 0
    interruption_count: int = 0
    fullscreen_interruptions: int = 0
    tab_switch_events: int = 0
    presence_events: int = 0
    multiple_face_events: int = 0
    coding_activity_events: int = 0
    technical_interruptions: int = 0
    warning_acknowledgements: int = 0
    camera_availability: str = "unknown"
    mic_availability: str = "unknown"
    unavailable_periods: List[Dict[str, Any]] = Field(default_factory=list)
    technical_issues_reported: List[Dict[str, Any]] = Field(default_factory=list)
    consent_summary: Dict[str, Any] = Field(default_factory=dict)
    retention_policy: Dict[str, Any] = Field(default_factory=dict)
    timeline: List[ProctoringEventResponse] = Field(default_factory=list)
    report_status: str = "No notable events detected"
    policy_outcome: str = "Verified Normal"
    review_status: str = "Automated Check Complete"
    human_review_notice: str = (
        "Automated monitoring events can be imprecise due to lighting, hardware, assistive software, or network "
        "conditions and require human interpretation before drawing conclusions."
    )
    disclaimer: str = (
        "Notice: Browser events (e.g. window blur or tab switching) are inherently ambiguous "
        "and do not constitute definitive evidence of misconduct. Technical evaluation is kept strictly independent."
    )
