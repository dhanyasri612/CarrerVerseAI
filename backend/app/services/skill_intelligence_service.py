"""
Evidence-Based Skill Intelligence Service for CareerVerse AI.

Collects traceable evidence across all 10 candidate sources, categorizes every
identifiable skill into the 12 CareerVerse skill domains, computes deterministic
proficiency & explainable confidence scores, caches results in SQLite/Postgres
with evidence-fingerprint invalidation, and uses a single-flight lock so
concurrent requests share one computation without repeated Groq calls.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import threading
import time
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.ai.agents.role_requirements import get_role_catalogue, get_role_requirements, list_available_roles
from app.models.candidate_profile import CandidateProfile
from app.models.certification import Certification
from app.models.github_profile import GitHubProfile
from app.models.github_repository import GitHubRepository
from app.models.github_repository_document import GitHubRepositoryDocument
from app.models.github_repository_file import GitHubRepositoryFile
from app.models.hackerrank_profile import HackerRankProfile
from app.models.interview_session import InterviewSession
from app.models.leetcode_profile import LeetCodeProfile
from app.models.parsed_resume import ParsedResume
from app.models.resume import Resume
from app.models.skill_intelligence_cache import SkillIntelligenceCache
from app.models.teaching_progress import TeachingProgress

logger = logging.getLogger("careerverse.skill_intelligence")

SKILL_CATEGORIES = [
    "Programming Languages",
    "Frontend Development",
    "Backend Development",
    "Databases",
    "Data Structures and Algorithms",
    "AI and Machine Learning",
    "Generative AI",
    "Cloud and DevOps",
    "Software Engineering",
    "System Design",
    "Human Skills",
]

_CATEGORY_KEYWORDS: Dict[str, List[str]] = {
    "Databases": [
        "postgresql", "postgres", "mysql", "sqlite", "mongodb", "redis", "neo4j",
        "chromadb", "pgvector", "sqlalchemy", "orm", "database", "databases", "nosql",
        "indexing", "transactions", "sql",
    ],
    "Generative AI": [
        "llm", "llms", "rag", "langchain", "langgraph", "embeddings", "vector", "prompt",
        "prompt engineering", "openai", "groq", "hugging face", "transformers",
        "fine-tuning", "generative ai", "genai", "agentic ai",
    ],
    "AI and Machine Learning": [
        "machine learning", "deep learning", "pytorch", "tensorflow", "scikit-learn",
        "nlp", "computer vision", "pandas", "numpy", "data science", "xgboost", "opencv",
    ],
    "Frontend Development": [
        "react", "next.js", "nextjs", "vue", "angular", "svelte", "html", "html5",
        "css", "css3", "tailwind", "tailwindcss", "redux", "vite", "webpack",
        "ui", "ux", "ui/ux", "figma", "accessibility",
    ],
    "Backend Development": [
        "fastapi", "django", "flask", "node", "node.js", "nodejs", "express",
        "express.js", "spring", "spring boot", "graphql", "rest", "rest api",
        "rest apis", "api", "microservices", "grpc", "celery", "asyncio", "auth", "jwt",
    ],
    "Cloud and DevOps": [
        "docker", "kubernetes", "aws", "gcp", "azure", "terraform", "ci/cd",
        "github actions", "linux", "nginx", "prometheus", "grafana", "serverless",
        "vercel", "git", "github",
    ],
    "Data Structures and Algorithms": [
        "dsa", "algorithms", "data structures", "dynamic programming", "trees",
        "binary tree", "binary search tree", "binary search trees", "binary indexed tree",
        "segment tree", "graphs", "graph theory", "breadth-first search", "depth-first search",
        "topological sort", "union-find", "sliding window", "binary search", "recursion",
        "heaps", "two pointers", "arrays", "strings", "hashing", "linked lists",
        "stacks and queues", "greedy algorithms", "backtracking", "sorting", "trie",
        "bit manipulation", "quickselect", "monotonic stack", "monotonic queue",
        "divide and conquer", "data stream", "rolling hash", "leetcode", "hackerrank",
    ],
    "Software Engineering": [
        "testing", "pytest", "vitest", "jest", "tdd", "clean code", "refactoring",
        "design patterns", "oop", "solid", "debugging", "code review",
        "playwright", "postman", "swagger", "openapi",
    ],
    "System Design": [
        "system design", "scalability", "caching", "rate limiting", "sharding",
        "load balancing", "distributed systems", "kafka", "rabbitmq",
    ],
    "Human Skills": [
        "communication", "leadership", "mentoring", "problem solving", "teamwork",
        "agile", "scrum", "documentation", "ownership", "stakeholder",
    ],
    "Programming Languages": [
        "python", "javascript", "typescript", "java", "c++", "c#", "c", "go",
        "golang", "rust", "ruby", "php", "kotlin", "swift", "scala", "bash", "shell",
    ],
}

# Single-flight coordination per (user_id, target_role_key)
_IN_FLIGHT_LOCK = threading.Lock()
_IN_FLIGHT_JOBS: Dict[Tuple[int, str], threading.Event] = {}
_LAST_REFRESH_TS: Dict[Tuple[int, str], float] = {}
_REFRESH_DEBOUNCE_SECONDS = 3.0


CANONICAL_SKILL_ALIASES: Dict[str, str] = {
    "js": "JavaScript",
    "javascript": "JavaScript",
    "ts": "TypeScript",
    "typescript": "TypeScript",
    "py": "Python",
    "python": "Python",
    "python3": "Python",
    "python 3": "Python",
    "java": "Java",
    "c": "C",
    "c++": "C++",
    "cpp": "C++",
    "c#": "C#",
    "go": "Go",
    "golang": "Go",
    "sql": "SQL",
    "mysql": "MySQL",
    "postgres": "PostgreSQL",
    "postgresql": "PostgreSQL",
    "mongo": "MongoDB",
    "mongodb": "MongoDB",
    "node": "Node.js",
    "nodejs": "Node.js",
    "node.js": "Node.js",
    "nextjs": "Next.js",
    "next.js": "Next.js",
    "reactjs": "React",
    "react.js": "React",
    "react": "React",
    "html": "HTML5",
    "html5": "HTML5",
    "css": "CSS3",
    "css3": "CSS3",
    "tailwind": "Tailwind CSS",
    "tailwindcss": "Tailwind CSS",
    "rest": "REST APIs",
    "rest api": "REST APIs",
    "rest apis": "REST APIs",
    "k8s": "Kubernetes",
    "kubernetes": "Kubernetes",
    "dsa": "Data Structures and Algorithms",
    "data structures & algorithms": "Data Structures and Algorithms",
    "data structures and algorithms": "Data Structures and Algorithms",
    "problem solving": "Problem Solving",
    "array": "Arrays",
    "arrays": "Arrays",
    "string": "Strings",
    "strings": "Strings",
    "hash table": "Hashing",
    "hashing": "Hashing",
    "linked list": "Linked Lists",
    "linked lists": "Linked Lists",
    "stack": "Stacks and Queues",
    "queue": "Stacks and Queues",
    "stacks and queues": "Stacks and Queues",
    "tree": "Trees",
    "trees": "Trees",
    "binary search tree": "Binary Search Trees",
    "binary search trees": "Binary Search Trees",
    "graph": "Graphs",
    "graphs": "Graphs",
    "dynamic programming": "Dynamic Programming",
    "dp": "Dynamic Programming",
    "greedy": "Greedy Algorithms",
    "greedy algorithms": "Greedy Algorithms",
    "backtracking": "Backtracking",
    "binary search": "Binary Search",
    "sorting": "Sorting",
    "heap": "Heaps",
    "heaps": "Heaps",
    "heap (priority queue)": "Heaps",
    "recursion": "Recursion",
    "two pointers": "Two Pointers",
    "sliding window": "Sliding Window",
    "ml": "Machine Learning",
    "machine learning": "Machine Learning",
    "dl": "Deep Learning",
    "deep learning": "Deep Learning",
    "nlp": "Natural Language Processing",
    "natural language processing": "Natural Language Processing",
    "genai": "Generative AI",
    "generative ai": "Generative AI",
    "llm": "LLMs",
    "llms": "LLMs",
    "rag": "RAG",
    "agile / scrum": "Agile / Scrum",
    "agile": "Agile / Scrum",
    "scrum": "Agile / Scrum",
    "git & github": "Git",
}


def canonicalize_skill_name(name: str) -> str:
    cleaned = " ".join(str(name or "").strip().split())
    if not cleaned:
        return ""
    alias = CANONICAL_SKILL_ALIASES.get(cleaned.lower())
    return alias or cleaned


def classify_skill_category(skill_name: str) -> str:
    lower = canonicalize_skill_name(skill_name).lower()
    if not lower:
        return "Software Engineering"
    for category, keywords in _CATEGORY_KEYWORDS.items():
        for kw in keywords:
            if re.search(rf"(?<![a-z0-9]){re.escape(kw)}(?![a-z0-9])", lower):
                return category
    return "Software Engineering"


def _norm_key(name: str) -> str:
    return canonicalize_skill_name(name).lower()


def _source_group(source_type: str) -> str:
    s = str(source_type or "").lower()
    if "resume" in s:
        return "Resume"
    if "github" in s:
        return "GitHub"
    if "leetcode" in s:
        return "LeetCode"
    if "hackerrank" in s:
        return "HackerRank"
    if "cert" in s:
        return "Certificates"
    if "interview" in s or "teaching" in s:
        return "Interviews"
    return "Profile"


def _safe_iso(dt: Any) -> Optional[str]:
    if dt is None:
        return None
    if isinstance(dt, str):
        return dt
    try:
        return dt.isoformat()
    except Exception:
        return str(dt)


def _compute_evidence_fingerprint(
    resumes: List[Resume],
    parsed_resumes: List[ParsedResume],
    profile: Optional[CandidateProfile],
    gh_profile: Optional[GitHubProfile],
    gh_repos: List[GitHubRepository],
    lc_profile: Optional[LeetCodeProfile],
    hr_profile: Optional[HackerRankProfile],
    interviews: List[InterviewSession],
    teaching_rows: List[TeachingProgress],
    certs: List[Certification],
) -> str:
    sig = {
        "schema_version": "v2_unified",
        "resumes": [(r.id, _safe_iso(getattr(r, "uploaded_at", None))) for r in resumes],
        "parsed": [p.id for p in parsed_resumes],
        "profile_ts": _safe_iso(getattr(profile, "created_at", None)) if profile else None,
        "profile_skills_len": len(profile.skills or []) if profile and isinstance(profile.skills, list) else 0,
        "gh": getattr(gh_profile, "username", None),
        "gh_repos": [(r.id, r.name, _safe_iso(getattr(r, "updated_at", None))) for r in gh_repos],
        "lc": (getattr(lc_profile, "total_solved", None), _safe_iso(getattr(lc_profile, "updated_at", None))) if lc_profile else None,
        "hr": (getattr(hr_profile, "total_solved", None), _safe_iso(getattr(hr_profile, "updated_at", None))) if hr_profile else None,
        "interviews": [(s.session_id, s.status, getattr(s, "overall_score", None)) for s in interviews],
        "teaching": [(t.id, getattr(t, "status", None)) for t in teaching_rows],
        "certs": [(c.id, getattr(c, "certification_name", None), len(getattr(c, "extracted_skills", None) or [])) for c in certs],
    }
    raw = json.dumps(sig, sort_keys=True, default=str)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _add_evidence(
    skill_map: Dict[str, Dict[str, Any]],
    raw_name: str,
    *,
    source_type: str,
    title: str,
    excerpt: str,
    date: Optional[str] = None,
    link: Optional[str] = None,
    weight: float = 1.0,
    concept: Optional[str] = None,
    direct_score: Optional[float] = None,
    dedupe_key: Optional[str] = None,
) -> None:
    clean = canonicalize_skill_name(raw_name)
    if not clean or len(clean) < 1 or len(clean) > 60:
        return
    key = _norm_key(clean)
    if key not in skill_map:
        skill_map[key] = {
            "name": clean,
            "category": classify_skill_category(clean),
            "evidence": [],
            "seen_dedupe": set(),
            "independent_sources": set(),
            "demonstrated_concepts": set(),
            "direct_scores": [],
            "weight_sum": 0.0,
        }

    entry = skill_map[key]
    dk = dedupe_key or f"{source_type}:{title}"
    if dk in entry["seen_dedupe"]:
        return
    entry["seen_dedupe"].add(dk)
    entry["independent_sources"].add(_source_group(source_type))
    entry["weight_sum"] += weight
    if concept:
        entry["demonstrated_concepts"].add(concept)
    if isinstance(direct_score, (int, float)):
        entry["direct_scores"].append(float(direct_score))

    entry["evidence"].append({
        "source_type": source_type,
        "title": title,
        "excerpt": excerpt[:220],
        "date": date,
        "link": link,
    })


def _collect_all_evidence(db: Session, user_id: int) -> Dict[str, Any]:
    """Collects traceable skill evidence across all 10 candidate sources."""
    resumes = db.query(Resume).filter(Resume.user_id == user_id).all()
    resume_ids = [r.id for r in resumes]
    parsed_resumes = (
        db.query(ParsedResume).filter(ParsedResume.resume_id.in_(resume_ids)).all()
        if resume_ids else []
    )
    profile = db.query(CandidateProfile).filter(CandidateProfile.user_id == user_id).first()
    gh_profile = db.query(GitHubProfile).filter(GitHubProfile.user_id == user_id).first()
    gh_repos = (
        db.query(GitHubRepository).filter(GitHubRepository.github_profile_id == gh_profile.id).all()
        if gh_profile else []
    )
    repo_ids = [r.id for r in gh_repos]
    gh_docs = (
        db.query(GitHubRepositoryDocument).filter(GitHubRepositoryDocument.github_repository_id.in_(repo_ids)).all()
        if repo_ids else []
    )
    gh_files = (
        db.query(GitHubRepositoryFile).filter(GitHubRepositoryFile.github_repository_id.in_(repo_ids)).all()
        if repo_ids else []
    )
    lc_profile = db.query(LeetCodeProfile).filter(LeetCodeProfile.user_id == user_id).first()
    hr_profile = db.query(HackerRankProfile).filter(HackerRankProfile.user_id == user_id).first()
    interviews = db.query(InterviewSession).filter(InterviewSession.candidate_id == user_id).all()
    teaching_rows = db.query(TeachingProgress).filter(TeachingProgress.candidate_id == user_id).all()
    certs = db.query(Certification).filter(Certification.user_id == user_id).all()

    fingerprint = _compute_evidence_fingerprint(
        resumes, parsed_resumes, profile, gh_profile, gh_repos,
        lc_profile, hr_profile, interviews, teaching_rows, certs,
    )

    available_sources: List[str] = []
    unavailable_sources: List[str] = []

    if resumes:
        available_sources.append("Uploaded Resume")
    else:
        unavailable_sources.append("Uploaded Resume")

    if parsed_resumes or (profile and (profile.experience or profile.projects)):
        available_sources.append("Resume Experience & Projects")
    else:
        unavailable_sources.append("Resume Experience & Projects")

    if gh_profile or gh_repos:
        available_sources.append("GitHub Repositories")
    else:
        unavailable_sources.append("GitHub Repositories")

    has_lc_data = bool(
        lc_profile and (
            (getattr(lc_profile, "total_solved", 0) or 0) > 0
            or getattr(lc_profile, "skills", None)
            or getattr(lc_profile, "languages", None)
        )
    )
    if has_lc_data:
        available_sources.append("LeetCode Profile")
    else:
        unavailable_sources.append("LeetCode Profile")

    has_hr_data = bool(
        hr_profile and (
            (getattr(hr_profile, "total_solved", 0) or 0) > 0
            or getattr(hr_profile, "skills", None)
            or getattr(hr_profile, "certificates", None)
            or getattr(hr_profile, "badges", None)
        )
    )
    if has_hr_data:
        available_sources.append("HackerRank Profile")
    else:
        unavailable_sources.append("HackerRank Profile")

    if interviews:
        available_sources.append("Interview Evaluations")
    else:
        unavailable_sources.append("Interview Evaluations")

    if teaching_rows:
        available_sources.append("Teaching Studio")
    else:
        unavailable_sources.append("Teaching Studio")

    if certs or (profile and profile.skills):
        available_sources.append("Profile & Certifications")
    else:
        unavailable_sources.append("Profile & Certifications")

    skill_map: Dict[str, Dict[str, Any]] = {}
    resume_by_id = {r.id: r for r in resumes}

    # 1 & 2. Parsed Resumes + CandidateProfile skills/experience/projects
    for pr in parsed_resumes:
        res_obj = resume_by_id.get(pr.resume_id)
        res_filename = getattr(res_obj, "filename", None) or f"Resume #{pr.resume_id}"
        res_date = _safe_iso(getattr(res_obj, "uploaded_at", None) or getattr(pr, "updated_at", None))
        pr_skills = pr.skills if isinstance(getattr(pr, "skills", None), list) else []
        for sk in pr_skills:
            name = sk if isinstance(sk, str) else sk.get("name", "")
            _add_evidence(
                skill_map, name,
                source_type="Resume",
                title=f"{res_filename} (Technical Skills)",
                excerpt=f"Extracted '{name}' from Technical Skills section of {res_filename}.",
                date=res_date,
                link="/resume",
                weight=0.8,
                concept="Resume skills section",
                dedupe_key=f"resume_skill:{pr.resume_id}:{_norm_key(name)}",
            )
        for proj in (pr.projects if isinstance(getattr(pr, "projects", None), list) else []):
            p_title = proj.get("name") or proj.get("title") or "Resume Project" if isinstance(proj, dict) else str(proj)
            p_techs = proj.get("technologies", []) if isinstance(proj, dict) else []
            if isinstance(p_techs, list):
                for tech in p_techs:
                    _add_evidence(
                        skill_map, str(tech),
                        source_type="Resume Project",
                        title=f"{res_filename} — Project: {p_title}",
                        excerpt=f"Applied {tech} in resume project '{p_title}'.",
                        date=res_date,
                        link="/resume",
                        weight=1.0,
                        concept="Resume project",
                        dedupe_key=f"project:{_norm_key(p_title)}:{_norm_key(str(tech))}",
                    )

    if profile:
        for sk in (profile.skills if isinstance(profile.skills, list) else []):
            name = sk if isinstance(sk, str) else sk.get("name", "")
            _add_evidence(
                skill_map, name,
                source_type="Profile",
                title="Manual Profile Skill",
                excerpt=f"Self-reported '{name}' in candidate profile.",
                date=_safe_iso(profile.created_at),
                link="/profile",
                weight=0.6,
                dedupe_key=f"profile_skill:{_norm_key(name)}",
            )
        for proj in (profile.projects if isinstance(profile.projects, list) else []):
            if not isinstance(proj, dict):
                continue
            p_title = proj.get("name") or proj.get("title") or "Project"
            for tech in (proj.get("technologies") or proj.get("skills") or []):
                _add_evidence(
                    skill_map, str(tech),
                    source_type="Resume Project",
                    title=f"Project: {p_title}",
                    excerpt=f"Applied {tech} in project '{p_title}'.",
                    link="/profile",
                    weight=1.0,
                    concept="Project delivery",
                    dedupe_key=f"project:{_norm_key(p_title)}:{_norm_key(str(tech))}",
                )

    # 3. GitHub Repositories, Topics, Files & README/Docs
    docs_by_repo: Dict[int, List[GitHubRepositoryDocument]] = {}
    for d in gh_docs:
        docs_by_repo.setdefault(d.github_repository_id, []).append(d)
    files_by_repo: Dict[int, List[GitHubRepositoryFile]] = {}
    for f in gh_files:
        files_by_repo.setdefault(f.github_repository_id, []).append(f)

    for repo in gh_repos:
        r_name = repo.name or "GitHub Repository"
        r_url = getattr(repo, "url", None) or "/teaching/repositories"
        r_date = _safe_iso(getattr(repo, "updated_at", None))
        if getattr(repo, "language", None):
            _add_evidence(
                skill_map, repo.language,
                source_type="GitHub",
                title=f"Repo: {r_name}",
                excerpt=f"Primary repository language: {repo.language} in '{r_name}'.",
                date=r_date,
                link=r_url,
                weight=0.95,
                concept="Repository code",
                dedupe_key=f"gh_repo:{repo.id}:{_norm_key(repo.language)}",
            )
        for topic in (getattr(repo, "topics", None) or []):
            if topic:
                _add_evidence(
                    skill_map, str(topic),
                    source_type="GitHub",
                    title=f"Repo Topic: {r_name}",
                    excerpt=f"Repository '{r_name}' tagged with topic '{topic}'.",
                    date=r_date,
                    link=r_url,
                    weight=0.85,
                    dedupe_key=f"gh_topic:{repo.id}:{_norm_key(str(topic))}",
                )
        for rf in files_by_repo.get(repo.id, [])[:25]:
            if getattr(rf, "language", None):
                _add_evidence(
                    skill_map, rf.language,
                    source_type="GitHub",
                    title=f"{r_name} ({rf.file_path})",
                    excerpt=f"Code file {rf.file_path} ({rf.language}) in '{r_name}'.",
                    date=r_date,
                    link=r_url,
                    weight=1.0,
                    dedupe_key=f"gh_file:{repo.id}:{_norm_key(rf.language)}",
                )
        for doc in docs_by_repo.get(repo.id, []):
            doc_text = getattr(doc, "content", None) or ""
            if not doc_text:
                continue
            doc_lower = doc_text[:4000].lower()
            doc_path = getattr(doc, "path", None) or getattr(doc, "file_name", None) or "README"
            for cat_kws in _CATEGORY_KEYWORDS.values():
                for kw in cat_kws:
                    if len(kw) >= 3 and re.search(rf"(?<![a-z0-9]){re.escape(kw)}(?![a-z0-9])", doc_lower):
                        _add_evidence(
                            skill_map, kw,
                            source_type="GitHub README",
                            title=f"{r_name} ({doc_path})",
                            excerpt=f"Referenced '{kw}' in {r_name}/{doc_path}.",
                            date=r_date,
                            link=r_url,
                            weight=0.8,
                            dedupe_key=f"gh_doc:{repo.id}:{_norm_key(kw)}",
                        )

    # 4. LeetCode Profile (tags + languages + overall stats)
    if has_lc_data and lc_profile:
        lc_user = getattr(lc_profile, "username", "")
        lc_url = getattr(lc_profile, "profile_url", None) or "/dsa-practice"
        lc_date = _safe_iso(getattr(lc_profile, "updated_at", None))
        solved = int(lc_profile.total_solved or 0)
        if solved > 0:
            _add_evidence(
                skill_map, "Data Structures and Algorithms",
                source_type="LeetCode",
                title=f"LeetCode @{lc_user} ({solved} solved)",
                excerpt=f"Solved {solved} problems (Easy: {lc_profile.easy_solved or 0}, Medium: {lc_profile.medium_solved or 0}, Hard: {lc_profile.hard_solved or 0}).",
                date=lc_date,
                link=lc_url,
                weight=1.4,
                concept="Algorithmic problem solving",
                dedupe_key=f"lc_overall:{lc_user}",
            )
        lc_skills = getattr(lc_profile, "skills", None)
        if isinstance(lc_skills, dict):
            for level_name, tag_list in lc_skills.items():
                if not isinstance(tag_list, list):
                    continue
                for tag_item in tag_list:
                    if not isinstance(tag_item, dict):
                        continue
                    t_name = tag_item.get("tagName") or tag_item.get("name") or ""
                    t_solved = int(tag_item.get("problemsSolved") or 0)
                    if t_name and t_solved > 0:
                        _add_evidence(
                            skill_map, t_name,
                            source_type="LeetCode",
                            title=f"LeetCode {canonicalize_skill_name(t_name)} ({t_solved} solved)",
                            excerpt=f"Solved {t_solved} {level_name}-tier LeetCode problems tagged '{t_name}' (@{lc_user}).",
                            date=lc_date,
                            link=lc_url,
                            weight=min(1.5, 0.8 + t_solved * 0.03),
                            concept=f"DSA ({level_name})",
                            dedupe_key=f"lc_tag:{_norm_key(t_name)}",
                        )
        lc_langs = getattr(lc_profile, "languages", None)
        if isinstance(lc_langs, list):
            for lang_item in lc_langs:
                if not isinstance(lang_item, dict):
                    continue
                l_name = lang_item.get("languageName") or lang_item.get("name") or ""
                l_solved = int(lang_item.get("problemsSolved") or 0)
                if l_name and l_solved > 0:
                    _add_evidence(
                        skill_map, l_name,
                        source_type="LeetCode",
                        title=f"LeetCode {canonicalize_skill_name(l_name)} ({l_solved} problems)",
                        excerpt=f"Submitted accepted LeetCode solutions in {l_name} across {l_solved} problem(s).",
                        date=lc_date,
                        link=lc_url,
                        weight=min(1.4, 0.75 + l_solved * 0.02),
                        dedupe_key=f"lc_lang:{_norm_key(l_name)}",
                    )

    # 5. HackerRank Profile (skills, badges, certificates, domain_statistics)
    if has_hr_data and hr_profile:
        hr_user = getattr(hr_profile, "username", "")
        hr_url = getattr(hr_profile, "profile_url", None) or "/dsa-practice"
        hr_date = _safe_iso(getattr(hr_profile, "updated_at", None))
        for sk in (getattr(hr_profile, "skills", None) or []):
            if not isinstance(sk, dict):
                continue
            s_name = sk.get("name") or ""
            s_solved = int(sk.get("solved") or 0)
            s_stars = int(sk.get("stars") or 0)
            s_pts = float(sk.get("points") or 0)
            if s_name and (s_solved > 0 or s_stars > 0 or s_pts > 0):
                _add_evidence(
                    skill_map, s_name,
                    source_type="HackerRank",
                    title=f"HackerRank {canonicalize_skill_name(s_name)} ({s_stars}★, {s_solved} solved)",
                    excerpt=f"Solved {s_solved} challenges ({int(s_pts)} pts, {s_stars} stars) on HackerRank (@{hr_user}).",
                    date=hr_date,
                    link=hr_url,
                    weight=1.15,
                    dedupe_key=f"hr_skill:{_norm_key(s_name)}",
                )
        for badge in (getattr(hr_profile, "badges", None) or []):
            if not isinstance(badge, dict):
                continue
            b_name = badge.get("badge_name") or badge.get("category_name") or ""
            b_stars = int(badge.get("total_stars") or 0)
            b_pts = float(badge.get("total_points") or 0)
            if b_name and (b_stars > 0 or b_pts > 0):
                _add_evidence(
                    skill_map, b_name,
                    source_type="HackerRank",
                    title=f"HackerRank Badge: {b_name} ({b_stars}★)",
                    excerpt=f"Earned {b_stars}-star '{b_name}' badge ({int(b_pts)} pts) on HackerRank.",
                    date=hr_date,
                    link=hr_url,
                    weight=1.1,
                    dedupe_key=f"hr_badge:{_norm_key(b_name)}",
                )
        for hcert in (getattr(hr_profile, "certificates", None) or []):
            if not isinstance(hcert, dict):
                continue
            hc_name = hcert.get("certificate_name") or ""
            hc_status = hcert.get("status") or ""
            if not hc_name or (hc_status and hc_status != "test_passed"):
                continue
            hc_level = hcert.get("level") or "Verified"
            hc_date = hcert.get("alloted_at") or hr_date
            hc_link = hcert.get("certificate_image") or hr_url
            # Map certificate_name cleanly (e.g. "Frontend Developer (React)" -> React)
            mapped_skills = []
            hc_lower = hc_name.lower()
            for cat_kws in _CATEGORY_KEYWORDS.values():
                for kw in cat_kws:
                    if len(kw) >= 2 and re.search(rf"(?<![a-z0-9]){re.escape(kw)}(?![a-z0-9])", hc_lower):
                        mapped_skills.append(kw)
            if not mapped_skills:
                mapped_skills = [hc_name]
            for ms in mapped_skills:
                _add_evidence(
                    skill_map, ms,
                    source_type="HackerRank Certificate",
                    title=f"HackerRank Cert: {hc_name} ({hc_level})",
                    excerpt=f"Passed HackerRank {hc_name} ({hc_level}) skill certification.",
                    date=hc_date,
                    link=hc_link,
                    weight=1.35,
                    dedupe_key=f"hr_cert:{_norm_key(hc_name)}:{_norm_key(ms)}",
                )
        dom_stats = getattr(hr_profile, "domain_statistics", None)
        if isinstance(dom_stats, dict):
            for d_name, d_val in dom_stats.items():
                if not isinstance(d_val, dict):
                    continue
                if int(d_val.get("solved") or 0) > 0 or float(d_val.get("points") or 0) > 0:
                    _add_evidence(
                        skill_map, d_name,
                        source_type="HackerRank",
                        title=f"HackerRank Domain: {d_name}",
                        excerpt=f"Solved {d_val.get('solved', 0)} problems ({int(d_val.get('points') or 0)} pts) in {d_name}.",
                        date=hr_date,
                        link=hr_url,
                        weight=1.0,
                        dedupe_key=f"hr_dom:{_norm_key(d_name)}",
                    )

    # 6 & 7. Completed Interview Evaluations ONLY
    for sess in interviews:
        report = sess.final_report if isinstance(getattr(sess, "final_report", None), dict) else {}
        score = report.get("overall_score") or report.get("average_score") or report.get("score")
        sess_status = str(getattr(sess, "status", "") or "").lower()
        if score is None and sess_status != "completed":
            continue
        if score is None:
            continue
        pct = min(100.0, float(score) * 10.0 if float(score) <= 10 else float(score))
        mode = (getattr(sess, "interview_mode", "") or getattr(sess, "focus_topic", "") or "Technical").strip()
        iv_date = _safe_iso(getattr(sess, "completed_at", None) or getattr(sess, "created_at", None))
        skill_label = "Communication" if "behav" in mode.lower() or "hr" in mode.lower() else mode
        _add_evidence(
            skill_map, skill_label,
            source_type="Interview Evaluation",
            title=f"{mode} Interview ({getattr(sess, 'target_role', None) or 'SDE'})",
            excerpt=f"Completed {mode} assessment with score {round(pct)}%.",
            date=iv_date,
            link="/question-bank",
            weight=1.5,
            concept="Completed interview assessment",
            direct_score=pct,
            dedupe_key=f"interview:{sess.session_id}:{_norm_key(skill_label)}",
        )
        # Extract per-skill/topic evaluations from final_report if present
        for topic_key in ("skills_evaluated", "topic_scores", "strengths"):
            raw_topics = report.get(topic_key)
            if isinstance(raw_topics, dict):
                for t_name, t_score in raw_topics.items():
                    if isinstance(t_score, (int, float)):
                        t_pct = min(100.0, float(t_score) * 10.0 if float(t_score) <= 10 else float(t_score))
                        _add_evidence(
                            skill_map, t_name,
                            source_type="Interview Evaluation",
                            title=f"{mode} Assessment: {t_name}",
                            excerpt=f"Assessed '{t_name}' during completed interview ({round(t_pct)}%).",
                            date=iv_date,
                            link="/question-bank",
                            weight=1.5,
                            direct_score=t_pct,
                            dedupe_key=f"interview:{sess.session_id}:{_norm_key(t_name)}",
                        )

    # 8. Teaching Studio (completed or assessed only)
    for tp in teaching_rows:
        topic = getattr(tp, "lesson_id", None) or getattr(tp, "section_id", None)
        t_score = getattr(tp, "assessment_score", None)
        t_status = str(getattr(tp, "status", "") or "").lower()
        if topic and (t_score is not None or t_status in ("completed", "mastered")):
            _add_evidence(
                skill_map, str(topic).replace("_", " ").replace("-", " ").title(),
                source_type="Teaching Studio",
                title=f"Lesson: {topic}",
                excerpt=f"Teaching Studio assessment on {topic} ({getattr(tp, 'status', 'completed')}).",
                link="/ai/teaching",
                weight=1.1,
                concept="Guided concept mastery",
                direct_score=t_score,
                dedupe_key=f"teaching:{tp.id}",
            )

    # 9. Certifications (explicit extracted_skills + title keyword competencies)
    for cert in certs:
        c_name = getattr(cert, "certification_name", None) or "Certification"
        c_issuer = getattr(cert, "issuing_organization", None) or "Issuer not specified"
        c_date = _safe_iso(getattr(cert, "issue_date", None) or getattr(cert, "created_at", None))
        c_link = getattr(cert, "credential_url", None) or "/profile"
        c_skills = list(getattr(cert, "extracted_skills", None) or [])
        if not c_skills:
            c_lower = c_name.lower()
            for cat_kws in _CATEGORY_KEYWORDS.values():
                for kw in cat_kws:
                    if len(kw) >= 2 and re.search(rf"(?<![a-z0-9]){re.escape(kw)}(?![a-z0-9])", c_lower):
                        c_skills.append(kw)
        for sk in c_skills:
            _add_evidence(
                skill_map, str(sk),
                source_type="Certification",
                title=f"{c_name} ({c_issuer})",
                excerpt=f"Certificate '{c_name}' issued by {c_issuer} covering {canonicalize_skill_name(str(sk))}.",
                date=c_date,
                link=c_link,
                weight=1.1,
                concept="Credential verification",
                dedupe_key=f"cert:{cert.id}:{_norm_key(str(sk))}",
            )

    education_entries: List[str] = []
    if profile and getattr(profile, "education", None):
        edu = profile.education
        if isinstance(edu, list):
            for item in edu[:3]:
                if isinstance(item, dict):
                    deg = item.get("degree") or item.get("title") or ""
                    inst = item.get("institution") or item.get("school") or ""
                    label = " · ".join(x for x in (deg, inst) if x)
                    if label:
                        education_entries.append(label)
                elif isinstance(item, str) and item.strip():
                    education_entries.append(item.strip())
        elif isinstance(edu, str) and edu.strip():
            education_entries.append(edu.strip())
    for pr in parsed_resumes:
        for item in (pr.education if isinstance(getattr(pr, "education", None), list) else [])[:2]:
            if isinstance(item, dict):
                deg = item.get("degree") or item.get("title") or ""
                inst = item.get("institution") or item.get("school") or ""
                label = " · ".join(x for x in (deg, inst) if x)
                if label and label not in education_entries:
                    education_entries.append(label)

    experience_count = 0
    if profile and isinstance(getattr(profile, "experience", None), list):
        experience_count += len(profile.experience)
    for pr in parsed_resumes:
        if isinstance(getattr(pr, "experience", None), list):
            experience_count += len(pr.experience)

    project_count = 0
    if profile and isinstance(getattr(profile, "projects", None), list):
        project_count += len(profile.projects)
    for pr in parsed_resumes:
        if isinstance(getattr(pr, "projects", None), list):
            project_count += len(pr.projects)

    gh_langs: List[str] = []
    for repo in gh_repos:
        lang = getattr(repo, "language", None)
        if lang and lang not in gh_langs:
            gh_langs.append(lang)

    profile_signals = {
        "education": education_entries[:3],
        "experience_count": experience_count,
        "project_count": project_count,
        "github_repo_count": len(gh_repos),
        "github_languages": gh_langs[:6],
        "leetcode_solved": int(getattr(lc_profile, "total_solved", 0) or 0) if has_lc_data and lc_profile else 0,
        "hackerrank_solved": int(getattr(hr_profile, "total_solved", 0) or 0) if has_hr_data and hr_profile else 0,
        "cert_count": len(certs),
        "interview_count": len(interviews),
        "teaching_count": len(teaching_rows),
    }

    return {
        "fingerprint": fingerprint,
        "available_sources": available_sources,
        "unavailable_sources": unavailable_sources,
        "skill_map": skill_map,
        "profile_signals": profile_signals,
    }


def discover_career_roles(collected: Dict[str, Any]) -> Dict[str, Any]:
    """
    Analyze the complete candidate profile against the extensible career-role catalogue.
    Uses transparent, explainable scoring and strictly separates compatibility from verified proficiency.
    """
    skill_map: Dict[str, Dict[str, Any]] = collected.get("skill_map", {})
    signals: Dict[str, Any] = collected.get("profile_signals", {})
    catalogue = get_role_catalogue()
    role_matches: List[Dict[str, Any]] = []

    for role in catalogue:
        req_skills = role.get("required_skills", [])
        opt_skills = role.get("optional_skills", [])

        demonstrated_skills: List[str] = []
        inferred_skills: List[str] = []
        missing_skills: List[str] = []
        verified_count = 0
        earned_weight = 0.0
        total_weight = 0.0
        role_sources_used: Dict[str, int] = {}

        def _eval_skill(skill_name: str, weight: float, is_required: bool):
            nonlocal verified_count, earned_weight, total_weight
            total_weight += weight
            canon = canonicalize_skill_name(skill_name)
            entry = skill_map.get(_norm_key(canon))
            if not entry or len(entry.get("evidence", [])) == 0:
                missing_skills.append(canon)
                return

            ind_sources = entry.get("independent_sources", set())
            ind_count = len(ind_sources)
            direct_scores = entry.get("direct_scores", [])
            has_assessment = bool(direct_scores)
            avg_score = (sum(direct_scores) / len(direct_scores)) if direct_scores else None
            has_cert = "Certificates" in ind_sources or any(
                "cert" in str(ev.get("source_type", "")).lower() for ev in entry.get("evidence", [])
            )

            for src in ind_sources:
                role_sources_used[src] = role_sources_used.get(src, 0) + 1

            is_verified = (
                (has_assessment and avg_score is not None and avg_score >= 75)
                or ((ind_count >= 2 or has_cert) and ind_count >= 3)
            )
            if is_verified:
                demonstrated_skills.append(canon)
                earned_weight += weight
                verified_count += 1
            else:
                inferred_skills.append(canon)
                earned_weight += weight * (0.85 if ind_count >= 2 or has_cert else 0.70)

        for s in req_skills:
            _eval_skill(s, 1.0, True)
        for s in opt_skills:
            _eval_skill(s, 0.45, False)

        skill_coverage = (earned_weight / total_weight) if total_weight > 0 else 0.0
        req_count = max(len(req_skills), 1)
        evidence_depth_ratio = min(1.0, verified_count / req_count)

        # Transparent activity & profile alignment (up to 15% of compatibility score)
        activity_hits = 0
        if signals.get("github_repo_count", 0) > 0:
            activity_hits += 1
        if signals.get("project_count", 0) > 0 or signals.get("experience_count", 0) > 0:
            activity_hits += 1
        if signals.get("leetcode_solved", 0) > 0 or signals.get("hackerrank_solved", 0) > 0:
            activity_hits += 1
        if signals.get("cert_count", 0) > 0 or signals.get("interview_count", 0) > 0:
            activity_hits += 1
        activity_factor = min(1.0, (evidence_depth_ratio * 0.65) + (activity_hits / 4.0) * 0.35)

        raw_pct = (skill_coverage * 0.85 + activity_factor * 0.15) * 100.0
        compatibility_pct = int(round(max(0.0, min(98.0, raw_pct))))

        if compatibility_pct >= 72:
            suitability_level = "Strong Match"
            match_category = "Strong Match"
        elif compatibility_pct >= 48:
            suitability_level = "Potential Match"
            match_category = "Potential Match"
        else:
            suitability_level = "Explore Further"
            match_category = "Explore Further"

        exp_level = (
            "Specialized"
            if role["role_key"] in ("generative_ai_engineer", "mlops_engineer", "ai_nlp_engineer", "machine_learning_engineer")
            else "Intermediate"
            if role["role_key"] in ("cloud_engineer", "devops_engineer", "data_scientist", "backend_developer")
            else "Entry to Mid"
        )

        # Traceable evidence supporting the recommendation
        supporting_evidence: List[str] = []
        if demonstrated_skills:
            supporting_evidence.append(
                f"Demonstrated {len(demonstrated_skills)}/{len(req_skills) + len(opt_skills)} role skills across {', '.join(sorted(role_sources_used.keys())[:4])}"
            )
        if signals.get("github_repo_count", 0) > 0:
            langs = ", ".join(signals.get("github_languages", [])[:3])
            supporting_evidence.append(
                f"{signals['github_repo_count']} GitHub repositories" + (f" ({langs})" if langs else "")
            )
        if signals.get("project_count", 0) > 0:
            supporting_evidence.append(f"{signals['project_count']} resume/profile projects")
        if signals.get("leetcode_solved", 0) > 0:
            supporting_evidence.append(f"{signals['leetcode_solved']} LeetCode problems solved")
        if signals.get("hackerrank_solved", 0) > 0:
            supporting_evidence.append(f"{signals['hackerrank_solved']} HackerRank challenges solved")
        if signals.get("cert_count", 0) > 0:
            supporting_evidence.append(f"{signals['cert_count']} verified certifications")
        if signals.get("interview_count", 0) > 0:
            supporting_evidence.append(f"{signals['interview_count']} completed interview assessments")
        if signals.get("education"):
            supporting_evidence.append(f"Education: {signals['education'][0]}")

        required_domains = []
        for rs in req_skills:
            cat = classify_skill_category(canonicalize_skill_name(rs))
            if cat not in required_domains:
                required_domains.append(cat)

        total_role_skills = len(req_skills) + len(opt_skills)
        explanation = (
            f"{len(demonstrated_skills)} verified · {len(inferred_skills)} partial · {len(missing_skills)} missing "
            f"(of {total_role_skills} role skills)"
        )

        role_matches.append({
            "role_key": role["role_key"],
            "title": role["title"],
            "category": role["category"],
            "description": role["description"],
            "compatibility_pct": compatibility_pct,
            "suitability_level": suitability_level,
            "match_category": match_category,
            "experience_level": exp_level,
            "total_role_skills": total_role_skills,
            "demonstrated_skills": demonstrated_skills,
            "partial_skills": inferred_skills,
            "inferred_skills": inferred_skills,
            "missing_skills": missing_skills,
            "supporting_evidence": supporting_evidence[:4],
            "compatibility_explanation": explanation,
            "required_domains": required_domains,
            "required_skills": req_skills,
            "optional_skills": opt_skills,
        })

    role_matches.sort(key=lambda r: (-r["compatibility_pct"], -len(r["demonstrated_skills"]), len(r["missing_skills"]), r["title"]))
    return {
        "recommended_roles": role_matches[:6],
        "role_catalogue": role_matches,
        "profile_sources_analyzed": collected.get("available_sources", []),
        "profile_signals": signals,
        "scoring_note": (
            "Compatibility reflects how well your overall profile evidence aligns with each role's domain requirements. "
            "Inferred/extracted skills are weighted lower than multi-source or assessed skills and are never treated as verified proficiency."
        ),
    }


def get_career_role_discovery(db: Session, user_id: int) -> Dict[str, Any]:
    """Standalone entry point for profile-based Career Role Discovery."""
    collected = _collect_all_evidence(db, user_id)
    return discover_career_roles(collected)


def _build_skill_records(
    skill_map: Dict[str, Dict[str, Any]],
    target_role: Optional[str],
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    role_reqs = get_role_requirements(target_role) if target_role else None
    req_only_skills = list(role_reqs.get("required_skills", [])) if role_reqs else []
    opt_only_skills = (
        list(role_reqs.get("optional_skills", []) or role_reqs.get("preferred_skills", []))
        if role_reqs
        else []
    )
    req_only_norm = {_norm_key(canonicalize_skill_name(s)): canonicalize_skill_name(s) for s in req_only_skills}
    opt_only_norm = {_norm_key(canonicalize_skill_name(s)): canonicalize_skill_name(s) for s in opt_only_skills}
    req_norm_map = {**opt_only_norm, **req_only_norm}
    records: List[Dict[str, Any]] = []

    # 1. Process all candidate-evidenced skills
    for key, entry in skill_map.items():
        ind_count = len(entry["independent_sources"])
        ev_count = len(entry["evidence"])
        direct_scores = entry["direct_scores"]

        if ev_count == 0:
            proficiency = None
            proficiency_label = "Not assessed"
            confidence = "Insufficient evidence"
            evidence_status = "No evidence"
            status = "insufficient_evidence"
            conf_reason = "No supporting evidence found in connected sources."
        else:
            ind_sources = sorted(entry["independent_sources"])
            has_assessment = bool(direct_scores)
            has_cert = "Certificates" in entry["independent_sources"] or any(
                "cert" in str(ev.get("source_type", "")).lower() for ev in entry["evidence"]
            )
            has_activity = any(g in entry["independent_sources"] for g in ("GitHub", "LeetCode", "HackerRank"))
            has_resume = "Resume" in entry["independent_sources"]

            # Separate Proficiency (assessed only) from Evidence Status
            if direct_scores:
                proficiency = int(round(max(20.0, min(98.0, sum(direct_scores) / len(direct_scores)))))
                proficiency_label = (
                    "Expert" if proficiency >= 85
                    else "Advanced" if proficiency >= 75
                    else "Intermediate" if proficiency >= 55
                    else "Beginner"
                )
            else:
                proficiency = None
                proficiency_label = "Not assessed"

            if has_assessment:
                evidence_status = "Assessed"
            elif ind_count >= 2 or has_cert:
                evidence_status = "Verified"
            elif has_activity:
                evidence_status = "Activity-backed"
            elif has_resume:
                evidence_status = "Extracted"
            else:
                evidence_status = "Inferred"

            if ind_count >= 3 or (ind_count >= 2 and has_assessment):
                confidence = "High"
            elif ind_count >= 2 or has_assessment or has_cert:
                confidence = "Medium"
            else:
                confidence = "Low"

            if has_assessment and proficiency is not None and proficiency >= 75:
                status = "strong"
            elif has_assessment or ind_count >= 2 or has_activity:
                status = "developing"
            else:
                status = "needs_assessment"

            conf_reason = (
                f"{confidence} confidence based on {ev_count} record(s) across {ind_count} independent source group(s): "
                f"{', '.join(ind_sources)}. "
                + (
                    f"Proficiency assessed at {proficiency}% ({proficiency_label})."
                    if proficiency is not None
                    else "Proficiency is Not assessed (no completed interview/assessment score yet)."
                )
            )

        demonstrated = sorted(entry["demonstrated_concepts"]) or ["Core usage evidenced"]
        unverified = []
        if "Interview Evaluation" not in entry["independent_sources"]:
            unverified.append("Live technical interview verification")
        if "GitHub" not in entry["independent_sources"] and entry["category"] in (
            "Programming Languages", "Frontend Development", "Backend Development", "Databases"
        ):
            unverified.append("Production repository depth")

        rec_action = (
            f"Verify {entry['name']} in a mock interview or Teaching Studio drill."
            if status in ("developing", "needs_assessment")
            else f"Maintain {entry['name']} mastery and showcase advanced architecture trade-offs."
        )

        target_prof = 85 if key in req_only_norm else (75 if key in opt_only_norm else 75)
        gap_val = max(0, target_prof - proficiency) if isinstance(proficiency, int) else None
        req_tier = "Required" if key in req_only_norm else ("Preferred" if key in opt_only_norm else "Profile")

        records.append({
            "name": entry["name"],
            "category": entry["category"],
            "proficiency": proficiency,
            "proficiency_label": proficiency_label,
            "evidence_status": evidence_status,
            "target_proficiency": target_prof,
            "gap_value": gap_val,
            "requirement_tier": req_tier,
            "confidence": confidence,
            "evidence_count": ev_count,
            "independent_source_count": ind_count,
            "sources": entry["evidence"],
            "demonstrated_concepts": demonstrated,
            "unverified_concepts": unverified,
            "missing_competencies": unverified if status != "strong" else [],
            "confidence_explanation": conf_reason,
            "recommended_action": rec_action,
            "status": status,
            "is_role_required": key in req_only_norm,
            "is_role_preferred": key in opt_only_norm,
        })

    # 2. Add target-role required/preferred skills not evidenced in candidate profile as verified_gap
    for r_key, r_name in req_norm_map.items():
        if r_key not in skill_map:
            is_req = r_key in req_only_norm
            target_prof = 85 if is_req else 75
            records.append({
                "name": r_name,
                "category": classify_skill_category(r_name),
                "proficiency": 0,
                "proficiency_label": "Not assessed",
                "evidence_status": "No evidence",
                "target_proficiency": target_prof,
                "gap_value": target_prof,
                "requirement_tier": "Required" if is_req else "Preferred",
                "confidence": "High",
                "evidence_count": 0,
                "independent_source_count": 0,
                "sources": [],
                "demonstrated_concepts": [],
                "unverified_concepts": [f"Required for {role_reqs['title']}"],
                "missing_competencies": [f"Core {r_name} fundamentals & project application"],
                "confidence_explanation": f"Required by {role_reqs['title']} specification, but no evidence found across your connected sources.",
                "recommended_action": f"Learn {r_name} via Learning Roadmap and build a small project to establish evidence.",
                "status": "verified_gap",
                "is_role_required": is_req,
                "is_role_preferred": not is_req,
            })

    # Sort: strong/developing first, then verified_gap
    order = {"strong": 0, "developing": 1, "needs_assessment": 2, "verified_gap": 3, "insufficient_evidence": 4}
    records.sort(key=lambda r: (order.get(r["status"], 9), -(r["proficiency"] or 0), r["name"]))

    # Category summary for Radar Chart across active domains
    category_summary = []
    for cat in SKILL_CATEGORIES:
        cat_items = [r for r in records if r["category"] == cat]
        assessed = [r["proficiency"] for r in cat_items if isinstance(r["proficiency"], int) and r["proficiency"] > 0]
        role_cat_items = [r for r in cat_items if r.get("is_role_required") or r.get("is_role_preferred")]
        if assessed:
            avg_prof = int(round(sum(assessed) / len(assessed)))
            is_assessed_domain = True
        else:
            ev_items = [r for r in cat_items if r.get("evidence_count", 0) > 0]
            if ev_items:
                avg_ind = sum(r.get("independent_source_count", 0) for r in ev_items) / len(ev_items)
                avg_prof = int(min(82, round(28 + avg_ind * 18)))
            else:
                avg_prof = 0
            is_assessed_domain = False
        target_prof = 85 if role_cat_items else 70
        category_summary.append({
            "category": cat,
            "short_label": cat.replace(" and ", " & ").replace(" Development", "").replace("Data Structures & Algorithms", "DSA"),
            "skill_count": len(cat_items),
            "evidenced_count": sum(1 for r in cat_items if r.get("evidence_count", 0) > 0),
            "avg_proficiency": avg_prof,
            "target_proficiency": target_prof,
            "is_assessed_domain": is_assessed_domain,
            "is_role_domain": bool(role_cat_items),
        })

    overview = {
        "total_skills": len(records),
        "strong_count": sum(1 for r in records if r["status"] == "strong"),
        "developing_count": sum(1 for r in records if r["status"] == "developing"),
        "verified_gaps_count": sum(1 for r in records if r["status"] == "verified_gap"),
        "needs_assessment_count": sum(1 for r in records if r["status"] == "needs_assessment"),
        "insufficient_evidence_count": sum(1 for r in records if r["status"] == "insufficient_evidence"),
    }

    return records, {"overview": overview, "category_summary": category_summary, "target_role": role_reqs["title"] if role_reqs else target_role}


def get_skill_intelligence(
    db: Session,
    user_id: int,
    target_role: Optional[str] = "Full Stack Developer",
    refresh: bool = False,
) -> Dict[str, Any]:
    """
    Cache-first, single-flight Evidence-Based Skill Intelligence entry point.
    Never calls Groq on ordinary renders when evidence_fingerprint matches.
    """
    t0 = time.monotonic()
    role_key = _norm_key(target_role or "general") or "general"
    lock_key = (user_id, role_key)

    # Debounce rapid refresh clicks
    if refresh:
        now = time.monotonic()
        last = _LAST_REFRESH_TS.get(lock_key, 0.0)
        if now - last < _REFRESH_DEBOUNCE_SECONDS:
            refresh = False
        else:
            _LAST_REFRESH_TS[lock_key] = now

    collected = _collect_all_evidence(db, user_id)
    fingerprint = collected["fingerprint"]

    # 1. Check DB cache first
    cached_row = (
        db.query(SkillIntelligenceCache)
        .filter(
            SkillIntelligenceCache.user_id == user_id,
            SkillIntelligenceCache.target_role_key == role_key,
        )
        .first()
    )
    if (
        cached_row
        and not refresh
        and cached_row.evidence_fingerprint == fingerprint
        and isinstance(cached_row.payload, dict)
        and "career_discovery" in cached_row.payload
        and any("total_role_skills" in r for r in (cached_row.payload.get("career_discovery", {}).get("recommended_roles") or []))
    ):
        payload = dict(cached_row.payload or {})
        payload["cache_hit"] = True
        payload["analysis_version"] = cached_row.analysis_version
        payload["llm_status"] = cached_row.llm_status
        payload["computed_ms"] = int((time.monotonic() - t0) * 1000)
        return payload

    # 2. Single-flight coordination for concurrent requests
    is_leader = False
    with _IN_FLIGHT_LOCK:
        evt = _IN_FLIGHT_JOBS.get(lock_key)
        if evt is None:
            evt = threading.Event()
            _IN_FLIGHT_JOBS[lock_key] = evt
            is_leader = True

    if not is_leader:
        evt.wait(timeout=15.0)
        reloaded = (
            db.query(SkillIntelligenceCache)
            .filter(
                SkillIntelligenceCache.user_id == user_id,
                SkillIntelligenceCache.target_role_key == role_key,
            )
            .first()
        )
        if reloaded:
            payload = dict(reloaded.payload or {})
            payload["cache_hit"] = True
            payload["single_flight_shared"] = True
            payload["computed_ms"] = int((time.monotonic() - t0) * 1000)
            return payload

    try:
        records, meta = _build_skill_records(collected["skill_map"], target_role)
        llm_status = "deterministic"
        summary_text = (
            f"Analyzed {meta['overview']['total_skills']} skills across "
            f"{len(collected['available_sources'])} connected source(s)."
        )

        # Role-scoped readiness & gap breakdown (evaluates target role requirements)
        role_records = [r for r in records if r.get("is_role_required") or r.get("is_role_preferred")]
        eval_pool = role_records if role_records else records

        matched_skills = [
            {"name": r["name"], "category": r["category"], "source": ", ".join({s["source_type"] for s in r["sources"]}) or "Profile"}
            for r in eval_pool
            if r["status"] == "strong" or (r.get("evidence_status") == "Verified" and r.get("independent_source_count", 0) >= 3)
        ]
        matched_names = {m["name"] for m in matched_skills}
        partial_skills = [
            {"name": r["name"], "category": r["category"], "gap": r["confidence_explanation"]}
            for r in eval_pool
            if r["name"] not in matched_names and r["status"] in ("developing", "needs_assessment")
        ]
        missing_skills = [
            {"name": r["name"], "category": r["category"], "priority": "HIGH Priority" if r.get("is_role_required") else "MEDIUM Priority"}
            for r in eval_pool
            if r["status"] in ("verified_gap", "insufficient_evidence")
        ]
        unassessed_role_count = sum(1 for r in eval_pool if r.get("proficiency") is None and r.get("evidence_count", 0) > 0)

        total_eval = len(eval_pool)
        readiness_score = round((len(matched_skills) + 0.55 * len(partial_skills)) / max(total_eval, 1), 2) if total_eval > 0 else 0.0
        readiness_pct = int(round(readiness_score * 100))

        prev_pct = None
        if cached_row and isinstance(cached_row.payload, dict):
            prev_rr = cached_row.payload.get("role_readiness") or {}
            if isinstance(prev_rr.get("readiness_pct"), (int, float)) and cached_row.evidence_fingerprint != fingerprint:
                prev_pct = int(prev_rr["readiness_pct"])

        role_readiness = {
            "readiness_pct": readiness_pct,
            "previous_readiness_pct": prev_pct,
            "delta_pct": (readiness_pct - prev_pct) if prev_pct is not None else None,
            "matched_count": len(matched_skills),
            "partial_count": len(partial_skills),
            "missing_count": len(missing_skills),
            "unassessed_count": unassessed_role_count,
            "total_required": total_eval,
            "formula_explanation": (
                f"Calculated across {total_eval} {meta['target_role']} required & preferred competencies: "
                f"{len(matched_skills)} common/verified (100% weight) + {len(partial_skills)} partial/evidenced (55% weight), "
                f"while {len(missing_skills)} lack supporting evidence."
            ),
        }

        # Role-aware technology recommendations (no fake weekly claims)
        cand_norm_set = {_norm_key(r["name"]) for r in records if r.get("evidence_count", 0) > 0}
        role_tech_candidates = [
            ("Generative AI", "Generative AI", "High-demand AI capability complementing modern engineering roles."),
            ("Docker", "Cloud and DevOps", "Containerization standard for reproducible backend & ML deployments."),
            ("Kubernetes", "Cloud and DevOps", "Container orchestration used in scalable production architectures."),
            ("AWS", "Cloud and DevOps", "Core cloud infrastructure for hosting APIs, databases, and ML workloads."),
            ("LangChain", "Generative AI", "Orchestration framework for LLM agents, RAG, and tool calling."),
            ("Vector Databases", "Databases", "Semantic retrieval backbone for RAG and AI search systems."),
            ("MLOps", "AI and Machine Learning", "Model lifecycle, monitoring, and automated ML deployment."),
            ("System Design", "Software Engineering", "Essential for senior-level architecture and scalability interviews."),
            ("REST APIs", "Backend Development", "Core API design pattern required across full-stack and backend roles."),
            ("CI/CD", "Cloud and DevOps", "Automated testing and deployment pipelines for production teams."),
        ]
        trending_technologies = []
        seen_t = set()
        for ms in missing_skills[:4]:
            nk = _norm_key(ms["name"])
            if nk in seen_t:
                continue
            seen_t.add(nk)
            trending_technologies.append({
                "name": ms["name"],
                "category": ms["category"],
                "why_recommended": f"Required for {meta['target_role']} and currently missing from your verified profile.",
                "already_in_profile": False,
                "priority": ms.get("priority", "HIGH Priority"),
            })
        for tname, tcat, treason in role_tech_candidates:
            nk = _norm_key(tname)
            if nk in seen_t:
                continue
            seen_t.add(nk)
            trending_technologies.append({
                "name": tname,
                "category": tcat,
                "why_recommended": treason,
                "already_in_profile": nk in cand_norm_set,
                "priority": "Recommended",
            })

        # Deterministic insights grounded in real counts
        active_cats = [c for c in meta["category_summary"] if c["evidenced_count"] > 0]
        strongest_cats = sorted(active_cats, key=lambda c: (-c["avg_proficiency"], -c["evidenced_count"]))[:2]
        strongest_str = ", ".join(c["short_label"] for c in strongest_cats) if strongest_cats else "your core stack"
        top_gaps_str = ", ".join(m["name"] for m in missing_skills[:3]) if missing_skills else "interview-assessed proficiency on partial skills"
        insights = {
            "headline": f"You are {readiness_pct}% aligned with {meta['target_role']} requirements.",
            "strongest_domains": [c["category"] for c in strongest_cats],
            "biggest_gaps": [m["name"] for m in missing_skills[:4]],
            "priority_next_steps": [
                f"Focus on {top_gaps_str} to close your highest-impact {meta['target_role']} gaps.",
                f"Your strongest domains are {strongest_str}. Complete mock interviews on partial skills to convert evidence into assessed proficiency.",
            ],
        }

        career_discovery = discover_career_roles(collected)

        payload = {
            "candidate_id": user_id,
            "target_role": meta["target_role"],
            "available_roles": list_available_roles(),
            "career_discovery": career_discovery,
            "overview": meta["overview"],
            "category_summary": meta["category_summary"],
            "skills": records,
            "available_sources": collected["available_sources"],
            "unavailable_sources": collected["unavailable_sources"],
            "summary": summary_text,
            "readiness_score": readiness_score,
            "role_readiness": role_readiness,
            "trending_technologies": trending_technologies[:10],
            "insights": insights,
            "matched_skills": matched_skills,
            "partial_skills": partial_skills,
            "missing_skills": missing_skills,
            "evidence_fingerprint": fingerprint,
            "cache_hit": False,
            "llm_calls": 0,
            "llm_status": llm_status,
            "updated_at": datetime.utcnow().isoformat(),
            "computed_ms": int((time.monotonic() - t0) * 1000),
        }

        if cached_row:
            cached_row.evidence_fingerprint = fingerprint
            cached_row.analysis_version = (cached_row.analysis_version or 1) + 1
            cached_row.llm_status = llm_status
            cached_row.payload = payload
            payload["analysis_version"] = cached_row.analysis_version
        else:
            new_row = SkillIntelligenceCache(
                user_id=user_id,
                target_role_key=role_key,
                evidence_fingerprint=fingerprint,
                analysis_version=1,
                llm_status=llm_status,
                payload=payload,
            )
            db.add(new_row)
            payload["analysis_version"] = 1

        db.commit()
        return payload
    finally:
        if is_leader:
            with _IN_FLIGHT_LOCK:
                done_evt = _IN_FLIGHT_JOBS.pop(lock_key, None)
                if done_evt:
                    done_evt.set()
