"""
Resume-Level Teaching Room Service.

Extracts skills from the authenticated user's actual Resume & Profile evidence,
determines teaching depth from verified vs unassessed evidence, generates
paginated concept modules (Introduction -> Core Concepts -> Recommended Resources),
and persists page/exercise progress in TeachingProgress.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.models.candidate_profile import CandidateProfile
from app.models.parsed_resume import ParsedResume
from app.models.resume import Resume
from app.models.teaching_progress import TeachingProgress
from app.services.skill_intelligence_service import (
    _collect_all_evidence,
    _norm_key,
    canonicalize_skill_name,
    classify_skill_category,
)
from app.services.skill_roadmap_workspace_service import (
    _get_docs_for_skill,
    _get_resources_for_skill,
)


def _slugify(text: str) -> str:
    s = re.sub(r"[^\w\s-]", "", (text or "").strip().lower())
    return re.sub(r"[-\s]+", "-", s) or "item"


_CURATED_CONCEPT_PAGES: Dict[str, List[Dict[str, Any]]] = {
    "java": [
        {
            "tab_label": "Core Concepts",
            "title": "Variables, Data Types & Operators",
            "explanation": "Java is statically typed: every variable declares a type at compile time, preventing type-mismatch bugs before code runs.",
            "how_it_works": "Primitive types (int, double, boolean, char) store raw values directly on the stack, while reference types (String, arrays, objects) store heap memory references.",
            "syntax": "int count = 10;\ndouble score = 92.5;\nboolean passed = score >= 75.0;\nString skill = \"Java\";",
            "language": "java",
            "example": 'int solved = 12;\ndouble rate = solved / 15.0 * 100;\nSystem.out.printf("Completion: %.1f%%%n", rate);',
            "real_world": "Typed DTOs and financial/metric calculations in enterprise backend APIs.",
            "common_mistakes": ["Using == instead of .equals() when comparing String contents.", "Integer division truncation (e.g., 5 / 2 == 2 instead of 2.5)."],
            "key_points": ["Prefer final for variables that should not be reassigned.", "Use StringBuilder when concatenating inside loops."],
        },
        {
            "tab_label": "OOP",
            "title": "Object-Oriented Programming (OOP)",
            "explanation": "Java organizes software into classes and objects using Encapsulation, Inheritance, Polymorphism, and Abstraction.",
            "how_it_works": "Interfaces define contracts; classes implement those contracts and encapsulate internal state with private fields and public methods.",
            "syntax": "public interface Notifier {\n    void send(String msg);\n}",
            "language": "java",
            "example": 'public class EmailNotifier implements Notifier {\n    @Override\n    public void send(String msg) {\n        System.out.println("Email: " + msg);\n    }\n}',
            "real_world": "Spring Boot services, repository interfaces, and pluggable payment/notification providers.",
            "common_mistakes": ["Exposing mutable internal collections directly from getters.", "Overusing deep inheritance instead of composition."],
            "key_points": ["Program to interfaces, not concrete implementations.", "Override equals() and hashCode() together."],
        },
        {
            "tab_label": "Collections",
            "title": "Collections Framework",
            "explanation": "The java.util Collections Framework provides List, Set, Queue, and Map abstractions for storing and querying groups of objects.",
            "how_it_works": "ArrayList backs elements with a resizable array (O(1) index access), HashSet ensures uniqueness via hashing, and HashMap maps keys to values in O(1) average time.",
            "syntax": "List<String> skills = new ArrayList<>();\nMap<String, Integer> scores = new HashMap<>();",
            "language": "java",
            "example": 'Map<String, Integer> freq = new HashMap<>();\nfor (String tag : List.of("Java", "SQL", "Java")) {\n    freq.put(tag, freq.getOrDefault(tag, 0) + 1);\n}\nSystem.out.println(freq);',
            "real_world": "In-memory caching, grouping API records, deduplicating IDs, and request batching.",
            "common_mistakes": ["Modifying a collection while iterating with a for-each loop (ConcurrentModificationException).", "Using mutable objects as HashMap keys."],
            "key_points": ["Prefer List.of() / Map.of() for immutable small collections.", "Use Iterator.remove() or removeIf() for safe removal."],
        },
        {
            "tab_label": "Exception Handling",
            "title": "Exception Handling & File I/O",
            "explanation": "Exceptions separate error-recovery paths from normal business logic, while try-with-resources guarantees streams and files close automatically.",
            "how_it_works": "Checked exceptions (e.g., IOException) must be handled or declared; unchecked RuntimeExceptions represent programming or validation errors.",
            "syntax": "try (var reader = Files.newBufferedReader(path)) {\n    return reader.readLine();\n}",
            "language": "java",
            "example": 'try {\n    int port = Integer.parseInt("8080");\n    System.out.println("Port: " + port);\n} catch (NumberFormatException ex) {\n    System.err.println("Invalid port config: " + ex.getMessage());\n}',
            "real_world": "Global REST API exception handlers and safe configuration/log file processing.",
            "common_mistakes": ["Swallowing exceptions in empty catch blocks.", "Catching generic Exception instead of specific failure types."],
            "key_points": ["Always use try-with-resources for AutoCloseable streams.", "Fail fast with clear contextual error messages."],
        },
        {
            "tab_label": "Advanced Java",
            "title": "Streams, Optional & Modern Java",
            "explanation": "Streams enable declarative data transformations (filter, map, collect), while Optional makes absent return values explicit.",
            "how_it_works": "Intermediate stream operations are lazy; execution begins only when a terminal operation like collect() or count() runs.",
            "syntax": "List<String> top = items.stream()\n    .filter(s -> s.length() > 3)\n    .toList();",
            "language": "java",
            "example": 'Optional<String> match = List.of("Python", "Java", "SQL")\n    .stream()\n    .filter(s -> s.startsWith("J"))\n    .findFirst();\nSystem.out.println(match.orElse("None"));',
            "real_world": "DTO mapping, filtering database results, and asynchronous pipelines with CompletableFuture.",
            "common_mistakes": ["Calling Optional.get() without checking isPresent() or using orElseThrow().", "Mutating shared state inside parallelStream()."],
            "key_points": ["Keep stream pipelines short and readable.", "Use Optional for return types, not class fields."],
        },
    ],
    "python": [
        {
            "tab_label": "Core Concepts",
            "title": "Data Types, Control Flow & Functions",
            "explanation": "Python emphasizes readability with dynamic typing, clean indentation, first-class functions, and optional type hints.",
            "how_it_works": "Variables bind names to objects; type hints (PEP 484) document contracts for IDEs and linters like mypy without runtime overhead.",
            "syntax": "def summarize(scores: list[int]) -> float:\n    return sum(scores) / max(len(scores), 1)",
            "language": "python",
            "example": 'skills = ["Python", "FastAPI", "SQL"]\nfor idx, name in enumerate(skills, start=1):\n    print(f"{idx}. {name}")',
            "real_world": "Data pipelines, automation scripts, and FastAPI backend services.",
            "common_mistakes": ["Using mutable default arguments like def add(item, items=[]).", "Confusing 'is' (identity) with '==' (value equality)."],
            "key_points": ["Use None as default for mutable parameters.", "Prefer f-strings and enumerate() over manual indexing."],
        },
        {
            "tab_label": "Data Structures",
            "title": "Lists, Dicts, Sets & Comprehensions",
            "explanation": "Python's built-in list, dict, set, and tuple structures power fast lookups, deduplication, and concise transformations.",
            "how_it_works": "Dictionaries and sets use hash tables (O(1) average lookup), while lists are dynamic arrays.",
            "syntax": "passed = [s for s in scores if s >= 75]\nlookup = {u['id']: u['name'] for u in users}",
            "language": "python",
            "example": 'counts = {}\nfor word in ["rag", "llm", "rag"]:\n    counts[word] = counts.get(word, 0) + 1\nprint(counts)',
            "real_world": "JSON payload transformation, API response indexing, and feature engineering.",
            "common_mistakes": ["Checking membership repeatedly in a large list instead of converting to a set.", "Writing overly nested comprehensions that hurt readability."],
            "key_points": ["Use sets for O(1) membership tests.", "Use dict.get(key, default) to avoid KeyError."],
        },
        {
            "tab_label": "OOP & Modules",
            "title": "Classes, Dataclasses & Virtual Environments",
            "explanation": "Organize Python projects into modules, packages, dataclasses, and isolated virtual environments.",
            "how_it_works": "Dataclasses auto-generate __init__, __repr__, and __eq__; venv isolates package dependencies per project.",
            "syntax": "from dataclasses import dataclass\n\n@dataclass\nclass SkillRecord:\n    name: str\n    score: int",
            "language": "python",
            "example": 'rec = SkillRecord(name="Python", score=88)\nprint(rec)',
            "real_world": "Pydantic schemas, service layers, and reproducible ML/backend deployments.",
            "common_mistakes": ["Installing dependencies globally instead of inside a venv.", "Circular imports between service and model modules."],
            "key_points": ["Pin dependencies in requirements.txt or pyproject.toml.", "Keep business logic decoupled from HTTP handlers."],
        },
        {
            "tab_label": "Async & Errors",
            "title": "Exceptions, Context Managers & AsyncIO",
            "explanation": "Context managers (with) guarantee resource cleanup, and async/await enables high-concurrency I/O.",
            "how_it_works": "The event loop switches between awaitable coroutines during network/DB I/O without blocking OS threads.",
            "syntax": "async def fetch_profile(client, url: str) -> dict:\n    resp = await client.get(url)\n    return resp.json()",
            "language": "python",
            "example": 'with open("notes.txt", "w", encoding="utf-8") as f:\n    f.write("Python context manager")',
            "real_world": "FastAPI async endpoints, LLM API streaming, and concurrent database queries.",
            "common_mistakes": ["Calling blocking time.sleep() or synchronous requests inside an async endpoint.", "Bare except: clauses that hide KeyboardInterrupt."],
            "key_points": ["Catch specific exception classes.", "Use async I/O libraries (httpx, asyncpg) inside async functions."],
        },
    ],
}


def _build_generic_concept_pages(skill_name: str, is_verified: bool) -> List[Dict[str, Any]]:
    lang = "javascript" if skill_name.lower() in ("react", "react.js", "javascript", "typescript", "next.js") else "sql" if "sql" in skill_name.lower() else "python"
    return [
        {
            "tab_label": "Core Concepts",
            "title": f"{skill_name} Fundamentals & Mental Model",
            "explanation": f"Understand the core architecture, building blocks, and idioms that make {skill_name} effective in production.",
            "how_it_works": f"{skill_name} structures data flow and abstractions so teams can build predictable, testable features.",
            "syntax": f"// Core {skill_name} structure\n// Focus on clear inputs, state boundaries, and error handling.",
            "language": lang,
            "example": f"// Practical {skill_name} example\n// Trace each step from input validation to output.",
            "real_world": f"Used daily in modern engineering teams building {skill_name}-powered applications.",
            "common_mistakes": [f"Skipping edge-case validation when using {skill_name}.", "Mixing business logic with configuration or presentation."],
            "key_points": [f"Master the core {skill_name} primitives before adding abstractions.", "Verify behavior with small reproducible examples."],
        },
        {
            "tab_label": "Patterns",
            "title": f"Essential {skill_name} Patterns",
            "explanation": f"Learn the standard patterns experienced engineers rely on when working with {skill_name}.",
            "how_it_works": "Consistent patterns reduce cognitive load, improve code review speed, and prevent subtle runtime bugs.",
            "syntax": f"// Idiomatic {skill_name} pattern\n// Keep components/functions focused and single-purpose.",
            "language": lang,
            "example": f"// Refactoring into clean {skill_name} modules",
            "real_world": f"Interviewers frequently ask how you structure {skill_name} code in team repositories.",
            "common_mistakes": ["Over-engineering simple flows prematurely.", "Duplicating state or logic across modules."],
            "key_points": ["Prefer composition and small interfaces.", "Document non-obvious trade-offs."],
        },
        {
            "tab_label": "Integration",
            "title": f"Production Integration & Debugging in {skill_name}",
            "explanation": f"Connect {skill_name} with APIs, data stores, automated tests, and observability.",
            "how_it_works": "Clear error boundaries, logging, and automated checks ensure changes stay safe as the codebase grows.",
            "syntax": f"// Error handling & testing in {skill_name}",
            "language": lang,
            "example": f"// Verifying {skill_name} behavior under boundary inputs",
            "real_world": "Shipping reliable features and diagnosing production incidents quickly.",
            "common_mistakes": ["Ignoring failure paths and timeouts.", "Relying only on manual testing."],
            "key_points": ["Test both happy paths and failure states.", "Measure performance before optimizing."],
        },
        {
            "tab_label": "Interview Prep",
            "title": f"Explaining {skill_name} in Interviews",
            "explanation": f"Articulate your {skill_name} decisions, trade-offs, and project impact clearly during technical interviews.",
            "how_it_works": "Strong candidates connect theory to concrete examples from their own projects or exercises.",
            "syntax": f"// STAR + Architecture framing for {skill_name}:\n// Problem -> Approach -> Trade-off -> Outcome",
            "language": lang,
            "example": f"// Walk through a real bug you fixed or feature you built with {skill_name}.",
            "real_world": "Technical screening, system design, and resume deep-dive interviews.",
            "common_mistakes": ["Listing buzzwords without explaining how you actually used them.", "Unable to explain why one approach was chosen over another."],
            "key_points": ["Prepare 2 concrete examples from your resume/projects.", "Know the strengths and limitations of the tool."],
        },
    ]


def get_resume_teaching_workspace(db: Session, user_id: int) -> Dict[str, Any]:
    """Extracts skills from the user's actual resume & profile and returns their teaching status."""
    resumes = db.query(Resume).filter(Resume.user_id == user_id).order_by(Resume.id.desc()).all()
    parsed_resumes = (
        db.query(ParsedResume)
        .filter(ParsedResume.resume_id.in_([r.id for r in resumes]))
        .all()
        if resumes
        else []
    )
    profile = db.query(CandidateProfile).filter(CandidateProfile.user_id == user_id).first()

    # Extract resume-only skills first, fallback to profile skills if no parsed resume
    raw_names: List[str] = []
    seen_norms = set()
    resume_filename = (getattr(resumes[0], "file_name", None) or getattr(resumes[0], "filename", None)) if resumes else None

    for pr in parsed_resumes:
        for sk in (pr.skills if isinstance(getattr(pr, "skills", None), list) else []):
            name = sk if isinstance(sk, str) else sk.get("name", "")
            canon = canonicalize_skill_name(str(name).strip())
            nk = _norm_key(canon)
            if canon and nk not in seen_norms:
                seen_norms.add(nk)
                raw_names.append(canon)

    if not raw_names and profile and isinstance(profile.skills, list):
        for sk in profile.skills:
            name = sk if isinstance(sk, str) else sk.get("name", "")
            canon = canonicalize_skill_name(str(name).strip())
            nk = _norm_key(canon)
            if canon and nk not in seen_norms:
                seen_norms.add(nk)
                raw_names.append(canon)

    collected = _collect_all_evidence(db, user_id)
    skill_map = collected.get("skill_map", {})

    # If still empty, include any evidenced skills from skill_map
    if not raw_names:
        for entry in list(skill_map.values())[:20]:
            canon = entry.get("name")
            if canon and _norm_key(canon) not in seen_norms:
                seen_norms.add(_norm_key(canon))
                raw_names.append(canon)

    progress_rows = (
        db.query(TeachingProgress)
        .filter(TeachingProgress.candidate_id == user_id, TeachingProgress.section_id.like("resume_teach:%"))
        .all()
    )
    progress_by_section = {r.section_id: r for r in progress_rows}

    skills_list: List[Dict[str, Any]] = []
    total_pct_sum = 0

    for sk_name in raw_names[:35]:
        slug = _slugify(sk_name)
        section_id = f"resume_teach:{slug}"
        row = progress_by_section.get(section_id)
        ev_entry = skill_map.get(_norm_key(sk_name))

        ind_sources = sorted(ev_entry.get("independent_sources", set())) if ev_entry else []
        direct_scores = ev_entry.get("direct_scores", []) if ev_entry else []
        avg_score = (sum(direct_scores) / len(direct_scores)) if direct_scores else None
        is_verified = (avg_score is not None and avg_score >= 75) or len(ind_sources) >= 3

        concept_pages = _CURATED_CONCEPT_PAGES.get(sk_name.lower()) or _build_generic_concept_pages(sk_name, is_verified)
        total_pages = 1 + len(concept_pages) + 1  # Intro + Concepts + Resources

        ev_data = dict(row.mastery_evidence or {}) if row else {}
        completed_pages = list(ev_data.get("completed_pages", []))
        visited_pages = list(ev_data.get("visited_pages", []))

        if row and row.status in ("completed", "mastered"):
            status = "Completed"
            pct = 100
        elif completed_pages or len(visited_pages) > 1:
            status = "In Progress"
            pct = min(95, int(round((len(set(completed_pages)) / max(total_pages - 1, 1)) * 100)))
        elif not is_verified:
            status = "Assessment Needed"
            pct = 0
        else:
            status = "Not Started"
            pct = 0

        total_pct_sum += pct
        proficiency = (
            "Advanced" if avg_score and avg_score >= 85
            else "Intermediate" if is_verified
            else "Beginner"
        )

        skills_list.append({
            "name": sk_name,
            "slug": slug,
            "category": classify_skill_category(sk_name),
            "status": status,
            "progress_pct": pct,
            "completed_topics": len(set(completed_pages)),
            "total_topics": total_pages,
            "proficiency": proficiency,
            "is_verified": is_verified,
            "evidence_sources": ind_sources,
        })

    overall_progress_pct = int(round(total_pct_sum / max(len(skills_list), 1))) if skills_list else 0

    return {
        "resume_status": "Resume Analyzed" if parsed_resumes else ("Profile Skills" if raw_names else "No Resume Uploaded"),
        "resume_filename": resume_filename,
        "overall_progress_pct": overall_progress_pct,
        "total_skills": len(skills_list),
        "skills": skills_list,
    }


