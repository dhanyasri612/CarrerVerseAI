"""
Repository-Grounded GitHub Teaching Engine.

Provides genuine, source-evidenced AI programming instruction across:
- Multi-language AST & dependency extraction (Python ast, Java, JS/TS, C/C++, SQL, etc.)
- 6-step guided Learn lessons + knowledge-check evaluation
- 4-view interactive Architecture explorer + "Explain This Flow"
- 9-part repository-grounded Concepts (Found vs Inferred vs Recommended)
- 5-type hands-on Practice exercises + Judge0 sandbox integration (fail-closed)
- Granular TeachingProgress persistence across sessions
"""

from __future__ import annotations

import ast
import json
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.ai.providers.factory import get_model_provider
from app.models.github_profile import GitHubProfile
from app.models.github_repository import GitHubRepository
from app.models.github_repository_file import GitHubRepositoryFile
from app.models.teaching_progress import TeachingProgress
from app.models.user import User
from app.services.code_sandbox.factory import get_sandbox_client

logger = logging.getLogger(__name__)

_PROGRESS_DEFAULTS = {
    "files_explored": [],
    "lessons_completed": [],
    "concepts_understood": [],
    "knowledge_checks_passed": [],
    "exercises_completed": [],
    "practical_tasks_passed": [],
    "knowledge_gaps": [],
    "visited_concepts": [],
    "completed_concepts": [],
    "completed_exercises": [],
    "last_tab": "learn",
    "last_concept_id": None,
}


# ---------------------------------------------------------------------------
# Ownership & Progress Persistence Helpers
# ---------------------------------------------------------------------------

def get_owned_repo_and_files(
    db: Session, user_id: int, repository_id: int
) -> Tuple[GitHubRepository, List[GitHubRepositoryFile]]:
    repo = db.query(GitHubRepository).filter(GitHubRepository.id == repository_id).first()
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found.")
    profile = db.query(GitHubProfile).filter(GitHubProfile.id == repo.github_profile_id).first()
    if not profile or profile.user_id != user_id:
        raise HTTPException(status_code=403, detail="Not authorized to access this repository.")
    files = (
        db.query(GitHubRepositoryFile)
        .filter(GitHubRepositoryFile.github_repository_id == repository_id)
        .order_by(GitHubRepositoryFile.file_path.asc())
        .all()
    )
    return repo, files


def get_owned_file(
    db: Session, user_id: int, repository_id: int, file_id: int
) -> GitHubRepositoryFile:
    f = (
        db.query(GitHubRepositoryFile)
        .filter(
            GitHubRepositoryFile.id == file_id,
            GitHubRepositoryFile.github_repository_id == repository_id,
        )
        .first()
    )
    if not f:
        raise HTTPException(status_code=404, detail="Repository file not found.")
    return f


def _ensure_file_content(db: Session, user_id: int, file_record: GitHubRepositoryFile) -> str:
    """Returns cached file content or fetches it live from GitHub API via github_service."""
    if file_record.content is not None and len(file_record.content) > 0:
        return file_record.content
    if file_record.size == 0:
        return ""
    try:
        from app.services.github_service import fetch_repository_file_content
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            return file_record.content or ""
        res = fetch_repository_file_content(db, file_record.id, user)
        content = getattr(res, "content", None) if not isinstance(res, dict) else res.get("content")
        if content and not str(content).startswith("data:image/"):
            file_record.content = content
            try:
                db.commit()
            except Exception:
                db.rollback()
        return content or ""
    except Exception as exc:
        logger.warning("Could not hydrate content for %s: %s", file_record.file_path, exc)
        return file_record.content or ""


def _hydrate_key_repo_files(db: Session, user_id: int, files: List[GitHubRepositoryFile], limit: int = 10) -> None:
    """Hydrates up to `limit` uncached code files for repo-wide architecture & concept analysis."""
    code_exts = (".py", ".java", ".js", ".jsx", ".ts", ".tsx", ".go", ".c", ".cpp")
    hydrated = 0
    for f in files:
        if hydrated >= limit:
            break
        if f.file_path.lower().endswith(code_exts) and not (f.content or "").strip():
            _ensure_file_content(db, user_id, f)
            hydrated += 1


def _get_or_create_progress(
    db: Session, user_id: int, repository_id: int
) -> Tuple[TeachingProgress, Dict[str, Any]]:
    section_id = f"gh_classroom:{repository_id}"
    row = (
        db.query(TeachingProgress)
        .filter(
            TeachingProgress.candidate_id == user_id,
            TeachingProgress.section_id == section_id,
            TeachingProgress.lesson_id == "workspace",
        )
        .first()
    )
    if not row:
        row = TeachingProgress(
            candidate_id=user_id,
            section_id=section_id,
            lesson_id="workspace",
            status="in_progress",
            mastery_evidence=dict(_PROGRESS_DEFAULTS),
        )
        db.add(row)
        db.commit()
        db.refresh(row)

    ev = dict(_PROGRESS_DEFAULTS)
    ev.update(dict(row.mastery_evidence or {}))
    return row, ev


def _save_progress_dict(db: Session, row: TeachingProgress, ev: Dict[str, Any]) -> Dict[str, Any]:
    row.mastery_evidence = dict(ev)
    db.commit()
    db.refresh(row)
    return dict(row.mastery_evidence or {})


def record_file_explored(
    db: Session, user_id: int, repository_id: int, file_path: str
) -> Dict[str, Any]:
    get_owned_repo_and_files(db, user_id, repository_id)
    row, ev = _get_or_create_progress(db, user_id, repository_id)
    explored = list(ev.get("files_explored") or [])
    if file_path and file_path not in explored:
        explored.append(file_path)
    ev["files_explored"] = explored
    return _save_progress_dict(db, row, ev)


def get_learning_progress_summary(
    db: Session, user_id: int, repository_id: int
) -> Dict[str, Any]:
    _, files = get_owned_repo_and_files(db, user_id, repository_id)
    _, ev = _get_or_create_progress(db, user_id, repository_id)
    total_files = max(len(files), 1)
    files_explored = ev.get("files_explored") or []
    lessons_completed = ev.get("lessons_completed") or []
    concepts_understood = ev.get("concepts_understood") or []
    knowledge_checks_passed = ev.get("knowledge_checks_passed") or []
    exercises_completed = ev.get("exercises_completed") or []
    practical_tasks_passed = ev.get("practical_tasks_passed") or []

    # Weighted mastery progress (never marks understood just for opening)
    score_parts = [
        min(1.0, len(files_explored) / min(total_files, 5)) * 0.15,
        min(1.0, len(lessons_completed) / 3.0) * 0.25,
        min(1.0, len(concepts_understood) / 3.0) * 0.25,
        min(1.0, len(knowledge_checks_passed) / 3.0) * 0.15,
        min(1.0, (len(exercises_completed) + len(practical_tasks_passed)) / 3.0) * 0.20,
    ]
    overall_pct = int(round(sum(score_parts) * 100))

    return {
        "overall_pct": min(100, overall_pct),
        "files_explored": files_explored,
        "lessons_completed": lessons_completed,
        "concepts_understood": concepts_understood,
        "knowledge_checks_passed": knowledge_checks_passed,
        "exercises_completed": exercises_completed,
        "practical_tasks_passed": practical_tasks_passed,
        "knowledge_gaps": (ev.get("knowledge_gaps") or [])[-10:],
        "total_files": len(files),
    }


