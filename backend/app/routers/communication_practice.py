from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.schemas.communication_practice import (
    AudioUploadResponse,
    CommunicationPracticeAttemptCreateRequest,
    CommunicationPracticeAttemptResponse,
    CommunicationPracticeSessionCreateRequest,
    CommunicationPracticeSessionDetailResponse,
    CommunicationPracticeSessionResponse,
    CommunicationProgressHistoryResponse,
    CommunicationProgressSnapshotResponse,
    ProjectPresentationQuestionRequest,
    ProjectPresentationQuestionResponse,
    SpeechAnalysisRequest,
    SpeechAnalysisResponse,
    TranscribeAudioRequest,
    TranscribeAudioResponse,
)
from app.services.communication_practice_service import (
    analyze_speech,
    create_practice_attempt,
    create_practice_session,
    generate_project_presentation_questions,
    get_next_question_id,
    get_practice_session,
    get_questions_for_category,
    get_session_attempts,
    get_user_practice_sessions,
    get_progress_history,
    update_progress_snapshot,
    update_session_status,
    transcribe_audio,
)

router = APIRouter(prefix="/communication", tags=["Communication Coach"])


@router.post(
    "/session",
    response_model=CommunicationPracticeSessionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new communication practice session",
)
def create_communication_practice_session(
    request: CommunicationPracticeSessionCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CommunicationPracticeSessionResponse:
    session = create_practice_session(db, current_user.id, request)
    return CommunicationPracticeSessionResponse.model_validate(session)


@router.get(
    "/sessions",
    response_model=List[CommunicationPracticeSessionResponse],
    status_code=status.HTTP_200_OK,
    summary="Get user's communication practice sessions",
)
def get_communication_practice_sessions(
    limit: int = 50,
    offset: int = 0,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> List[CommunicationPracticeSessionResponse]:
    sessions = get_user_practice_sessions(db, current_user.id, limit, offset)
    return [CommunicationPracticeSessionResponse.model_validate(s) for s in sessions]


@router.get(
    "/session/{session_id}",
    response_model=CommunicationPracticeSessionDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Get a communication practice session with attempts",
)
def get_communication_practice_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CommunicationPracticeSessionDetailResponse:
    session = get_practice_session(db, current_user.id, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Practice session not found")

    attempts = get_session_attempts(db, current_user.id, session_id)
    attempt_responses = [CommunicationPracticeAttemptResponse.model_validate(a) for a in attempts]

    return CommunicationPracticeSessionDetailResponse(
        **CommunicationPracticeSessionResponse.model_validate(session).model_dump(),
        attempts=attempt_responses,
    )


@router.get(
    "/questions/{category}",
    response_model=List[dict],
    status_code=status.HTTP_200_OK,
    summary="Get practice questions for a category",
)
def get_practice_questions(
    category: str,
    language: str = "en",
    current_user: User = Depends(get_current_user),
) -> List[dict]:
    from app.schemas.communication_practice import COMMUNICATION_CATEGORIES
    if category not in COMMUNICATION_CATEGORIES:
        raise HTTPException(status_code=400, detail=f"Invalid category. Must be one of: {', '.join(sorted(COMMUNICATION_CATEGORIES))}")

    questions = get_questions_for_category(category, language)
    return [q.model_dump() for q in questions]


@router.post(
    "/session/{session_id}/attempt",
    response_model=CommunicationPracticeAttemptResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a practice attempt with transcription and get AI feedback",
)
async def submit_practice_attempt(
    session_id: int,
    request: CommunicationPracticeAttemptCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CommunicationPracticeAttemptResponse:
    session = get_practice_session(db, current_user.id, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Practice session not found")

    if request.session_id != session_id:
        raise HTTPException(status_code=400, detail="Session ID mismatch")

    question_obj = None
    for cat_questions in get_questions_for_category(session.category, session.language):
        if cat_questions.question_id == request.question_id:
            question_obj = cat_questions
            break

    if not question_obj:
        raise HTTPException(status_code=400, detail="Invalid question ID for this session category")

    if not request.transcription or not request.transcription.strip():
        raise HTTPException(status_code=400, detail="Transcription is required")

    speech_analysis = await analyze_speech(
        SpeechAnalysisRequest(
            transcription=request.transcription,
            audio_duration_seconds=request.audio_duration_seconds,
            question=question_obj.question,
            category=session.category,
            language=session.language,
        )
    )

    scores = {
        "completeness": speech_analysis.speech_metrics.completeness_score,
        "relevance": speech_analysis.speech_metrics.relevance_score,
        "clarity": speech_analysis.speech_metrics.clarity_score,
        "organization": speech_analysis.speech_metrics.organization_score,
        "overall": speech_analysis.speech_metrics.overall_score,
    }

    attempt = create_practice_attempt(
        db=db,
        user_id=current_user.id,
        request=request,
        transcription=request.transcription,
        speech_metrics=speech_analysis.speech_metrics,
        ai_feedback=speech_analysis.ai_feedback,
        scores=scores,
        question_text=question_obj.question,
    )

    update_progress_snapshot(db, current_user.id)

    return CommunicationPracticeAttemptResponse.model_validate(attempt)


@router.post(
    "/session/{session_id}/next-question",
    response_model=dict,
    status_code=status.HTTP_200_OK,
    summary="Get the next unpracticed question for the session",
)
def get_next_practice_question(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    session = get_practice_session(db, current_user.id, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Practice session not found")

    attempts = get_session_attempts(db, current_user.id, session_id)
    attempted_ids = [a.question_id for a in attempts]

    next_question_id = get_next_question_id(session.category, attempted_ids)

    if not next_question_id:
        return {"question": None, "message": "All questions in this category have been attempted"}

    questions = get_questions_for_category(session.category, session.language)
    next_question = next((q for q in questions if q.question_id == next_question_id), None)

    if not next_question:
        return {"question": None, "message": "No more questions available"}

    return {
        "question": next_question.model_dump(),
        "attempted_count": len(attempted_ids),
        "total_questions": len(questions),
    }


@router.post(
    "/session/{session_id}/complete",
    response_model=CommunicationPracticeSessionResponse,
    status_code=status.HTTP_200_OK,
    summary="Mark a practice session as completed",
)
def complete_practice_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CommunicationPracticeSessionResponse:
    session = update_session_status(db, session_id, current_user.id, "completed")
    if not session:
        raise HTTPException(status_code=404, detail="Practice session not found")

    update_progress_snapshot(db, current_user.id)

    return CommunicationPracticeSessionResponse.model_validate(session)


@router.post(
    "/analyze-speech",
    response_model=SpeechAnalysisResponse,
    status_code=status.HTTP_200_OK,
    summary="Analyze speech transcription and get AI feedback (standalone, no session required)",
)
async def analyze_speech_endpoint(
    request: SpeechAnalysisRequest,
    current_user: User = Depends(get_current_user),
) -> SpeechAnalysisResponse:
    return await analyze_speech(request)


@router.post(
    "/upload-audio",
    response_model=AudioUploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload audio file for transcription",
)
async def upload_audio(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
) -> AudioUploadResponse:
    """Upload audio file for speech-to-text transcription."""
    # Validate file type
    allowed_types = {"audio/wav", "audio/mp3", "audio/mpeg", "audio/webm", "audio/ogg", "audio/mp4", "audio/m4a"}
    if file.content_type not in allowed_types:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid audio format. Allowed: {', '.join(allowed_types)}"
        )
    
    # Validate file size (max 25MB)
    max_size = 25 * 1024 * 1024
    content = await file.read()
    if len(content) > max_size:
        raise HTTPException(status_code=400, detail="File too large. Maximum 25MB.")
    
    # Save file
    import os
    import uuid
    upload_dir = "uploads/communication_audio"
    os.makedirs(upload_dir, exist_ok=True)
    
    file_extension = os.path.splitext(file.filename)[1] if file.filename else ".wav"
    unique_name = f"{uuid.uuid4()}{file_extension}"
    file_path = os.path.join(upload_dir, unique_name)
    
    with open(file_path, "wb") as buffer:
        buffer.write(content)
    
    file_size = len(content)
    
    # Estimate duration (rough approximation)
    # For WAV: ~1MB per minute, for MP3: ~1MB per 10 minutes
    # This is a rough estimate
    duration_estimate = file_size / (1024 * 1024)  # minutes for WAV
    if file_extension.lower() in [".mp3", ".m4a", ".aac"]:
        duration_estimate *= 10
    
    return AudioUploadResponse(
        file_path=file_path,
        file_size=file_size,
        duration_seconds=duration_estimate * 60 if duration_estimate else None,
    )


@router.post(
    "/transcribe-audio",
    response_model=TranscribeAudioResponse,
    status_code=status.HTTP_200_OK,
    summary="Transcribe uploaded audio file to text",
)
async def transcribe_audio_endpoint(
    request: TranscribeAudioRequest,
    current_user: User = Depends(get_current_user),
) -> TranscribeAudioResponse:
    """Transcribe audio file to text using speech-to-text."""
    # Verify file exists and belongs to user (basic check)
    import os
    if not os.path.exists(request.audio_file_path):
        raise HTTPException(status_code=404, detail="Audio file not found")
    
    # Security: ensure file is in uploads directory
    if not request.audio_file_path.startswith("uploads/"):
        raise HTTPException(status_code=403, detail="Invalid file path")
    
    return await transcribe_audio(request)


@router.post(
    "/session/{session_id}/attempt-with-audio",
    response_model=CommunicationPracticeAttemptResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a practice attempt with audio file (auto-transcribe and analyze)",
)
async def submit_practice_attempt_with_audio(
    session_id: int,
    question_id: str = Form(...),
    audio_file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CommunicationPracticeAttemptResponse:
    """Upload audio, transcribe, and analyze in one request."""
    session = get_practice_session(db, current_user.id, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Practice session not found")
    
    # Validate question
    question_obj = None
    for cat_questions in get_questions_for_category(session.category, session.language):
        if cat_questions.question_id == question_id:
            question_obj = cat_questions
            break
    
    if not question_obj:
        raise HTTPException(status_code=400, detail="Invalid question ID for this session category")
    
    # Upload audio
    allowed_types = {"audio/wav", "audio/mp3", "audio/mpeg", "audio/webm", "audio/ogg", "audio/mp4", "audio/m4a"}
    if audio_file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="Invalid audio format")
    
    max_size = 25 * 1024 * 1024
    content = await audio_file.read()
    if len(content) > max_size:
        raise HTTPException(status_code=400, detail="File too large. Maximum 25MB.")
    
    import os
    import uuid
    upload_dir = "uploads/communication_audio"
    os.makedirs(upload_dir, exist_ok=True)
    
    file_extension = os.path.splitext(audio_file.filename)[1] if audio_file.filename else ".wav"
    unique_name = f"{uuid.uuid4()}{file_extension}"
    file_path = os.path.join(upload_dir, unique_name)
    
    with open(file_path, "wb") as buffer:
        buffer.write(content)
    
    file_size = len(content)
    
    # Transcribe
    transcribe_result = await transcribe_audio(TranscribeAudioRequest(
        audio_file_path=file_path,
        language=session.language,
    ))
    
    transcription = transcribe_result.transcription
    if not transcription or not transcription.strip():
        # Clean up file on failure
        try:
            os.remove(file_path)
        except:
            pass
        raise HTTPException(status_code=400, detail="Could not transcribe audio. Please try again or use text input.")
    
    # Analyze speech
    speech_analysis = await analyze_speech(
        SpeechAnalysisRequest(
            transcription=transcription,
            audio_duration_seconds=None,  # Could be estimated from file
            question=question_obj.question,
            category=session.category,
            language=session.language,
        )
    )
    
    scores = {
        "completeness": speech_analysis.speech_metrics.completeness_score,
        "relevance": speech_analysis.speech_metrics.relevance_score,
        "clarity": speech_analysis.speech_metrics.clarity_score,
        "organization": speech_analysis.speech_metrics.organization_score,
        "technical_accuracy": speech_analysis.speech_metrics.technical_accuracy_score,
        "overall": speech_analysis.speech_metrics.overall_score,
    }
    
    attempt = create_practice_attempt(
        db=db,
        user_id=current_user.id,
        request=CommunicationPracticeAttemptCreateRequest(
            session_id=session_id,
            question_id=question_id,
            transcription=transcription,
            audio_duration_seconds=None,
            audio_file_path=file_path,
            audio_file_size=file_size,
        ),
        transcription=transcription,
        speech_metrics=speech_analysis.speech_metrics,
        ai_feedback=speech_analysis.ai_feedback,
        scores=scores,
        question_text=question_obj.question,
    )
    
    update_progress_snapshot(db, current_user.id)
    
    return CommunicationPracticeAttemptResponse.model_validate(attempt)


@router.post(
    "/attempts/compare",
    response_model=dict,
    status_code=status.HTTP_200_OK,
    summary="Compare two practice attempts",
)
def compare_attempts(
    attempt_id_1: int = Form(...),
    attempt_id_2: int = Form(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    """Compare two practice attempts side by side."""
    from app.models.communication_practice import CommunicationPracticeAttempt
    
    attempt1 = db.query(CommunicationPracticeAttempt).filter(
        CommunicationPracticeAttempt.id == attempt_id_1,
        CommunicationPracticeAttempt.user_id == current_user.id,
    ).first()
    
    attempt2 = db.query(CommunicationPracticeAttempt).filter(
        CommunicationPracticeAttempt.id == attempt_id_2,
        CommunicationPracticeAttempt.user_id == current_user.id,
    ).first()
    
    if not attempt1 or not attempt2:
        raise HTTPException(status_code=404, detail="One or both attempts not found")
    
    def attempt_to_dict(a: CommunicationPracticeAttempt) -> dict:
        return {
            "id": a.id,
            "question": a.question,
            "question_id": a.question_id,
            "transcription": a.transcription,
            "audio_duration_seconds": a.audio_duration_seconds,
            "speech_metrics": {
                "speaking_speed_wpm": a.speaking_speed_wpm,
                "filler_word_count": a.filler_word_count,
                "filler_words": a.filler_words,
                "pause_count": a.pause_count,
                "pause_patterns": a.pause_patterns,
                "sentence_count": a.sentence_count,
                "word_count": a.word_count,
            },
            "scores": {
                "completeness": a.completeness_score,
                "relevance": a.relevance_score,
                "clarity": a.clarity_score,
                "organization": a.organization_score,
                "technical_accuracy": a.technical_accuracy_score,
                "overall": a.overall_score,
            },
            "ai_feedback": a.ai_feedback,
            "strengths": a.strengths,
            "improvement_areas": a.improvement_areas,
            "created_at": a.created_at.isoformat() if a.created_at else None,
        }
    
    a1 = attempt_to_dict(attempt1)
    a2 = attempt_to_dict(attempt2)
    
    # Calculate differences
    score_diff = {}
    for key in ["completeness", "relevance", "clarity", "organization", "technical_accuracy", "overall"]:
        v1 = a1["scores"].get(key)
        v2 = a2["scores"].get(key)
        if v1 is not None and v2 is not None:
            score_diff[key] = round(v2 - v1, 1)
    
    metric_diff = {}
    for key in ["speaking_speed_wpm", "filler_word_count", "pause_count", "sentence_count", "word_count"]:
        v1 = a1["speech_metrics"].get(key)
        v2 = a2["speech_metrics"].get(key)
        if v1 is not None and v2 is not None:
            metric_diff[key] = round(v2 - v1, 1)
    
    return {
        "attempt_1": a1,
        "attempt_2": a2,
        "score_differences": score_diff,
        "metric_differences": metric_diff,
        "summary": {
            "improved_scores": [k for k, v in score_diff.items() if v > 0],
            "declined_scores": [k for k, v in score_diff.items() if v < 0],
            "stable_scores": [k for k, v in score_diff.items() if v == 0],
        },
    }


@router.delete(
    "/session/{session_id}",
    response_model=dict,
    status_code=status.HTTP_200_OK,
    summary="Delete a practice session and all its attempts",
)
def delete_practice_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    """Delete a practice session and all associated attempts."""
    from app.models.communication_practice import CommunicationPracticeAttempt, CommunicationPracticeSession
    import os
    
    session = db.query(CommunicationPracticeSession).filter(
        CommunicationPracticeSession.id == session_id,
        CommunicationPracticeSession.user_id == current_user.id,
    ).first()
    
    if not session:
        raise HTTPException(status_code=404, detail="Practice session not found")
    
    # Get attempts to clean up audio files
    attempts = db.query(CommunicationPracticeAttempt).filter(
        CommunicationPracticeAttempt.session_id == session_id,
        CommunicationPracticeAttempt.user_id == current_user.id,
    ).all()
    
    # Delete audio files
    for attempt in attempts:
        if attempt.audio_file_path and os.path.exists(attempt.audio_file_path):
            try:
                os.remove(attempt.audio_file_path)
            except:
                pass
    
    # Delete attempts
    db.query(CommunicationPracticeAttempt).filter(
        CommunicationPracticeAttempt.session_id == session_id,
    ).delete()
    
    # Delete session
    db.delete(session)
    db.commit()
    
    return {"message": "Practice session deleted successfully", "deleted_session_id": session_id}


@router.get(
    "/recommendation",
    response_model=dict,
    status_code=status.HTTP_200_OK,
    summary="Get targeted practice recommendation based on progress history",
)
def get_practice_recommendation(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    """Get personalized practice recommendation based on user's weak areas."""
    from app.models.communication_practice import CommunicationPracticeAttempt, CommunicationPracticeSession
    from collections import Counter
    
    attempts = db.query(CommunicationPracticeAttempt).filter(
        CommunicationPracticeAttempt.user_id == current_user.id,
    ).all()
    
    if not attempts:
        return {
            "recommendation": "Start with Self Introduction practice to build your foundation.",
            "suggested_category": "self_introduction",
            "reason": "No practice history found. Self Introduction is the best starting point.",
            "focus_areas": ["structure", "conciseness", "relevance"],
        }
    
    # Analyze weak areas across all attempts
    all_improvements = []
    category_scores = {}
    category_counts = {}
    
    for attempt in attempts:
        if attempt.improvement_areas:
            all_improvements.extend(attempt.improvement_areas)
        
        # Get category for this attempt
        session = db.query(CommunicationPracticeSession).filter(
            CommunicationPracticeSession.id == attempt.session_id
        ).first()
        if session:
            cat = session.category
            if cat not in category_scores:
                category_scores[cat] = []
                category_counts[cat] = 0
            if attempt.overall_score:
                category_scores[cat].append(attempt.overall_score)
            category_counts[cat] += 1
    
    # Find most common improvement areas
    improvement_counts = Counter(all_improvements)
    top_improvements = [item for item, _ in improvement_counts.most_common(3)]
    
    # Find weakest category
    weakest_category = None
    lowest_avg = 10.0
    for cat, scores in category_scores.items():
        if scores:
            avg = sum(scores) / len(scores)
            if avg < lowest_avg:
                lowest_avg = avg
                weakest_category = cat
    
    # Generate recommendation
    if weakest_category:
        recommendation = f"Focus on {weakest_category.replace('_', ' ').title()} practice. Your average score is {lowest_avg:.1f}/10."
        suggested_category = weakest_category
    else:
        recommendation = "Continue practicing across all categories to maintain balanced skills."
        suggested_category = "general_speaking"
    
    return {
        "recommendation": recommendation,
        "suggested_category": suggested_category,
        "reason": f"Based on {len(attempts)} attempts across {len(category_scores)} categories.",
        "focus_areas": top_improvements,
        "weakest_category": weakest_category,
        "category_scores": {
            cat: round(sum(scores) / len(scores), 1) if scores else None
            for cat, scores in category_scores.items()
        },
    }


@router.post(
    "/project-questions",
    response_model=ProjectPresentationQuestionResponse,
    status_code=status.HTTP_200_OK,
    summary="Generate project-specific presentation questions",
)
async def get_project_presentation_questions(
    request: ProjectPresentationQuestionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectPresentationQuestionResponse:
    questions = await generate_project_presentation_questions(request, db, current_user)
    project_context = {}

    if request.project_id:
        from app.models.project_builder import ProjectWorkspace
        project = db.query(ProjectWorkspace).filter(ProjectWorkspace.id == request.project_id, ProjectWorkspace.user_id == current_user.id).first()
        if project:
            project_context = {
                "project_id": project.id,
                "title": project.title,
                "description": project.description,
                "tech_stack": project.tech_stack,
            }

    if request.repository_id:
        from app.models.github_repository import GitHubRepository
        repo = db.query(GitHubRepository).filter(GitHubRepository.id == request.repository_id, GitHubRepository.user_id == current_user.id).first()
        if repo:
            project_context["repository"] = {
                "id": repo.id,
                "name": repo.name,
                "description": repo.description,
                "language": repo.language,
            }

    return ProjectPresentationQuestionResponse(
        questions=questions,
        project_context=project_context if project_context else None,
    )


@router.get(
    "/progress",
    response_model=CommunicationProgressHistoryResponse,
    status_code=status.HTTP_200_OK,
    summary="Get communication practice progress history",
)
def get_communication_progress(
    limit: int = 30,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CommunicationProgressHistoryResponse:
    snapshots = get_progress_history(db, current_user.id, limit)

    snapshot_responses = [CommunicationProgressSnapshotResponse.model_validate(s) for s in snapshots]

    recent_snapshots = snapshots[:7] if snapshots else []

    all_strengths = []
    all_improvements = []
    total_minutes = 0

    for s in recent_snapshots:
        if s.strengths:
            all_strengths.extend(s.strengths)
        if s.improvement_areas:
            all_improvements.extend(s.improvement_areas)
        total_minutes += s.total_attempts * 2

    from collections import Counter
    recent_strengths = [s for s, _ in Counter(all_strengths).most_common(5)]
    recent_improvements = [s for s, _ in Counter(all_improvements).most_common(5)]

    current_streak = 0
    if snapshots:
        dates = [s.date.date() for s in snapshots]
        dates.sort(reverse=True)
        today = datetime.utcnow().date()
        if dates[0] == today or dates[0] == today.replace(day=today.day - 1):
            current_streak = 1
            for i in range(1, len(dates)):
                if dates[i] == dates[i - 1].replace(day=dates[i - 1].day - 1):
                    current_streak += 1
                else:
                    break

    return CommunicationProgressHistoryResponse(
        snapshots=snapshot_responses,
        current_streak_days=current_streak,
        total_practice_time_minutes=total_minutes,
        recent_strengths=recent_strengths,
        recent_improvement_areas=recent_improvements,
    )


@router.get(
    "/categories",
    response_model=List[dict],
    status_code=status.HTTP_200_OK,
    summary="Get available practice categories with descriptions",
)
def get_practice_categories(
    current_user: User = Depends(get_current_user),
) -> List[dict]:
    return [
        {
            "id": "self_introduction",
            "label": "Self Introduction",
            "icon": "👤",
            "description": "Practice introducing yourself professionally in interviews and networking",
            "question_count": 3,
        },
        {
            "id": "project_explanation",
            "label": "Project Explanation",
            "icon": "📁",
            "description": "Learn to explain your projects clearly to technical and non-technical audiences",
            "question_count": 3,
        },
        {
            "id": "hr_communication",
            "label": "HR Communication",
            "icon": "🤝",
            "description": "Master behavioral and situational interview questions using STAR method",
            "question_count": 3,
        },
        {
            "id": "technical_explanation",
            "label": "Technical Explanation",
            "icon": "⚙️",
            "description": "Practice explaining complex technical concepts with clarity and structure",
            "question_count": 3,
        },
        {
            "id": "general_speaking",
            "label": "General Speaking Practice",
            "icon": "💬",
            "description": "Improve everyday professional communication and impromptu speaking",
            "question_count": 3,
        },
        {
            "id": "presentation_practice",
            "label": "Presentation Practice",
            "icon": "🎤",
            "description": "Develop presentation skills for demos, pitches, and technical talks",
            "question_count": 3,
        },
    ]
