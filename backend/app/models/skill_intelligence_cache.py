from datetime import datetime
from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint
from app.database.database import Base


class SkillIntelligenceCache(Base):
    """
    Persists deterministic + optional LLM-enriched evidence-based skill intelligence
    keyed by (user_id, target_role_key) and invalidated only when evidence_fingerprint changes.
    """

    __tablename__ = "skill_intelligence_cache"
    __table_args__ = (
        UniqueConstraint("user_id", "target_role_key", name="uq_skill_intel_user_role"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    target_role_key = Column(String(120), nullable=False, default="general")
    evidence_fingerprint = Column(String(64), nullable=False)
    analysis_version = Column(Integer, nullable=False, default=1)
    llm_status = Column(String(48), nullable=False, default="deterministic")
    payload = Column(JSON, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
