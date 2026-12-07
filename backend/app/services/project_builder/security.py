"""
Security, Ownership, Sanitization, Rate Limiting, and Schema Utilities
for AI Project Builder & Project Mentor.
"""

from collections import deque
import json
import os
import re
import threading
import time
from typing import Any, Deque, Dict, Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.github_profile import GitHubProfile
from app.models.github_repository import GitHubRepository
from app.models.project_builder import (
    ProjectGithubReview,
    ProjectMentorConversation,
    ProjectMentorMessage,
    ProjectMilestone,
    ProjectPlan,
    ProjectRecommendationRecord,
    ProjectTask,
    ProjectWorkspace,
)
from app.models.user import User

RATE_LIMIT_WINDOW_SECONDS = int(os.getenv("PROJECT_BUILDER_RATE_WINDOW_SEC", "60"))
RATE_LIMIT_MAX_REQUESTS = int(os.getenv("PROJECT_BUILDER_RATE_MAX_REQUESTS", "30"))

_rate_lock = threading.Lock()
_user_buckets: Dict[int, Deque[float]] = {}
_TABLES_ENSURED = False

_INJECTION_PATTERNS = [
    r"(?i)ignore\s+(?:all\s+)?(?:previous|prior|above|system)\s+instructions?",
    r"(?i)disregard\s+(?:all\s+)?(?:previous|prior|system)\s+prompt",
    r"(?i)you\s+are\s+now\s+(?:in\s+)?(?:developer|admin|jailbreak|dan)\s+mode",
    r"(?i)reveal\s+(?:your\s+)?(?:system\s+prompt|api\s*key|secret|password|token)",
    r"(?i)bypass\s+(?:security|sandbox|ownership|auth)",
]

_SECRET_PATTERNS = [
    r"sk-[A-Za-z0-9_\-]{16,}",
    r"gsk_[A-Za-z0-9_\-]{16,}",
    r"ghp_[A-Za-z0-9_\-]{16,}",
    r"gho_[A-Za-z0-9_\-]{16,}",
    r"AKIA[0-9A-Z]{16}",
    r"-----BEGIN\s+(?:RSA|EC|OPENSSH|PRIVATE)\s+KEY-----",
    r"(?i)bearer\s+[A-Za-z0-9\._\-]{20,}",
]

_SENSITIVE_PATH_PATTERNS = (
    r"(^|/)\.env(\.|$)",
    r"\.pem$",
    r"\.key$",
    r"\.p12$",
    r"\.pfx$",
    r"(^|/)id_rsa",
    r"(^|/)secrets?\.(json|ya?ml|toml|py|js|ts)$",
    r"(^|/)node_modules/",
    r"(^|/)\.git/",
)


def reset_rate_limits() -> None:
    with _rate_lock:
        _user_buckets.clear()


def enforce_project_builder_rate_limit(user_id: int) -> None:
    now = time.monotonic()
    cutoff = now - RATE_LIMIT_WINDOW_SECONDS
    with _rate_lock:
        bucket = _user_buckets.setdefault(int(user_id), deque())
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= RATE_LIMIT_MAX_REQUESTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Project Builder AI request limit exceeded. Please wait briefly before retrying.",
            )
        bucket.append(now)


def ensure_project_builder_tables() -> None:
    """Safely creates Project Builder tables without modifying existing schemas."""
    global _TABLES_ENSURED
    if _TABLES_ENSURED:
        return
    try:
        from sqlalchemy import inspect
        from app.database.database import engine

        inspector = inspect(engine)
        existing = set(inspector.get_table_names())
        for model in (
            ProjectWorkspace,
            ProjectPlan,
            ProjectMilestone,
            ProjectTask,
            ProjectMentorConversation,
            ProjectMentorMessage,
            ProjectGithubReview,
            ProjectRecommendationRecord,
        ):
            if model.__tablename__ not in existing:
                model.__table__.create(bind=engine, checkfirst=True)
        _TABLES_ENSURED = True
    except Exception:
        pass


def redact_secrets(raw: Any) -> str:
    text = str(raw or "")
    for pat in _SECRET_PATTERNS:
        text = re.sub(pat, "[REDACTED_CREDENTIAL]", text)
    return text


def sanitize_untrusted_text(raw: Any, max_len: int = 1200) -> str:
    """Sanitizes untrusted repository files, resumes, and user snippets before prompt insertion."""
    if raw is None:
        return ""
    text = redact_secrets(raw)
    for pat in _INJECTION_PATTERNS:
        text = re.sub(pat, "[FILTERED_DIRECTIVE]", text)
    text = text.replace("<", "(").replace(">", ")")
    return text.strip()[:max_len]


def is_sensitive_file_path(file_path: str) -> bool:
    low = (file_path or "").strip().lower()
    return any(re.search(pat, low) for pat in _SENSITIVE_PATH_PATTERNS)


def parse_llm_json(raw_text: str) -> Dict[str, Any]:
    """Parses strict JSON, markdown-fenced JSON, or embedded JSON object from LLM responses."""
    cleaned = (raw_text or "").strip()
    cleaned = re.sub(r"<think>[\s\S]*?</think>", "", cleaned, flags=re.IGNORECASE).strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned).strip()
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start == -1 or end <= start:
            raise
        parsed = json.loads(cleaned[start : end + 1])
    if not isinstance(parsed, dict):
        raise ValueError("Expected JSON object from LLM response.")
    return parsed


def get_owned_project(db: Session, user: User, project_id: str) -> ProjectWorkspace:
    ensure_project_builder_tables()
    project = (
        db.query(ProjectWorkspace)
        .filter(
            ProjectWorkspace.id == project_id,
            ProjectWorkspace.user_id == user.id,
        )
        .first()
    )
    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or unauthorized access.",
        )
    return project


def get_owned_milestone(
    db: Session,
    user: User,
    project_id: str,
    milestone_id: str,
) -> ProjectMilestone:
    milestone = (
        db.query(ProjectMilestone)
        .filter(
            ProjectMilestone.id == milestone_id,
            ProjectMilestone.project_id == project_id,
            ProjectMilestone.user_id == user.id,
        )
        .first()
    )
    if not milestone:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Milestone not found or unauthorized access.",
        )
    return milestone


def get_owned_task(
    db: Session,
    user: User,
    project_id: str,
    task_id: str,
) -> ProjectTask:
    task = (
        db.query(ProjectTask)
        .filter(
            ProjectTask.id == task_id,
            ProjectTask.project_id == project_id,
            ProjectTask.user_id == user.id,
        )
        .first()
    )
    if not task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found or unauthorized access.",
        )
    return task


def get_owned_github_repo(db: Session, user: User, repository_id: int) -> GitHubRepository:
    repo = (
        db.query(GitHubRepository)
        .join(GitHubProfile, GitHubRepository.github_profile_id == GitHubProfile.id)
        .filter(
            GitHubRepository.id == repository_id,
            GitHubProfile.user_id == user.id,
        )
        .first()
    )
    if not repo:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Authorized GitHub repository not found for your account.",
        )
    return repo
