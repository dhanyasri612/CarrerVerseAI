from app.models.role import Role
from app.models.user import User
from app.models.candidate_profile import CandidateProfile
from app.models.resume import Resume
from app.models.parsed_resume import ParsedResume
from app.models.github_profile import GitHubProfile
from app.models.github_repository import GitHubRepository
from app.models.github_repository_file import GitHubRepositoryFile
from app.models.github_repository_document import GitHubRepositoryDocument
from app.models.linkedin_profile import LinkedInProfile
from app.models.leetcode_profile import LeetCodeProfile
from app.models.hackerrank_profile import HackerRankProfile
from app.models.certification import Certification
from app.models.job import Job
from app.models.interview_session import InterviewSession
from app.models.teaching_progress import TeachingProgress
from app.models.course_document import CourseDocument
from app.models.proctoring_event import ProctoringEvent, ProctoringSession
from app.models.career_roadmap import (
    CareerRoadmap,
    RoadmapVersion,
    RoadmapMilestone,
    RoadmapTrendSignal,
    RoadmapChangeLog,
)
from app.models.dsa_studio import (
    PlatformProblemCatalogue,
    CandidateProblemStatus,
    PlatformSyncLog,
)
from app.models.question_bank import SavedQuestion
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
    ProjectRecommendationRecord,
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
from app.models.progress_history import ProgressHistory

__all__ = [
    "Role",
    "User",
    "CandidateProfile",
    "Resume",
    "ParsedResume",
    "GitHubProfile",
    "GitHubRepository",
    "GitHubRepositoryFile",
    "GitHubRepositoryDocument",
    "LinkedInProfile",
    "LeetCodeProfile",
    "HackerRankProfile",
    "Certification",
    "Job",
    "InterviewSession",
    "TeachingProgress",
    "CourseDocument",
    "ProctoringEvent",
    "ProctoringSession",
    "CareerRoadmap",
    "RoadmapVersion",
    "RoadmapMilestone",
    "RoadmapTrendSignal",
    "RoadmapChangeLog",
    "PlatformProblemCatalogue",
    "CandidateProblemStatus",
    "PlatformSyncLog",
    "SavedQuestion",
    "AdaptiveDsaProblem",
    "AdaptiveDsaAttempt",
    "StudentTopicMastery",
    "AdaptiveDsaTutorMessage",
    "CopilotConversation",
    "CopilotMessage",
    "ProjectWorkspace",
    "ProjectPlan",
    "ProjectMilestone",
    "ProjectTask",
    "ProjectMentorConversation",
    "ProjectMentorMessage",
    "ProjectGithubReview",
    "ProjectRecommendationRecord",
    "ProjectVerificationAnalysis",
    "ProjectSkillVerification",
    "ProjectCodeFinding",
    "ProjectAuthenticitySignal",
    "CommunicationPracticeSession",
    "CommunicationPracticeAttempt",
    "CommunicationProgressSnapshot",
    "ProgressHistory",
]