# ---------------------------------------------------------------------------
# Language & AST / Structural Evidence Extraction
# ---------------------------------------------------------------------------

def detect_language(file_path: str) -> str:
    ext = file_path.rsplit(".", 1)[-1].lower() if "." in file_path else ""
    mapping = {
        "py": "Python",
        "java": "Java",
        "js": "JavaScript",
        "jsx": "React / JavaScript",
        "ts": "TypeScript",
        "tsx": "React / TypeScript",
        "html": "HTML",
        "css": "CSS",
        "scss": "SCSS",
        "json": "JSON",
        "sql": "SQL",
        "c": "C",
        "cpp": "C++",
        "cc": "C++",
        "h": "C/C++ Header",
        "go": "Go",
        "rs": "Rust",
        "md": "Markdown",
        "yml": "YAML",
        "yaml": "YAML",
        "sh": "Shell",
    }
    return mapping.get(ext, "Plaintext")


def _find_brace_block_end(lines: List[str], start_idx: int) -> int:
    depth = 0
    seen_open = False
    for idx in range(start_idx, min(len(lines), start_idx + 250)):
        line = lines[idx]
        for ch in line:
            if ch == "{":
                depth += 1
                seen_open = True
            elif ch == "}":
                depth -= 1
                if seen_open and depth <= 0:
                    return idx + 1
    return min(len(lines), start_idx + 15)


def extract_file_evidence(file_path: str, content: str) -> Dict[str, Any]:
    raw = content or ""
    lang = detect_language(file_path)
    is_binary_data = raw.startswith("data:image/")
    if is_binary_data:
        return {
            "file_path": file_path,
            "language": "Image Asset",
            "is_empty": False,
            "is_binary": True,
            "line_count": 0,
            "imports": [],
            "symbols": [],
            "routes": [],
            "db_ops": [],
            "external_libs": [],
            "calls": [],
            "numbered_excerpt": "",
        }

    if not raw.strip():
        return {
            "file_path": file_path,
            "language": lang,
            "is_empty": True,
            "is_binary": False,
            "line_count": 0,
            "imports": [],
            "symbols": [],
            "routes": [],
            "db_ops": [],
            "external_libs": [],
            "calls": [],
            "numbered_excerpt": "",
        }

    lines = raw.splitlines()
    imports: List[str] = []
    symbols: List[Dict[str, Any]] = []
    routes: List[str] = []
    db_ops: List[str] = []
    calls: List[str] = []

    # 1. Exact Python AST extraction when applicable
    if lang == "Python":
        try:
            tree = ast.parse(raw)
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        if alias.name not in imports:
                            imports.append(alias.name)
                elif isinstance(node, ast.ImportFrom):
                    mod = node.module or ""
                    if mod and mod not in imports:
                        imports.append(mod)
                elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    kind = "class" if isinstance(node, ast.ClassDef) else "function"
                    start_l = getattr(node, "lineno", 1)
                    end_l = getattr(node, "end_lineno", start_l)
                    snippet = "\n".join(lines[start_l - 1 : min(end_l, start_l + 24)])
                    symbols.append({
                        "kind": kind,
                        "name": node.name,
                        "start_line": start_l,
                        "end_line": end_l,
                        "snippet": snippet,
                    })
                elif isinstance(node, ast.Call):
                    if isinstance(node.func, ast.Name) and node.func.id not in calls:
                        calls.append(node.func.id)
                    elif isinstance(node.func, ast.Attribute) and node.func.attr not in calls:
                        calls.append(node.func.attr)
        except SyntaxError:
            pass

    # 2. Line-by-line extraction for Java, JS/TS, SQL, C/C++, or Python fallback
    for idx, line in enumerate(lines):
        ln = idx + 1
        trimmed = line.strip()
        if not trimmed:
            continue

        # Imports
        if lang == "Java":
            m_java_imp = re.match(r"^import\s+(?:static\s+)?([\w.*]+);", trimmed)
            if m_java_imp and m_java_imp.group(1) not in imports:
                imports.append(m_java_imp.group(1))
        elif "JavaScript" in lang or "TypeScript" in lang:
            m_js_imp = re.match(r"^import\s+.*from\s+['\"]([^'\"]+)['\"]", trimmed)
            if m_js_imp and m_js_imp.group(1) not in imports:
                imports.append(m_js_imp.group(1))
            m_req = re.search(r"require\(\s*['\"]([^'\"]+)['\"]\s*\)", trimmed)
            if m_req and m_req.group(1) not in imports:
                imports.append(m_req.group(1))
        elif lang in ("C", "C++", "C/C++ Header"):
            m_inc = re.match(r"^#include\s+[<\"]([^>\"]+)[>\"]", trimmed)
            if m_inc and m_inc.group(1) not in imports:
                imports.append(m_inc.group(1))
        elif lang == "Python" and not symbols:
            m_py_imp = re.match(r"^(?:from\s+([\w.]+)\s+import|import\s+([\w.,\s]+))", trimmed)
            if m_py_imp:
                mod = (m_py_imp.group(1) or m_py_imp.group(2) or "").split(",")[0].strip()
                if mod and mod not in imports:
                    imports.append(mod)

        # Symbols for non-Python (or Python fallback)
        if lang != "Python" or not symbols:
            if lang == "Java":
                m_jcls = re.match(
                    r"^(?:public|private|protected)?\s*(?:abstract|final|static)?\s*(class|interface|enum)\s+([A-Za-z_][\w]*)",
                    trimmed,
                )
                if m_jcls:
                    end_l = _find_brace_block_end(lines, idx)
                    symbols.append({
                        "kind": m_jcls.group(1),
                        "name": m_jcls.group(2),
                        "start_line": ln,
                        "end_line": end_l,
                        "snippet": "\n".join(lines[idx : min(end_l, idx + 24)]),
                    })
                else:
                    m_jmeth = re.match(
                        r"^(?:public|private|protected)\s+(?:static\s+)?(?:final\s+)?[\w<>[\]]+\s+([A-Za-z_][\w]*)\s*\([^;]*\)\s*\{?$",
                        trimmed,
                    )
                    if m_jmeth and m_jmeth.group(1) not in ("if", "for", "while", "switch", "catch"):
                        end_l = _find_brace_block_end(lines, idx)
                        symbols.append({
                            "kind": "method",
                            "name": m_jmeth.group(1),
                            "start_line": ln,
                            "end_line": end_l,
                            "snippet": "\n".join(lines[idx : min(end_l, idx + 24)]),
                        })
            else:
                m_sym = re.match(
                    r"^(?:export\s+(?:default\s+)?)?(?:async\s+)?(def|class|function|interface|type)\s+([A-Za-z_][\w]*)",
                    trimmed,
                )
                if m_sym:
                    end_l = _find_brace_block_end(lines, idx) if "{" in trimmed else min(len(lines), ln + 15)
                    symbols.append({
                        "kind": m_sym.group(1),
                        "name": m_sym.group(2),
                        "start_line": ln,
                        "end_line": end_l,
                        "snippet": "\n".join(lines[idx : min(end_l, idx + 24)]),
                    })
                else:
                    m_arr = re.match(
                        r"^(?:export\s+)?(?:const|let)\s+([A-Za-z_][\w]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>",
                        trimmed,
                    )
                    if m_arr:
                        end_l = _find_brace_block_end(lines, idx)
                        symbols.append({
                            "kind": "function",
                            "name": m_arr.group(1),
                            "start_line": ln,
                            "end_line": end_l,
                            "snippet": "\n".join(lines[idx : min(end_l, idx + 24)]),
                        })

        # Routes
        m_rt = re.search(
            r"@(?:router|app)\.(get|post|put|delete|patch)\(\s*['\"]([^'\"]+)['\"]", trimmed
        )
        if m_rt:
            routes.append(f"{m_rt.group(1).upper()} {m_rt.group(2)} (L{ln})")
        m_exp = re.search(
            r"(?:router|app)\.(get|post|put|delete|patch)\(\s*['\"]([^'\"]+)['\"]", trimmed
        )
        if m_exp:
            routes.append(f"{m_exp.group(1).upper()} {m_exp.group(2)} (L{ln})")
        m_spring = re.search(r"@(Get|Post|Put|Delete|Request)Mapping\(\s*['\"]([^'\"]+)['\"]", trimmed)
        if m_spring:
            routes.append(f"{m_spring.group(1).upper()} {m_spring.group(2)} (L{ln})")

        # DB Ops
        if re.search(r"Column\(|db\.query|SELECT |INSERT |UPDATE |CREATE TABLE |mongoose\.Schema", trimmed, re.I):
            db_ops.append(f"L{ln}: {trimmed[:80]}")

    # Build numbered excerpt (handles large files cleanly)
    if len(lines) <= 180:
        numbered_excerpt = "\n".join(f"L{i+1}: {l}" for i, l in enumerate(lines))
    else:
        head = [f"L{i+1}: {lines[i]}" for i in range(90)]
        tail = [f"L{i+1}: {lines[i]}" for i in range(len(lines) - 50, len(lines))]
        numbered_excerpt = "\n".join(head) + f"\n... ({len(lines) - 140} middle lines omitted) ...\n" + "\n".join(tail)

    return {
        "file_path": file_path,
        "language": lang,
        "is_empty": False,
        "is_binary": False,
        "line_count": len(lines),
        "imports": imports[:20],
        "symbols": symbols[:24],
        "routes": routes[:12],
        "db_ops": db_ops[:10],
        "calls": calls[:20],
        "numbered_excerpt": numbered_excerpt,
    }


