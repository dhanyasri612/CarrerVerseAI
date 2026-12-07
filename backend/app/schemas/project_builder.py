from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator

DIFFICULTY_LEVEL = Literal["beginner", "intermediate", "advanced"]
PROJECT_STATUS = Literal["planned", "in_progress", "review_ready", "completed", "paused"]
MILESTONE_STATUS = Literal["pending", "in_progress", "completed", "blocked"]
TASK_STATUS = Literal["todo", "in_progress", "blocked", "done"]
TASK_PRIORITY = Literal["low", "medium", "high"]
MENTOR_MODE = Literal["guidance", "debug", "architecture", "technology"]
PROVENANCE_TIER = Literal[
    "verified_evidence",
    "self_reported",
    "ai_generated_assessment",
    "missing_or_unavailable",
]
FINDING_SEVERITY = Literal["info", "low", "medium", "high", "critical"]


def _require_non_blank(val: str, field_name: str = "Value") -> str:
    cleaned = (val or "").strip()
    if not cleaned:
        raise ValueError(f"{field_name} cannot be blank.")
    return cleaned


# ── Evidence & Grounding ────────────────────────────────────────────────────

class ProjectEvidenceReference(BaseModel):
    source_module: str
    record_id: Optional[str] = None
    title: str
    verification_tier: PROVENANCE_TIER
    summary: str


# ── Feature A: Recommendations ──────────────────────────────────────────────

class ProjectRecommendationRequest(BaseModel):
    target_role: Optional[str] = Field(None, max_length=150)
    difficulty: Optional[Literal["beginner", "intermediate", "advanced", "mixed"]] = None
    domain: Optional[str] = Field(None, max_length=120)
    focus_skills: List[str] = Field(default_factory=list, max_length=15)
    preferred_technologies: List[str] = Field(default_factory=list, max_length=15)
    exclude_titles: List[str] = Field(default_factory=list, max_length=60)
    generate_more: bool = False
    count: int = Field(8, ge=1, le=12)


class RecommendedProjectItem(BaseModel):
    title: str
    description: str
    problem_statement: str
    problem_being_solved: str = ""
    real_world_use_case: str = ""
    target_users: str = ""
    learning_objectives: List[str] = Field(default_factory=list)
    required_skills: List[str] = Field(default_factory=list)
    required_prerequisites: List[str] = Field(default_factory=list)
    recommended_tech_stack: List[str] = Field(default_factory=list)
    expected_difficulty: DIFFICULTY_LEVEL
    estimated_effort: str
    why_relevant: str
    why_valuable: str = ""
    role_and_level_fit: str = ""
    application_domain: str = "General Software"
    architecture_pattern: str = "Modular Service"
    expected_engineering_challenges: List[str] = Field(default_factory=list)
    skills_demonstrated: List[str] = Field(default_factory=list)
    expected_deliverables: List[str] = Field(default_factory=list)
    suggested_advanced_extensions: List[str] = Field(default_factory=list)
    grounded_skill_gaps: List[str] = Field(default_factory=list)


class ProjectRecommendationsResponse(BaseModel):
    target_role: Optional[str] = None
    recommendations: List[RecommendedProjectItem] = Field(default_factory=list)
    evidence_references: List[ProjectEvidenceReference] = Field(default_factory=list)
    limitations: List[str] = Field(default_factory=list)
    is_ai_generated: bool = True
    fallback_used: bool = False
    generated_count: int = 0
    deduplicated_count: int = 0
    provider_status: str = "ai_generated"
    provider_error: Optional[str] = None
    applied_filters: Dict[str, Any] = Field(default_factory=dict)


# ── Feature B & E: Project CRUD, Plan, Milestones, Tasks, Progress ──────────

class ProjectCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=220)
    description: str = Field(..., min_length=5, max_length=3000)
    problem_statement: Optional[str] = Field(None, max_length=3000)
    target_role: Optional[str] = Field(None, max_length=150)
    difficulty: DIFFICULTY_LEVEL = "intermediate"
    tech_stack: List[str] = Field(default_factory=list, max_length=20)
    learning_objectives: List[str] = Field(default_factory=list, max_length=15)
    required_skills: List[str] = Field(default_factory=list, max_length=20)
    expected_deliverables: List[str] = Field(default_factory=list, max_length=15)
    estimated_effort: Optional[str] = Field(None, max_length=120)
    why_relevant: Optional[str] = Field(None, max_length=1500)
    github_repository_id: Optional[int] = Field(None, ge=1)

    @field_validator("title", "description")
    @classmethod
    def validate_non_blank(cls, v: str) -> str:
        return _require_non_blank(v, "Field")


class ProjectStatusUpdateRequest(BaseModel):
    status: Optional[PROJECT_STATUS] = None
    github_repository_id: Optional[int] = Field(None, ge=1)
    blockers: Optional[List[str]] = Field(None, max_length=20)


class ProjectTaskCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=220)
    description: Optional[str] = Field(None, max_length=1500)
    priority: TASK_PRIORITY = "medium"

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        return _require_non_blank(v, "Task title")


class ProjectTaskUpdateRequest(BaseModel):
    status: Optional[TASK_STATUS] = None
    title: Optional[str] = Field(None, min_length=2, max_length=220)
    description: Optional[str] = Field(None, max_length=1500)
    priority: Optional[TASK_PRIORITY] = None
    blocker_note: Optional[str] = Field(None, max_length=1000)
    evidence_note: Optional[str] = Field(None, max_length=1000)


class ProjectMilestoneCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=220)
    description: Optional[str] = Field(None, max_length=1500)
    due_label: Optional[str] = Field(None, max_length=80)

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        return _require_non_blank(v, "Milestone title")


class ProjectMilestoneUpdateRequest(BaseModel):
    status: Optional[MILESTONE_STATUS] = None
    title: Optional[str] = Field(None, min_length=2, max_length=220)
    description: Optional[str] = Field(None, max_length=1500)
    due_label: Optional[str] = Field(None, max_length=80)


class ProjectTaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    project_id: str
    milestone_id: str
    order_index: int
    title: str
    description: Optional[str] = None
    priority: str
    status: str
    blocker_note: Optional[str] = None
    evidence_note: Optional[str] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class ProjectMilestoneResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    project_id: str
    order_index: int
    title: str
    description: Optional[str] = None
    status: str
    due_label: Optional[str] = None
    completed_at: Optional[datetime] = None
    tasks: List[ProjectTaskResponse] = Field(default_factory=list)


class ProjectPlanGenerateRequest(BaseModel):
    regenerate: bool = False
    additional_constraints: Optional[str] = Field(None, max_length=1200)


class ProjectPlanResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    project_id: str
    version: int
    functional_requirements: List[str] = Field(default_factory=list)
    non_functional_requirements: List[str] = Field(default_factory=list)
    architecture_summary: str
    architecture_components: List[Dict[str, Any]] = Field(default_factory=list)
    tech_stack_justification: List[Dict[str, Any]] = Field(default_factory=list)
    database_design: List[Dict[str, Any]] = Field(default_factory=list)
    api_module_breakdown: List[Dict[str, Any]] = Field(default_factory=list)
    testing_requirements: List[str] = Field(default_factory=list)
    deployment_suggestions: List[str] = Field(default_factory=list)
    documentation_requirements: List[str] = Field(default_factory=list)
    is_ai_generated: bool = True
    validation_status: str
    created_at: datetime


class ProjectProgressSummary(BaseModel):
    total_milestones: int = 0
    completed_milestones: int = 0
    total_tasks: int = 0
    completed_tasks: int = 0
    in_progress_tasks: int = 0
    blocked_tasks: int = 0
    pending_tasks: int = 0
    active_blockers: List[str] = Field(default_factory=list)
    mentor_interactions_count: int = 0
    github_reviews_count: int = 0
    latest_review_at: Optional[datetime] = None
    note: str = "Counts reflect persisted milestone, task, mentor, and review records."


