"""
Factual Project Progress & CRUD Management Service for AI Project Builder.

Derives all progress counts strictly from stored milestones, tasks,
user-entered blockers, mentor interaction counts, and GitHub review history.
Never fabricates completion percentages or unrecorded progress.
"""

from datetime import datetime
from typing import List, Optional

from sqlalchemy.orm import Session

from app.models.project_builder import (
    ProjectGithubReview,
    ProjectMentorMessage,
    ProjectMilestone,
    ProjectPlan,
    ProjectTask,
    ProjectWorkspace,
)
from app.models.user import User
from app.schemas.project_builder import (
    ProjectCreateRequest,
    ProjectDetailResponse,
    ProjectMilestoneCreateRequest,
    ProjectMilestoneResponse,
    ProjectMilestoneUpdateRequest,
    ProjectPlanResponse,
    ProjectProgressSummary,
    ProjectStatusUpdateRequest,
    ProjectSummaryResponse,
    ProjectTaskCreateRequest,
    ProjectTaskResponse,
    ProjectTaskUpdateRequest,
)
from app.services.project_builder.security import (
    ensure_project_builder_tables,
    get_owned_github_repo,
    get_owned_milestone,
    get_owned_project,
    get_owned_task,
    sanitize_untrusted_text,
)


def compute_project_progress(db: Session, project: ProjectWorkspace, user: User) -> ProjectProgressSummary:
    milestones = (
        db.query(ProjectMilestone)
        .filter(
            ProjectMilestone.project_id == project.id,
            ProjectMilestone.user_id == user.id,
        )
        .all()
    )
    tasks = (
        db.query(ProjectTask)
        .filter(
            ProjectTask.project_id == project.id,
            ProjectTask.user_id == user.id,
        )
        .all()
    )
    mentor_count = (
        db.query(ProjectMentorMessage)
        .filter(
            ProjectMentorMessage.project_id == project.id,
            ProjectMentorMessage.user_id == user.id,
        )
        .count()
    )
    reviews = (
        db.query(ProjectGithubReview)
        .filter(
            ProjectGithubReview.project_id == project.id,
            ProjectGithubReview.user_id == user.id,
        )
        .order_by(ProjectGithubReview.created_at.desc())
        .all()
    )

    blockers = list(project.blockers_json or [])
    for t in tasks:
        if t.status == "blocked" and t.blocker_note:
            note = f"{t.title}: {t.blocker_note}"
            if note not in blockers:
                blockers.append(note)

    return ProjectProgressSummary(
        total_milestones=len(milestones),
        completed_milestones=sum(1 for m in milestones if m.status == "completed"),
        total_tasks=len(tasks),
        completed_tasks=sum(1 for t in tasks if t.status == "done"),
        in_progress_tasks=sum(1 for t in tasks if t.status == "in_progress"),
        blocked_tasks=sum(1 for t in tasks if t.status == "blocked"),
        pending_tasks=sum(1 for t in tasks if t.status == "todo"),
        active_blockers=blockers,
        mentor_interactions_count=mentor_count,
        github_reviews_count=len(reviews),
        latest_review_at=reviews[0].created_at if reviews else None,
    )


def _plan_to_schema(plan: ProjectPlan) -> ProjectPlanResponse:
    return ProjectPlanResponse(
        id=plan.id,
        project_id=plan.project_id,
        version=plan.version,
        functional_requirements=plan.functional_requirements_json or [],
        non_functional_requirements=plan.non_functional_requirements_json or [],
        architecture_summary=plan.architecture_summary,
        architecture_components=plan.architecture_components_json or [],
        tech_stack_justification=plan.tech_stack_justification_json or [],
        database_design=plan.database_design_json or [],
        api_module_breakdown=plan.api_module_breakdown_json or [],
        testing_requirements=plan.testing_requirements_json or [],
        deployment_suggestions=plan.deployment_suggestions_json or [],
        documentation_requirements=plan.documentation_requirements_json or [],
        is_ai_generated=plan.is_ai_generated,
        validation_status=plan.validation_status,
        created_at=plan.created_at,
    )


