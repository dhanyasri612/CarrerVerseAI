"""
DSA Teaching Workspace Backend Service.

Handles:
- Persisted per-user DSA learning progress (completed, in-progress, attempts, gaps)
- Persisted per-topic notes, saved concepts, and bookmarked code examples
- Real LeetCode / HackerRank problem bank integration (never fabricated)
- Real isolated sandbox execution via get_sandbox_client() (fail-closed)
- Cyra AI – DSA Tutor (repository-independent, hint-safe, level-adaptive)
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.ai.providers.factory import get_model_provider
from app.models.hackerrank_profile import HackerRankProfile
from app.models.leetcode_profile import LeetCodeProfile
from app.models.teaching_progress import TeachingProgress
from app.models.user import User
from app.services.code_sandbox.factory import get_sandbox_client

logger = logging.getLogger(__name__)

_DEFAULT_WORKSPACE = {
    "completed_topics": [],
    "in_progress_topics": [],
    "practice_passed_topics": [],
    "solved_problems": [],
    "examples_reviewed_topics": [],
    "notes_by_topic": {},
    "attempts": [],
    "learning_level": "Intermediate",
    "last_topic_id": "arrays",
}


def _get_or_create_dsa_progress(db: Session, user_id: int) -> tuple[TeachingProgress, Dict[str, Any]]:
    row = (
        db.query(TeachingProgress)
        .filter(
            TeachingProgress.candidate_id == user_id,
            TeachingProgress.section_id == "dsa_classroom",
            TeachingProgress.lesson_id == "workspace",
        )
        .first()
    )
    if not row:
        row = TeachingProgress(
            candidate_id=user_id,
            section_id="dsa_classroom",
            lesson_id="workspace",
            status="in_progress",
            mastery_evidence=dict(_DEFAULT_WORKSPACE),
        )
        db.add(row)
        db.commit()
        db.refresh(row)

    ev = dict(_DEFAULT_WORKSPACE)
    ev.update(dict(row.mastery_evidence or {}))
    return row, ev


def _save_dsa_progress(db: Session, row: TeachingProgress, ev: Dict[str, Any]) -> Dict[str, Any]:
    row.mastery_evidence = dict(ev)
    db.commit()
    db.refresh(row)
    return dict(row.mastery_evidence or {})


def get_dsa_workspace_state(db: Session, user: User) -> Dict[str, Any]:
    _, ev = _get_or_create_dsa_progress(db, user.id)

    sandbox_healthy = False
    try:
        sandbox_healthy = bool(get_sandbox_client().check_health())
    except Exception:
        sandbox_healthy = False

    # Check connected LeetCode / HackerRank profiles for real problem context
    lc_profile = db.query(LeetCodeProfile).filter(LeetCodeProfile.user_id == user.id).first()
    hr_profile = db.query(HackerRankProfile).filter(HackerRankProfile.user_id == user.id).first()

    # Load verified catalog problems from dsa_catalog
    catalog_problems: List[Dict[str, Any]] = []
    try:
        from app.services.dsa_catalog import DSA_CURATED_PROBLEMS
        for p in DSA_CURATED_PROBLEMS:
            catalog_problems.append({
                "id": p.get("id") or p.get("slug") or p.get("title"),
                "title": p.get("title"),
                "difficulty": p.get("difficulty", "Medium"),
                "platform": p.get("platform", "LeetCode"),
                "topic": p.get("topic", "Arrays"),
                "url": p.get("url") or p.get("leetcode_url") or "",
                "concept": p.get("pattern") or p.get("topic", ""),
            })
    except Exception:
        pass

    return {
        "progress": ev,
        "sandbox_healthy": sandbox_healthy,
        "integrations": {
            "leetcode_connected": bool(lc_profile and lc_profile.username),
            "leetcode_username": lc_profile.username if lc_profile else None,
            "leetcode_solved": lc_profile.total_solved if lc_profile else 0,
            "hackerrank_connected": bool(hr_profile and hr_profile.username),
            "hackerrank_username": hr_profile.username if hr_profile else None,
        },
        "catalog_problems": catalog_problems[:80],
    }


def save_dsa_topic_notes(
    db: Session,
    user_id: int,
    topic_id: str,
    note_text: str = "",
    saved_concepts: Optional[List[str]] = None,
    bookmarked_snippets: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    row, ev = _get_or_create_dsa_progress(db, user_id)
    notes_map = dict(ev.get("notes_by_topic") or {})
    existing = dict(notes_map.get(topic_id) or {})
    existing["note_text"] = note_text
    if saved_concepts is not None:
        existing["saved_concepts"] = saved_concepts
    if bookmarked_snippets is not None:
        existing["bookmarked_snippets"] = bookmarked_snippets
    notes_map[topic_id] = existing
    ev["notes_by_topic"] = notes_map
    return _save_dsa_progress(db, row, ev)


def update_dsa_topic_progress(
    db: Session,
    user_id: int,
    topic_id: str,
    action: str = "visit",
    learning_level: Optional[str] = None,
    problem_id: Optional[str] = None,
) -> Dict[str, Any]:
    row, ev = _get_or_create_dsa_progress(db, user_id)
    ev["last_topic_id"] = topic_id
    if learning_level:
        ev["learning_level"] = learning_level

    in_prog = set(ev.get("in_progress_topics") or [])
    completed = set(ev.get("completed_topics") or [])
    prac_passed = set(ev.get("practice_passed_topics") or [])
    examples_rev = set(ev.get("examples_reviewed_topics") or [])
    solved = set(ev.get("solved_problems") or [])

    if action == "visit":
        if topic_id not in completed:
            in_prog.add(topic_id)
    elif action == "examples_reviewed":
        examples_rev.add(topic_id)
        if topic_id not in completed:
            in_prog.add(topic_id)
    elif action == "practice_passed":
        prac_passed.add(topic_id)
        completed.add(topic_id)
        in_prog.discard(topic_id)
    elif action == "problem_solved" and problem_id:
        solved.add(problem_id)

    ev["in_progress_topics"] = sorted(in_prog)
    ev["completed_topics"] = sorted(completed)
    ev["practice_passed_topics"] = sorted(prac_passed)
    ev["examples_reviewed_topics"] = sorted(examples_rev)
    ev["solved_problems"] = sorted(solved)
    return _save_dsa_progress(db, row, ev)


def run_dsa_sandbox_code(
    db: Session,
    user_id: int,
    topic_id: str,
    problem_title: str,
    language: str,
    source_code: str,
    test_cases: List[Dict[str, Any]],
    mode: str = "run",
) -> Dict[str, Any]:
    """
    Executes DSA code in the isolated Judge0 sandbox when online.
    NEVER simulates successful execution when sandbox is offline.
    """
    code = (source_code or "").strip()
    if not code:
        return {
            "sandbox_executed": False,
            "sandbox_healthy": False,
            "passed": False,
            "status": "empty_code",
            "message": "Please write code in the editor before running.",
            "results": [],
        }

    try:
        client = get_sandbox_client()
        healthy = bool(client.check_health())
    except Exception:
        healthy = False

    if not healthy:
        # Record honest attempt without faking pass
        row, ev = _get_or_create_dsa_progress(db, user_id)
        attempts = list(ev.get("attempts") or [])
        attempts.append({
            "topic_id": topic_id,
            "problem": problem_title,
            "language": language,
            "passed": False,
            "reason": "sandbox_offline",
        })
        ev["attempts"] = attempts[-30:]
        _save_dsa_progress(db, row, ev)
        return {
            "sandbox_executed": False,
            "sandbox_healthy": False,
            "passed": False,
            "status": "service_unavailable",
            "message": "Code execution sandbox (Judge0 on port 2358) is currently offline. Live test execution did not run — use Cyra AI Tutor to review your logic.",
            "results": [],
        }

    # Execute each public test case in the isolated sandbox
    results: List[Dict[str, Any]] = []
    all_passed = True
    for idx, tc in enumerate(test_cases[:4]):
        stdin_val = str(tc.get("stdin") or tc.get("input") or "")
        expected_val = str(tc.get("expected") or tc.get("output") or "").strip()
        try:
            res = client.execute_raw(language=language, source_code=code, stdin=stdin_val)
            stdout_val = (getattr(res, "stdout", "") or "").strip()
            compile_err = getattr(res, "compile_output", None)
            runtime_err = getattr(res, "stderr", None)
            tc_passed = bool(not compile_err and not runtime_err and (not expected_val or stdout_val == expected_val))
            if not tc_passed:
                all_passed = False
            results.append({
                "case": idx + 1,
                "input": stdin_val,
                "expected": expected_val,
                "actual": stdout_val,
                "compile_error": compile_err,
                "runtime_error": runtime_err,
                "passed": tc_passed,
            })
        except Exception as exc:
            all_passed = False
            results.append({
                "case": idx + 1,
                "input": stdin_val,
                "expected": expected_val,
                "actual": "",
                "runtime_error": str(exc),
                "passed": False,
            })

    row, ev = _get_or_create_dsa_progress(db, user_id)
    attempts = list(ev.get("attempts") or [])
    attempts.append({
        "topic_id": topic_id,
        "problem": problem_title,
        "language": language,
        "passed": all_passed,
    })
    ev["attempts"] = attempts[-30:]
    if mode == "submit" and all_passed:
        prac_passed = set(ev.get("practice_passed_topics") or [])
        completed = set(ev.get("completed_topics") or [])
        prac_passed.add(topic_id)
        completed.add(topic_id)
        ev["practice_passed_topics"] = sorted(prac_passed)
        ev["completed_topics"] = sorted(completed)
    _save_dsa_progress(db, row, ev)

    return {
        "sandbox_executed": True,
        "sandbox_healthy": True,
        "passed": all_passed,
        "status": "accepted" if all_passed else "failed",
        "message": "All test cases passed!" if all_passed else "Some test cases failed. Check the output below.",
        "results": results,
        "progress": ev,
    }


def ask_dsa_cyra_tutor(
    db: Session,
    user_id: int,
    topic_title: str,
    category: str,
    level: str,
    message: str,
    current_code: str = "",
    chat_history: Optional[List[Dict[str, str]]] = None,
    language: str = "English",
    concise: bool = True,
) -> Dict[str, Any]:
    _, ev = _get_or_create_dsa_progress(db, user_id)
    completed = ev.get("completed_topics") or []
    recent_attempts = (ev.get("attempts") or [])[-3:]

    lang_norm = (language or "English").strip()
    lang_instruction = (
        f"Respond naturally in {lang_norm} (keep code identifiers and Big-O notation in English)."
        if lang_norm.lower() not in ("en", "english", "")
        else "Respond in clear English."
    )
    length_instruction = (
        "Keep your answer concise (under 120 words, short bullets or 2-3 crisp sentences) unless the student asks for full details."
        if concise
        else "Provide a thorough, step-by-step detailed explanation with examples."
    )

    system_prompt = (
        "You are Cyra, an expert Data Structures & Algorithms programming teacher. "
        "Adapt your explanation to the student's current learning level. "
        f"{lang_instruction} {length_instruction} "
        "CRITICAL RULE: If the student asks for a HINT, give a conceptual or step-by-step nudge WITHOUT revealing the full code solution. "
        "Use clean Markdown with short headings, bullet points, and focused code snippets when appropriate."
    )
    history_text = "\n".join(
        f"{t.get('role', 'user').upper()}: {t.get('content', '')}" for t in (chat_history or [])[-6:]
    )
    user_message = (
        f"Current Topic: {topic_title} (Category: {category})\n"
        f"Student Learning Level: {level}\n"
        f"Completed Topics: {completed}\n"
        f"Recent Practice Attempts: {recent_attempts}\n"
        f"Student's Current Editor Code:\n{current_code[:2000] if current_code else 'None'}\n\n"
        f"Recent Conversation:\n{history_text}\n\n"
        f"Student Question: {message}"
    )

    try:
        provider = get_model_provider()
        resp = provider.generate_text(
            system_prompt=system_prompt,
            user_message=user_message,
            max_completion_tokens=900,
        )
        return {"reply": resp.content}
    except Exception as exc:
        logger.warning("DSA Cyra tutor fallback triggered: %s", exc)
        return {
            "reply": (
                f"### {topic_title} ({level})\n\n"
                f"Think about the core invariant of **{topic_title}**: what data needs to be accessed or updated most frequently, "
                f"and how can you avoid unnecessary nested loops? Try breaking your approach into input -> state -> transition."
            )
        }