class ProjectSummaryResponse(BaseModel):
    id: str
    title: str
    description: str
    target_role: Optional[str] = None
    difficulty: str
    status: str
    tech_stack: List[str] = Field(default_factory=list)
    estimated_effort: Optional[str] = None
    github_repository_id: Optional[int] = None
    progress: ProjectProgressSummary
    created_at: datetime
    updated_at: datetime


class ProjectDetailResponse(BaseModel):
    id: str
    title: str
    description: str
    problem_statement: Optional[str] = None
    target_role: Optional[str] = None
    difficulty: str
    status: str
    tech_stack: List[str] = Field(default_factory=list)
    learning_objectives: List[str] = Field(default_factory=list)
    required_skills: List[str] = Field(default_factory=list)
    expected_deliverables: List[str] = Field(default_factory=list)
    estimated_effort: Optional[str] = None
    why_relevant: Optional[str] = None
    github_repository_id: Optional[int] = None
    blockers: List[str] = Field(default_factory=list)
    evidence_references: List[ProjectEvidenceReference] = Field(default_factory=list)
    latest_plan: Optional[ProjectPlanResponse] = None
    milestones: List[ProjectMilestoneResponse] = Field(default_factory=list)
    progress: ProjectProgressSummary
    created_at: datetime
    updated_at: datetime


# ── Feature C: AI Project Mentor ────────────────────────────────────────────

class ProjectMentorChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=3000)
    mode: MENTOR_MODE = "guidance"
    response_depth: Literal[
        "concise",
        "detailed",
        "example",
        "code",
        "alternatives",
        "tradeoffs",
        "next_step",
    ] = "concise"
    conversation_id: Optional[str] = Field(None, max_length=64)
    code_snippet: Optional[str] = Field(None, max_length=6000)
    error_message: Optional[str] = Field(None, max_length=2500)
    language: str = Field("en", max_length=16)

    @field_validator("message")
    @classmethod
    def validate_msg(cls, v: str) -> str:
        return _require_non_blank(v, "Message")


class ProjectMentorMessageItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    conversation_id: str
    role: str
    mode: str
    content: str
    evidence_references: List[ProjectEvidenceReference] = Field(default_factory=list)
    limitations: List[str] = Field(default_factory=list)
    created_at: datetime


class ProjectMentorChatResponse(BaseModel):
    project_id: str
    conversation_id: str
    message_id: str
    mode: str
    response_depth: str = "concise"
    assistant_message: str
    project_stage: str = "Feature implementation"
    student_level: DIFFICULTY_LEVEL = "intermediate"
    next_step_suggestions: List[str] = Field(default_factory=list)
    progressive_actions: List[str] = Field(default_factory=list)
    evidence_references: List[ProjectEvidenceReference] = Field(default_factory=list)
    limitations: List[str] = Field(default_factory=list)
    fallback_used: bool = False


class ProjectMentorHistoryResponse(BaseModel):
    project_id: str
    conversations: List[Dict[str, Any]] = Field(default_factory=list)
    messages: List[ProjectMentorMessageItem] = Field(default_factory=list)


# ── Feature D: GitHub Project Review ────────────────────────────────────────

class GithubProjectReviewRequest(BaseModel):
    repository_id: Optional[int] = Field(None, ge=1)
    sync_if_missing: bool = False
    focus_areas: List[str] = Field(default_factory=list, max_length=10)


class GithubReviewFinding(BaseModel):
    category: str
    severity: FINDING_SEVERITY
    title: str
    evidence_file: Optional[str] = None
    explanation: str
    suggested_improvement: str
    observation_type: Literal["verified_static_check", "ai_code_observation"] = "ai_code_observation"


class GithubProjectReviewResponse(BaseModel):
    id: str
    project_id: str
    github_repository_id: int
    repo_full_name: str
    files_inspected_count: int
    verified_repo_facts: Dict[str, Any] = Field(default_factory=dict)
    automated_observations: List[str] = Field(default_factory=list)
    findings: List[GithubReviewFinding] = Field(default_factory=list)
    limitations: List[str] = Field(default_factory=list)
    review_summary: str
    is_ai_generated: bool = True
    execution_verified: bool = False
    created_at: datetime
