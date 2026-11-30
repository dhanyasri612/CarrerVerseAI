from datetime import datetime
from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)

from app.database.database import Base


class SavedQuestion(Base):
    __tablename__ = "saved_questions"
    __table_args__ = (
        UniqueConstraint("user_id", "question_id", name="uq_user_saved_question"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    question_id = Column(String(128), nullable=False, index=True)
    question_text = Column(Text, nullable=False)
    title = Column(String(500), nullable=True)
    category = Column(String(64), nullable=False, default="Technical")
    interview_type = Column(String(64), nullable=False, default="General")
    difficulty = Column(String(32), nullable=False, default="Medium")
    technology_role = Column(String(128), nullable=True)
    metadata_json = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
