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


class PlatformProblemCatalogue(Base):
    __tablename__ = "platform_problem_catalogue"
    __table_args__ = (
        UniqueConstraint("platform", "external_id", name="uq_platform_external_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    platform = Column(String(32), nullable=False, index=True)  # "LeetCode" | "HackerRank"
    external_id = Column(String(128), nullable=False, index=True)  # questionFrontendId or challenge slug
    slug = Column(String(255), nullable=False, index=True)
    title = Column(String(500), nullable=False)
    difficulty = Column(String(32), nullable=False, default="Medium", index=True)  # Easy | Medium | Hard
    topic = Column(String(128), nullable=False, default="Arrays & Hash Maps", index=True)
    topics_json = Column(JSON, nullable=True)  # full raw tag list
    domain = Column(String(128), nullable=True)
    url = Column(String(500), nullable=True)
    description = Column(Text, nullable=True)
    examples_json = Column(JSON, nullable=True)
    constraints_json = Column(JSON, nullable=True)
    hints_json = Column(JSON, nullable=True)
    starter_code_json = Column(JSON, nullable=True)
    test_cases_json = Column(JSON, nullable=True)
    provenance = Column(String(64), nullable=False, default="api_sync")
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class CandidateProblemStatus(Base):
    __tablename__ = "candidate_problem_status"
    __table_args__ = (
        UniqueConstraint("user_id", "platform", "problem_id", name="uq_candidate_platform_problem"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    platform = Column(String(32), nullable=False, index=True)
    problem_id = Column(Integer, ForeignKey("platform_problem_catalogue.id"), nullable=False, index=True)
    status = Column(String(32), nullable=False, default="unknown", index=True)  # "solved" | "unsolved" | "unknown"
    solved_source = Column(String(64), nullable=True)  # "leetcode_recent" | "user_import" | "careerverse_sandbox"
    revision_status = Column(String(32), nullable=False, default="Not Revised")  # Not Revised | Revising | Mastered
    revision_steps = Column(JSON, nullable=True)
    saved_code = Column(JSON, nullable=True)  # { language: code }
    submissions_count = Column(Integer, default=0)
    last_attempted_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class PlatformSyncLog(Base):
    __tablename__ = "platform_sync_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    platform = Column(String(32), nullable=False, index=True)
    sync_status = Column(String(32), nullable=False, default="partial")  # full_history | partial_history | aggregate_only | manual_import | error
    history_completeness = Column(String(32), nullable=False, default="partial")  # full | partial | aggregate_only
    catalogue_count = Column(Integer, default=0)
    verified_solved_count = Column(Integer, default=0)
    reported_solved_count = Column(Integer, default=0)
    provenance = Column(String(255), nullable=True)
    error_message = Column(Text, nullable=True)
    synced_at = Column(DateTime, default=datetime.utcnow)
