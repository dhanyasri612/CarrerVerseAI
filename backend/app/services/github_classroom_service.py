"""
Repository-Aware GitHub Classroom Service.

Analyses the authenticated user's connected GitHubRepository, GitHubRepositoryFile,
and GitHubRepositoryDocument records to build repository-specific lessons,
verified code snippets, file locations, exercises, and persisted progress.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.github_profile import GitHubProfile
from app.models.github_repository import GitHubRepository
from app.models.github_repository_document import GitHubRepositoryDocument
from app.models.github_repository_file import GitHubRepositoryFile
from app.models.teaching_progress import TeachingProgress


_PATTERN_DETECTORS: List[Dict[str, Any]] = [
    {
        "id": "api_routing",
        "title": "API Routing & Request Handling",
        "category": "API Integration",
        "patterns": [r"@router\.", r"APIRouter", r"app\.(get|post|put|delete)", r"fetch\(", r"axios\.", r"express\."],
        "why": "Defines how client requests are validated, routed to handlers, and returned as structured JSON responses.",
        "explanation": "Routing layers separate HTTP transport concerns (paths, status codes, query/body validation) from core business logic.",
        "takeaways": [
            "Validate request payloads at the API boundary before running business logic.",
            "Return consistent HTTP status codes and error shapes.",
            "Keep route handlers thin by delegating work to service functions.",
        ],
    },
    {
        "id": "react_components",
        "title": "React Components, State & Hooks",
        "category": "Frontend Architecture",
        "patterns": [r"useState\(", r"useEffect\(", r"useMemo\(", r"export default function", r"import React"],
        "why": "Drives interactive UI rendering, local state updates, and side-effect synchronization with backend APIs.",
        "explanation": "Functional React components combine declarative JSX with hooks like useState, useEffect, and useMemo to keep UI in sync with data.",
        "takeaways": [
            "Keep state minimal and derive computed values with useMemo.",
            "Clean up or guard async effects to avoid stale updates.",
            "Separate API calls into service modules outside view components.",
        ],
    },
    {
        "id": "database_models",
        "title": "Database Models & Persistence",
        "category": "Database Operations",
        "patterns": [r"Column\(", r"sqlalchemy", r"db\.query\(", r"mongoose", r"SELECT ", r"CREATE TABLE"],
        "why": "Persists application entities reliably and enforces relationships, constraints, and queryable schemas.",
        "explanation": "ORM models and queries map structured application objects to database tables while managing sessions and transactions.",
        "takeaways": [
            "Index frequently queried foreign keys and lookup columns.",
            "Commit or roll back database transactions cleanly.",
            "Never trust unvalidated user input in database queries.",
        ],
    },
    {
        "id": "auth_security",
        "title": "Authentication & Access Control",
        "category": "Security & Auth",
        "patterns": [r"get_current_user", r"jwt", r"Bearer", r"Authorization", r"hash_password", r"ProtectedRoute"],
        "why": "Ensures only authenticated, authorized users can access protected endpoints and private user resources.",
        "explanation": "Token-based authentication verifies user identity on every request and scopes database queries to the current user.",
        "takeaways": [
            "Always scope user-owned resources (like private repos or profiles) to current_user.id.",
            "Store tokens securely and handle 401 expiration gracefully.",
            "Validate permissions on the server, never only in frontend UI.",
        ],
    },
    {
        "id": "error_handling",
        "title": "Error Handling & Resilience",
        "category": "Reliability",
        "patterns": [r"try:", r"except ", r"try\s*\{", r"catch\s*\(", r"HTTPException"],
        "why": "Prevents unexpected failures from crashing requests and surfaces clear, actionable diagnostics.",
        "explanation": "Structured try/catch blocks and typed exceptions isolate failure modes and allow graceful fallbacks.",
        "takeaways": [
            "Catch specific exceptions rather than swallowing all errors silently.",
            "Provide user-friendly messages without leaking internal stack traces.",
            "Always clean up loading/busy flags in finally blocks.",
        ],
    },
    {
        "id": "async_workflows",
        "title": "Asynchronous Data & Concurrency",
        "category": "Control Flow",
        "patterns": [r"async def ", r"async function", r"Promise\.all", r"await "],
        "why": "Allows non-blocking network and database I/O so the application stays responsive under load.",
        "explanation": "Async/await and Promise.all let independent I/O tasks run concurrently while keeping code readable.",
        "takeaways": [
            "Use Promise.all / Promise.allSettled for independent API requests.",
            "Handle both fulfilled and rejected outcomes explicitly.",
            "Avoid blocking synchronous work inside async request handlers.",
        ],
    },
]


def _extract_snippet(content: str, pattern: str, max_lines: int = 12) -> str:
    lines = content.splitlines()
    for idx, line in enumerate(lines):
        if re.search(pattern, line):
            start = max(0, idx - 2)
            end = min(len(lines), start + max_lines)
            return "\n".join(lines[start:end])
    return "\n".join(lines[:max_lines])


def _lang_for_file(path: str, fallback: str) -> str:
    ext = (path.split(".")[-1] or "").lower()
    mapping = {
        "py": "python",
        "js": "javascript",
        "jsx": "javascript",
        "ts": "typescript",
        "tsx": "typescript",
        "java": "java",
        "sql": "sql",
        "json": "json",
        "md": "markdown",
    }
    return mapping.get(ext, (fallback or "python").lower())


def get_github_classroom_workspace(
    db: Session,
    user_id: int,
    repository_id: int,
) -> Dict[str, Any]:
    """Builds a repository-aware classroom workspace for an authorized user's repository."""
    repo = (
        db.query(GitHubRepository)
        .join(GitHubProfile, GitHubRepository.github_profile_id == GitHubProfile.id)
        .filter(GitHubRepository.id == repository_id, GitHubProfile.user_id == user_id)
        .first()
    )
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found or not accessible.")

    files = (
        db.query(GitHubRepositoryFile)
        .filter(GitHubRepositoryFile.github_repository_id == repo.id)
        .all()
    )
    docs = (
        db.query(GitHubRepositoryDocument)
        .filter(GitHubRepositoryDocument.github_repository_id == repo.id)
        .all()
    )

    # Detect technologies from repo metadata + files
    techs: List[str] = []
    if repo.language:
        techs.append(repo.language)
    for t in (repo.topics or []):
        if t and str(t) not in techs:
            techs.append(str(t))
    for f in files[:40]:
        fp = (f.file_path or "").lower()
        if fp.endswith(".jsx") or fp.endswith(".tsx"):
            if "React" not in techs:
                techs.append("React")
        elif fp.endswith(".py") and "Python" not in techs:
            techs.append("Python")
        elif "dockerfile" in fp and "Docker" not in techs:
            techs.append("Docker")

    # Load persisted classroom progress
    section_id = f"gh_classroom:{repo.id}"
    row = (
        db.query(TeachingProgress)
        .filter(TeachingProgress.candidate_id == user_id, TeachingProgress.section_id == section_id, TeachingProgress.lesson_id == "workspace")
        .first()
    )
    ev_data = dict(row.mastery_evidence or {}) if row else {}
    completed_concepts = set(ev_data.get("completed_concepts", []))
    completed_exercises = set(ev_data.get("completed_exercises", []))
    visited_concepts = list(ev_data.get("visited_concepts", []))

    # Scan files for verified repository concepts
    discovered_concepts: List[Dict[str, Any]] = []
    seen_ids = set()

    for det in _PATTERN_DETECTORS:
        matched_file: Optional[GitHubRepositoryFile] = None
        matched_pat: Optional[str] = None
        for f in files:
            content = getattr(f, "content", None) or ""
            if not content:
                continue
            for pat in det["patterns"]:
                if re.search(pat, content):
                    matched_file = f
                    matched_pat = pat
                    break
            if matched_file:
                break

        if matched_file and matched_pat:
            seen_ids.add(det["id"])
            fp = matched_file.file_path
            snippet = _extract_snippet(matched_file.content or "", matched_pat)
            base_url = (repo.url or "").rstrip("/")
            branch = repo.default_branch or "main"
            gh_url = f"{base_url}/blob/{branch}/{fp}" if base_url.startswith("https://github.com/") else None

            discovered_concepts.append({
                "concept_id": det["id"],
                "title": det["title"],
                "category": det["category"],
                "verified_in_repo": True,
                "summary": f"Observed in {fp} within {repo.name}.",
                "introduction": f"In {repo.name}, {det['title']} is implemented directly in '{fp}'.",
                "why_it_matters": det["why"],
                "explanation": det["explanation"],
                "code_example": snippet,
                "code_language": _lang_for_file(fp, repo.language or "python"),
                "code_is_from_repo": True,
                "file_path": fp,
                "file_id": matched_file.id,
                "github_file_url": gh_url,
                "key_takeaways": det["takeaways"],
            })

    # Ensure at least 3 meaningful lessons even if file contents weren't synced yet
    if len(discovered_concepts) < 3:
        primary_lang = repo.language or (techs[0] if techs else "Software Engineering")
        fallback_file = files[0] if files else None
        fallback_fp = fallback_file.file_path if fallback_file else None
        fallback_snippet = (fallback_file.content or "")[:500] if fallback_file and fallback_file.content else f"// Explore {repo.name} ({primary_lang}) in the Code Walkthrough tab."
        base_url = (repo.url or "").rstrip("/")
        branch = repo.default_branch or "main"
        gh_url = (
            f"{base_url}/blob/{branch}/{fallback_fp}"
            if fallback_fp and base_url.startswith("https://github.com/")
            else (base_url if base_url.startswith("https://github.com/") else None)
        )

        fallback_defs = [
            {
                "concept_id": "project_architecture",
                "title": f"Project Architecture in {repo.name}",
                "category": "Project Architecture",
                "why": f"Understanding how {repo.name} organizes modules and entry points makes it easy to extend and explain in interviews.",
                "explanation": f"{repo.name} is built primarily with {primary_lang}. Reviewing its top-level structure reveals how responsibilities are separated.",
                "takeaways": [
                    f"Identify the entry point and core modules of {repo.name}.",
                    "Trace how data flows from inputs to outputs.",
                    "Document setup and architecture decisions in README.md.",
                ],
            },
            {
                "concept_id": "core_language_patterns",
                "title": f"{primary_lang} Patterns & Modularity",
                "category": "Programming Fundamentals",
                "why": f"Clean {primary_lang} functions and modules make {repo.name} testable and maintainable.",
                "explanation": f"Apply idiomatic {primary_lang} naming, small functions, and clear module boundaries.",
                "takeaways": [
                    "Keep functions focused on a single responsibility.",
                    "Handle invalid inputs and edge cases explicitly.",
                    "Write clear names that communicate intent.",
                ],
            },
            {
                "concept_id": "testing_and_docs",
                "title": "Documentation & Verification",
                "category": "Engineering Practices",
                "why": "Clear documentation and tests turn a personal repository into credible portfolio evidence.",
                "explanation": f"Use README guides and reproducible checks to verify {repo.name} behavior.",
                "takeaways": [
                    "Keep setup steps and environment requirements up to date.",
                    "Add automated checks for core behaviors.",
                    "Be ready to walk through one key file in interviews.",
                ],
            },
        ]
        for fd in fallback_defs:
            if fd["concept_id"] in seen_ids:
                continue
            discovered_concepts.append({
                "concept_id": fd["concept_id"],
                "title": fd["title"],
                "category": fd["category"],
                "verified_in_repo": bool(fallback_file),
                "summary": f"Recommended learning topic for {repo.name} ({primary_lang}).",
                "introduction": f"Explore how {fd['title']} applies to your {repo.name} repository.",
                "why_it_matters": fd["why"],
                "explanation": fd["explanation"],
                "code_example": fallback_snippet,
                "code_language": _lang_for_file(fallback_fp or "", primary_lang),
                "code_is_from_repo": bool(fallback_file and fallback_file.content),
                "file_path": fallback_fp or "Repository Root",
                "file_id": fallback_file.id if fallback_file else None,
                "github_file_url": gh_url,
                "key_takeaways": fd["takeaways"],
            })

    total_concepts = len(discovered_concepts)
    for idx, c in enumerate(discovered_concepts):
        c["concept_number"] = idx + 1
        c["total_concepts"] = total_concepts
        c["completed"] = c["concept_id"] in completed_concepts

    # Build repository-specific exercises
    exercises: List[Dict[str, Any]] = []
    for idx, c in enumerate(discovered_concepts):
        ex_id = f"ex-{c['concept_id']}"
        is_done = ex_id in completed_exercises
        prev_ex_id = f"ex-{discovered_concepts[idx - 1]['concept_id']}" if idx > 0 else None
        is_locked = idx >= 2 and prev_ex_id is not None and prev_ex_id not in completed_exercises
        exercises.append({
            "exercise_id": ex_id,
            "concept_id": c["concept_id"],
            "title": f"Trace & Extend: {c['title']}",
            "difficulty": "Beginner" if idx == 0 else ("Intermediate" if idx < 3 else "Advanced"),
            "objective": f"Inspect '{c['file_path']}' in {repo.name} and explain or improve how {c['title']} works.",
            "instructions": [
                f"Open '{c['file_path']}' in the Code Walkthrough tab.",
                f"Identify the core function or component implementing {c['title']}.",
                "Write a 2–3 sentence explanation of one edge case or improvement you would add.",
            ],
            "repo_context": f"{repo.name} · {c['file_path']}",
            "hint": c["key_takeaways"][0] if c["key_takeaways"] else "Start by reading the main handler or class in that file.",
            "expected_outcome": f"Clear understanding of {c['title']} in {repo.name} ready for interview discussion.",
            "completed": is_done,
            "locked": is_locked,
            "lock_reason": f"Complete '{discovered_concepts[idx - 1]['title']}' exercise first to unlock." if is_locked else None,
        })

    progress_pct = int(round((len(completed_concepts) / max(total_concepts, 1)) * 100))

    return {
        "repository": {
            "id": repo.id,
            "name": repo.name,
            "full_name": repo.full_name,
            "description": repo.description or f"{repo.language or 'Software'} repository connected via GitHub.",
            "url": repo.url,
            "default_branch": repo.default_branch or "main",
            "language": repo.language or (techs[0] if techs else "Code"),
            "stars": repo.stars or 0,
            "forks": repo.forks or 0,
            "topics": repo.topics or [],
            "updated_at": repo.updated_at.isoformat() if repo.updated_at else None,
            "file_count": len(files),
            "doc_count": len(docs),
        },
        "detected_technologies": techs[:8],
        "learning_level": "Intermediate" if len(files) >= 5 else "Beginner",
        "progress_pct": progress_pct,
        "completed_concepts_count": len(completed_concepts),
        "total_concepts_count": total_concepts,
        "visited_concepts": visited_concepts,
        "last_tab": ev_data.get("last_tab", "learn"),
        "last_concept_id": ev_data.get("last_concept_id") or (discovered_concepts[0]["concept_id"] if discovered_concepts else None),
        "concepts": discovered_concepts,
        "exercises": exercises,
    }


