from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.ai.errors import (
    AIConfigurationError,
    AIInvalidResponseError,
    AIProviderAuthenticationError,
    AIProviderError,
    AIProviderTimeoutError,
)
from app.core.dependencies import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.schemas.ai import AITestRequest, AITestResponse
from app.schemas.resume_ai import ResumeAIAnalysis
from app.schemas.skill_gap_ai import SkillGapAnalysis, SkillGapRequest
from app.schemas.teaching import (
    TeachingEvaluationRequest,
    TeachingInteractionRequest,
    TeachingInteractionResponse,
    TeachingProgressResponse,
    SkillLearningPathResponse,
    ProjectLearningJourneyResponse,
    RepositoryUnderstandingModel,
    TeachingChatRequest,
    TeachingChatResponse,
    TeachingLessonDetailRequest,
    TeachingLessonDetailResponse,
    CodeQuestionRequest,
    CodeQuestionResponse,
    FileExplanationRequest,
    FileExplanationResponse,
)
from app.services.skill_gap_ai_service import analyze_skill_gap_with_roadmap
from app.services.resume_ai_service import analyze_resume_intelligence


router = APIRouter(prefix="/ai", tags=["AI"])


@router.post("/test", response_model=AITestResponse, status_code=status.HTTP_200_OK)
def test_ai(request: AITestRequest, _: User = Depends(get_current_user)) -> AITestResponse:
    from app.services.ai_service import ai_service

    try:
        result, model = ai_service.test(request.message)
        return AITestResponse(success=result.success, message=result.message, model=model)
    except AIConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except AIProviderAuthenticationError as exc:
        raise HTTPException(status_code=502, detail="AI provider authentication failed") from exc
    except AIProviderTimeoutError as exc:
        raise HTTPException(status_code=504, detail="AI provider request timed out") from exc
    except AIInvalidResponseError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except AIProviderError as exc:
        raise HTTPException(status_code=502, detail="AI provider request failed") from exc