def _classify_layer(file_path: str, ev: Dict[str, Any]) -> str:
    lp = file_path.lower()
    base = lp.rsplit("/", 1)[-1]
    if base in ("main.py", "app.py", "server.py", "index.js", "index.ts", "main.jsx", "main.tsx", "app.jsx", "app.tsx", "main.java", "application.java"):
        return "Entry Points"
    if ev.get("routes") or "router" in lp or "routes" in lp or "controller" in lp:
        return "Backend Routes"
    if ev.get("db_ops") or "model" in lp or "schema" in lp or "entity" in lp:
        return "Database Models"
    if "service" in lp or "helper" in lp or "util" in lp:
        return "Services"
    if lp.endswith((".jsx", ".tsx", ".vue", ".html", ".css", ".scss")) or "component" in lp or "pages/" in lp:
        return "Frontend Components"
    return "Modules & Config"


def build_repo_dependency_graph(files: List[GitHubRepositoryFile]) -> Dict[str, Any]:
    """Builds verifiable nodes & import/reference edges across repository files."""
    by_path = {f.file_path: f for f in files}
    evidences: Dict[str, Dict[str, Any]] = {}
    nodes: List[Dict[str, Any]] = []
    edges: List[Dict[str, Any]] = []
    external_integrations: set[str] = set()

    for f in files:
        ev = extract_file_evidence(f.file_path, f.content or "")
        evidences[f.file_path] = ev
        layer = _classify_layer(f.file_path, ev)
        nodes.append({
            "id": f.file_path,
            "file_id": f.id,
            "file_path": f.file_path,
            "file_name": f.file_name,
            "language": ev["language"],
            "layer": layer,
            "line_count": ev["line_count"],
            "symbols": [s["name"] for s in ev["symbols"][:6]],
            "routes": ev["routes"][:4],
            "imports": ev["imports"],
        })

    # Resolve verifiable local import edges
    for f in files:
        ev = evidences[f.file_path]
        src_dir = f.file_path.rsplit("/", 1)[0] if "/" in f.file_path else ""
        for imp in ev["imports"]:
            matched_target = None
            norm_imp = imp.replace(".", "/").lstrip("./")
            for cand_path in by_path:
                if cand_path == f.file_path:
                    continue
                cand_no_ext = cand_path.rsplit(".", 1)[0]
                if (
                    cand_no_ext == norm_imp
                    or cand_no_ext.endswith("/" + norm_imp)
                    or (src_dir and cand_no_ext == f"{src_dir}/{norm_imp}")
                ):
                    matched_target = cand_path
                    break
            if matched_target:
                edges.append({
                    "source": f.file_path,
                    "target": matched_target,
                    "evidence": f"import '{imp}'",
                })
            else:
                top_pkg = imp.split(".")[0].split("/")[0]
                if top_pkg and not imp.startswith("."):
                    external_integrations.add(top_pkg)

    return {
        "nodes": nodes,
        "edges": edges,
        "evidences": evidences,
        "external_integrations": sorted(external_integrations)[:20],
    }


# ---------------------------------------------------------------------------
# LLM Helper (safe JSON parsing with deterministic fallback)
# ---------------------------------------------------------------------------

def _call_llm_json(system_prompt: str, user_message: str, max_tokens: int = 2400) -> Optional[Dict[str, Any]]:
    try:
        provider = get_model_provider()
        resp = provider.generate(
            system_prompt=system_prompt,
            user_message=user_message,
            max_completion_tokens=max_tokens,
        )
        raw = (resp.content or "").strip()
        # Strip markdown fences if present
        if raw.startswith("```"):
            raw = re.sub(r"^```(?:json)?\s*", "", raw)
            raw = re.sub(r"\s*```$", "", raw)
        return json.loads(raw)
    except Exception as exc:
        logger.warning("GitHub teaching LLM JSON generation fallback triggered: %s", exc)
        return None


# ---------------------------------------------------------------------------
# LEARN MODE: 6-Step Guided Lesson + Evaluation
# ---------------------------------------------------------------------------

