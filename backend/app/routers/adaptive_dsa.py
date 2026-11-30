from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.services.adaptive_dsa_service import (
    ask_adaptive_dsa_tutor,
    generate_adaptive_dsa_problem,
    get_adaptive_dsa_overview,
    get_student_adaptive_problem,
    run_adaptive_problem,
    save_problem_draft,
    submit_adaptive_problem,
)

router = APIRouter(prefix="/ai/dsa-practice", tags=["AI Adaptive DSA Practice Room"])


class GenerateAdaptiveProblemRequest(BaseModel):
    mode: str = Field(default="learn_unsolved", pattern="^(learn_unsolved|test_mastery)$")
    topic: Optional[str] = None
    difficulty: Optional[str] = None


class SaveDraftRequest(BaseModel):
    language: str = "python"
    code: str = ""


class RunAdaptiveCodeRequest(BaseModel):
    language: str = "python"
    code: str = Field(..., min_length=1)


class SubmitAdaptiveCodeRequest(BaseModel):
    language: str = "python"
    code: str = Field(..., min_length=1)
    hints_used: int = 0
    time_taken_sec: Optional[int] = None


class TutorRequest(BaseModel):
    action_type: str = "hint"
    message: str = ""
    code: str = ""
    language: str = "python"


@router.get("/overview")
def adaptive_dsa_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_adaptive_dsa_overview(db, current_user)


@router.post("/generate")
def generate_problem(
    payload: GenerateAdaptiveProblemRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return generate_adaptive_dsa_problem(
        db=db,
        user=current_user,
        mode=payload.mode,
        topic=payload.topic,
        difficulty=payload.difficulty,
    )


@router.get("/problems/{problem_id}")
def get_problem(
    problem_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_student_adaptive_problem(db, current_user, problem_id)


@router.put("/problems/{problem_id}/draft")
def update_draft(
    problem_id: int,
    payload: SaveDraftRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return save_problem_draft(db, current_user, problem_id, payload.language, payload.code)


@router.post("/problems/{problem_id}/run")
def run_code(
    problem_id: int,
    payload: RunAdaptiveCodeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return run_adaptive_problem(db, current_user, problem_id, payload.language, payload.code)


@router.post("/problems/{problem_id}/submit")
def submit_code(
    problem_id: int,
    payload: SubmitAdaptiveCodeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return submit_adaptive_problem(
        db=db,
        user=current_user,
        problem_id=problem_id,
        language=payload.language,
        code=payload.code,
        hints_used=payload.hints_used,
        time_taken_sec=payload.time_taken_sec,
    )


@router.post("/problems/{problem_id}/tutor")
def tutor_chat(
    problem_id: int,
    payload: TutorRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return ask_adaptive_dsa_tutor(
        db=db,
        user=current_user,
        problem_id=problem_id,
        action_type=payload.action_type,
        message=payload.message,
        code=payload.code,
        language=payload.language,
    )