def create_project_workspace(
    db: Session,
    user: User,
    payload: ProjectCreateRequest,
) -> ProjectDetailResponse:
    ensure_project_builder_tables()
    if payload.github_repository_id is not None:
        get_owned_github_repo(db, user, payload.github_repository_id)

    project = ProjectWorkspace(
        user_id=user.id,
        title=sanitize_untrusted_text(payload.title, 220),
        description=sanitize_untrusted_text(payload.description, 3000),
        problem_statement=sanitize_untrusted_text(payload.problem_statement, 3000) if payload.problem_statement else None,
        target_role=sanitize_untrusted_text(payload.target_role, 150) if payload.target_role else None,
        difficulty=payload.difficulty,
        status="planned",
        tech_stack_json=[sanitize_untrusted_text(s, 80) for s in payload.tech_stack],
        learning_objectives_json=[sanitize_untrusted_text(s, 220) for s in payload.learning_objectives],
        required_skills_json=[sanitize_untrusted_text(s, 80) for s in payload.required_skills],
        expected_deliverables_json=[sanitize_untrusted_text(s, 220) for s in payload.expected_deliverables],
        estimated_effort=sanitize_untrusted_text(payload.estimated_effort, 120) if payload.estimated_effort else None,
        why_relevant=sanitize_untrusted_text(payload.why_relevant, 1500) if payload.why_relevant else None,
        github_repository_id=payload.github_repository_id,
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return get_project_detail(db, user, project.id)


def list_student_projects(db: Session, user: User) -> List[ProjectSummaryResponse]:
    ensure_project_builder_tables()
    rows = (
        db.query(ProjectWorkspace)
        .filter(ProjectWorkspace.user_id == user.id)
        .order_by(ProjectWorkspace.updated_at.desc())
        .all()
    )
    return [
        ProjectSummaryResponse(
            id=p.id,
            title=p.title,
            description=p.description,
            target_role=p.target_role,
            difficulty=p.difficulty,
            status=p.status,
            tech_stack=p.tech_stack_json or [],
            estimated_effort=p.estimated_effort,
            github_repository_id=p.github_repository_id,
            progress=compute_project_progress(db, p, user),
            created_at=p.created_at,
            updated_at=p.updated_at,
        )
        for p in rows
    ]


def get_project_detail(db: Session, user: User, project_id: str) -> ProjectDetailResponse:
    project = get_owned_project(db, user, project_id)
    latest_plan = (
        db.query(ProjectPlan)
        .filter(ProjectPlan.project_id == project.id, ProjectPlan.user_id == user.id)
        .order_by(ProjectPlan.version.desc())
        .first()
    )
    milestones = (
        db.query(ProjectMilestone)
        .filter(ProjectMilestone.project_id == project.id, ProjectMilestone.user_id == user.id)
        .order_by(ProjectMilestone.order_index.asc())
        .all()
    )
    milestone_items: List[ProjectMilestoneResponse] = []
    for m in milestones:
        tasks = (
            db.query(ProjectTask)
            .filter(ProjectTask.milestone_id == m.id, ProjectTask.user_id == user.id)
            .order_by(ProjectTask.order_index.asc())
            .all()
        )
        milestone_items.append(
            ProjectMilestoneResponse(
                id=m.id,
                project_id=m.project_id,
                order_index=m.order_index,
                title=m.title,
                description=m.description,
                status=m.status,
                due_label=m.due_label,
                completed_at=m.completed_at,
                tasks=[ProjectTaskResponse.model_validate(t) for t in tasks],
            )
        )

    return ProjectDetailResponse(
        id=project.id,
        title=project.title,
        description=project.description,
        problem_statement=project.problem_statement,
        target_role=project.target_role,
        difficulty=project.difficulty,
        status=project.status,
        tech_stack=project.tech_stack_json or [],
        learning_objectives=project.learning_objectives_json or [],
        required_skills=project.required_skills_json or [],
        expected_deliverables=project.expected_deliverables_json or [],
        estimated_effort=project.estimated_effort,
        why_relevant=project.why_relevant,
        github_repository_id=project.github_repository_id,
        blockers=project.blockers_json or [],
        evidence_references=project.evidence_references_json or [],
        latest_plan=_plan_to_schema(latest_plan) if latest_plan else None,
        milestones=milestone_items,
        progress=compute_project_progress(db, project, user),
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


def update_project_status(
    db: Session,
    user: User,
    project_id: str,
    payload: ProjectStatusUpdateRequest,
) -> ProjectDetailResponse:
    project = get_owned_project(db, user, project_id)
    if payload.status is not None:
        project.status = payload.status
    if payload.github_repository_id is not None:
        get_owned_github_repo(db, user, payload.github_repository_id)
        project.github_repository_id = payload.github_repository_id
    if payload.blockers is not None:
        project.blockers_json = [sanitize_untrusted_text(b, 300) for b in payload.blockers if b.strip()]
    project.updated_at = datetime.utcnow()
    db.commit()
    return get_project_detail(db, user, project.id)


def create_milestone(
    db: Session,
    user: User,
    project_id: str,
    payload: ProjectMilestoneCreateRequest,
) -> ProjectMilestoneResponse:
    project = get_owned_project(db, user, project_id)
    count = (
        db.query(ProjectMilestone)
        .filter(ProjectMilestone.project_id == project.id, ProjectMilestone.user_id == user.id)
        .count()
    )
    m = ProjectMilestone(
        project_id=project.id,
        user_id=user.id,
        order_index=count + 1,
        title=sanitize_untrusted_text(payload.title, 220),
        description=sanitize_untrusted_text(payload.description, 1500) if payload.description else None,
        due_label=sanitize_untrusted_text(payload.due_label, 80) if payload.due_label else None,
        status="pending",
    )
    db.add(m)
    db.commit()
    db.refresh(m)
    return ProjectMilestoneResponse(
        id=m.id,
        project_id=m.project_id,
        order_index=m.order_index,
        title=m.title,
        description=m.description,
        status=m.status,
        due_label=m.due_label,
        completed_at=m.completed_at,
        tasks=[],
    )


def update_milestone(
    db: Session,
    user: User,
    project_id: str,
    milestone_id: str,
    payload: ProjectMilestoneUpdateRequest,
) -> ProjectMilestoneResponse:
    m = get_owned_milestone(db, user, project_id, milestone_id)
    if payload.title is not None:
        m.title = sanitize_untrusted_text(payload.title, 220)
    if payload.description is not None:
        m.description = sanitize_untrusted_text(payload.description, 1500)
    if payload.due_label is not None:
        m.due_label = sanitize_untrusted_text(payload.due_label, 80)
    if payload.status is not None:
        m.status = payload.status
        m.completed_at = datetime.utcnow() if payload.status == "completed" else None
    m.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(m)
    tasks = (
        db.query(ProjectTask)
        .filter(ProjectTask.milestone_id == m.id, ProjectTask.user_id == user.id)
        .order_by(ProjectTask.order_index.asc())
        .all()
    )
    return ProjectMilestoneResponse(
        id=m.id,
        project_id=m.project_id,
        order_index=m.order_index,
        title=m.title,
        description=m.description,
        status=m.status,
        due_label=m.due_label,
        completed_at=m.completed_at,
        tasks=[ProjectTaskResponse.model_validate(t) for t in tasks],
    )


def create_task(
    db: Session,
    user: User,
    project_id: str,
    milestone_id: str,
    payload: ProjectTaskCreateRequest,
) -> ProjectTaskResponse:
    m = get_owned_milestone(db, user, project_id, milestone_id)
    count = (
        db.query(ProjectTask)
        .filter(ProjectTask.milestone_id == m.id, ProjectTask.user_id == user.id)
        .count()
    )
    t = ProjectTask(
        project_id=m.project_id,
        milestone_id=m.id,
        user_id=user.id,
        order_index=count + 1,
        title=sanitize_untrusted_text(payload.title, 220),
        description=sanitize_untrusted_text(payload.description, 1500) if payload.description else None,
        priority=payload.priority,
        status="todo",
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return ProjectTaskResponse.model_validate(t)


def update_task(
    db: Session,
    user: User,
    project_id: str,
    task_id: str,
    payload: ProjectTaskUpdateRequest,
) -> ProjectTaskResponse:
    t = get_owned_task(db, user, project_id, task_id)
    if payload.title is not None:
        t.title = sanitize_untrusted_text(payload.title, 220)
    if payload.description is not None:
        t.description = sanitize_untrusted_text(payload.description, 1500)
    if payload.priority is not None:
        t.priority = payload.priority
    if payload.blocker_note is not None:
        t.blocker_note = sanitize_untrusted_text(payload.blocker_note, 1000)
    if payload.evidence_note is not None:
        t.evidence_note = sanitize_untrusted_text(payload.evidence_note, 1000)
    if payload.status is not None:
        t.status = payload.status
        t.completed_at = datetime.utcnow() if payload.status == "done" else None
    t.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(t)
    return ProjectTaskResponse.model_validate(t)
