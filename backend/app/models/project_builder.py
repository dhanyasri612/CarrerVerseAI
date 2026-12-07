from datetime import datetime
import uuid

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.database.database import Base


class ProjectWorkspace(Base):
    """Student-owned guided project workspace with factual milestones, tasks, and reviews."""

    __tablename__ = "project_workspaces"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(220), nullable=False)
    description = Column(Text, nullable=False)
    problem_statement = Column(Text, nullable=True)
    target_role = Column(String(150), nullable=True)
    difficulty = Column(String(32), nullable=False, default="intermediate")  # beginner | intermediate | advanced
    status = Column(String(32), nullable=False, default="planned", index=True)  # planned | in_progress | review_ready | completed | paused

    tech_stack_json = Column(JSON, nullable=False, default=list)
    learning_objectives_json = Column(JSON, nullable=False, default=list)
    required_skills_json = Column(JSON, nullable=False, default=list)
    expected_deliverables_json = Column(JSON, nullable=False, default=list)
    estimated_effort = Column(String(120), nullable=True)
    why_relevant = Column(Text, nullable=True)

    github_repository_id = Column(
        Integer,
        ForeignKey("github_repositories.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    blockers_json = Column(JSON, nullable=False, default=list)
    evidence_references_json = Column(JSON, nullable=False, default=list)

    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    user = relationship("User")
    github_repository = relationship("GitHubRepository")
    plans = relationship(
        "ProjectPlan",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ProjectPlan.version.desc()",
    )
    milestones = relationship(
        "ProjectMilestone",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ProjectMilestone.order_index.asc()",
    )
    mentor_conversations = relationship(
        "ProjectMentorConversation",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ProjectMentorConversation.updated_at.desc()",
    )
    github_reviews = relationship(
        "ProjectGithubReview",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ProjectGithubReview.created_at.desc()",
    )


class ProjectPlan(Base):
    """Structured architecture, requirements, database, API, testing, and deployment plan."""

    __tablename__ = "project_plans"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    project_id = Column(
        String(36),
        ForeignKey("project_workspaces.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    version = Column(Integer, nullable=False, default=1)

    functional_requirements_json = Column(JSON, nullable=False, default=list)
    non_functional_requirements_json = Column(JSON, nullable=False, default=list)
    architecture_summary = Column(Text, nullable=False)
    architecture_components_json = Column(JSON, nullable=False, default=list)
    tech_stack_justification_json = Column(JSON, nullable=False, default=list)
    database_design_json = Column(JSON, nullable=False, default=list)
    api_module_breakdown_json = Column(JSON, nullable=False, default=list)
    testing_requirements_json = Column(JSON, nullable=False, default=list)
    deployment_suggestions_json = Column(JSON, nullable=False, default=list)
    documentation_requirements_json = Column(JSON, nullable=False, default=list)

    is_ai_generated = Column(Boolean, nullable=False, default=True)
    validation_status = Column(String(32), nullable=False, default="validated")
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    project = relationship("ProjectWorkspace", back_populates="plans")


class ProjectMilestone(Base):
    """Development milestone within a student's project."""

    __tablename__ = "project_milestones"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    project_id = Column(
        String(36),
        ForeignKey("project_workspaces.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    order_index = Column(Integer, nullable=False, default=1)
    title = Column(String(220), nullable=False)
    description = Column(Text, nullable=True)
    status = Column(String(32), nullable=False, default="pending")  # pending | in_progress | completed | blocked
    due_label = Column(String(80), nullable=True)
    completed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    project = relationship("ProjectWorkspace", back_populates="milestones")
    tasks = relationship(
        "ProjectTask",
        back_populates="milestone",
        cascade="all, delete-orphan",
        order_by="ProjectTask.order_index.asc()",
    )


class ProjectTask(Base):
    """Granular task inside a project milestone."""

    __tablename__ = "project_tasks"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    project_id = Column(
        String(36),
        ForeignKey("project_workspaces.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    milestone_id = Column(
        String(36),
        ForeignKey("project_milestones.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    order_index = Column(Integer, nullable=False, default=1)
    title = Column(String(220), nullable=False)
    description = Column(Text, nullable=True)
    priority = Column(String(24), nullable=False, default="medium")  # low | medium | high
    status = Column(String(32), nullable=False, default="todo")  # todo | in_progress | blocked | done
    blocker_note = Column(Text, nullable=True)
    evidence_note = Column(Text, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    milestone = relationship("ProjectMilestone", back_populates="tasks")


class ProjectMentorConversation(Base):
    """Project-scoped mentor conversation container owned by the student."""

    __tablename__ = "project_mentor_conversations"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    project_id = Column(
        String(36),
        ForeignKey("project_workspaces.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False, default="Project Mentor Session")
    summary_text = Column(Text, nullable=True)
    summarized_count = Column(Integer, nullable=False, default=0)
    message_count = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    project = relationship("ProjectWorkspace", back_populates="mentor_conversations")
    messages = relationship(
        "ProjectMentorMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="ProjectMentorMessage.created_at.asc()",
    )


class ProjectMentorMessage(Base):
    """Persists project mentor turns with guidance mode & evidence citations."""

    __tablename__ = "project_mentor_messages"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    conversation_id = Column(
        String(36),
        ForeignKey("project_mentor_conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    project_id = Column(
        String(36),
        ForeignKey("project_workspaces.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(24), nullable=False)  # user | assistant
    mode = Column(String(32), nullable=False, default="guidance")  # guidance | debug | architecture | technology
    content = Column(Text, nullable=False)
    evidence_references_json = Column(JSON, nullable=False, default=list)
    limitations_json = Column(JSON, nullable=False, default=list)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)

    conversation = relationship("ProjectMentorConversation", back_populates="messages")


class ProjectGithubReview(Base):
    """Read-only GitHub repository review distinguishing verified repo facts from automated findings."""

    __tablename__ = "project_github_reviews"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    project_id = Column(
        String(36),
        ForeignKey("project_workspaces.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    github_repository_id = Column(
        Integer,
        ForeignKey("github_repositories.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    repo_full_name = Column(String(300), nullable=False)
    files_inspected_count = Column(Integer, nullable=False, default=0)
    verified_repo_facts_json = Column(JSON, nullable=False, default=dict)
    automated_observations_json = Column(JSON, nullable=False, default=list)
    findings_json = Column(JSON, nullable=False, default=list)
    limitations_json = Column(JSON, nullable=False, default=list)
    review_summary = Column(Text, nullable=False)
    is_ai_generated = Column(Boolean, nullable=False, default=True)
    execution_verified = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)

    project = relationship("ProjectWorkspace", back_populates="github_reviews")


class ProjectRecommendationRecord(Base):
    """Persists shown project recommendations per student to enforce cross-session deduplication."""

    __tablename__ = "project_recommendation_records"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()), index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(240), nullable=False)
    normalized_title = Column(String(240), nullable=False, index=True)
    concept_fingerprint = Column(String(240), nullable=False, index=True)
    application_domain = Column(String(120), nullable=True)
    architecture_pattern = Column(String(120), nullable=True)
    target_role = Column(String(150), nullable=True)
    difficulty = Column(String(32), nullable=True)
    tech_stack_json = Column(JSON, nullable=False, default=list)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