def generate_file_lesson(
    db: Session,
    user_id: int,
    repository_id: int,
    file_id: int,
    level: str = "Intermediate",
) -> Dict[str, Any]:
    repo, files = get_owned_repo_and_files(db, user_id, repository_id)
    target = get_owned_file(db, user_id, repository_id, file_id)
    content = _ensure_file_content(db, user_id, target)
    ev = extract_file_evidence(target.file_path, content)

    # Record file explored
    record_file_explored(db, user_id, repository_id, target.file_path)

    if ev["is_binary"]:
        return {
            "repository_name": repo.name,
            "file_path": target.file_path,
            "language": ev["language"],
            "level": level,
            "is_empty": False,
            "is_binary": True,
            "evidence": ev,
            "lessons": [
                {
                    "step": 1,
                    "key": "intro",
                    "title": "Asset File Notice",
                    "summary": f"{target.file_name} is a binary image asset in {repo.name}. Switch to the Source tab to zoom and inspect the visual asset.",
                    "bullets": ["Binary image assets do not contain executable code symbols."],
                    "code_highlights": [],
                }
            ],
        }

    if ev["is_empty"]:
        return {
            "repository_name": repo.name,
            "file_path": target.file_path,
            "language": ev["language"],
            "level": level,
            "is_empty": True,
            "is_binary": False,
            "evidence": ev,
            "lessons": [
                {
                    "step": 1,
                    "key": "intro",
                    "title": "Empty File Notice",
                    "summary": f"{target.file_path} is currently empty (0 non-whitespace characters). There are no classes, functions, or imports to teach from this file yet.",
                    "bullets": [
                        "No source code was found in this file.",
                        "Select a populated code file from the Project Explorer to start a 6-step guided lesson.",
                    ],
                    "code_highlights": [],
                }
            ],
        }

    graph = build_repo_dependency_graph(files)
    outgoing = [e["target"] for e in graph["edges"] if e["source"] == target.file_path]
    incoming = [e["source"] for e in graph["edges"] if e["target"] == target.file_path]

    system_prompt = (
        "You are an expert programming teacher teaching a student from their OWN GitHub repository. "
        "CRITICAL RULES:\n"
        "1. Base EVERY claim strictly on the provided source code, line numbers, imports, and dependency edges.\n"
        "2. NEVER invent functions, classes, imports, routes, or execution steps not present in the code.\n"
        "3. If something is missing or unclear from this file alone, state honestly what is missing.\n"
        "4. Tailor depth to the requested student level (Beginner / Intermediate / Advanced).\n"
        "5. Return ONLY valid JSON matching the exact schema requested."
    )

    sym_summary = [
        {"kind": s["kind"], "name": s["name"], "lines": f"L{s['start_line']}-L{s['end_line']}"}
        for s in ev["symbols"]
    ]
    user_message = (
        f"Repository: {repo.name} ({repo.language or ev['language']})\n"
        f"File: {target.file_path} ({ev['line_count']} lines, {ev['language']})\n"
        f"Student Level: {level}\n"
        f"Verified Imports: {ev['imports']}\n"
        f"Verified Symbols: {sym_summary}\n"
        f"Outgoing repo dependencies: {outgoing}\n"
        f"Incoming repo dependents: {incoming}\n\n"
        f"Source Code:\n{ev['numbered_excerpt']}\n\n"
        "Generate a 6-lesson guided curriculum in JSON with keys:\n"
        "{\n"
        '  "lessons": [\n'
        '    {"step": 1, "key": "intro", "title": "Lesson 1: File Introduction", "summary": "...", "bullets": ["what it does", "why it exists", "role in project"], "code_highlights": []},\n'
        '    {"step": 2, "key": "walkthrough", "title": "Lesson 2: Code Walkthrough", "summary": "...", "bullets": ["..."], "code_highlights": [{"label": "symbol/block", "start_line": 1, "end_line": 10, "explanation": "..."}]},\n'
        '    {"step": 3, "key": "execution_flow", "title": "Lesson 3: Execution Flow", "summary": "...", "bullets": ["step 1: ...", "step 2: ..."], "code_highlights": []},\n'
        '    {"step": 4, "key": "concepts", "title": "Lesson 4: Concepts Used", "summary": "...", "bullets": ["concept + why used + simple example"], "code_highlights": []},\n'
        '    {"step": 5, "key": "practical", "title": "Lesson 5: Practical Application", "summary": "...", "bullets": ["real-world use case in this repo"], "code_highlights": []},\n'
        '    {"step": 6, "key": "knowledge_check", "title": "Lesson 6: Knowledge Check", "summary": "Test your understanding of this file.", "question": "Specific question about a real symbol/line in this file", "expected_points": ["key point 1", "key point 2"], "hint": "..."}\n'
        "  ]\n"
        "}"
    )

    llm_data = _call_llm_json(system_prompt, user_message, max_tokens=2600)
    lessons = llm_data.get("lessons") if isinstance(llm_data, dict) else None

    if not lessons or not isinstance(lessons, list):
        # Honest deterministic AST-grounded fallback
        sym_names = [f"{s['kind']} `{s['name']}` (L{s['start_line']}–L{s['end_line']})" for s in ev["symbols"][:6]]
        highlights = [
            {
                "label": f"{s['kind']} {s['name']}",
                "start_line": s["start_line"],
                "end_line": s["end_line"],
                "explanation": f"Defined at lines L{s['start_line']}–L{s['end_line']} in {target.file_path}.",
            }
            for s in ev["symbols"][:4]
        ]
        first_sym = ev["symbols"][0]["name"] if ev["symbols"] else target.file_name
        lessons = [
            {
                "step": 1,
                "key": "intro",
                "title": "Lesson 1: File Introduction",
                "summary": f"`{target.file_path}` is a {ev['language']} file ({ev['line_count']} lines) in `{repo.name}`.",
                "bullets": [
                    f"Imports/Dependencies: {', '.join(ev['imports'][:6]) or 'None detected in this file'}.",
                    f"Defined Symbols: {', '.join(sym_names) or 'Top-level statements or data only'}.",
                    f"Connected Repo Files: outgoing={outgoing or ['None']}, incoming={incoming or ['None']}.",
                ],
                "code_highlights": [],
            },
            {
                "step": 2,
                "key": "walkthrough",
                "title": "Lesson 2: Code Walkthrough",
                "summary": f"Inspecting the actual code blocks defined in `{target.file_path}` at {level} depth.",
                "bullets": sym_names or [f"This file contains {ev['line_count']} lines without named class/function blocks."],
                "code_highlights": highlights,
            },
            {
                "step": 3,
                "key": "execution_flow",
                "title": "Lesson 3: Execution Flow",
                "summary": f"Order of operations observed in `{target.file_path}`.",
                "bullets": [
                    f"1. Imports dependencies: {', '.join(ev['imports'][:5]) or 'none'}.",
                    f"2. Defines/registers: {', '.join([s['name'] for s in ev['symbols'][:5]]) or 'top-level statements'}.",
                    f"3. Calls/invokes: {', '.join(ev['calls'][:6]) or 'no explicit function calls parsed'}.",
                ],
                "code_highlights": [],
            },
            {
                "step": 4,
                "key": "concepts",
                "title": "Lesson 4: Concepts Used",
                "summary": f"Key {ev['language']} patterns evidenced in `{target.file_path}`.",
                "bullets": [
                    f"Modular imports ({len(ev['imports'])} detected) to separate responsibilities.",
                    f"Symbol encapsulation ({len(ev['symbols'])} functions/classes defined).",
                ],
                "code_highlights": [],
            },
            {
                "step": 5,
                "key": "practical",
                "title": "Lesson 5: Practical Application",
                "summary": f"How `{target.file_path}` contributes to `{repo.name}`.",
                "bullets": [
                    f"Acts as part of the `{_classify_layer(target.file_path, ev)}` layer.",
                    f"Incoming callers in repo: {', '.join(incoming) or 'entry point or standalone module'}.",
                ],
                "code_highlights": [],
            },
            {
                "step": 6,
                "key": "knowledge_check",
                "title": "Lesson 6: Knowledge Check",
                "summary": "Explain what you learned in your own words to verify understanding.",
                "question": f"What is the primary responsibility of `{first_sym}` in `{target.file_path}`, and which dependencies does it rely on?",
                "expected_points": [first_sym] + ev["imports"][:2],
                "hint": f"Check lines L1–L{min(ev['line_count'], 40)} in Source mode.",
            },
        ]

    # Attach exact code snippets to highlights from the real file
    lines = (content or "").splitlines()
    for lsn in lessons:
        for h in lsn.get("code_highlights") or []:
            sl = max(1, int(h.get("start_line") or 1))
            el = min(len(lines), max(sl, int(h.get("end_line") or sl)))
            h["snippet"] = "\n".join(lines[sl - 1 : min(el, sl + 18)])

    return {
        "repository_name": repo.name,
        "file_path": target.file_path,
        "language": ev["language"],
        "level": level,
        "is_empty": False,
        "is_binary": False,
        "evidence": ev,
        "lessons": lessons,
    }