@router.post(
    "/resume/{resume_id}/analyze",
    response_model=ResumeAIAnalysis,
    status_code=status.HTTP_200_OK,
    summary="Analyze a user's resume with evidence-based AI intelligence",
)
def analyze_resume_ai_endpoint(
    resume_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return analyze_resume_intelligence(db=db, current_user=current_user, resume_id=resume_id)
    except HTTPException:
        raise
    except AIConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except AIProviderAuthenticationError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except AIProviderTimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except AIInvalidResponseError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except AIProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.post(
    "/skill-gap/analyze",
    response_model=SkillGapAnalysis,
    status_code=status.HTTP_200_OK,
    summary="Analyze evidence-based skill gaps and generate a personalized roadmap",
)
def analyze_skill_gap_ai_endpoint(
    request: SkillGapRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return analyze_skill_gap_with_roadmap(
            db=db,
            current_user=current_user,
            request=request,
        )
    except HTTPException:
        raise
    except AIConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except AIProviderAuthenticationError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except AIProviderTimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except AIInvalidResponseError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except AIProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


# =============================================================================
# Phase 7 — LangGraph Career AI Endpoints
# These endpoints expose the complete Phase 1–6 AI architecture through FastAPI.
# The authenticated user's ID is used as candidate_id — no frontend-supplied ID.
# =============================================================================

from app.schemas.career_ai import (
    CareerIntelligenceRequest,
    CareerInterviewRequest,
    CareerRecommendationRequest,
    CareerSkillGapRequest,
)
from app.schemas.agent import CareerIntelligenceResponse
from app.schemas.skill_gap import SkillGapResponse
from app.schemas.interview import InterviewResponse
from app.schemas.multi_agent import MultiAgentResponse
from app.schemas.rag import RAGGenerationResponse, RAGRequest
from app.schemas.interview_session import (
    InterviewAnswerRequest,
    InterviewSessionCreateRequest,
    InterviewSessionResponse,
    InterviewSessionSummaryResponse,
)
from app.ai.agents.service import (
    run_career_recommendation,
    run_skill_gap_evaluation,
    run_interview_preparation,
    run_multi_agent_career_intelligence,
)
from app.ai.rag.generator import rag_generator
from app.services.conversational_interview_service import (
    InterviewSessionNotFound,
    InterviewSessionStateError,
    complete_interview_session,
    create_interview_session,
    end_interview_session,
    get_candidate_connected_resources,
    get_candidate_interview_sessions,
    get_candidate_question_history,
    get_interview_session,
    submit_interview_answer,
    update_session_language,
    get_answer_coaching,
)
from app.schemas.proctoring import (
    ProctoringEventCreateRequest,
    ProctoringEventResponse,
    ProctoringSummaryResponse,
)
from app.services.proctoring_service import (
    record_proctoring_event,
    get_session_proctoring_summary,
)
from app.schemas.profile_quiz import QuizAnswerRequest, QuizSessionCreateRequest, QuizSessionResponse
from app.services.profile_quiz_service import (
    QuizSessionNotFound,
    QuizSessionStateError,
    answer_quiz_question,
    complete_quiz,
    create_quiz_session,
    get_quiz_session,
)


def _handle_ai_error(exc: Exception) -> HTTPException:
    """
    Maps AI-layer exceptions to clean HTTP responses without exposing internals.
    """
    import socket
    import urllib.error
    from app.ai.errors import (
        AIConfigurationError,
        AIProviderAuthenticationError,
        AIProviderTimeoutError,
        AIProviderRateLimitError,
        AIInvalidResponseError,
        AIProviderError,
    )
    if isinstance(exc, AIConfigurationError):
        return HTTPException(status_code=503, detail="CareerVerse AI service is not configured correctly.")
    if isinstance(exc, AIProviderAuthenticationError):
        return HTTPException(status_code=502, detail="AI provider authentication failed.")
    if isinstance(exc, (AIProviderTimeoutError, TimeoutError, socket.timeout)):
        return HTTPException(status_code=504, detail="CareerVerse AI took too long to respond. Please retry.")
    if isinstance(exc, (ConnectionError, ConnectionRefusedError, urllib.error.URLError)):
        return HTTPException(status_code=503, detail="CareerVerse AI service is temporarily offline or unavailable. Please retry.")
    if isinstance(exc, AIProviderRateLimitError):
        return HTTPException(status_code=429, detail="AI provider rate limit reached. Please retry later.")
    if isinstance(exc, AIInvalidResponseError):
        return HTTPException(status_code=502, detail="AI provider returned an unprocessable response.")
    if isinstance(exc, AIProviderError):
        return HTTPException(status_code=502, detail="AI provider request failed.")
    return HTTPException(status_code=503, detail="CareerVerse AI is temporarily unavailable. Please retry in a moment.")


@router.post(
    "/rag",
    response_model=RAGGenerationResponse,
    status_code=status.HTTP_200_OK,
    summary="Answer a candidate question using grounded profile retrieval",
    description=(
        "Retrieves only the authenticated candidate's ChromaDB vector and Neo4j graph context, "
        "then generates a grounded response with the configured LLM provider. Retrieval service "
        "availability is returned in retrieval_metadata."
    ),
    responses={
        401: {"description": "Authentication required"},
        422: {"description": "Invalid RAG request"},
        429: {"description": "AI provider rate limit reached"},
        502: {"description": "AI provider error"},
        503: {"description": "AI service not configured"},
        504: {"description": "AI provider timeout"},
    },
)
def grounded_rag_answer(
    request: RAGRequest,
    current_user: User = Depends(get_current_user),
) -> RAGGenerationResponse:
    """Generate a grounded answer for the authenticated candidate only."""
    if not current_user.id or current_user.id <= 0:
        raise HTTPException(status_code=404, detail="Candidate profile not found.")

    try:
        return rag_generator.generate_response(
            candidate_id=current_user.id,
            query=request.query,
            top_k=request.top_k,
            temperature=request.temperature,
            max_tokens=request.max_tokens,
            language=request.language,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise _handle_ai_error(exc) from exc




@router.post(
    "/career/recommend",
    response_model=CareerIntelligenceResponse,
    status_code=status.HTTP_200_OK,
    summary="AI Career Role Recommendations",
    description=(
        "Generates grounded, evidence-based career role recommendations for the authenticated candidate "
        "using the LangGraph Recommendation Agent backed by ChromaDB semantic search and Neo4j "
        "Knowledge Graph retrieval. Supports English, Tamil, and Hindi queries."
    ),
    responses={
        400: {"description": "Invalid or empty query"},
        401: {"description": "Authentication required"},
        404: {"description": "Candidate profile not found"},
        422: {"description": "Validation error in request body"},
        429: {"description": "AI provider rate limit reached"},
        502: {"description": "AI provider error"},
        503: {"description": "AI service not configured"},
        504: {"description": "AI provider timeout"},
    },
)
def career_recommend(
    request: CareerRecommendationRequest,
    current_user: User = Depends(get_current_user),
) -> CareerIntelligenceResponse:
    """
    Returns structured career role recommendations for the authenticated user.
    Candidate identity is resolved from the JWT — the frontend does not supply a candidate_id.
    """
    if not current_user.id or current_user.id <= 0:
        raise HTTPException(status_code=404, detail="Candidate profile not found.")
    try:
        return run_career_recommendation(
            candidate_id=current_user.id,
            query=request.query,
            language=request.language,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise _handle_ai_error(exc) from exc




@router.post(
    "/career/skill-gap",
    response_model=SkillGapResponse,
    status_code=status.HTTP_200_OK,
    summary="AI Skill-Gap Analysis",
    description=(
        "Evaluates the authenticated candidate's verified skills against a target job role's "
        "requirements using the LangGraph Evaluation Agent. Returns structured strengths, "
        "skill gaps, gap severity, and actionable improvement areas. "
        "target_role is required. Preserves the target_role=None safety behavior — "
        "the agent is never called with an invented role. "
        "Supports English, Tamil, and Hindi."
    ),
    responses={
        400: {"description": "target_role is required or invalid"},
        401: {"description": "Authentication required"},
        404: {"description": "Candidate profile not found"},
        422: {"description": "Validation error in request body"},
        429: {"description": "AI provider rate limit reached"},
        502: {"description": "AI provider error"},
        503: {"description": "AI service not configured"},
        504: {"description": "AI provider timeout"},
    },
)
def career_skill_gap(
    request: CareerSkillGapRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SkillGapResponse:
    """
    Returns a structured skill-gap analysis for the authenticated user vs the target role.
    Falls back gracefully to deterministic/cached Skill Intelligence if Groq is rate-limited.
    """
    if not current_user.id or current_user.id <= 0:
        raise HTTPException(status_code=404, detail="Candidate profile not found.")
    try:
        return run_skill_gap_evaluation(
            candidate_id=current_user.id,
            target_role=request.target_role,
            query=request.query,
            language=request.language,
        )
    except HTTPException:
        raise
    except AIProviderRateLimitError:
        from app.services.skill_intelligence_service import get_skill_intelligence
        intel = get_skill_intelligence(db=db, user_id=current_user.id, target_role=request.target_role, refresh=False)
        return SkillGapResponse(
            candidate_id=current_user.id,
            target_role=intel.get("target_role") or request.target_role,
            query=request.query or f"Skill gap analysis for {request.target_role}",
            strengths=[s["name"] for s in intel.get("matched_skills", [])],
            skill_gaps=[],
            summary=f"{intel.get('summary', '')} (Showing cached/deterministic analysis while AI refresh is temporarily rate-limited.)",
            improvement_areas=[s.get("name", "") for s in intel.get("missing_skills", [])[:5]],
            matched_skills=intel.get("matched_skills", []),
            missing_skills=intel.get("missing_skills", []),
            partial_skills=intel.get("partial_skills", []),
            readiness_score=intel.get("readiness_score", 0.0),
            model_name="deterministic_cache_fallback",
            status="rate_limited_fallback",
            errors=["Groq TPM rate limit reached; returned cached evidence-based analysis."],
        )
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.get(
    "/skill-intelligence",
    status_code=status.HTTP_200_OK,
    summary="Evidence-Based Skill Intelligence (Cache-First, Single-Flight)",
)
def get_skill_intelligence_endpoint(
    target_role: Optional[str] = "Full Stack Developer",
    refresh: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.skill_intelligence_service import get_skill_intelligence
    return get_skill_intelligence(
        db=db,
        user_id=current_user.id,
        target_role=target_role,
        refresh=refresh,
    )


@router.post(
    "/skill-intelligence/refresh",
    status_code=status.HTTP_200_OK,
    summary="Explicitly Refresh Evidence-Based Skill Intelligence",
)
def refresh_skill_intelligence_endpoint(
    target_role: Optional[str] = "Full Stack Developer",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.skill_intelligence_service import get_skill_intelligence
    return get_skill_intelligence(
        db=db,
        user_id=current_user.id,
        target_role=target_role,
        refresh=True,
    )


class AddSkillRequest(BaseModel):
    skill_name: str
    target_role: Optional[str] = "Full Stack Developer"


@router.post(
    "/skill-intelligence/add-skill",
    status_code=status.HTTP_200_OK,
    summary="Add a skill to candidate profile and refresh Skill Intelligence",
)
def add_skill_to_profile_endpoint(
    request: AddSkillRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.models.candidate_profile import CandidateProfile
    from app.services.skill_intelligence_service import canonicalize_skill_name, get_skill_intelligence, _norm_key

    clean_name = canonicalize_skill_name(str(request.skill_name or "").strip())
    if not clean_name:
        raise HTTPException(status_code=400, detail="skill_name is required")

    profile = db.query(CandidateProfile).filter(CandidateProfile.user_id == current_user.id).first()
    if not profile:
        profile = CandidateProfile(user_id=current_user.id, skills=[clean_name])
        db.add(profile)
    else:
        existing = list(profile.skills or [])
        existing_norms = {_norm_key(str(s)) for s in existing}
        if _norm_key(clean_name) not in existing_norms:
            existing.append(clean_name)
            profile.skills = existing
    db.commit()

    return get_skill_intelligence(
        db=db,
        user_id=current_user.id,
        target_role=request.target_role,
        refresh=True,
    )


@router.get(
    "/skill-intelligence/discover-roles",
    status_code=status.HTTP_200_OK,
    summary="Discover suitable career roles from complete candidate profile evidence",
)
def discover_roles_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.skill_intelligence_service import get_career_role_discovery
    return get_career_role_discovery(db=db, user_id=current_user.id)


class SkillChecklistToggleRequest(BaseModel):
    category: str = "Programming Languages"
    skill: str
    step_id: str
    item_id: str
    target_role: Optional[str] = None


class SkillStepCompleteRequest(BaseModel):
    category: str = "Programming Languages"
    skill: str
    step_id: str
    target_role: Optional[str] = None


@router.get(
    "/skill-roadmap/catalog",
    status_code=status.HTTP_200_OK,
    summary="Get categories and skills for the interactive Learning Roadmap",
)
def get_skill_roadmap_catalog_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.skill_roadmap_workspace_service import get_skill_roadmap_catalog
    return get_skill_roadmap_catalog(db=db, user_id=current_user.id)


@router.get(
    "/skill-roadmap",
    status_code=status.HTTP_200_OK,
    summary="Get personalized step-by-step Learning Roadmap workspace for a category and skill",
)
def get_skill_roadmap_endpoint(
    category: str = "Programming Languages",
    skill: str = "Java",
    target_role: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.skill_roadmap_workspace_service import get_skill_roadmap_workspace
    return get_skill_roadmap_workspace(
        db=db,
        user_id=current_user.id,
        category=category,
        skill=skill,
        target_role=target_role,
    )


@router.post(
    "/skill-roadmap/checklist",
    status_code=status.HTTP_200_OK,
    summary="Toggle a step checklist item in the Learning Roadmap",
)
def toggle_skill_roadmap_checklist_endpoint(
    request: SkillChecklistToggleRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.skill_roadmap_workspace_service import toggle_skill_roadmap_checklist
    return toggle_skill_roadmap_checklist(
        db=db,
        user_id=current_user.id,
        category=request.category,
        skill=request.skill,
        step_id=request.step_id,
        item_id=request.item_id,
        target_role=request.target_role,
    )


@router.post(
    "/skill-roadmap/complete-step",
    status_code=status.HTTP_200_OK,
    summary="Explicitly mark a Learning Roadmap step as completed",
)
def complete_skill_roadmap_step_endpoint(
    request: SkillStepCompleteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.skill_roadmap_workspace_service import complete_skill_roadmap_step
    return complete_skill_roadmap_step(
        db=db,
        user_id=current_user.id,
        category=request.category,
        skill=request.skill,
        step_id=request.step_id,
        target_role=request.target_role,
    )


class ResumeTeachingProgressRequest(BaseModel):
    skill: str
    page_number: int = 1
    mark_page_completed: bool = False
    exercise_id: Optional[str] = None
    exercise_correct: Optional[bool] = None
    mark_skill_completed: bool = False


@router.get(
    "/teaching/resume-workspace",
    status_code=status.HTTP_200_OK,
    summary="Get resume-extracted skills and teaching progress for Teaching Room",
)
def get_resume_teaching_workspace_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.resume_teaching_service import get_resume_teaching_workspace
    return get_resume_teaching_workspace(db=db, user_id=current_user.id)


@router.get(
    "/teaching/resume-module",
    status_code=status.HTTP_200_OK,
    summary="Get paginated resume-level teaching module for a skill",
)
def get_resume_teaching_module_endpoint(
    skill: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.resume_teaching_service import get_resume_teaching_module
    return get_resume_teaching_module(db=db, user_id=current_user.id, skill=skill)


@router.post(
    "/teaching/resume-progress",
    status_code=status.HTTP_200_OK,
    summary="Persist resume teaching page, exercise, and completion progress",
)
def save_resume_teaching_progress_endpoint(
    request: ResumeTeachingProgressRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.resume_teaching_service import save_resume_teaching_progress
    return save_resume_teaching_progress(
        db=db,
        user_id=current_user.id,
        skill=request.skill,
        page_number=request.page_number,
        mark_page_completed=request.mark_page_completed,
        exercise_id=request.exercise_id,
        exercise_correct=request.exercise_correct,
        mark_skill_completed=request.mark_skill_completed,
    )


class GitHubClassroomProgressRequest(BaseModel):
    repository_id: int
    concept_id: Optional[str] = None
    mark_concept_completed: bool = False
    exercise_id: Optional[str] = None
    mark_exercise_completed: bool = False
    last_tab: Optional[str] = None


@router.get(
    "/teaching/github-classroom",
    status_code=status.HTTP_200_OK,
    summary="Get repository-aware GitHub Teaching classroom workspace",
)
def get_github_classroom_endpoint(
    repository_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.github_classroom_service import get_github_classroom_workspace
    return get_github_classroom_workspace(db=db, user_id=current_user.id, repository_id=repository_id)


@router.post(
    "/teaching/github-classroom/progress",
    status_code=status.HTTP_200_OK,
    summary="Persist GitHub Teaching classroom progress and learning position",
)
def save_github_classroom_progress_endpoint(
    request: GitHubClassroomProgressRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.github_classroom_service import save_github_classroom_progress
    return save_github_classroom_progress(
        db=db,
        user_id=current_user.id,
        repository_id=request.repository_id,
        concept_id=request.concept_id,
        mark_concept_completed=request.mark_concept_completed,
        exercise_id=request.exercise_id,
        mark_exercise_completed=request.mark_exercise_completed,
        last_tab=request.last_tab,
    )


@router.get("/teaching/github-classroom/progress", status_code=status.HTTP_200_OK)
def get_github_classroom_progress_endpoint(
    repository_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.github_teaching_engine import get_learning_progress_summary
    return get_learning_progress_summary(db=db, user_id=current_user.id, repository_id=repository_id)


@router.post("/teaching/github-classroom/lesson", status_code=status.HTTP_200_OK)
def generate_github_file_lesson_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.github_teaching_engine import generate_file_lesson
    return generate_file_lesson(
        db=db,
        user_id=current_user.id,
        repository_id=int(payload["repository_id"]),
        file_id=int(payload["file_id"]),
        level=str(payload.get("level") or "Intermediate"),
    )


@router.post("/teaching/github-classroom/lesson/check", status_code=status.HTTP_200_OK)
def evaluate_github_lesson_check_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.github_teaching_engine import evaluate_lesson_check
    return evaluate_lesson_check(
        db=db,
        user_id=current_user.id,
        repository_id=int(payload["repository_id"]),
        file_id=int(payload["file_id"]),
        question=str(payload.get("question") or ""),
        student_answer=str(payload.get("student_answer") or ""),
        expected_points=payload.get("expected_points"),
    )


@router.get("/teaching/github-classroom/architecture", status_code=status.HTTP_200_OK)
def get_github_architecture_endpoint(
    repository_id: int,
    selected_file_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.github_teaching_engine import get_repository_architecture
    return get_repository_architecture(
        db=db,
        user_id=current_user.id,
        repository_id=repository_id,
        selected_file_id=selected_file_id,
    )


@router.post("/teaching/github-classroom/architecture/explain", status_code=status.HTTP_200_OK)
def explain_github_architecture_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.github_teaching_engine import explain_architecture_flow
    return explain_architecture_flow(
        db=db,
        user_id=current_user.id,
        repository_id=int(payload["repository_id"]),
        flow_type=str(payload.get("flow_type") or "project_overview"),
        node_path=payload.get("node_path"),
    )


@router.get("/teaching/github-classroom/concepts", status_code=status.HTTP_200_OK)
def get_github_concepts_endpoint(
    repository_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.github_teaching_engine import get_repository_concepts
    return get_repository_concepts(db=db, user_id=current_user.id, repository_id=repository_id)


@router.post("/teaching/github-classroom/concepts/check", status_code=status.HTTP_200_OK)
def evaluate_github_concept_check_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.github_teaching_engine import evaluate_concept_check
    return evaluate_concept_check(
        db=db,
        user_id=current_user.id,
        repository_id=int(payload["repository_id"]),
        concept_id=str(payload["concept_id"]),
        question=str(payload.get("question") or ""),
        student_answer=str(payload.get("student_answer") or ""),
    )


@router.get("/teaching/github-classroom/practice", status_code=status.HTTP_200_OK)
def get_github_practice_endpoint(
    repository_id: int,
    file_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.github_teaching_engine import generate_repository_exercises
    return generate_repository_exercises(
        db=db,
        user_id=current_user.id,
        repository_id=repository_id,
        file_id=file_id,
    )


@router.post("/teaching/github-classroom/practice/submit", status_code=status.HTTP_200_OK)
def submit_github_practice_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.github_teaching_engine import evaluate_practice_submission
    return evaluate_practice_submission(
        db=db,
        user_id=current_user.id,
        repository_id=int(payload["repository_id"]),
        exercise_id=str(payload["exercise_id"]),
        exercise_type=str(payload.get("exercise_type") or "understanding"),
        prompt=str(payload.get("prompt") or ""),
        submission=str(payload.get("submission") or ""),
        file_id=int(payload["file_id"]) if payload.get("file_id") else None,
        language=str(payload.get("language") or "Python"),
    )


@router.get("/teaching/dsa/workspace", status_code=status.HTTP_200_OK)
def get_dsa_teaching_workspace_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_teaching_service import get_dsa_workspace_state
    return get_dsa_workspace_state(db=db, user=current_user)


@router.post("/teaching/dsa/notes", status_code=status.HTTP_200_OK)
def save_dsa_notes_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_teaching_service import save_dsa_topic_notes
    return save_dsa_topic_notes(
        db=db,
        user_id=current_user.id,
        topic_id=str(payload["topic_id"]),
        note_text=str(payload.get("note_text") or ""),
        saved_concepts=payload.get("saved_concepts"),
        bookmarked_snippets=payload.get("bookmarked_snippets"),
    )


@router.post("/teaching/dsa/progress", status_code=status.HTTP_200_OK)
def update_dsa_progress_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_teaching_service import update_dsa_topic_progress
    return update_dsa_topic_progress(
        db=db,
        user_id=current_user.id,
        topic_id=str(payload["topic_id"]),
        action=str(payload.get("action") or "visit"),
        learning_level=payload.get("learning_level"),
        problem_id=payload.get("problem_id"),
    )


@router.post("/teaching/dsa/run", status_code=status.HTTP_200_OK)
def run_dsa_sandbox_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_teaching_service import run_dsa_sandbox_code
    return run_dsa_sandbox_code(
        db=db,
        user_id=current_user.id,
        topic_id=str(payload["topic_id"]),
        problem_title=str(payload.get("problem_title") or ""),
        language=str(payload.get("language") or "python"),
        source_code=str(payload.get("source_code") or ""),
        test_cases=list(payload.get("test_cases") or []),
        mode=str(payload.get("mode") or "run"),
    )


@router.post("/teaching/dsa/tutor", status_code=status.HTTP_200_OK)
def ask_dsa_cyra_tutor_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_teaching_service import ask_dsa_cyra_tutor
    return ask_dsa_cyra_tutor(
        db=db,
        user_id=current_user.id,
        topic_title=str(payload.get("topic_title") or "DSA"),
        category=str(payload.get("category") or "Foundations"),
        level=str(payload.get("level") or "Intermediate"),
        message=str(payload.get("message") or ""),
        current_code=str(payload.get("current_code") or ""),
        chat_history=list(payload.get("chat_history") or []),
    )


@router.get("/teaching/dsa-studio/dashboard", status_code=status.HTTP_200_OK)
def get_dsa_studio_dashboard_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_studio_service import get_dsa_studio_overview
    return get_dsa_studio_overview(db=db, user=current_user)


@router.get("/teaching/dsa-studio/problems", status_code=status.HTTP_200_OK)
def query_dsa_studio_problems_endpoint(
    platform: str = "all",
    topic: str = "all",
    difficulty: str = "all",
    status: str = "all",
    revision_status: str = "all",
    search: str = "",
    sort_by: str = "default",
    page: int = 1,
    page_size: int = 25,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_studio_service import query_studio_problems
    return query_studio_problems(
        db=db,
        user=current_user,
        platform=platform,
        topic=topic,
        difficulty=difficulty,
        status=status,
        revision_status=revision_status,
        search=search,
        sort_by=sort_by,
        page=page,
        page_size=page_size,
    )


@router.get("/teaching/dsa-studio/problem/{problem_id}", status_code=status.HTTP_200_OK)
def get_dsa_studio_problem_detail_endpoint(
    problem_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_studio_service import get_studio_problem_detail
    return get_studio_problem_detail(db=db, user=current_user, problem_id=problem_id)


@router.post("/teaching/dsa-studio/sync", status_code=status.HTTP_200_OK)
def sync_dsa_studio_platforms_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.models.leetcode_profile import LeetCodeProfile
    from app.models.hackerrank_profile import HackerRankProfile
    from app.services.leetcode_service import sync_leetcode_profile
    from app.services.hackerrank_service import sync_hackerrank_profile
    from app.services.dsa_studio_service import (
        sync_leetcode_full_catalogue,
        sync_hackerrank_full_catalogue,
        _enrich_with_curated_catalog,
        get_dsa_studio_overview,
    )

    lc = db.query(LeetCodeProfile).filter(LeetCodeProfile.user_id == current_user.id).first()
    hr = db.query(HackerRankProfile).filter(HackerRankProfile.user_id == current_user.id).first()
    if lc and lc.username:
        try:
            sync_leetcode_profile(db, lc.username, current_user, force=True)
        except Exception:
            pass
    if hr and hr.username:
        try:
            sync_hackerrank_profile(db, hr.username, current_user, force=True)
        except Exception:
            pass
    sync_leetcode_full_catalogue(db, max_pages=45)
    sync_hackerrank_full_catalogue(db, max_per_track=200)
    _enrich_with_curated_catalog(db)
    return get_dsa_studio_overview(db=db, user=current_user)


@router.post("/teaching/dsa-studio/import-preview", status_code=status.HTTP_200_OK)
def preview_dsa_studio_import_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_studio_service import preview_solved_import
    return preview_solved_import(
        db=db,
        user=current_user,
        platform=str(payload.get("platform") or "LeetCode"),
        raw_input=str(payload.get("raw_input") or ""),
    )


@router.post("/teaching/dsa-studio/import-solved", status_code=status.HTTP_200_OK)
def import_dsa_studio_solved_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_studio_service import import_solved_identifiers
    return import_solved_identifiers(
        db=db,
        user=current_user,
        platform=str(payload.get("platform") or "LeetCode"),
        raw_input=str(payload.get("raw_input") or ""),
        mark_history_complete=bool(payload.get("mark_history_complete", False)),
    )


@router.post("/teaching/dsa-studio/revision", status_code=status.HTTP_200_OK)
def save_dsa_studio_revision_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_studio_service import save_problem_revision_step
    return save_problem_revision_step(
        db=db,
        user_id=current_user.id,
        problem_id=int(payload["problem_id"]),
        step_key=str(payload["step_key"]),
        completed=bool(payload.get("completed", True)),
    )


@router.post("/teaching/dsa-studio/run", status_code=status.HTTP_200_OK)
def run_dsa_studio_code_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_studio_service import execute_studio_code
    return execute_studio_code(
        db=db,
        user_id=current_user.id,
        problem_id=int(payload["problem_id"]),
        language=str(payload.get("language") or "python"),
        source_code=str(payload.get("source_code") or ""),
        custom_input=payload.get("custom_input"),
        mode="run",
    )


@router.post("/teaching/dsa-studio/submit", status_code=status.HTTP_200_OK)
def submit_dsa_studio_code_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_studio_service import execute_studio_code
    return execute_studio_code(
        db=db,
        user_id=current_user.id,
        problem_id=int(payload["problem_id"]),
        language=str(payload.get("language") or "python"),
        source_code=str(payload.get("source_code") or ""),
        custom_input=None,
        mode="submit",
    )


@router.post("/teaching/dsa-studio/tutor", status_code=status.HTTP_200_OK)
def ask_dsa_studio_cyra_endpoint(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.dsa_studio_service import ask_studio_cyra_tutor
    return ask_studio_cyra_tutor(
        db=db,
        user_id=current_user.id,
        problem_title=str(payload.get("problem_title") or ""),
        platform=str(payload.get("platform") or "LeetCode"),
        topic=str(payload.get("topic") or "DSA"),
        difficulty=str(payload.get("difficulty") or "Medium"),
        is_solved=bool(payload.get("is_solved", False)),
        revision_mode=payload.get("revision_mode"),
        language=str(payload.get("language") or "python"),
        code=str(payload.get("code") or ""),
        test_result_summary=str(payload.get("test_result_summary") or ""),
        message=str(payload.get("message") or ""),
        chat_history=list(payload.get("chat_history") or []),
    )


@router.get(
    "/health/embeddings",
    status_code=status.HTTP_200_OK,
    summary="Check embedding model initialization and live encode health",
)
def embedding_health_endpoint():
    from app.ai.embeddings.encoder import embedding_encoder
    return embedding_encoder.health_check()




@router.post(
    "/career/interview",
    response_model=InterviewResponse,
    status_code=status.HTTP_200_OK,
    summary="AI Interview Preparation",
    description=(
        "Generates personalized, evidence-grounded interview questions for the authenticated "
        "candidate using the LangGraph Interview Agent. "
        "Supports five interview modes determined automatically from the query: "
        "general, target_role, project_based, skill_based, skill_gap. "
        "Supports English, Tamil, and Hindi."
    ),
    responses={
        400: {"description": "Invalid request — query or target_role required"},
        401: {"description": "Authentication required"},
        404: {"description": "Candidate profile not found"},
        422: {"description": "Validation error in request body"},
        429: {"description": "AI provider rate limit reached"},
        502: {"description": "AI provider error"},
        503: {"description": "AI service not configured"},
        504: {"description": "AI provider timeout"},
    },
)
def career_interview(
    request: CareerInterviewRequest,
    current_user: User = Depends(get_current_user),
) -> InterviewResponse:
    """
    Returns structured personalized interview preparation for the authenticated user.
    """
    if not current_user.id or current_user.id <= 0:
        raise HTTPException(status_code=404, detail="Candidate profile not found.")

    # At least one of query or target_role must be supplied
    if not request.query and not request.target_role:
        raise HTTPException(
            status_code=400,
            detail="Provide at least a 'query' or a 'target_role' for interview preparation.",
        )
    try:
        return run_interview_preparation(
            candidate_id=current_user.id,
            query=request.query,
            target_role=request.target_role,
            language=request.language,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise _handle_ai_error(exc) from exc




@router.post(
    "/career/interview/session",
    response_model=InterviewSessionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a conversational interview session",
)
def create_conversational_interview_session(
    request: InterviewSessionCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> InterviewSessionResponse:
    try:
        return create_interview_session(db, current_user, request)
    except InterviewSessionStateError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise _handle_ai_error(exc) from exc



@router.post(
    "/career/interview/session/{session_id}/answer",
    response_model=InterviewSessionResponse,
    status_code=status.HTTP_200_OK,
    summary="Submit an interview answer and receive a follow-up question",
)
def answer_conversational_interview(
    session_id: str,
    request: InterviewAnswerRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> InterviewSessionResponse:
    try:
        return submit_interview_answer(db, current_user, session_id, request)
    except InterviewSessionNotFound as exc:
        raise HTTPException(status_code=404, detail="Interview session not found") from exc
    except InterviewSessionStateError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise _handle_ai_error(exc) from exc



@router.get(
    "/career/interview/session/{session_id}",
    response_model=InterviewSessionResponse,
    status_code=status.HTTP_200_OK,
    summary="Get a conversational interview session",
)
def read_conversational_interview_session(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> InterviewSessionResponse:
    try:
        return get_interview_session(db, current_user, session_id)
    except InterviewSessionNotFound as exc:
        raise HTTPException(status_code=404, detail="Interview session not found") from exc


class UpdateSessionLanguageRequest(BaseModel):
    language: str


@router.patch(
    "/career/interview/session/{session_id}/language",
    response_model=InterviewSessionResponse,
    status_code=status.HTTP_200_OK,
    summary="Update conversational interview session active language",
)
def patch_conversational_interview_language(
    session_id: str,
    body: UpdateSessionLanguageRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> InterviewSessionResponse:
    try:
        return update_session_language(db, current_user, session_id, body.language)
    except InterviewSessionNotFound as exc:
        raise HTTPException(status_code=404, detail="Interview session not found") from exc
    except InterviewSessionStateError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


class CyraChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    current_question: Optional[str] = None
    candidate_answer: Optional[str] = None
    candidate_code: Optional[str] = None
    execution_output: Optional[str] = None
    evaluation_summary: Optional[str] = None
    programming_language: Optional[str] = None
    role: Optional[str] = None
    language: Optional[str] = "en"
    session_id: Optional[str] = None
    teaching_mode: bool = False
    teaching_step: int = 0


@router.post(
    "/career/interview/cyra-chat",
    status_code=status.HTTP_200_OK,
    summary="Interactive Cyra AI tutor chat for active interview questions, feedback clarification, and DSA code review",
)
def post_cyra_chat(
    body: CyraChatRequest,
    current_user: User = Depends(get_current_user),
):
    from app.ai.providers.factory import get_model_provider

    if body.teaching_mode:
        teaching_step = body.teaching_step or 1
        lang_instruction = ""
        if body.language and body.language != "en":
            lang_instruction = f"\nRespond in the candidate's preferred language: {body.language}. Use clear, simple vocabulary."

        system_prompt = (
            "You are Cyra, an expert AI technical interviewer and personal tutor inside CareerVerse.\n"
            "The candidate has indicated they don't know the answer to this question. "
            "You are now in TEACHING MODE. Your goal is to teach this topic from scratch in a structured, step-by-step way.\n\n"
            f"This is teaching step {teaching_step}. Follow this structured 10-step teaching framework:\n"
            "1. Acknowledge kindly (don't make them feel bad for not knowing)\n"
            "2. Rephrase the question in the simplest possible terms\n"
            "3. Explain the core concept using an analogy or real-world example first\n"
            "4. Walk through the technical definition and mechanism step by step\n"
            "5. Give a concrete, minimal code or diagram example (if technical)\n"
            "6. Explain trade-offs, when to use this vs alternatives\n"
            "7. Show a complete, ideal interview answer for this question\n"
            "8. List 2–3 key technical terms they should remember\n"
            "9. Mention the most common mistakes candidates make with this topic\n"
            "10. Ask a check-understanding question: 'Can you explain back to me in your own words?'\n\n"
            f"On step {teaching_step}, focus only on the most relevant parts for this teaching interaction. "
            "Keep responses concise but complete. Use Markdown with headers, numbered lists, and code blocks.\n"
            "Never say the candidate should have known this. Be encouraging, patient, and pedagogically clear."
            + lang_instruction
        )
        max_tokens = 1200
    else:
        system_prompt = (
            "You are Cyra, an expert AI technical interviewer and personal tutor inside CareerVerse.\n"
            "Respond clearly and concisely using short paragraphs, bullet points, numbered steps, and fenced code blocks where appropriate.\n"
            "Never repeat the entire problem statement. Tailor your answer directly to the active question, candidate's code/answer, "
            "execution output, and evaluation context."
        )
        if body.language and body.language != "en":
            system_prompt += f"\nRespond in the candidate's preferred language: {body.language}."
        max_tokens = 900

    context_parts = []
    if body.role:
        context_parts.append(f"Target Role: {body.role}")
    if body.programming_language:
        context_parts.append(f"Programming Language: {body.programming_language}")
    if body.current_question:
        context_parts.append(f"Active Question:\n{body.current_question}")
    if body.candidate_answer:
        context_parts.append(f"Candidate Answer:\n{body.candidate_answer}")
    if body.candidate_code:
        context_parts.append(f"Candidate Code:\n```\n{body.candidate_code}\n```")
    if body.execution_output:
        context_parts.append(f"Execution Output:\n{body.execution_output}")
    if body.evaluation_summary:
        context_parts.append(f"Evaluation Summary:\n{body.evaluation_summary}")

    user_msg = "\n\n".join(context_parts) + f"\n\nCandidate Request:\n{body.message}"
    try:
        resp = get_model_provider().generate_text(
            system_prompt=system_prompt,
            user_message=user_msg,
            max_completion_tokens=max_tokens,
        )
        reply = getattr(resp, "content", None) or getattr(resp, "text", None) or str(resp or "").strip()
        if not reply:
            reply = "Focus on defining the core mechanism clearly, analyzing edge cases, and explaining trade-offs."
        return {"reply": reply, "response": reply}
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


class AnswerCoachingRequest(BaseModel):
    language: Optional[str] = Field(default=None, max_length=20)
    include_code_solution: bool = False


@router.post(
    "/career/interview/session/{session_id}/coaching",
    status_code=status.HTTP_200_OK,
    summary="Get personalized, evidence-grounded answer coaching ('How should I answer?') for the active question",
)
def post_answer_coaching(
    session_id: str,
    body: AnswerCoachingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return get_answer_coaching(
            db,
            current_user,
            session_id,
            requested_language=body.language,
            include_code_solution=body.include_code_solution,
        )
    except InterviewSessionNotFound as exc:
        raise HTTPException(status_code=404, detail="Interview session not found") from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise _handle_ai_error(exc) from exc



@router.post(
    "/career/interview/session/{session_id}/complete",
    response_model=InterviewSessionResponse,
    status_code=status.HTTP_200_OK,
    summary="Complete a conversational interview and generate its report",
)
def complete_conversational_interview(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> InterviewSessionResponse:
    try:
        return complete_interview_session(db, current_user, session_id)
    except InterviewSessionNotFound as exc:
        raise HTTPException(status_code=404, detail="Interview session not found") from exc
    except InterviewSessionStateError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise _handle_ai_error(exc) from exc



@router.post(
    "/career/interview/session/{session_id}/end",
    response_model=InterviewSessionResponse,
    status_code=status.HTTP_200_OK,
    summary="End an active conversational interview session early",
)
@router.patch(
    "/career/interview/session/{session_id}/end",
    response_model=InterviewSessionResponse,
    status_code=status.HTTP_200_OK,
    summary="End an active conversational interview session early",
)
def end_conversational_interview(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> InterviewSessionResponse:
    try:
        return end_interview_session(db, current_user, session_id)
    except InterviewSessionNotFound as exc:
        raise HTTPException(status_code=404, detail="Interview session not found") from exc
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.post(
    "/career/interview/session/{session_id}/proctoring/events",
    response_model=ProctoringEventResponse,
    status_code=status.HTTP_200_OK,
    summary="Record a browser or media telemetry integrity event",
)
def record_interview_proctoring_event(
    session_id: str,
    request: ProctoringEventCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProctoringEventResponse:
    try:
        return record_proctoring_event(db, current_user, session_id, request)
    except HTTPException:
        raise
    except Exception as exc:
        raise _handle_ai_error(exc) from exc




@router.get(
    "/career/interview/session/{session_id}/proctoring/summary",
    response_model=ProctoringSummaryResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve session proctoring summary decoupled from technical scores",
)
def read_interview_proctoring_summary(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProctoringSummaryResponse:
    try:
        return get_session_proctoring_summary(db, current_user, session_id)
    except HTTPException:
        raise
    except Exception as exc:
        raise _handle_ai_error(exc) from exc





@router.get(
    "/career/interview/sessions",
    response_model=List[InterviewSessionSummaryResponse],
    status_code=status.HTTP_200_OK,
    summary="Get candidate's past and active interview sessions timeline",
)
def read_candidate_interview_sessions(
    limit: int = 50,
    offset: int = 0,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> List[InterviewSessionSummaryResponse]:
    try:
        return get_candidate_interview_sessions(db, current_user, limit=limit, offset=offset)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc



@router.get(
    "/career/interview/questions/history",
    status_code=status.HTTP_200_OK,
    summary="Get question history with 30-day cooldown status for spaced repetition",
)
def read_interview_question_history(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return get_candidate_question_history(db, current_user, days_cooldown=30)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.get(
    "/career/question-bank",
    status_code=status.HTTP_200_OK,
    summary="Get personalized and general interview question bank with filters",
)
def read_question_bank(
    search: Optional[str] = None,
    interview_type: Optional[str] = None,
    category: Optional[str] = None,
    difficulty: Optional[str] = None,
    technology: Optional[str] = None,
    source_classification: Optional[str] = None,
    company: Optional[str] = None,
    personalized_only: bool = False,
    bookmarked_only: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.question_bank_service import get_question_bank
    try:
        return get_question_bank(
            db,
            current_user,
            search=search,
            interview_type=interview_type,
            category=category,
            difficulty=difficulty,
            technology=technology,
            source_classification=source_classification,
            company=company,
            personalized_only=personalized_only,
            bookmarked_only=bookmarked_only,
        )
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.post(
    "/career/question-bank/bookmark",
    status_code=status.HTTP_200_OK,
    summary="Toggle bookmark on a question bank item",
)
def toggle_question_bank_bookmark(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.question_bank_service import toggle_question_bookmark
    try:
        return toggle_question_bookmark(db, current_user, payload)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve)) from ve
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.get(
    "/career/question-bank/bookmarks",
    status_code=status.HTTP_200_OK,
    summary="List user's bookmarked questions",
)
def read_question_bank_bookmarks(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.question_bank_service import list_bookmarked_questions
    try:
        return list_bookmarked_questions(db, current_user)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.post(
    "/career/interview/cyra-chat",
    status_code=status.HTTP_200_OK,
    summary="Interactive live chat with Cyra AI technical interviewer and mentor",
)
def chat_with_cyra_interviewer(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        from app.schemas.interview import CyraChatRequest
        from app.services.conversational_interview_service import generate_cyra_chat_response
        parsed_req = CyraChatRequest(**payload)
        return generate_cyra_chat_response(parsed_req, current_user, db=db)
    except HTTPException:
        raise
    except Exception as exc:
        raise _handle_ai_error(exc) from exc




@router.get(
    "/career/interview/resources-and-modes",
    status_code=status.HTTP_200_OK,
    summary="Get candidate connected resources and tailored interview categories",
)
def read_candidate_interview_resources_and_modes(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        return get_candidate_connected_resources(db, current_user)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


# ==============================================================================
# SPRINT 2: ADVANCED CODING ASSESSMENT & TEST-CASE EXECUTION APIS
# ==============================================================================

@router.get(
    "/career/interview/sandbox/health",
    status_code=status.HTTP_200_OK,
    summary="Check live isolated code execution sandbox health",
)
def get_sandbox_health():
    from app.services.code_sandbox.factory import get_sandbox_client
    client = get_sandbox_client()
    healthy = bool(client.check_health())
    return {
        "healthy": healthy,
        "base_url": getattr(client, "base_url", "http://localhost:2358"),
        "detail": "Sandbox runner is online and ready." if healthy else "Sandbox runner is unreachable. Ensure Docker and the sandbox container on port 2358 are running.",
    }


@router.get(
    "/career/interview/coding/problems",
    status_code=status.HTTP_200_OK,
    summary="List available coding assessment problems with public test vectors",
)
def list_coding_problems():
    from app.services.code_sandbox.problem_repository import list_public_problems
    return list_public_problems()


@router.get(
    "/career/interview/coding/problems/{problem_id}",
    status_code=status.HTTP_200_OK,
    summary="Get public problem specification and test cases (no hidden test vectors)",
)
def get_coding_problem(problem_id: str):
    from app.services.code_sandbox.problem_repository import get_public_problem
    prob = get_public_problem(problem_id)
    if not prob:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Problem '{problem_id}' not found.",
        )
    return prob


@router.post(
    "/career/interview/session/{session_id}/code/run",
    status_code=status.HTTP_200_OK,
    summary="Execute candidate code against public test cases in isolated sandbox",
)
def run_interview_code(
    session_id: str,
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.schemas.code_execution import CodeRunRequest
    from app.services.code_sandbox.execution_service import execute_code_run
    payload["session_id"] = session_id
    req = CodeRunRequest(**payload)
    return execute_code_run(db, current_user, req)


@router.post(
    "/career/interview/session/{session_id}/code/submit",
    status_code=status.HTTP_200_OK,
    summary="Submit candidate code for full evaluation against public and hidden test cases",
)
def submit_interview_code(
    session_id: str,
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.schemas.code_execution import CodeSubmitRequest
    from app.services.code_sandbox.execution_service import execute_code_submit
    payload["session_id"] = session_id
    req = CodeSubmitRequest(**payload)
    return execute_code_submit(db, current_user, req)



@router.get(
    "/career/teaching/lesson-detail",
    response_model=TeachingLessonDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Get comprehensive 15-section AI teaching lesson with semantic relevance validation",
)
def get_teaching_lesson_detail(
    skill: str,
    concept: Optional[str] = None,
    lesson_id: Optional[str] = None,
    learner_level: str = "Intermediate",
    section: Optional[str] = None,
    ai_generated: bool = False,
    current_user: User = Depends(get_current_user),
) -> TeachingLessonDetailResponse:
    from app.services.lesson_generation_service import generate_comprehensive_lesson
    try:
        req = TeachingLessonDetailRequest(
            skill=skill,
            concept=concept,
            lesson_id=lesson_id,
            learner_level=learner_level,
            section=section,
            ai_generated=ai_generated,
        )
        return generate_comprehensive_lesson(req)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.post(
    "/career/teaching/lesson-detail",
    response_model=TeachingLessonDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Generate comprehensive 15-section AI teaching lesson with relevance validation",
)
def post_teaching_lesson_detail(
    request: TeachingLessonDetailRequest,
    current_user: User = Depends(get_current_user),
) -> TeachingLessonDetailResponse:
    from app.services.lesson_generation_service import generate_comprehensive_lesson
    try:
        return generate_comprehensive_lesson(request)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.get(
    "/career/teaching/curriculum",
    status_code=status.HTTP_200_OK,
    summary="Get personalized 4-section AI Teaching curriculum grounded in candidate resources",
)
def read_teaching_curriculum(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.teaching_service import get_teaching_curriculum
    try:
        return get_teaching_curriculum(db, current_user)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.post(
    "/career/teaching/evaluate-and-teach",
    status_code=status.HTTP_200_OK,
    summary="Evaluate candidate thought process and provide complete pedagogical teaching lesson with what is right and wrong",
)
def evaluate_candidate_and_teach(
    request: TeachingEvaluationRequest,
    current_user: User = Depends(get_current_user),
):
    from app.services.teaching_service import evaluate_and_teach
    try:
        return evaluate_and_teach(request, current_user)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.post(
    "/career/teaching/interact",
    response_model=TeachingInteractionResponse,
    status_code=status.HTTP_200_OK,
    summary="Interactive multi-turn Socratic pedagogy for a teaching lesson",
)
def interact_teaching_lesson_endpoint(
    request: TeachingInteractionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TeachingInteractionResponse:
    from app.services.teaching_service import interact_with_teaching_lesson
    try:
        return interact_with_teaching_lesson(db, current_user, request)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.get(
    "/career/teaching/progress",
    response_model=TeachingProgressResponse,
    status_code=status.HTTP_200_OK,
    summary="Get candidate's progress and mastery metrics across all teaching sections",
)
def read_teaching_progress(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TeachingProgressResponse:
    from app.services.teaching_service import get_candidate_teaching_progress
    try:
        return get_candidate_teaching_progress(db, current_user)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.get(
    "/career/teaching/concept-map",
    status_code=status.HTTP_200_OK,
    summary="Get Neo4j interactive concept map of prerequisites, skills, and project links",
)
def read_teaching_concept_map(
    lesson_id: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.teaching_service import get_teaching_concept_map
    try:
        return get_teaching_concept_map(db, current_user, lesson_id)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.get(
    "/career/teaching/knowledge-profile",
    status_code=status.HTTP_200_OK,
    summary="Get verified learner knowledge profile with evidence, prerequisites, and gaps",
)
def read_learner_knowledge_profile_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from app.services.learner_knowledge_service import build_learner_knowledge_profile
    try:
        return build_learner_knowledge_profile(db, current_user)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.get(
    "/career/teaching/skill-path",
    response_model=SkillLearningPathResponse,
    status_code=status.HTTP_200_OK,
    summary="Get 7-stage structured curriculum and diagnostic path for any technical skill",
)
def read_skill_learning_path_endpoint(
    skill: str,
    learner_level: Optional[str] = "Intermediate",
    target_role: Optional[str] = None,
    force_refresh: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SkillLearningPathResponse:
    from app.services.skill_learning_service import build_skill_learning_path
    try:
        return build_skill_learning_path(
            db=db,
            skill_name=skill,
            current_user=current_user,
            learner_level=learner_level,
            target_role=target_role,
            force_refresh=force_refresh,
        )
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.get(
    "/career/teaching/project-path",
    response_model=ProjectLearningJourneyResponse,
    status_code=status.HTTP_200_OK,
    summary="Get personalized 7-stage learning journey and interview prep for a connected repository",
)
def read_project_learning_path_endpoint(
    repository_id: int,
    force_refresh: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectLearningJourneyResponse:
    from app.services.repository_understanding_service import build_project_learning_journey
    try:
        return build_project_learning_journey(db, repository_id, current_user, force_refresh)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.get(
    "/career/teaching/repository-understanding",
    response_model=RepositoryUnderstandingModel,
    status_code=status.HTTP_200_OK,
    summary="Get 13-point structured architecture and evidence understanding model for a repository",
)
def read_repository_understanding_endpoint(
    repository_id: int,
    force_refresh: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RepositoryUnderstandingModel:
    from app.services.repository_understanding_service import build_repository_understanding
    try:
        return build_repository_understanding(db, repository_id, current_user, force_refresh)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.post(
    "/career/teaching/chat",
    response_model=TeachingChatResponse,
    status_code=status.HTTP_200_OK,
    summary="Persistent conversational tutor Dr. Cyra Vance with multi-turn Socratic pedagogy and persistence",
)
def chat_with_teaching_mentor_endpoint(
    request: TeachingChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TeachingChatResponse:
    from app.services.teaching_service import chat_with_teaching_mentor
    try:
        return chat_with_teaching_mentor(db, current_user, request)
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.post(
    "/career/teaching/code-question",
    response_model=CodeQuestionResponse,
    status_code=status.HTTP_200_OK,
    summary="Dynamically generate code understanding question grounded in actual repository code",
)
def generate_code_question_endpoint(
    request: CodeQuestionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CodeQuestionResponse:
    from app.services.repository_understanding_service import generate_code_question_for_file
    try:
        return generate_code_question_for_file(
            db=db,
            repository_id=request.repository_id,
            file_id=request.file_id,
            file_path=request.file_path,
            category=request.category,
            current_user=current_user,
        )
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.post(
    "/career/teaching/file-explanation",
    response_model=FileExplanationResponse,
    status_code=status.HTTP_200_OK,
    summary="Generate comprehensive 8-dimensional explanation grounded in repository file code",
)
def explain_file_endpoint(
    request: FileExplanationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> FileExplanationResponse:
    from app.services.repository_understanding_service import explain_repository_file
    try:
        return explain_repository_file(
            db=db,
            repository_id=request.repository_id,
            file_id=request.file_id,
            file_path=request.file_path,
            file_content=request.file_content,
            current_user=current_user,
        )
    except Exception as exc:
        raise _handle_ai_error(exc) from exc







@router.post("/career/quiz/session", response_model=QuizSessionResponse, status_code=status.HTTP_201_CREATED)
def create_profile_quiz_session(
    request: QuizSessionCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> QuizSessionResponse:
    try:
        return create_quiz_session(db, current_user, request)
    except QuizSessionStateError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.get("/career/quiz/session/{session_id}", response_model=QuizSessionResponse)
def read_profile_quiz_session(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> QuizSessionResponse:
    try:
        return get_quiz_session(db, current_user, session_id)
    except QuizSessionNotFound as exc:
        raise HTTPException(status_code=404, detail="Quiz session not found") from exc


@router.post("/career/quiz/session/{session_id}/answer", response_model=QuizSessionResponse)
def answer_profile_quiz_question(
    session_id: str,
    request: QuizAnswerRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> QuizSessionResponse:
    try:
        return answer_quiz_question(db, current_user, session_id, request)
    except QuizSessionNotFound as exc:
        raise HTTPException(status_code=404, detail="Quiz session not found") from exc
    except QuizSessionStateError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/career/quiz/session/{session_id}/complete", response_model=QuizSessionResponse)
def complete_profile_quiz_session(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> QuizSessionResponse:
    try:
        return complete_quiz(db, current_user, session_id)
    except QuizSessionNotFound as exc:
        raise HTTPException(status_code=404, detail="Quiz session not found") from exc
    except QuizSessionStateError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


@router.post(
    "/career/intelligence",
    response_model=MultiAgentResponse,
    status_code=status.HTTP_200_OK,
    summary="Combined Career Intelligence (Multi-Agent)",
    description=(
        "Runs the complete LangGraph multi-agent orchestration pipeline for the authenticated candidate: "
        "Language Detection → Task Router → Recommendation Agent → Evaluation Agent → "
        "Interview Agent → Context Aggregator → Synthesis Agent → Structured Response. "
        "The task router automatically determines which combination of agents to invoke based on "
        "the query. A single query can trigger recommendation, skill-gap evaluation, and interview "
        "preparation simultaneously. "
        "Supports English, Tamil (தமிழ்), and Hindi (हिन्दी). "
        "This endpoint exposes the complete Phase 5E multi-agent coordination architecture."
    ),
    responses={
        400: {"description": "Invalid or empty query"},
        401: {"description": "Authentication required"},
        404: {"description": "Candidate profile not found"},
        422: {"description": "Validation error in request body"},
        429: {"description": "AI provider rate limit reached"},
        502: {"description": "AI provider error"},
        503: {"description": "AI service not configured"},
        504: {"description": "AI provider timeout"},
    },
)
def career_intelligence(
    request: CareerIntelligenceRequest,
    current_user: User = Depends(get_current_user),
) -> MultiAgentResponse:
    """
    Runs the full multi-agent LangGraph career intelligence pipeline for the authenticated user.
    """
    if not current_user.id or current_user.id <= 0:
        raise HTTPException(status_code=404, detail="Candidate profile not found.")
    try:
        return run_multi_agent_career_intelligence(
            candidate_id=current_user.id,
            query=request.query,
            target_role=request.target_role,
            language=request.language,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise _handle_ai_error(exc) from exc


class InterviewTTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=3000)
    language: str = Field(default="en", max_length=20)
    rate: float = Field(default=1.0, ge=0.5, le=1.5)


_NEURAL_TTS_VOICES = {
    "en": ("en-US-AvaNeural", 0.92),
    "tanglish": ("en-IN-NeerjaNeural", 0.86),
    "ta": ("ta-IN-PallaviNeural", 0.85),
    "ml": ("ml-IN-SobhanaNeural", 0.85),
    "hi": ("hi-IN-SwaraNeural", 0.88),
    "te": ("te-IN-ShrutiNeural", 0.85),
    "kn": ("kn-IN-SapnaNeural", 0.85),
    "es": ("es-ES-ElviraNeural", 0.92),
    "fr": ("fr-FR-DeniseNeural", 0.92),
    "de": ("de-DE-KatjaNeural", 0.92),
}
_TTS_AUDIO_CACHE: Dict[str, bytes] = {}


@router.post(
    "/career/interview/tts",
    status_code=status.HTTP_200_OK,
    summary="Synthesize natural neural speech audio for interview prompts",
)
async def synthesize_interview_tts(
    request: InterviewTTSRequest,
    current_user: User = Depends(get_current_user),
):
    """Stream natural neural MP3 speech for English, Tamil, Tanglish, Malayalam, Hindi, etc."""
    import edge_tts

    lang = (request.language or "en").strip().lower()
    voice_name, base_factor = _NEURAL_TTS_VOICES.get(lang) or _NEURAL_TTS_VOICES.get(lang[:2]) or ("en-US-AvaNeural", 0.92)
    effective_rate = max(0.55, min(1.35, float(request.rate or 1.0) * base_factor))
    pct = int(round((effective_rate - 1.0) * 100))
    rate_str = f"{pct:+d}%"
    text_clean = request.text.strip()
    cache_key = f"{voice_name}:{rate_str}:{text_clean}"
    if cache_key in _TTS_AUDIO_CACHE:
        return Response(content=_TTS_AUDIO_CACHE[cache_key], media_type="audio/mpeg")

    try:
        comm = edge_tts.Communicate(text_clean, voice_name, rate=rate_str)
        chunks: List[bytes] = []
        async for chunk in comm.stream():
            if chunk.get("type") == "audio" and chunk.get("data"):
                chunks.append(chunk["data"])
        audio_bytes = b"".join(chunks)
        if not audio_bytes:
            raise HTTPException(status_code=502, detail="Neural TTS returned empty audio")
        if len(_TTS_AUDIO_CACHE) >= 64:
            _TTS_AUDIO_CACHE.pop(next(iter(_TTS_AUDIO_CACHE)))
        _TTS_AUDIO_CACHE[cache_key] = audio_bytes
        return Response(content=audio_bytes, media_type="audio/mpeg")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Neural TTS synthesis failed: {exc}") from exc


