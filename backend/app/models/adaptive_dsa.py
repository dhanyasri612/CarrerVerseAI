from datetime import datetime
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)

from app.database.database import Base


class AdaptiveDsaProblem(Base):
    """Persists RAG-generated, sandbox-validated DSA problems per student."""

    __tablename__ = "adaptive_dsa_problems"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    mode = Column(String(32), nullable=False, default="learn_unsolved", index=True)  # learn_unsolved | test_mastery
    title = Column(String(300), nullable=False)
    slug = Column(String(300), nullable=False, index=True)
    fingerprint = Column(String(64), nullable=False, index=True)
    topic = Column(String(128), nullable=False, index=True)
    pattern = Column(String(128), nullable=True)
    difficulty = Column(String(32), nullable=False, default="Medium", index=True)
    description = Column(Text, nullable=False)
    input_format = Column(Text, nullable=True)
    output_format = Column(Text, nullable=True)
    constraints_json = Column(JSON, nullable=True)
    examples_json = Column(JSON, nullable=True)
    public_test_cases_json = Column(JSON, nullable=True)
    hidden_test_cases_json = Column(JSON, nullable=True)  # Server-side only; never exposed before/after
    reference_solution = Column(Text, nullable=True)
    approach_explanation = Column(Text, nullable=True)
    time_complexity = Column(String(64), nullable=True)
    space_complexity = Column(String(64), nullable=True)
    hints_json = Column(JSON, nullable=True)
    edge_cases_json = Column(JSON, nullable=True)
    prerequisite_concepts_json = Column(JSON, nullable=True)
    starter_code_json = Column(JSON, nullable=True)
    function_name = Column(String(128), nullable=False, default="solve")
    validation_status = Column(String(32), nullable=False, default="pending", index=True)  # validated | rejected | pending
    validation_report_json = Column(JSON, nullable=True)
    rag_context_json = Column(JSON, nullable=True)
    is_ai_generated = Column(Boolean, nullable=False, default=True)
    status = Column(String(32), nullable=False, default="active")  # active | solved | needs_revision
    saved_drafts_json = Column(JSON, nullable=True)  # { language: code }
    hints_revealed = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class AdaptiveDsaAttempt(Base):
    """Persists every student submission on an AI-generated adaptive problem."""

    __tablename__ = "adaptive_dsa_attempts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    problem_id = Column(Integer, ForeignKey("adaptive_dsa_problems.id"), nullable=False, index=True)
    language = Column(String(32), nullable=False, default="python")
    code = Column(Text, nullable=False)
    verdict = Column(String(64), nullable=False, index=True)  # Accepted | Wrong Answer | Compilation Error | Runtime Error | Time Limit Exceeded
    passed_count = Column(Integer, nullable=False, default=0)
    total_count = Column(Integer, nullable=False, default=0)
    runtime_ms = Column(Float, nullable=True)
    memory_kb = Column(Integer, nullable=True)
    hints_used = Column(Integer, nullable=False, default=0)
    time_taken_sec = Column(Integer, nullable=True)
    evaluation_json = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class StudentTopicMastery(Base):
    """Tracks per-student, per-topic mastery state and adaptive difficulty tier."""

    __tablename__ = "student_topic_mastery"
    __table_args__ = (
        UniqueConstraint("user_id", "topic", name="uq_student_topic_mastery"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    topic = Column(String(128), nullable=False, index=True)
    level = Column(String(32), nullable=False, default="unpractised")  # unpractised | developing | proficient | strong | mastered
    confidence = Column(Float, nullable=False, default=0.1)
    current_difficulty = Column(String(32), nullable=False, default="Easy")  # Easy | Medium | Hard | Advanced
    verified_solved_count = Column(Integer, nullable=False, default=0)
    attempts_count = Column(Integer, nullable=False, default=0)
    hints_used_total = Column(Integer, nullable=False, default=0)
    weak_patterns_json = Column(JSON, nullable=True)
    last_practiced_at = Column(DateTime, nullable=True)
    next_revision_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class AdaptiveDsaTutorMessage(Base):
    """Persists Cyra DSA tutor conversation per student & adaptive problem."""

    __tablename__ = "adaptive_dsa_tutor_messages"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    problem_id = Column(Integer, ForeignKey("adaptive_dsa_problems.id"), nullable=False, index=True)
    role = Column(String(32), nullable=False)  # student | cyra
    action_type = Column(String(64), nullable=True)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