def evaluate_lesson_check(
    db: Session,
    user_id: int,
    repository_id: int,
    file_id: int,
    question: str,
    student_answer: str,
    expected_points: Optional[List[str]] = None,
) -> Dict[str, Any]:
    repo, _ = get_owned_repo_and_files(db, user_id, repository_id)
    target = get_owned_file(db, user_id, repository_id, file_id)
    content = _ensure_file_content(db, user_id, target)
    ev = extract_file_evidence(target.file_path, content)

    ans = (student_answer or "").strip()
    if len(ans) < 8:
        return {
            "passed": False,
            "score": 0,
            "feedback": "Please write a slightly more detailed answer referencing the file's actual behavior.",
            "mistakes": ["Answer is too brief to verify understanding."],
            "hint": "Mention the specific function, class, or import used in this file.",
            "can_retry": True,
        }

    system_prompt = (
        "You are a programming teacher grading a student's answer strictly against their repository file. "
        "Return ONLY valid JSON: "
        '{"passed": true/false, "score": 0-100, "feedback": "...", "mistakes": ["..."], "hint": "..."}'
    )
    user_message = (
        f"File: {target.file_path} ({repo.name})\n"
        f"Question: {question}\n"
        f"Expected points: {expected_points or []}\n"
        f"Student Answer: {ans}\n\n"
        f"Actual Code Excerpt:\n{ev['numbered_excerpt'][:3500]}"
    )

    llm_res = _call_llm_json(system_prompt, user_message, max_tokens=700)
    if isinstance(llm_res, dict) and "passed" in llm_res:
        passed = bool(llm_res.get("passed"))
        score = int(llm_res.get("score") or (85 if passed else 45))
        feedback = str(llm_res.get("feedback") or "")
        mistakes = list(llm_res.get("mistakes") or [])
        hint = str(llm_res.get("hint") or "")
    else:
        # Grounded fallback evaluation
        ans_lower = ans.lower()
        hits = [p for p in (expected_points or []) if p and p.lower() in ans_lower]
        passed = len(ans.split()) >= 6 and (len(hits) >= 1 or not expected_points)
        score = 80 if passed else 40
        feedback = (
            f"Good explanation grounded in `{target.file_path}`."
            if passed
            else f"Your answer missed key specifics from `{target.file_path}`."
        )
        mistakes = [] if passed else [f"Try referencing `{p}` from the file." for p in (expected_points or [])[:2]]
        hint = f"Look at {', '.join([s['name'] for s in ev['symbols'][:3]]) or target.file_path}."

    # Persist progress
    row, prog = _get_or_create_progress(db, user_id, repository_id)
    if passed:
        lessons_done = list(prog.get("lessons_completed") or [])
        if target.file_path not in lessons_done:
            lessons_done.append(target.file_path)
        checks = list(prog.get("knowledge_checks_passed") or [])
        if target.file_path not in checks:
            checks.append(target.file_path)
        prog["lessons_completed"] = lessons_done
        prog["knowledge_checks_passed"] = checks
    else:
        gaps = list(prog.get("knowledge_gaps") or [])
        gaps.append({"file": target.file_path, "question": question[:120], "mistakes": mistakes[:2]})
        prog["knowledge_gaps"] = gaps[-15:]
    _save_progress_dict(db, row, prog)

    return {
        "passed": passed,
        "score": score,
        "feedback": feedback,
        "mistakes": mistakes,
        "hint": hint,
        "can_retry": True,
        "progress": get_learning_progress_summary(db, user_id, repository_id),
    }


# ---------------------------------------------------------------------------
# ARCHITECTURE MODE: 4 Focused Views + Explain This Flow
# ---------------------------------------------------------------------------

def get_repository_architecture(
    db: Session, user_id: int, repository_id: int, selected_file_id: Optional[int] = None
) -> Dict[str, Any]:
    repo, files = get_owned_repo_and_files(db, user_id, repository_id)
    _hydrate_key_repo_files(db, user_id, files, limit=10)
    graph = build_repo_dependency_graph(files)

    layers: Dict[str, List[Dict[str, Any]]] = {}
    for n in graph["nodes"]:
        layers.setdefault(n["layer"], []).append(n)

    selected_path = None
    if selected_file_id:
        for f in files:
            if f.id == selected_file_id:
                selected_path = f.file_path
                break

    selected_flow_edges = []
    if selected_path:
        selected_flow_edges = [
            e for e in graph["edges"] if e["source"] == selected_path or e["target"] == selected_path
        ]

    # Request/Response flow chains based on verified edges (routes -> services -> models)
    route_nodes = [n["file_path"] for n in graph["nodes"] if n["layer"] == "Backend Routes" or n["routes"]]
    req_resp_chains: List[Dict[str, Any]] = []
    for rp in route_nodes[:6]:
        targets = [e["target"] for e in graph["edges"] if e["source"] == rp]
        req_resp_chains.append({
            "entry": rp,
            "routes": next((n["routes"] for n in graph["nodes"] if n["file_path"] == rp), []),
            "calls_files": targets,
        })

    return {
        "repository_name": repo.name,
        "total_files": len(files),
        "external_integrations": graph["external_integrations"],
        "layers": [
            {"layer": k, "count": len(v), "nodes": v}
            for k, v in layers.items()
        ],
        "nodes": graph["nodes"],
        "edges": graph["edges"],
        "request_response_chains": req_resp_chains,
        "selected_file_path": selected_path,
        "selected_file_edges": selected_flow_edges,
    }