def get_resume_teaching_module(db: Session, user_id: int, skill: str) -> Dict[str, Any]:
    """Builds the paginated teaching module for a single resume skill."""
    clean_skill = canonicalize_skill_name(skill or "Python")
    slug = _slugify(clean_skill)
    section_id = f"resume_teach:{slug}"

    collected = _collect_all_evidence(db, user_id)
    ev_entry = collected.get("skill_map", {}).get(_norm_key(clean_skill))
    ind_sources = sorted(ev_entry.get("independent_sources", set())) if ev_entry else []
    direct_scores = ev_entry.get("direct_scores", []) if ev_entry else []
    avg_score = (sum(direct_scores) / len(direct_scores)) if direct_scores else None
    is_verified = (avg_score is not None and avg_score >= 75) or len(ind_sources) >= 3

    learning_level = "Intermediate" if is_verified else "Beginner"
    est_time = "4–6 hours" if is_verified else "8–10 hours"

    concept_defs = _CURATED_CONCEPT_PAGES.get(clean_skill.lower()) or _build_generic_concept_pages(clean_skill, is_verified)

    row = (
        db.query(TeachingProgress)
        .filter(TeachingProgress.candidate_id == user_id, TeachingProgress.section_id == section_id, TeachingProgress.lesson_id == "module")
        .first()
    )
    ev_data = dict(row.mastery_evidence or {}) if row else {}
    visited_pages = set(ev_data.get("visited_pages", [1]))
    completed_pages = set(ev_data.get("completed_pages", []))
    exercise_results = dict(ev_data.get("exercise_results", {}))

    pages: List[Dict[str, Any]] = []

    # Page 1: Introduction
    intro_bullets = (
        [
            f"You already show verified {clean_skill} evidence ({', '.join(ind_sources[:3])}) — this module focuses on deeper architecture and interview readiness.",
            f"Connects {clean_skill} fundamentals directly to production trade-offs.",
            "Highlights unassessed areas you should be ready to explain in interviews.",
        ]
        if is_verified
        else [
            f"Builds a clear, beginner-friendly foundation in {clean_skill} from first principles.",
            "Covers core syntax, real-world usage, and common pitfalls.",
            "Includes interactive knowledge checks so you can confidently discuss this resume skill.",
        ]
    )
    pages.append({
        "page_number": 1,
        "type": "introduction",
        "tab_label": "Introduction",
        "title": f"Introduction to {clean_skill}",
        "subtitle": f"Understand what {clean_skill} is, why it is widely used, and where it fits in real-world development.",
        "what_is_it": f"{clean_skill} is a core {classify_skill_category(clean_skill)} skill listed on your resume. Mastering it lets you build reliable solutions and explain design choices clearly in technical interviews.",
        "bullets": intro_bullets,
        "why_use_it": f"Widely adopted for maintainability, ecosystem support, and production reliability across {classify_skill_category(clean_skill)} teams.",
        "real_world_applications": f"Used in production applications, technical assessments, and collaborative engineering repositories.",
        "prerequisites": "Basic programming logic and problem-solving familiarity." if not is_verified else "Verified core familiarity; ready for intermediate depth.",
        "key_takeaway": f"{clean_skill} is most valuable when you can pair clean implementation with clear explanations of why and when to use it.",
        "in_this_lesson": [f"What is {clean_skill}?", f"Why use {clean_skill}?", "Real-world applications", "Prerequisites", "Key takeaways"],
        "completed": 1 in completed_pages,
    })

    # Pages 2 .. N-1: Core Concepts
    for idx, c in enumerate(concept_defs):
        p_num = idx + 2
        pages.append({
            "page_number": p_num,
            "type": "concept",
            "tab_label": c["tab_label"],
            "title": c["title"],
            "explanation": c["explanation"],
            "how_it_works": c["how_it_works"],
            "syntax": c["syntax"],
            "language": c["language"],
            "example": c["example"],
            "real_world_application": c["real_world"],
            "common_mistakes": c["common_mistakes"],
            "key_points": c["key_points"],
            "knowledge_check": {
                "id": f"kc-{p_num}",
                "question": f"Which statement best reflects best practice in '{c['title']}'?",
                "options": [
                    c["key_points"][0],
                    c["common_mistakes"][0] if c["common_mistakes"] else "Ignore edge cases and readability",
                    "Avoid testing or verifying behavior",
                ],
                "correct_index": 0,
                "hint": f"Review the Key Points and Common Mistakes for {c['title']}.",
                "explanation": c["key_points"][0],
            },
            "completed": p_num in completed_pages,
        })

    # Final Page: Recommended Learning Resources
    docs = _get_docs_for_skill(clean_skill)
    resources = _get_resources_for_skill(clean_skill)
    final_page_num = len(pages) + 1
    pages.append({
        "page_number": final_page_num,
        "type": "resources",
        "tab_label": "Resources",
        "title": f"Recommended {clean_skill} Learning Resources",
        "subtitle": "Validated official documentation, tutorials, and practice platforms to deepen your mastery.",
        "documentation": [
            {**d, "why_useful": f"Authoritative {d['platform']} reference for accurate {clean_skill} behavior and APIs."}
            for d in docs
        ],
        "learning_resources": [
            {**r, "why_useful": f"Structured {r['type'].lower()} on {r['platform']} to practice {clean_skill} concepts."}
            for r in resources
        ],
        "completed": final_page_num in completed_pages,
    })

    total_pages = len(pages)
    skill_progress_pct = 100 if (row and row.status in ("completed", "mastered")) else min(95, int(round((len(completed_pages) / max(total_pages - 1, 1)) * 100)))

    return {
        "skill": clean_skill,
        "category": classify_skill_category(clean_skill),
        "learning_level": learning_level,
        "estimated_time": est_time,
        "is_verified": is_verified,
        "evidence_sources": ind_sources,
        "objective": f"Build interview-ready, practical mastery of {clean_skill} tailored to your resume evidence.",
        "progress_pct": skill_progress_pct,
        "status": "Completed" if (row and row.status in ("completed", "mastered")) else ("In Progress" if completed_pages or len(visited_pages) > 1 else ("Assessment Needed" if not is_verified else "Not Started")),
        "visited_pages": sorted(visited_pages),
        "completed_pages": sorted(completed_pages),
        "exercise_results": exercise_results,
        "total_pages": total_pages,
        "pages": pages,
    }


