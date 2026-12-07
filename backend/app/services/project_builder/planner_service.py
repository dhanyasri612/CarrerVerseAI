"""
Structured AI Project Plan Generator & Transactional Persistence Service.

Generates requirements, architecture, tech stack justification, DB design,
API/module breakdown, milestones, tasks, testing, deployment, and docs,
validating strict Pydantic schemas before saving to PostgreSQL/SQLite.
"""

import logging
from typing import Any, Dict, List, Optional

from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from typing_extensions import TypedDict

from app.ai.providers.factory import get_model_provider
from app.models.project_builder import (
    ProjectMilestone,
    ProjectPlan,
    ProjectTask,
    ProjectWorkspace,
)
from app.models.user import User
from app.schemas.project_builder import (
    ProjectDetailResponse,
    ProjectPlanGenerateRequest,
)
from app.services.project_builder.progress_service import get_project_detail
from app.services.project_builder.security import (
    enforce_project_builder_rate_limit,
    get_owned_project,
    parse_llm_json,
    sanitize_untrusted_text,
)

logger = logging.getLogger("careerverse.project_builder.planner")


class _GeneratedTaskSpec(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    description: str = ""
    priority: str = "medium"


class _GeneratedMilestoneSpec(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    description: str = ""
    due_label: str = "Phase"
    tasks: List[_GeneratedTaskSpec] = Field(default_factory=list, min_length=1)


class _ValidatedPlanSpec(BaseModel):
    functional_requirements: List[str] = Field(..., min_length=2)
    non_functional_requirements: List[str] = Field(..., min_length=2)
    architecture_summary: str = Field(..., min_length=10)
    architecture_components: List[Dict[str, Any]] = Field(default_factory=list)
    tech_stack_justification: List[Dict[str, Any]] = Field(default_factory=list)
    database_design: List[Dict[str, Any]] = Field(default_factory=list)
    api_module_breakdown: List[Dict[str, Any]] = Field(default_factory=list)
    milestones: List[_GeneratedMilestoneSpec] = Field(..., min_length=2)
    testing_requirements: List[str] = Field(default_factory=list)
    deployment_suggestions: List[str] = Field(default_factory=list)
    documentation_requirements: List[str] = Field(default_factory=list)


class _PlanGraphState(TypedDict, total=False):
    project_context: Dict[str, Any]
    constraints: Optional[str]
    plan_spec: _ValidatedPlanSpec
    fallback_used: bool


_PLAN_SYSTEM_PROMPT = """You are a Senior Software Architect designing an implementation blueprint for a student project.
Keep every string concise (1-2 crisp sentences), limit arrays to 3-4 items, include 3-4 milestones with 2-3 tasks each, and escape all quotes properly so JSON never truncates.
Return STRICT valid JSON object ONLY (no markdown, no explanation) conforming to this exact shape:
{
  "functional_requirements": ["string", "string", "string"],
  "non_functional_requirements": ["string", "string", "string"],
  "architecture_summary": "concise multi-sentence system design overview",
  "architecture_components": [{"name": "string", "responsibility": "string"}],
  "tech_stack_justification": [{"technology": "string", "why": "string"}],
  "database_design": [{"table": "string", "purpose": "string", "key_columns": ["string"]}],
  "api_module_breakdown": [{"endpoint_or_module": "string", "responsibility": "string"}],
  "milestones": [
    {
      "title": "Milestone title",
      "description": "Milestone objective",
      "due_label": "Phase 1",
      "tasks": [{"title": "Concrete task title", "description": "How to verify", "priority": "high | medium | low"}]
    }
  ],
  "testing_requirements": ["string"],
  "deployment_suggestions": ["string"],
  "documentation_requirements": ["string"]
}
Every milestone must contain concrete, incremental student tasks."""


def _deterministic_plan_fallback(project: ProjectWorkspace) -> _ValidatedPlanSpec:
    stack = project.tech_stack_json or ["Python", "FastAPI", "PostgreSQL"]
    role = project.target_role or "Software Engineer"
    return _ValidatedPlanSpec(
        functional_requirements=[
            f"Core workflows fulfilling: {project.title}",
            "Authenticated user access control with strict ownership validation",
            "Input validation and structured error responses across all APIs/modules",
        ],
        non_functional_requirements=[
            "Modular separation between routing, business logic, and persistence layers",
            "Safe secret handling via environment variables (zero committed credentials)",
            "Predictable response latency and clean logging without sensitive leaks",
        ],
        architecture_summary=(
            f"Three-tier modular architecture using {', '.join(stack[:4])} tailored for {role} best practices: "
            "API/interface layer -> domain service layer -> relational persistence."
        ),
        architecture_components=[
            {"name": "API / Interface Layer", "responsibility": "Request validation, auth, HTTP/CLI dispatch"},
            {"name": "Domain Service Layer", "responsibility": "Business rules, state transitions, error handling"},
            {"name": "Persistence Layer", "responsibility": "Normalized tables, foreign keys, transactional commits"},
        ],
        tech_stack_justification=[
            {"technology": tech, "reason": f"Selected for reliability and alignment with {project.title}"}
            for tech in stack[:4]
        ],
        database_design=[
            {
                "table": "primary_entities",
                "columns": ["id (PK)", "user_id (FK)", "status", "payload_json", "created_at", "updated_at"],
                "notes": "Indexed on user_id for fast owner-scoped queries",
            }
        ],
        api_module_breakdown=[
            {"module": "core_routes", "purpose": "Create, read, update, and status transition operations"},
            {"module": "domain_service", "purpose": "Validation, orchestration, and invariant enforcement"},
        ],
        milestones=[
            _GeneratedMilestoneSpec(
                title="Milestone 1: Foundations, Schema & Auth",
                description="Initialize repository structure, environment config, and database schema.",
                due_label="Phase 1",
                tasks=[
                    _GeneratedTaskSpec(title="Initialize repository & dependency manifest", priority="high"),
                    _GeneratedTaskSpec(title="Design database models and ownership foreign keys", priority="high"),
                    _GeneratedTaskSpec(title="Add .env.example and README quickstart", priority="medium"),
                ],
            ),
            _GeneratedMilestoneSpec(
                title="Milestone 2: Core Domain Services & APIs",
                description="Implement primary features with Pydantic/input validation and error handling.",
                due_label="Phase 2",
                tasks=[
                    _GeneratedTaskSpec(title="Implement service layer business rules", priority="high"),
                    _GeneratedTaskSpec(title="Expose authenticated endpoints / module entrypoints", priority="high"),
                ],
            ),
            _GeneratedMilestoneSpec(
                title="Milestone 3: Testing, Documentation & Deployment Prep",
                description="Verify critical behavior with unit/integration tests and deployment instructions.",
                due_label="Phase 3",
                tasks=[
                    _GeneratedTaskSpec(title="Write unit & integration tests (happy + failure cases)", priority="high"),
                    _GeneratedTaskSpec(title="Finalize architecture notes and deployment guide", priority="medium"),
                ],
            ),
        ],
        testing_requirements=[
            "Unit tests for validation, authorization, and edge cases",
            "Integration tests covering CRUD workflows and failure recovery",
        ],
        deployment_suggestions=[
            "Containerize with a minimal Dockerfile and non-root runtime user",
            "Configure environment variables and health-check probes",
        ],
        documentation_requirements=[
            "README covering architecture diagram, local setup, environment variables, and API contracts",
            "Inline docstrings on public service functions and modules",
        ],
    )


def generate_and_persist_project_plan(
    db: Session,
    user: User,
    project_id: str,
    payload: ProjectPlanGenerateRequest,
) -> ProjectDetailResponse:
    enforce_project_builder_rate_limit(user.id)
    project = get_owned_project(db, user, project_id)

    def node_generate(state: _PlanGraphState) -> _PlanGraphState:
        pctx = state["project_context"]
        constraints = state.get("constraints") or "None"
        user_prompt = (
            f"Project Title: {pctx['title']}\n"
            f"Difficulty: {pctx['difficulty']}\n"
            f"Target Role: {pctx['target_role']}\n"
            f"Description: {pctx['description']}\n"
            f"Problem Statement: {pctx['problem_statement']}\n"
            f"Preferred Tech Stack: {pctx['tech_stack']}\n"
            f"Additional Constraints: {constraints}\n\n"
            "Generate a complete, realistic project blueprint with functional/non-functional requirements, "
            "architecture, stack justification, database tables, API/module breakdown, 3-5 milestones with tasks, "
            "testing, deployment, and documentation requirements."
        )

        fallback_used = False
        try:
            provider = get_model_provider()
            if hasattr(provider, "generate_text"):
                resp = provider.generate_text(
                    system_prompt=_PLAN_SYSTEM_PROMPT,
                    user_message=user_prompt,
                    temperature=0.35,
                    max_completion_tokens=3600,
                )
            else:
                resp = provider.generate(
                    system_prompt=_PLAN_SYSTEM_PROMPT,
                    user_message=user_prompt,
                    max_completion_tokens=3600,
                )
            raw_json = parse_llm_json(getattr(resp, "content", ""))
            spec = _ValidatedPlanSpec.model_validate(raw_json)
        except Exception as exc:
            logger.warning("Project plan generation fallback triggered: %s", exc)
            fallback_used = True
            spec = _deterministic_plan_fallback(project)

        return {"plan_spec": spec, "fallback_used": fallback_used}

    graph = StateGraph(_PlanGraphState)
    graph.add_node("generate_plan", node_generate)
    graph.add_edge(START, "generate_plan")
    graph.add_edge("generate_plan", END)

    final_state: _PlanGraphState = graph.compile().invoke(
        {
            "project_context": {
                "title": project.title,
                "difficulty": project.difficulty,
                "target_role": project.target_role or "Software Engineer",
                "description": sanitize_untrusted_text(project.description, 1500),
                "problem_statement": sanitize_untrusted_text(project.problem_statement or "", 1000),
                "tech_stack": project.tech_stack_json or [],
            },
            "constraints": sanitize_untrusted_text(payload.additional_constraints, 800)
            if payload.additional_constraints
            else None,
        }
    )

    spec: _ValidatedPlanSpec = final_state["plan_spec"]
    existing_version = (
        db.query(ProjectPlan)
        .filter(ProjectPlan.project_id == project.id, ProjectPlan.user_id == user.id)
        .count()
    )

    plan_row = ProjectPlan(
        project_id=project.id,
        user_id=user.id,
        version=existing_version + 1,
        functional_requirements_json=spec.functional_requirements,
        non_functional_requirements_json=spec.non_functional_requirements,
        architecture_summary=spec.architecture_summary,
        architecture_components_json=spec.architecture_components,
        tech_stack_justification_json=spec.tech_stack_justification,
        database_design_json=spec.database_design,
        api_module_breakdown_json=spec.api_module_breakdown,
        testing_requirements_json=spec.testing_requirements,
        deployment_suggestions_json=spec.deployment_suggestions,
        documentation_requirements_json=spec.documentation_requirements,
        is_ai_generated=True,
        validation_status="validated_fallback" if final_state.get("fallback_used") else "validated",
    )
    db.add(plan_row)

    # Persist milestones/tasks if none exist yet OR regenerate=True explicitly requested
    existing_milestones = (
        db.query(ProjectMilestone)
        .filter(ProjectMilestone.project_id == project.id, ProjectMilestone.user_id == user.id)
        .count()
    )
    if existing_milestones == 0 or payload.regenerate:
        if payload.regenerate and existing_milestones > 0:
            db.query(ProjectTask).filter(
                ProjectTask.project_id == project.id, ProjectTask.user_id == user.id
            ).delete()
            db.query(ProjectMilestone).filter(
                ProjectMilestone.project_id == project.id, ProjectMilestone.user_id == user.id
            ).delete()
            db.flush()

        for m_idx, m_spec in enumerate(spec.milestones, start=1):
            m_row = ProjectMilestone(
                project_id=project.id,
                user_id=user.id,
                order_index=m_idx,
                title=sanitize_untrusted_text(m_spec.title, 220),
                description=sanitize_untrusted_text(m_spec.description, 1500),
                due_label=sanitize_untrusted_text(m_spec.due_label, 80),
                status="pending",
            )
            db.add(m_row)
            db.flush()

            for t_idx, t_spec in enumerate(m_spec.tasks, start=1):
                prio = t_spec.priority.lower() if t_spec.priority.lower() in ("low", "medium", "high") else "medium"
                db.add(
                    ProjectTask(
                        project_id=project.id,
                        milestone_id=m_row.id,
                        user_id=user.id,
                        order_index=t_idx,
                        title=sanitize_untrusted_text(t_spec.title, 220),
                        description=sanitize_untrusted_text(t_spec.description, 1500),
                        priority=prio,
                        status="todo",
                    )
                )

    db.commit()
    return get_project_detail(db, user, project.id)