def explain_architecture_flow(
    db: Session,
    user_id: int,
    repository_id: int,
    flow_type: str = "project_overview",
    node_path: Optional[str] = None,
) -> Dict[str, Any]:
    repo, files = get_owned_repo_and_files(db, user_id, repository_id)
    _hydrate_key_repo_files(db, user_id, files, limit=8)
    graph = build_repo_dependency_graph(files)

    incoming = [e for e in graph["edges"] if node_path and e["target"] == node_path]
    outgoing = [e for e in graph["edges"] if node_path and e["source"] == node_path]
    target_node = next((n for n in graph["nodes"] if n["file_path"] == node_path), None)

    system_prompt = (
        "You are an architecture teacher explaining a student's real GitHub repository. "
        "Cite ONLY actual file paths, layers, imports, and verified edges. Never invent connections. "
        "Return clear Markdown with headings and bullet points."
    )
    user_message = (
        f"Repository: {repo.name} ({repo.language or 'Mixed'})\n"
        f"Flow View: {flow_type}\n"
        f"Selected Node: {target_node}\n"
        f"Incoming verified edges: {incoming}\n"
        f"Outgoing verified edges: {outgoing}\n"
        f"All repo layers summary: { {n['layer']: n['file_path'] for n in graph['nodes'][:20]} }\n"
        f"Verified edges sample: {graph['edges'][:20]}\n\n"
        "Explain: 1) Purpose of this module/flow, 2) Incoming & outgoing dependencies, "
        "3) How data/control moves across these verified files, 4) Any missing links if no edges exist."
    )
    try:
        provider = get_model_provider()
        resp = provider.generate_text(system_prompt=system_prompt, user_message=user_message, max_completion_tokens=900)
        explanation = resp.content
    except Exception:
        if target_node:
            explanation = (
                f"### {target_node['file_path']} ({target_node['layer']})\n\n"
                f"- **Symbols**: {', '.join(target_node['symbols']) or 'None detected'}\n"
                f"- **Outgoing Dependencies**: {', '.join([e['target'] for e in outgoing]) or 'No local repo imports detected'}\n"
                f"- **Incoming Dependents**: {', '.join([e['source'] for e in incoming]) or 'No local repo callers detected'}\n"
            )
        else:
            explanation = (
                f"### {repo.name} Architecture ({flow_type})\n\n"
                f"- **Indexed Files**: {len(files)}\n"
                f"- **Verified Import Edges**: {len(graph['edges'])}\n"
                f"- **External Integrations**: {', '.join(graph['external_integrations'][:8]) or 'None detected'}\n"
            )

    return {
        "flow_type": flow_type,
        "node_path": node_path,
        "incoming": incoming,
        "outgoing": outgoing,
        "explanation_markdown": explanation,
    }


# ---------------------------------------------------------------------------
# CONCEPTS MODE: 9-Part Deep Teaching (Found vs Inferred vs Recommended)
# ---------------------------------------------------------------------------

def get_repository_concepts(
    db: Session, user_id: int, repository_id: int
) -> Dict[str, Any]:
    repo, files = get_owned_repo_and_files(db, user_id, repository_id)
    _hydrate_key_repo_files(db, user_id, files, limit=10)
    _, prog = _get_or_create_progress(db, user_id, repository_id)
    understood = set(prog.get("concepts_understood") or [])

    # Scan real evidence across files
    concept_specs = [
        ("api_routing", "API Routing & Request Handling", r"@(?:router|app)\.|APIRouter|@(?:Get|Post|Request)Mapping|express\(\)", False),
        ("react_hooks", "React Component State & Lifecycle Hooks", r"useState\(|useEffect\(|useMemo\(|useCallback\(", False),
        ("orm_persistence", "Database Models & ORM Persistence", r"Column\(|sqlalchemy|db\.query\(|mongoose\.Schema|CREATE TABLE", False),
        ("auth_jwt", "Authentication & Token Verification", r"get_current_user|jwt|Bearer|Authorization|ProtectedRoute", False),
        ("async_io", "Asynchronous Control Flow & Concurrency", r"async def |async function|Promise\.all|await ", False),
        ("error_resilience", "Structured Error Handling & Validation", r"try:|except |try\s*\{|catch\s*\(|HTTPException", False),
        ("oop_classes", "Object-Oriented Classes & Encapsulation", r"^\s*(?:public\s+|export\s+)?class\s+\w+", False),
    ]

    found_concepts: List[Dict[str, Any]] = []
    for cid, title, pattern, _ in concept_specs:
        for f in files:
            content = f.content or ""
            if not content.strip():
                continue
            m = re.search(pattern, content, re.MULTILINE)
            if m:
                lines = content.splitlines()
                line_num = content[: m.start()].count("\n") + 1
                start_l = max(1, line_num - 2)
                end_l = min(len(lines), line_num + 10)
                snippet = "\n".join(lines[start_l - 1 : end_l])
                found_concepts.append({
                    "concept_id": cid,
                    "title": title,
                    "evidence_type": "found",
                    "understood": cid in understood,
                    "where_used_in_repo": {
                        "file_id": f.id,
                        "file_path": f.file_path,
                        "line_range": f"L{start_l}–L{end_l}",
                    },
                    "relevant_source_code": snippet,
                    "what_is_it": f"{title} is a core pattern actively implemented in `{f.file_path}` ({repo.name}).",
                    "why_needed": f"Without {title.lower()}, `{f.file_path}` could not cleanly structure or safeguard its responsibilities.",
                    "how_it_works": f"In `{f.file_path}` at L{start_l}–L{end_l}, the code applies `{m.group(0).strip()}` to structure execution.",
                    "code_step_by_step": [
                        f"Line {line_num}: `{lines[line_num - 1].strip()}` initiates the pattern.",
                        f"Inspect surrounding lines L{start_l}–L{end_l} to see inputs and side effects.",
                    ],
                    "independent_example": _independent_example_for(cid),
                    "alternative_approaches": _alternatives_for(cid),
                    "knowledge_check": {
                        "question": f"In `{f.file_path}` (L{start_l}–L{end_l}), why is {title} used here and what would break if it were removed?",
                        "expected_points": [m.group(0).strip(), f.file_name],
                    },
                })
                break

    # Inferred concepts from dependencies/language
    inferred_concepts: List[Dict[str, Any]] = []
    if not found_concepts and files:
        sample = next((f for f in files if (f.content or "").strip()), files[0])
        inferred_concepts.append({
            "concept_id": "modular_structure",
            "title": "Project File & Data Organization (Inferred)",
            "evidence_type": "inferred",
            "understood": "modular_structure" in understood,
            "where_used_in_repo": {
                "file_id": sample.id,
                "file_path": sample.file_path,
                "line_range": "L1–L10",
            },
            "relevant_source_code": "\n".join((sample.content or "").splitlines()[:10]),
            "what_is_it": "Inferred from repository structure: organizing code, documentation, and datasets into separate files.",
            "why_needed": "Separates documentation, assets, and source logic so collaborators can navigate easily.",
            "how_it_works": f"`{repo.name}` organizes {len(files)} files including `{sample.file_path}`.",
            "code_step_by_step": ["Files are separated by format and responsibility."],
            "independent_example": "// Separate config, data, and logic modules\n// src/config.js -> src/service.js -> src/index.js",
            "alternative_approaches": "Monolithic single-file scripts (harder to maintain as projects grow).",
            "knowledge_check": {
                "question": f"Why does `{repo.name}` separate `{sample.file_path}` from other project files?",
                "expected_points": ["separation", "organization"],
            },
        })

    recommended_next = [
        {
            "concept_id": "unit_testing",
            "title": "Automated Unit & Integration Testing",
            "evidence_type": "recommended",
            "why_needed": f"Protects `{repo.name}` against regressions as you refactor or add features.",
        },
        {
            "concept_id": "dependency_injection",
            "title": "Dependency Injection & Inversion of Control",
            "evidence_type": "recommended",
            "why_needed": "Makes services and database/API clients easy to swap and test.",
        },
    ]

    return {
        "repository_name": repo.name,
        "found_in_repo": found_concepts,
        "inferred_from_evidence": inferred_concepts,
        "recommended_next": recommended_next,
        "concepts_understood": sorted(understood),
    }


