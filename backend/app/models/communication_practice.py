from datetime import datetime
from typing import Any, Dict, List, Optional
from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.ext.hybrid import hybrid_property
from app.database.database import Base


class CommunicationPracticeSession(Base):
    __tablename__ = "communication_practice_sessions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    category = Column(String(50), nullable=False)
    language = Column(String(10), nullable=False, default="en")
    status = Column(String(20), nullable=False, default="in_progress")
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    completed_at = Column(DateTime, nullable=True)


class CommunicationPracticeAttempt(Base):
    __tablename__ = "communication_practice_attempts"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("communication_practice_sessions.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    question = Column(Text, nullable=False)
    question_id = Column(String(100), nullable=True)
    transcription = Column(Text, nullable=True)
    audio_duration_seconds = Column(Float, nullable=True)
    audio_file_path = Column(String(500), nullable=True)
    audio_file_size = Column(Integer, nullable=True)
    speaking_speed_wpm = Column(Float, nullable=True)
    filler_word_count = Column(Integer, nullable=True)
    filler_words = Column(JSON, nullable=True)
    pause_count = Column(Integer, nullable=True)
    pause_patterns = Column(JSON, nullable=True)
    sentence_count = Column(Integer, nullable=True)
    word_count = Column(Integer, nullable=True)
    completeness_score = Column(Float, nullable=True)
    relevance_score = Column(Float, nullable=True)
    clarity_score = Column(Float, nullable=True)
    organization_score = Column(Float, nullable=True)
    technical_accuracy_score = Column(Float, nullable=True)
    overall_score = Column(Float, nullable=True)
    ai_feedback = Column(JSON, nullable=True)
    strengths = Column(JSON, nullable=True)
    improvement_areas = Column(JSON, nullable=True)
    suggested_answer = Column(Text, nullable=True)
    practical_exercises = Column(JSON, nullable=True)
    next_recommendation = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    @hybrid_property
    def speech_metrics(self) -> Dict[str, Any]:
        """Return speech metrics as a dictionary for Pydantic serialization."""
        return {
            "speaking_speed_wpm": self.speaking_speed_wpm,
            "filler_word_count": self.filler_word_count,
            "filler_words": self.filler_words,
            "pause_count": self.pause_count,
            "pause_patterns": self.pause_patterns,
            "sentence_count": self.sentence_count,
            "word_count": self.word_count,
            "completeness_score": self.completeness_score,
            "relevance_score": self.relevance_score,
            "clarity_score": self.clarity_score,
            "organization_score": self.organization_score,
            "technical_accuracy_score": self.technical_accuracy_score,
            "overall_score": self.overall_score,
        }


class CommunicationProgressSnapshot(Base):
    __tablename__ = "communication_progress_snapshots"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    date = Column(DateTime, nullable=False, default=datetime.utcnow)
    total_sessions = Column(Integer, nullable=False, default=0)
    total_attempts = Column(Integer, nullable=False, default=0)
    avg_speaking_speed_wpm = Column(Float, nullable=True)
    avg_filler_word_rate = Column(Float, nullable=True)
    avg_completeness_score = Column(Float, nullable=True)
    avg_relevance_score = Column(Float, nullable=True)
    avg_clarity_score = Column(Float, nullable=True)
    avg_organization_score = Column(Float, nullable=True)
    avg_overall_score = Column(Float, nullable=True)
    strengths = Column(JSON, nullable=True)
    improvement_areas = Column(JSON, nullable=True)
    category_breakdown = Column(JSON, nullable=True)