def save_github_classroom_progress(
    db: Session,
    user_id: int,
    repository_id: int,
    concept_id: Optional[str] = None,
    mark_concept_completed: bool = False,
    exercise_id: Optional[str] = None,
    mark_exercise_completed: bool = False,
    last_tab: Optional[str] = None,
) -> Dict[str, Any]:
    """Persists classroom concept/exercise progress & last learning position."""
    # Ownership check via get_github_classroom_workspace
    section_id = f"gh_classroom:{repository_id}"
    row = (
        db.query(TeachingProgress)
        .filter(TeachingProgress.candidate_id == user_id, TeachingProgress.section_id == section_id, TeachingProgress.lesson_id == "workspace")
        .first()
    )
    if not row:
        row = TeachingProgress(
            candidate_id=user_id,
            section_id=section_id,
            lesson_id="workspace",
            status="in_progress",
            mastery_evidence={"visited_concepts": [], "completed_concepts": [], "completed_exercises": []},
        )
        db.add(row)

    ev = dict(row.mastery_evidence or {})
    visited = set(ev.get("visited_concepts", []))
    completed_c = set(ev.get("completed_concepts", []))
    completed_e = set(ev.get("completed_exercises", []))

    if concept_id:
        visited.add(concept_id)
        ev["last_concept_id"] = concept_id
        if mark_concept_completed:
            completed_c.add(concept_id)
    if exercise_id and mark_exercise_completed:
        completed_e.add(exercise_id)
    if last_tab:
        ev["last_tab"] = last_tab

    ev["visited_concepts"] = sorted(visited)
    ev["completed_concepts"] = sorted(completed_c)
    ev["completed_exercises"] = sorted(completed_e)
    row.mastery_evidence = ev
    db.commit()

    return get_github_classroom_workspace(db, user_id, repository_id)