def _independent_example_for(cid: str) -> str:
    examples = {
        "api_routing": "@router.get('/items/{item_id}')\ndef read_item(item_id: int):\n    return {'item_id': item_id}",
        "react_hooks": "const [count, setCount] = useState(0);\nuseEffect(() => { document.title = `Count: ${count}`; }, [count]);",
        "orm_persistence": "user = db.query(User).filter(User.id == user_id).first()",
        "auth_jwt": "def protected_route(user: User = Depends(get_current_user)):\n    return {'email': user.email}",
        "async_io": "const [a, b] = await Promise.all([fetchUsers(), fetchRepos()]);",
        "error_resilience": "try:\n    data = parse_payload(raw)\nexcept ValueError as err:\n    raise HTTPException(status_code=400, detail=str(err))",
        "oop_classes": "class BankAccount {\n  private double balance;\n  public void deposit(double amt) { if (amt > 0) balance += amt; }\n}",
    }
    return examples.get(cid, "// Focused standalone example")


def _alternatives_for(cid: str) -> str:
    alts = {
        "api_routing": "GraphQL single-endpoint resolvers or gRPC service definitions instead of REST route decorators.",
        "react_hooks": "External state stores (Zustand/Redux) or class lifecycle methods.",
        "orm_persistence": "Raw SQL queries or query builders (faster for complex analytics, less type-safe).",
        "auth_jwt": "Server-side HTTP-only session cookies stored in Redis.",
        "async_io": "Worker queues / background threads for CPU-bound or long-running tasks.",
        "error_resilience": "Result/Either return types instead of throwing exceptions.",
        "oop_classes": "Functional programming with pure functions and immutable data records.",
    }
    return alts.get(cid, "Procedural or functional decomposition.")


def evaluate_concept_check(
    db: Session,
    user_id: int,
    repository_id: int,
    concept_id: str,
    question: str,
    student_answer: str,
) -> Dict[str, Any]:
    get_owned_repo_and_files(db, user_id, repository_id)
    ans = (student_answer or "").strip()
    if len(ans) < 10:
        return {
            "passed": False,
            "feedback": "Please write a complete explanation (at least 10 characters) to demonstrate understanding.",
            "can_retry": True,
        }

    system_prompt = (
        "Grade the student's concept check answer concisely. "
        'Return ONLY JSON: {"passed": true/false, "feedback": "...", "mistakes": ["..."]}'
    )
    llm_res = _call_llm_json(
        system_prompt,
        f"Concept: {concept_id}\nQuestion: {question}\nStudent Answer: {ans}",
        max_tokens=400,
    )
    if isinstance(llm_res, dict) and "passed" in llm_res:
        passed = bool(llm_res["passed"])
        feedback = str(llm_res.get("feedback") or "")
    else:
        passed = len(ans.split()) >= 5
        feedback = "Concept check passed! Recorded as understood." if passed else "Please elaborate on how this works in the repository."

    row, prog = _get_or_create_progress(db, user_id, repository_id)
    understood = list(prog.get("concepts_understood") or [])
    if passed and concept_id not in understood:
        understood.append(concept_id)
        prog["concepts_understood"] = understood
        _save_progress_dict(db, row, prog)

    return {
        "passed": passed,
        "feedback": feedback,
        "can_retry": True,
        "progress": get_learning_progress_summary(db, user_id, repository_id),
    }


# ---------------------------------------------------------------------------
# PRACTICE MODE: 5 Exercise Types + Honest Sandbox / AI Teacher Evaluation
# ---------------------------------------------------------------------------

def generate_repository_exercises(
    db: Session,
    user_id: int,
    repository_id: int,
    file_id: Optional[int] = None,
) -> Dict[str, Any]:
    repo, files = get_owned_repo_and_files(db, user_id, repository_id)
    if not file_id:
        _hydrate_key_repo_files(db, user_id, files, limit=3)
    target = get_owned_file(db, user_id, repository_id, file_id) if file_id else next(
        (f for f in files if (f.content or "").strip() and not (f.content or "").startswith("data:image/")),
        files[0] if files else None,
    )
    if not target:
        return {"repository_name": repo.name, "exercises": [], "sandbox_healthy": False}

    content = _ensure_file_content(db, user_id, target)
    ev = extract_file_evidence(target.file_path, content)
    _, prog = _get_or_create_progress(db, user_id, repository_id)
    done_set = set(prog.get("exercises_completed") or [])

    sandbox_healthy = False
    try:
        sandbox_healthy = bool(get_sandbox_client().health_check())
    except Exception:
        sandbox_healthy = False

    first_sym = ev["symbols"][0] if ev["symbols"] else None
    sym_name = first_sym["name"] if first_sym else target.file_name
    sym_snippet = first_sym["snippet"] if first_sym else "\n".join((target.content or "").splitlines()[:15])
    lang = ev["language"]

    exercises = [
        {
            "exercise_id": f"understand-{target.id}",
            "type": "understanding",
            "type_label": "A. Understanding",
            "title": f"Trace `{sym_name}` in {target.file_name}",
            "difficulty": "Beginner",
            "file_path": target.file_path,
            "language": lang,
            "prompt": f"Explain what `{sym_name}` in `{target.file_path}` takes as input, what it does step-by-step, and what it returns or renders.",
            "starter_code": "",
            "is_coding": False,
            "public_test_cases": [],
            "hint": f"Inspect lines L{first_sym['start_line']}–L{first_sym['end_line']} in Source." if first_sym else f"Read `{target.file_path}` in Source.",
            "completed": f"understand-{target.id}" in done_set,
        },
        {
            "exercise_id": f"complete-{target.id}",
            "type": "code_completion",
            "type_label": "B. Code Completion",
            "title": f"Complete a Guard/Helper for {target.file_name}",
            "difficulty": "Intermediate",
            "file_path": target.file_path,
            "language": lang,
            "prompt": f"Write a small input-validation helper or guard clause in {lang} that protects `{sym_name}` from empty or invalid inputs.",
            "starter_code": sym_snippet or f"// Write your {lang} implementation here",
            "is_coding": True,
            "public_test_cases": [
                {"input": "empty / null input", "expected": "Handled gracefully without crashing"},
                {"input": "valid input", "expected": "Proceeds with normal execution"},
            ],
            "hint": "Check for None/null/empty before accessing attributes or indexing.",
            "completed": f"complete-{target.id}" in done_set,
        },
        {
            "exercise_id": f"debug-{target.id}",
            "type": "debugging",
            "type_label": "C. Debugging",
            "title": f"Diagnose & Fix Edge Case in {target.file_name}",
            "difficulty": "Intermediate",
            "file_path": target.file_path,
            "language": lang,
            "prompt": f"Suppose an external dependency or missing field causes `{sym_name}` in `{target.file_path}` to fail at runtime. Identify the failure point and write the corrected code.",
            "starter_code": sym_snippet or "",
            "is_coding": True,
            "public_test_cases": [
                {"input": "missing dependency / null field", "expected": "Clear error or safe fallback"},
            ],
            "hint": "Wrap risky I/O or lookups in try/catch or add explicit null checks.",
            "completed": f"debug-{target.id}" in done_set,
        },
        {
            "exercise_id": f"modify-{target.id}",
            "type": "code_modification",
            "type_label": "D. Code Modification",
            "title": f"Extend `{sym_name}` with Logging / Metrics",
            "difficulty": "Intermediate",
            "file_path": target.file_path,
            "language": lang,
            "prompt": f"Modify `{sym_name}` so it also records or returns a concise diagnostic status alongside its existing behavior.",
            "starter_code": sym_snippet or "",
            "is_coding": True,
            "public_test_cases": [
                {"input": "standard call", "expected": "Preserves original output + includes diagnostic status"},
            ],
            "hint": "Avoid breaking existing callers when extending return values or logs.",
            "completed": f"modify-{target.id}" in done_set,
        },
        {
            "exercise_id": f"project-{target.id}",
            "type": "project_challenge",
            "type_label": "E. Project Challenge",
            "title": f"Feature Extension in {repo.name}",
            "difficulty": "Advanced",
            "file_path": target.file_path,
            "language": lang,
            "prompt": f"Design and write a concrete improvement connecting `{target.file_path}` to another module in `{repo.name}` (e.g. a new test, validation rule, or endpoint).",
            "starter_code": "",
            "is_coding": False,
            "public_test_cases": [],
            "hint": f"Reference actual imports ({', '.join(ev['imports'][:3]) or 'none'}) from `{target.file_path}`.",
            "completed": f"project-{target.id}" in done_set,
        },
    ]

    return {
        "repository_name": repo.name,
        "file_path": target.file_path,
        "sandbox_healthy": sandbox_healthy,
        "exercises": exercises,
    }


