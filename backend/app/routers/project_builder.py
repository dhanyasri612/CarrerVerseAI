from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.schemas.project_builder import (
    GithubProjectReviewRequest,
    GithubProjectReviewResponse,
    ProjectCreateRequest,
    ProjectDetailResponse,
    ProjectMentorChatRequest,
    ProjectMentorChatResponse,
    ProjectMentorHistoryResponse,
    ProjectMilestoneCreateRequest,
    ProjectMilestoneResponse,
    ProjectMilestoneUpdateRequest,
    ProjectPlanGenerateRequest,
    ProjectRecommendationRequest,
    ProjectRecommendationsResponse,
    ProjectStatusUpdateRequest,
    ProjectSummaryResponse,
    ProjectTaskCreateRequest,
    ProjectTaskResponse,
    ProjectTaskUpdateRequest,
)
from app.services.project_builder.github_review_service import (
    list_project_github_reviews,
    review_github_repository_for_project,
)
from app.services.project_builder.mentor_service import (
    chat_with_project_mentor,
    get_project_mentor_history,
)
from app.services.project_builder.planner_service import generate_and_persist_project_plan
from app.services.project_builder.progress_service import (
    create_milestone,
    create_project_workspace,
    create_task,
    get_project_detail,
    list_student_projects,
    update_milestone,
    update_project_status,
    update_task,
)
from app.services.project_builder.recommendation_service import generate_project_recommendations

router = APIRouter(
    prefix="/api/v1/project-builder",
    tags=["AI Project Builder & Mentor"],
)


@router.post("/recommendations", response_model=ProjectRecommendationsResponse)
def recommend_projects(
    payload: ProjectRecommendationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate evidence-backed project recommendations tailored to the student."""
    return generate_project_recommendations(db=db, user=current_user, req=payload)


@router.post("/projects", response_model=ProjectDetailResponse)
def create_project(
    payload: ProjectCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a new student-owned project workspace."""
    return create_project_workspace(db=db, user=current_user, payload=payload)


@router.get("/projects", response_model=List[ProjectSummaryResponse])
def get_projects(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List projects owned by the authenticated student with factual progress counts."""
    return list_student_projects(db=db, user=current_user)


@router.get("/projects/{project_id}", response_model=ProjectDetailResponse)
def get_project(
    project_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Fetch complete details, plan, milestones, tasks, and factual progress for an owned project."""
    return get_project_detail(db=db, user=current_user, project_id=project_id)


@router.patch("/projects/{project_id}/status", response_model=ProjectDetailResponse)
def patch_project_status(
    project_id: str,
    payload: ProjectStatusUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update project status, authorized repository link, or active blockers."""
    return update_project_status(db=db, user=current_user, project_id=project_id, payload=payload)


@router.post("/projects/{project_id}/plan", response_model=ProjectDetailResponse)
def generate_project_plan(
    project_id: str,
    payload: ProjectPlanGenerateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate, validate, and persist a structured project plan with milestones and tasks."""
    return generate_and_persist_project_plan(
        db=db,
        user=current_user,
        project_id=project_id,
        payload=payload,
    )


@router.post("/projects/{project_id}/milestones", response_model=ProjectMilestoneResponse)
def add_milestone(
    project_id: str,
    payload: ProjectMilestoneCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Add a milestone to an owned project."""
    return create_milestone(db=db, user=current_user, project_id=project_id, payload=payload)


@router.patch("/projects/{project_id}/milestones/{milestone_id}", response_model=ProjectMilestoneResponse)
def patch_milestone(
    project_id: str,
    milestone_id: str,
    payload: ProjectMilestoneUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update an owned milestone status or details."""
    return update_milestone(
        db=db,
        user=current_user,
        project_id=project_id,
        milestone_id=milestone_id,
        payload=payload,
    )


@router.post(
    "/projects/{project_id}/milestones/{milestone_id}/tasks",
    response_model=ProjectTaskResponse,
)
def add_task(
    project_id: str,
    milestone_id: str,
    payload: ProjectTaskCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Add a task under an owned project milestone."""
    return create_task(
        db=db,
        user=current_user,
        project_id=project_id,
        milestone_id=milestone_id,
        payload=payload,
    )


@router.patch("/projects/{project_id}/tasks/{task_id}", response_model=ProjectTaskResponse)
def patch_task(
    project_id: str,
    task_id: str,
    payload: ProjectTaskUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update task status, blocker note, or completion evidence note."""
    return update_task(
        db=db,
        user=current_user,
        project_id=project_id,
        task_id=task_id,
        payload=payload,
    )


@router.post("/projects/{project_id}/mentor/chat", response_model=ProjectMentorChatResponse)
def mentor_chat(
    project_id: str,
    payload: ProjectMentorChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Chat with the project-specific AI Mentor."""
    return chat_with_project_mentor(db=db, user=current_user, project_id=project_id, req=payload)


@router.get("/projects/{project_id}/mentor/history", response_model=ProjectMentorHistoryResponse)
def mentor_history(
    project_id: str,
    conversation_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve persisted mentor conversations and messages for an owned project."""
    return get_project_mentor_history(
        db=db,
        user=current_user,
        project_id=project_id,
        conversation_id=conversation_id,
    )


@router.post("/projects/{project_id}/reviews/github", response_model=GithubProjectReviewResponse)
def run_github_review(
    project_id: str,
    payload: GithubProjectReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run a read-only architectural, security, and testing review on an authorized GitHub repository."""
    return review_github_repository_for_project(
        db=db,
        user=current_user,
        project_id=project_id,
        payload=payload,
    )


@router.get("/projects/{project_id}/reviews", response_model=List[GithubProjectReviewResponse])
def get_github_reviews(
    project_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List persisted GitHub review results for an owned project."""
    return list_project_github_reviews(db=db, user=current_user, project_id=project_id)
