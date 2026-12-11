import os
os.environ["USE_TF"] = "0"
os.environ["USE_FLAX"] = "0"
os.environ["USE_TORCH"] = "1"
os.environ["TOKENIZERS_PARALLELISM"] = "false"
os.environ["OMP_NUM_THREADS"] = "1"

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.database.database import (
    Base,
    engine,
    ensure_resume_cache_columns,
    ensure_course_document_table,
    ensure_proctoring_table,
    ensure_submission_lock_table,
    ensure_roadmap_tables,
    ensure_interview_session_columns,
    ensure_project_authenticity_tables,
)
from app.core.config import CORS_ORIGINS
from app.models.role import Role
from app.models.user import User
from app.models.resume import Resume
from app.models.parsed_resume import ParsedResume
from app.models.job import Job
from app.models.candidate_profile import CandidateProfile
from app.models.github_profile import GitHubProfile
from app.models.github_repository import GitHubRepository
from app.models.github_repository_document import GitHubRepositoryDocument
from app.models.github_repository_file import GitHubRepositoryFile
from app.models.leetcode_profile import LeetCodeProfile
from app.models.hackerrank_profile import HackerRankProfile
from app.models.linkedin_profile import LinkedInProfile
from app.models.certification import Certification
from app.models.interview_session import InterviewSession
from app.models.teaching_progress import TeachingProgress
from app.models.profile_quiz_session import ProfileQuizSession
from app.models.course_document import CourseDocument
from app.models.proctoring_event import ProctoringEvent, ProctoringSession
from app.models.skill_intelligence_cache import SkillIntelligenceCache
from app.models.career_intelligence import CareerIntelligenceReport
from app.models.adaptive_dsa import (
    AdaptiveDsaProblem,
    AdaptiveDsaAttempt,
    StudentTopicMastery,
    AdaptiveDsaTutorMessage,
)
from app.models.career_copilot import (
    CopilotConversation,
    CopilotMessage,
)
from app.models.project_builder import (
    ProjectWorkspace,
    ProjectPlan,
    ProjectMilestone,
    ProjectTask,
    ProjectMentorConversation,
    ProjectMentorMessage,
    ProjectGithubReview,
)
from app.models.project_authenticity import (
    ProjectVerificationAnalysis,
    ProjectSkillVerification,
    ProjectCodeFinding,
    ProjectAuthenticitySignal,
)
from app.models.communication_practice import (
    CommunicationPracticeSession,
    CommunicationPracticeAttempt,
    CommunicationProgressSnapshot,
)

from app.routers import (
    auth,
    profile,
    resume,
    parser,
    job,
    skill_gap,
    recommendation,
    resume_improvement,
    career_roadmap,
    candidate_profile,
    github,
    leetcode,
    hackerrank,
    linkedin,
    certification,
    candidate_intelligence,
    career_intelligence,
    ai,
    adaptive_dsa,
    course_document,
    progress_predictor,
    career_copilot,
    project_builder,
    project_authenticity,
    communication_practice,
)

Base.metadata.create_all(bind=engine)
ensure_resume_cache_columns()
ensure_course_document_table()
ensure_proctoring_table()
ensure_submission_lock_table()
ensure_roadmap_tables()
ensure_interview_session_columns()
ensure_project_authenticity_tables()
app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth.router)
app.include_router(profile.router)
app.include_router(resume.router)
app.include_router(parser.router)
app.include_router(job.router)
app.include_router(skill_gap.router)
app.include_router(recommendation.router)
app.include_router(resume_improvement.router)
app.include_router(career_roadmap.router)
app.include_router(candidate_profile.router)
app.include_router(github.router)
app.include_router(leetcode.router)
app.include_router(hackerrank.router)
app.include_router(linkedin.router)
app.include_router(certification.router)
app.include_router(candidate_intelligence.router)
app.include_router(career_intelligence.router)
app.include_router(ai.router)
app.include_router(adaptive_dsa.router)
app.include_router(course_document.router)
app.include_router(course_document.router, prefix="/api/v1")
app.include_router(career_copilot.router)
app.include_router(project_builder.router)
app.include_router(project_authenticity.router)
app.include_router(communication_practice.router)


@app.get("/", tags=["Health Check"])
def read_root():
    return {
        "message": "CarrerVerseAI API",
        "status": "healthy",
        "service": "CareerVerseAI Backend API",
        "version": "1.0.0"
    }

app.include_router(progress_predictor.router)