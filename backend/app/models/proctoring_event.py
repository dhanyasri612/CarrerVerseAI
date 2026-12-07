from datetime import datetime, timedelta
import uuid
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, JSON, String

from app.database.database import Base


class ProctoringSession(Base):
    """Stores policy snapshot, candidate consent, device telemetry, and retention metadata per session."""

    __tablename__ = "proctoring_sessions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    session_id = Column(
        String(36),
        ForeignKey("interview_sessions.session_id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    candidate_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    mode = Column(String(24), nullable=False, default="standard", index=True)  # practice | standard | strict
    policy_snapshot = Column(JSON, nullable=False, default=dict)
    consent_json = Column(JSON, nullable=False, default=dict)
    monitoring_status = Column(
        String(32), nullable=False, default="active"
    )  # active | paused | degraded | completed | unproctored
    device_status_json = Column(JSON, nullable=False, default=dict)
    unavailable_periods_json = Column(JSON, nullable=False, default=list)
    technical_problems_json = Column(JSON, nullable=False, default=list)
    monitoring_started_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    monitoring_ended_at = Column(DateTime, nullable=True)
    retention_days = Column(Integer, nullable=False, default=30)
    retention_expires_at = Column(
        DateTime,
        nullable=False,
        default=lambda: datetime.utcnow() + timedelta(days=30),
    )
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class ProctoringEvent(Base):
    __tablename__ = "proctoring_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    event_id = Column(String(36), unique=True, default=lambda: str(uuid.uuid4()), index=True)
    session_id = Column(
        String(36),
        ForeignKey("interview_sessions.session_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    candidate_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    event_type = Column(String(50), nullable=False, index=True)
    severity = Column(String(20), nullable=False, default="info")
    action_taken = Column(String(50), nullable=False, default="logged")
    metadata_json = Column(JSON, nullable=True, default=dict)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    reviewed = Column(Boolean, nullable=False, default=False)
    reviewer_notes = Column(String(500), nullable=True)