def evaluate_practice_submission(
    db: Session,
    user_id: int,
    repository_id: int,
    exercise_id: str,
    exercise_type: str,
    prompt: str,
    submission: str,
    file_id: Optional[int] = None,
    language: str = "Python",
) -> Dict[str, Any]:
    repo, _ = get_owned_repo_and_files(db, user_id, repository_id)
    target = get_owned_file(db, user_id, repository_id, file_id) if file_id else None
    code_ctx = _ensure_file_content(db, user_id, target)[:3000] if target else ""

    ans = (submission or "").strip()
    if len(ans) < 10:
        return {
            "passed": False,
            "sandbox_executed": False,
            "sandbox_status": "not_run",
            "compilation_error": None,
            "runtime_error": None,
            "stdout": "",
            "test_results": [],
            "feedback": "Submission is too short. Write a real code snippet or explanation.",
            "mistakes": ["Submission must be at least 10 characters."],
        }

    # Attempt isolated sandbox execution ONLY when healthy and language is supported
    sandbox_executed = False
    sandbox_status = "offline"
    stdout = ""
    compilation_error = None
    runtime_error = None

    lang_key = "python" if "python" in language.lower() else (
        "java" if "java" in language.lower() and "script" not in language.lower() else (
            "javascript" if "javascript" in language.lower() or "react" in language.lower() else None
        )
    )

    if exercise_type in ("code_completion", "debugging", "code_modification") and lang_key:
        try:
            client = get_sandbox_client()
            if client.health_check():
                res = client.execute_raw(language=lang_key, source_code=ans, stdin="")
                sandbox_executed = True
                sandbox_status = str(getattr(res, "status", "completed"))
                stdout = getattr(res, "stdout", "") or ""
                compilation_error = getattr(res, "compile_output", None)
                runtime_error = getattr(res, "stderr", None)
            else:
                sandbox_status = "Sandbox runner is offline (port 2358). Live code execution did not run; evaluated by AI Teacher."
        except Exception as exc:
            sandbox_status = f"Sandbox unavailable ({exc}). Evaluated by AI Teacher without claiming test execution."

    # AI Teacher evaluation grounded in repo file
    system_prompt = (
        "You are an expert programming teacher evaluating a student's practice submission. "
        "NEVER claim tests passed in a sandbox if sandbox_executed is false. "
        'Return ONLY valid JSON: {"passed": true/false, "feedback": "...", "mistakes": ["..."]}'
    )
    user_message = (
        f"Repository: {repo.name}\n"
        f"Exercise Type: {exercise_type}\n"
        f"Prompt: {prompt}\n"
        f"Sandbox Executed: {sandbox_executed} (status: {sandbox_status})\n"
        f"Compilation Error: {compilation_error}\n"
        f"Runtime Error: {runtime_error}\n"
        f"Student Submission:\n{ans}\n\n"
        f"Reference File ({target.file_path if target else 'N/A'}):\n{code_ctx}"
    )

    llm_res = _call_llm_json(system_prompt, user_message, max_tokens=700)
    if isinstance(llm_res, dict) and "passed" in llm_res:
        passed = bool(llm_res["passed"]) and not compilation_error and not runtime_error
        feedback = str(llm_res.get("feedback") or "")
        mistakes = list(llm_res.get("mistakes") or [])
    else:
        passed = not compilation_error and not runtime_error and len(ans) >= 20
        feedback = (
            "Solution reviewed against the repository context."
            if passed
            else "Review the compilation/runtime diagnostics or expand your solution."
        )
        mistakes = [m for m in [compilation_error, runtime_error] if m]

    row, prog = _get_or_create_progress(db, user_id, repository_id)
    if passed:
        ex_done = list(prog.get("exercises_completed") or [])
        if exercise_id not in ex_done:
            ex_done.append(exercise_id)
        prog["exercises_completed"] = ex_done
        if exercise_type in ("code_completion", "debugging", "code_modification", "project_challenge"):
            prac_done = list(prog.get("practical_tasks_passed") or [])
            if exercise_id not in prac_done:
                prac_done.append(exercise_id)
            prog["practical_tasks_passed"] = prac_done
    else:
        gaps = list(prog.get("knowledge_gaps") or [])
        gaps.append({"exercise_id": exercise_id, "type": exercise_type, "mistakes": mistakes[:2]})
        prog["knowledge_gaps"] = gaps[-15:]
    _save_progress_dict(db, row, prog)

    return {
        "passed": passed,
        "sandbox_executed": sandbox_executed,
        "sandbox_status": sandbox_status,
        "compilation_error": compilation_error,
        "runtime_error": runtime_error,
        "stdout": stdout,
        "feedback": feedback,
        "mistakes": mistakes,
        "progress": get_learning_progress_summary(db, user_id, repository_id),
    }
