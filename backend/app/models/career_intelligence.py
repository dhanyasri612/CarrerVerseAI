import uuid
from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import relationship

from app.database.database import Base


class CareerIntelligenceReport(Base):
    """Persisted, evidence-backed Career Intelligence report for a single user."""

    __tablename__ = "career_intelligence_reports"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    target_role = Column(String(150), nullable=True)
    language = Column(String(16), nullable=False, default="en")
    status = Column(String(32), nullable=False, default="completed")
    methodology_version = Column(String(32), nullable=False, default="v2.0")
    profile_completeness_pct = Column(Float, nullable=False, default=0.0)
    evidence_coverage_pct = Column(Float, nullable=False, default=0.0)
    sources_snapshot = Column(JSON, nullable=False, default=dict)
    report_json = Column(JSON, nullable=False, default=dict)
    plan_progress = Column(JSON, nullable=False, default=dict)
    share_token = Column(String(64), nullable=True, unique=True, index=True)
    is_shared = Column(Boolean, nullable=False, default=False)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User")