def save_resume_teaching_progress(
    db: Session,
    user_id: int,
    skill: str,
    page_number: int,
    mark_page_completed: bool = False,
    exercise_id: Optional[str] = None,
    exercise_correct: Optional[bool] = None,
    mark_skill_completed: bool = False,
) -> Dict[str, Any]:
    """Persists page visits, concept completion, and exercise results for a resume skill."""
    clean_skill = canonicalize_skill_name(skill or "Python")
    slug = _slugify(clean_skill)
    section_id = f"resume_teach:{slug}"

    row = (
        db.query(TeachingProgress)
        .filter(TeachingProgress.candidate_id == user_id, TeachingProgress.section_id == section_id, TeachingProgress.lesson_id == "module")
        .first()
    )
    if not row:
        row = TeachingProgress(
            candidate_id=user_id,
            section_id=section_id,
            lesson_id="module",
            status="in_progress",
            mastery_evidence={"visited_pages": [1], "completed_pages": [], "exercise_results": {}},
        )
        db.add(row)

    ev = dict(row.mastery_evidence or {})
    visited = set(ev.get("visited_pages", [1]))
    visited.add(page_number)
    completed = set(ev.get("completed_pages", []))
    if mark_page_completed:
        completed.add(page_number)
    ex_res = dict(ev.get("exercise_results", {}))
    if exercise_id is not None and exercise_correct is not None:
        ex_res[exercise_id] = bool(exercise_correct)
        if exercise_correct:
            completed.add(page_number)

    ev["visited_pages"] = sorted(visited)
    ev["completed_pages"] = sorted(completed)
    ev["exercise_results"] = ex_res
    row.mastery_evidence = ev
    if mark_skill_completed and len(completed) >= 2:
        row.status = "completed"
    elif row.status != "completed":
        row.status = "in_progress"

    db.commit()
    return get_resume_teaching_module(db, user_id, clean_skill)
