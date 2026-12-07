import json
import logging
import secrets
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.ai.providers.factory import get_model_provider
from app.models.adaptive_dsa import AdaptiveDsaAttempt, StudentTopicMastery
from app.models.career_intelligence import CareerIntelligenceReport
from app.models.career_roadmap import CareerRoadmap, RoadmapMilestone, RoadmapVersion
from app.models.interview_session import InterviewSession
from app.models.leetcode_profile import LeetCodeProfile
from app.models.user import User
from app.services.unified_profile_service import build_unified_candidate_profile

logger = logging.getLogger("careerverse.career_intelligence")

METHODOLOGY_VERSION = "v2.0"

# Role-specific project catalogue: for each target role, defines project themes,
# technologies, and deliverables that address genuine role-specific gaps.
ROLE_PROJECT_CATALOGUE: Dict[str, List[Dict[str, Any]]] = {
    "AI/ML Engineer": [
        {
            "title": "Semantic Search Engine with RAG",
            "target_skills": ["embeddings", "vector retrieval", "hybrid search"],
            "why": "Demonstrates end-to-end RAG pipeline: document chunking → embedding → vector store → LLM ground answers",
            "deliverables": [
                "Document ingestion pipeline with hierarchical chunking",
                "Embedding generation (OpenAI/HuggingFace) indexed in ChromaDB/pgvector",
                "FastAPI endpoint exposing grounded question answering",
                "Benchmark retrieval accuracy & latency against test queries",
            ],
            "estimated_effort": "3–4 weeks",
            "difficulty": "Hard",
        }
    ],
    "Full-Stack Developer": [
        {
            "title": "Real-time Collaborative Dashboard",
            "target_skills": ["react", "websocket", "redis", "jwt auth"],
            "why": "Full-stack app with live data sync, authentication, and distributed caching",
            "deliverables": [
                "React 19 + Next.js 15 App Router UI with Server Components",
                "WebSocket sync layer using Redis pub/sub for real-time updates",
                "JWT-based authentication with token refresh and RBAC",
                "TypeScript end-to-end type safety between frontend and backend",
            ],
            "estimated_effort": "4–5 weeks",
            "difficulty": "Hard",
        }
    ],
    "Backend Developer": [
        {
            "title": "High-Throughput async API Service",
            "target_skills": ["fastapi", "asyncio", "protocol buffers", "gRPC"],
            "why": "Concurrent request handling with gRPC for internal services and async HTTP for edge clients",
            "deliverables": [
                "Dual REST (FastAPI) and gRPC (proto) service contracts",
                "Async worker loops achieving 2,000+ req/sec benchmark",
                "Proto schema contracts with generated Python stubs",
                "Schema validation with zero runtime performance penalties",
            ],
            "estimated_effort": "3–4 weeks",
            "difficulty": "Hard",
        }
    ],
    "Data Engineer": [
        {
            "title": "Large-Scale Data Pipeline with Polars",
            "target_skills": ["polars", "spark", "etl", "data warehouse"],
            "why": "Processes 5M+ row datasets with lazy evaluation and minimal memory footprint",
            "deliverables": [
                "Polars lazy-evaluation pipeline for 5M+ row public dataset",
                "Aggregations and joins optimized beyond naive Pandas performance",
                "Output to PostgreSQL data warehouse or Snowflake",
                "Benchmark memory & execution time vs. legacy Pandas scripts",
            ],
            "estimated_effort": "3–4 weeks",
            "difficulty": "Medium",
        }
    ],
    "DevOps Engineer": [
        {
            "title": "GitOps Pipeline with Argo CD",
            "target_skills": ["kubernetes", "argocd", "helm", "gitops"],
            "why": "Automates deployment of containerized apps using Git as the source of truth",
            "deliverables": [
                "Helm charts for application manifests with Kustomize overlays",
                "Argo CD application sync with automated health checks",
                "CI/CD pipeline triggering Argo CD on git push",
                "Rollback strategy with automated canary analysis",
            ],
            "estimated_effort": "3 weeks",
            "difficulty": "Medium",
        }
    ],

    "Software Engineer": {
        "core": ["python", "java", "c++", "javascript", "typescript", "git", "sql", "data structures", "algorithms", "rest api"],
        "secondary": ["docker", "testing", "system design", "linux", "ci/cd", "object oriented programming"],
    },
    "Backend Developer": {
        "core": ["python", "java", "go", "node.js", "fastapi", "django", "spring boot", "postgresql", "sql", "rest api", "redis"],
        "secondary": ["docker", "kubernetes", "microservices", "system design", "graphql", "kafka", "aws"],
    },
    "Frontend Developer": {
        "core": ["javascript", "typescript", "react", "html", "css", "next.js", "tailwind", "state management"],
        "secondary": ["testing", "accessibility", "vite", "webpack", "graphql", "figma"],
    },
    "Full-Stack Developer": {
        "core": ["javascript", "typescript", "react", "python", "node.js", "sql", "postgresql", "rest api", "html", "css"],
        "secondary": ["docker", "next.js", "fastapi", "redis", "ci/cd", "aws"],
    },
    "Data Engineer": {
        "core": ["python", "sql", "postgresql", "spark", "airflow", "etl", "data warehouse", "pandas"],
        "secondary": ["kafka", "aws", "bigquery", "snowflake", "docker", "dbt"],
    },
    "AI/ML Engineer": {
        "core": ["python", "machine learning", "deep learning", "pytorch", "tensorflow", "scikit-learn", "nlp", "llm", "rag"],
        "secondary": ["fastapi", "docker", "vector database", "chromadb", "mlops", "pandas", "numpy"],
    },
    "DevOps Engineer": {
        "core": ["docker", "kubernetes", "linux", "ci/cd", "terraform", "aws", "git", "bash"],
        "secondary": ["prometheus", "grafana", "ansible", "python", "networking", "nginx"],
    },
}

SKILL_DOMAIN_DEFINITIONS: List[Dict[str, Any]] = [
    {
        "domain": "Technical Skills",
        "keywords": ["python", "java", "javascript", "typescript", "sql", "git", "linux", "testing"],
        "expected_by_role": 75,
        "activity": "Consolidate core engineering workflows with automated unit tests and versioned releases.",
    },
    {
        "domain": "Programming Languages",
        "keywords": ["python", "java", "c++", "javascript", "typescript", "go", "rust", "c#"],
        "expected_by_role": 75,
        "activity": "Deepen idiomatic fluency and standard-library mastery in your primary target language.",
    },
    {
        "domain": "Data Structures & Algorithms",
        "keywords": ["arrays", "hashing", "trees", "graphs", "dynamic programming", "sliding window", "binary search", "algorithms"],
        "expected_by_role": 70,
        "activity": "Practice timed medium problems on Graphs, Trees, and Dynamic Programming in Adaptive DSA Room.",
    },
    {
        "domain": "Backend Development",
        "keywords": ["fastapi", "django", "flask", "spring boot", "express", "node.js", "rest api", "graphql", "microservices"],
        "expected_by_role": 75,
        "activity": "Build and document an authenticated REST/async service with structured validation and tests.",
    },
    {
        "domain": "Frontend Development",
        "keywords": ["react", "next.js", "vue", "html", "css", "tailwind", "javascript", "typescript"],
        "expected_by_role": 70,
        "activity": "Build responsive, accessible UI workflows with state management and integration tests.",
    },
    {
        "domain": "Databases",
        "keywords": ["sql", "postgresql", "mysql", "mongodb", "redis", "neo4j", "chromadb", "sqlite"],
        "expected_by_role": 70,
        "activity": "Practice schema modeling, indexing, query optimization, and transaction safety.",
    },
    {
        "domain": "Cloud & DevOps",
        "keywords": ["docker", "kubernetes", "aws", "gcp", "azure", "ci/cd", "terraform", "github actions"],
        "expected_by_role": 65,
        "activity": "Containerize an existing project with Docker and add a GitHub Actions CI pipeline.",
    },
    {
        "domain": "System Design",
        "keywords": ["system design", "caching", "load balancing", "distributed systems", "scalability", "kafka", "queues"],
        "expected_by_role": 65,
        "activity": "Study caching, rate limiting, and horizontal scaling trade-offs; practice 2 design walkthroughs.",
    },
    {
        "domain": "Communication & Behavioral",
        "keywords": ["communication", "leadership", "collaboration", "behavioral", "star method"],
        "expected_by_role": 70,
        "activity": "Complete 2 behavioral/mixed mock interviews focusing on structured STAR impact stories.",
    },
]


def _iso_or_none(dt: Any) -> Optional[str]:
    """Normalize a datetime-like value to ISO string, or return None/original."""
    if not dt:
        return None
    if isinstance(dt, str):
        return dt
    if isinstance(dt, datetime):
        return dt.isoformat()
    return str(dt)


def _determine_assessment_level(confidence: float) -> str:
    """Map a confidence score (0-1) to an assessment level label.

    Aligns with the project's evidence reliability requirements:
    - Strong Evidence: high confidence, multiple platform sources
    - Developing: moderate confidence, some supporting evidence
    - Needs Improvement: low confidence, resume-only mention
    - Insufficient Evidence: no reliable data
    """
    if confidence >= 0.8:
        return "Strong Evidence"
    if confidence >= 0.5:
        return "Developing"
    if confidence > 0:
        return "Needs Improvement"
    return "Insufficient Evidence"


def _skill_evidence_tag(sources: List[str]) -> str:
    """Return a short human-readable tag for the strongest evidence source."""
    src_norm = [_norm(s) for s in sources]
    if "github" in src_norm:
        return "GitHub"
    if "leetcode" in src_norm:
        return "LeetCode"
    if "hackerrank" in src_norm:
        return "HackerRank"
    if "certification" in src_norm:
        return "Certification"
    return "Resume"


def _score_distribution(scores: List[float]) -> Dict[str, int]:
    """Bucket interview scores into grade ranges for dashboard display."""
    buckets = {"90-100": 0, "80-89": 0, "70-79": 0, "60-69": 0, "below-60": 0}
    for s in scores:
        if s >= 90:
            buckets["90-100"] += 1
        elif s >= 80:
            buckets["80-89"] += 1
        elif s >= 70:
            buckets["70-79"] += 1
        elif s >= 60:
            buckets["60-69"] += 1
        else:
            buckets["below-60"] += 1
    return buckets


def _norm(text: Optional[str]) -> str:
    return (text or "").strip().lower()


def collect_profile_evidence(db: Session, user: User) -> Dict[str, Any]:
    """
    Collect and normalize verified evidence across all CareerVerse modules.
    Never invents missing data; explicitly marks unavailable sources.
    """
    unified = build_unified_candidate_profile(db=db, current_user=user)

    # Query Mock Interviews, Roadmaps, and Adaptive DSA directly from PostgreSQL
    interviews = (
        db.query(InterviewSession)
        .filter(InterviewSession.candidate_id == user.id)
        .order_by(InterviewSession.created_at.desc())
        .limit(20)
        .all()
    )
    completed_interviews = [s for s in interviews if s.status == "completed" or s.final_report]

    roadmaps = (
        db.query(CareerRoadmap)
        .filter(CareerRoadmap.user_id == user.id)
        .order_by(CareerRoadmap.updated_at.desc())
        .limit(5)
        .all()
    )

    dsa_mastery = (
        db.query(StudentTopicMastery)
        .filter(StudentTopicMastery.user_id == user.id)
        .all()
    )
    dsa_attempts = (
        db.query(AdaptiveDsaAttempt)
        .filter(AdaptiveDsaAttempt.user_id == user.id)
        .order_by(AdaptiveDsaAttempt.created_at.desc())
        .limit(30)
        .all()
    )

    # Extract source summaries early so skill evidence dates & tags resolve cleanly
    rs = unified.resume_summary
    gh = unified.github_summary
    lc = unified.leetcode_summary
    hr = unified.hackerrank_summary
    source_dates = {
        "resume": _iso_or_none(getattr(rs, "parsed_at", None)) if rs else None,
        "github": _iso_or_none(getattr(gh, "updated_at", None)) if gh else None,
        "leetcode": _iso_or_none(getattr(lc, "updated_at", None)) if lc else None,
        "hackerrank": _iso_or_none(getattr(hr, "updated_at", None)) if hr else None,
    }

    # Extract normalized skills and their evidence counts
    unified_skills = unified.unified_skills or []
    verified_skills: List[Dict[str, Any]] = []
    unverified_skills: List[Dict[str, Any]] = []
    skill_names_lower: set[str] = set()

    for sk in unified_skills:
        name = sk.name
        norm = _norm(name)
        skill_names_lower.add(norm)
        sources = list(sk.sources or [ev.source for ev in (sk.evidence or [])])
        # Skills backed by GitHub, LeetCode, HackerRank, Certification, or Parsed Resume are verified signals
        is_verified = any(
            _norm(s) in ("github", "leetcode", "hackerrank", "certification", "resume")
            for s in sources
        )

        # Determine evidence description, date, and assessment level from skill evidence entries
        evidence_items = sk.evidence or []
        platform_evidences = [
            ev for ev in evidence_items
            if _norm(ev.source) in ("github", "leetcode", "hackerrank", "certification")
        ]
        resume_evidences = [ev for ev in evidence_items if _norm(ev.source) == "resume"]
        confidence_val = float(sk.confidence_score or 0.0)

        if platform_evidences:
            strongest_platform = max(platform_evidences, key=lambda e: float(e.weight or 0.0))
            evidence_description = strongest_platform.detail or "Platform evidence recorded"
            evidence_date = source_dates.get(_norm(strongest_platform.source))
            verification_status = "Verified"
            assessment_level = _determine_assessment_level(confidence_val or float(strongest_platform.weight or 0.0))
        elif resume_evidences:
            strongest_resume = max(resume_evidences, key=lambda e: float(e.weight or 0.0))
            evidence_description = strongest_resume.detail or "Listed in resume"
            evidence_date = source_dates.get("resume")
            verification_status = "Resume Only"
            assessment_level = _determine_assessment_level(confidence_val)
        else:
            evidence_description = evidence_items[0].detail if evidence_items else "No evidence found"
            evidence_date = None
            verification_status = "Insufficient Evidence"
            assessment_level = "Insufficient Evidence"

        entry = {
            "name": name,
            "category": sk.category,
            "confidence": round(confidence_val, 2),
            "sources": sources,
            "evidence_tag": _skill_evidence_tag(sources),
            "supporting_sources_count": int(sk.supporting_sources_count or len(sources)),
            "verified": is_verified,
            "verification_status": verification_status,
            "assessment_level": assessment_level,
            "evidence_description": evidence_description,
            "evidence_date": evidence_date,
        }
        if is_verified:
            verified_skills.append(entry)
        else:
            unverified_skills.append(entry)

    # Resume source
    resume_available = bool(rs and rs.uploaded)
    parsed_resume_skills_count = sum(1 for sk in unified_skills if "resume" in [_norm(s) for s in (sk.sources or [])])
    resume_source = {
        "source": "Resume",
        "key": "resume",
        "information": "Skills and experience",
        "available": resume_available,
        "status": "Synced" if resume_available else "Unavailable",
        "last_updated": source_dates["resume"],
        "verified_count": parsed_resume_skills_count if resume_available else 0,
        "summary": (
            f"{rs.count} uploaded ({rs.latest_filename or 'Resume'}), {parsed_resume_skills_count} parsed skills"
            if resume_available
            else "No uploaded resume found"
        ),
    }

    # GitHub source
    gh_available = bool(gh and gh.connected)
    gh_languages_dict = dict(gh.languages or {}) if gh else {}
    gh_top_languages = [
        lang for lang, _ in sorted(gh_languages_dict.items(), key=lambda kv: kv[1] or 0, reverse=True)
    ]
    gh_repos = [
        {
            "title": p.title,
            "description": (p.description or "")[:180],
            "technologies": p.technologies or [],
            "url": p.url,
            "stars": p.stars or 0,
            "source": p.source,
        }
        for p in (unified.projects or [])
        if p.source == "github"
    ]
    github_source = {
        "source": "GitHub",
        "key": "github",
        "information": "Repositories and projects",
        "available": gh_available,
        "status": "Synced" if gh_available else "Unavailable",
        "last_updated": source_dates["github"],
        "verified_count": (gh.total_repositories or 0) if gh_available else 0,
        "summary": (
            f"@{gh.username}: {gh.total_repositories} repos, top languages {', '.join(gh_top_languages[:3]) or 'N/A'}"
            if gh_available
            else "GitHub account not connected"
        ),
    }

    # LeetCode source
    lc_available = bool(lc and lc.connected)
    lc_topics: List[str] = []
    if lc_available:
        lc_row = db.query(LeetCodeProfile).filter(LeetCodeProfile.user_id == user.id).first()
        if lc_row and isinstance(lc_row.skills, dict):
            for bucket in ("advanced", "intermediate", "fundamental"):
                for item in (lc_row.skills.get(bucket) or []):
                    tname = item.get("tagName") or item.get("topic") if isinstance(item, dict) else str(item)
                    if tname and tname not in lc_topics:
                        lc_topics.append(tname)
        elif lc_row and isinstance(lc_row.skills, list):
            for item in lc_row.skills:
                tname = item.get("tagName") or item.get("topic") if isinstance(item, dict) else str(item)
                if tname and tname not in lc_topics:
                    lc_topics.append(tname)
    leetcode_source = {
        "source": "LeetCode",
        "key": "leetcode",
        "information": "Solved problems and topic strengths",
        "available": lc_available,
        "status": "Synced" if lc_available else "Unavailable",
        "last_updated": source_dates["leetcode"],
        "verified_count": (lc.total_solved or 0) if lc_available else 0,
        "summary": (
            f"{lc.total_solved} solved (E:{lc.easy_solved} M:{lc.medium_solved} H:{lc.hard_solved})"
            if lc_available
            else "LeetCode account not connected"
        ),
    }

    # HackerRank source
    hr_available = bool(hr and hr.connected)
    hackerrank_source = {
        "source": "HackerRank",
        "key": "hackerrank",
        "information": "Solved problems and domain performance",
        "available": hr_available,
        "status": "Synced" if hr_available else "Unavailable",
        "last_updated": source_dates["hackerrank"],
        "verified_count": (hr.total_solved or 0) if hr_available else 0,
        "summary": (
            f"{hr.total_solved} solved, {hr.badges_count} badges"
            if hr_available
            else "HackerRank account not connected"
        ),
    }

    # Mock Interviews source
    iv_available = len(completed_interviews) > 0
    interview_scores: List[float] = []
    interview_strengths: List[str] = []
    interview_weaknesses: List[str] = []
    for sess in completed_interviews:
        rep = sess.final_report or {}
        if isinstance(rep, dict):
            score = rep.get("overall_score") or rep.get("score")
            if isinstance(score, (int, float)):
                interview_scores.append(float(score))
            for s in (rep.get("strengths") or [])[:3]:
                if isinstance(s, str) and s not in interview_strengths:
                    interview_strengths.append(s)
            for w in (rep.get("areas_for_improvement") or rep.get("weaknesses") or [])[:3]:
                if isinstance(w, str) and w not in interview_weaknesses:
                    interview_weaknesses.append(w)

    avg_iv_score = round(sum(interview_scores) / len(interview_scores), 1) if interview_scores else None
    interviews_source = {
        "source": "Mock Interviews",
        "key": "mock_interviews",
        "information": "Interview performance",
        "available": iv_available,
        "status": "Synced" if iv_available else ("In Progress" if interviews else "Unavailable"),
        "last_updated": _iso_or_none(completed_interviews[0].completed_at or completed_interviews[0].created_at) if completed_interviews else None,
        "verified_count": len(completed_interviews),
        "summary": (
            f"{len(completed_interviews)} completed sessions"
            + (f", avg score {avg_iv_score}" if avg_iv_score is not None else "")
            if iv_available
            else "No completed mock interviews yet"
        ),
    }

    # Learning Roadmap source
    rm_available = len(roadmaps) > 0
    latest_rm = roadmaps[0] if roadmaps else None
    roadmap_source = {
        "source": "Learning Roadmap",
        "key": "learning_roadmap",
        "information": "Learning progress",
        "available": rm_available,
        "status": "Synced" if rm_available else "Unavailable",
        "last_updated": _iso_or_none(latest_rm.updated_at) if latest_rm else None,
        "verified_count": (latest_rm.completed_milestones or 0) if latest_rm else 0,
        "summary": (
            f"{latest_rm.target_role}: {latest_rm.completed_milestones}/{latest_rm.total_milestones} milestones completed"
            if latest_rm
            else "No learning roadmap created yet"
        ),
    }

    connected_sources = [
        resume_source,
        github_source,
        leetcode_source,
        hackerrank_source,
        interviews_source,
        roadmap_source,
    ]
    available_sources = [s["source"] for s in connected_sources if s["available"]]
    unavailable_sources = [s["source"] for s in connected_sources if not s["available"]]

    # Evidence coverage vs Profile Completeness
    profile_comp_pct = float(unified.completeness.score if unified.completeness else 0.0)
    evidence_coverage_pct = round((len(available_sources) / len(connected_sources)) * 100.0, 1)

    verified_items_count = (
        len(verified_skills)
        + len(gh_repos)
        + (lc.total_solved if lc_available else 0)
        + (hr.total_solved if hr_available else 0)
        + len(completed_interviews)
        + (unified.certifications_summary.total_certifications if unified.certifications_summary else 0)
    )
    unverified_items_count = len(unverified_skills)

    # Per-category data confidence (distinct from coverage)
    confidence_by_category = [
        {
            "category": "Resume & Background",
            "confidence": "High" if (resume_available and len(unified.experience or []) > 0) else ("Medium" if resume_available else "Insufficient Evidence"),
            "reason": resume_source["summary"],
        },
        {
            "category": "Practical Code & Projects",
            "confidence": "High" if (gh_available and len(gh_repos) >= 3) else ("Medium" if gh_available else "Insufficient Evidence"),
            "reason": github_source["summary"],
        },
        {
            "category": "DSA & Problem Solving",
            "confidence": (
                "High"
                if ((lc_available and (lc.total_solved or 0) >= 30) or len([a for a in dsa_attempts if a.verdict == "Accepted"]) >= 3)
                else ("Medium" if (lc_available or hr_available or len(dsa_attempts) > 0) else "Insufficient Evidence")
            ),
            "reason": f"LeetCode: {leetcode_source['summary']}; Adaptive DSA attempts: {len(dsa_attempts)}",
        },
        {
            "category": "Interview & Communication",
            "confidence": "High" if len(completed_interviews) >= 3 else ("Medium" if iv_available else "Insufficient Evidence"),
            "reason": interviews_source["summary"],
        },
    ]

    # DSA breakdown
    strong_dsa = [m.topic for m in dsa_mastery if (m.confidence or 0) >= 0.65]
    weak_dsa = [m.topic for m in dsa_mastery if 0 < (m.confidence or 0) < 0.65]
    for tname in lc_topics[:8]:
        if tname and tname not in strong_dsa:
            strong_dsa.append(tname)

    # Interview sessions detail & score distribution
    recent_interviews = []
    for sess in completed_interviews[:6]:
        rep = sess.final_report or {}
        score = rep.get("overall_score") or rep.get("score") if isinstance(rep, dict) else None
        recent_interviews.append({
            "session_id": sess.session_id,
            "target_role": sess.target_role or "General",
            "interview_mode": sess.interview_mode,
            "score": round(float(score), 1) if isinstance(score, (int, float)) else None,
            "completed_at": _iso_or_none(sess.completed_at or sess.created_at),
        })

    # Active roadmap milestones from DB
    roadmap_milestones: List[Dict[str, Any]] = []
    if latest_rm:
        active_ver = (
            db.query(RoadmapVersion)
            .filter(RoadmapVersion.roadmap_id == latest_rm.id, RoadmapVersion.is_active == True)  # noqa: E712
            .order_by(RoadmapVersion.version_number.desc())
            .first()
        )
        if active_ver:
            ms_rows = (
                db.query(RoadmapMilestone)
                .filter(RoadmapMilestone.version_id == active_ver.id)
                .order_by(RoadmapMilestone.stage_order.asc())
                .all()
            )
            roadmap_milestones = [
                {
                    "title": m.title,
                    "category": m.category,
                    "status": m.status,
                    "progress_pct": m.progress_pct or 0,
                    "estimated_effort": m.estimated_effort,
                    "skills": m.skills or [],
                }
                for m in ms_rows
            ]

    # Live Knowledge Graph summary (Neo4j if online, otherwise SQL subgraph fallback)
    kg_summary: Dict[str, Any] = {
        "source": "sql_fallback",
        "total_nodes": 0,
        "total_edges": 0,
        "skills_count": len(unified_skills),
        "projects_count": len(unified.projects or []),
        "technologies_count": 0,
        "certifications_count": unified.certifications_summary.total_certifications if unified.certifications_summary else 0,
        "skills_connected_to_projects": [],
        "note": "Computed from unified SQL profile.",
    }
    try:
        from app.ai.knowledge_graph.graph_queries import candidate_graph_queries
        from app.ai.knowledge_graph.neo4j_client import neo4j_client

        subgraph = candidate_graph_queries.get_candidate_subgraph(user.id)
        if subgraph:
            project_links = [
                {
                    "project": p.title,
                    "technologies": list(p.technologies or [])[:8],
                    "source": p.source,
                }
                for p in (subgraph.projects or [])[:8]
                if p.technologies
            ]
            tech_count = len(subgraph.technologies or [])
            s_count = len(subgraph.skills or [])
            p_count = len(subgraph.projects or [])
            c_count = len(subgraph.certifications or [])
            ed_count = len(subgraph.education or [])
            ex_count = len(subgraph.experience or [])
            kg_available = neo4j_client.is_available()
            kg_summary = {
                "source": "neo4j" if kg_available else "sql_fallback",
                "total_nodes": 1 + s_count + p_count + c_count + ed_count + ex_count + tech_count,
                "total_edges": s_count + p_count + c_count + ed_count + ex_count + sum(len(p.technologies or []) for p in (subgraph.projects or [])),
                "skills_count": s_count,
                "projects_count": p_count,
                "technologies_count": tech_count,
                "certifications_count": c_count,
                "skills_connected_to_projects": project_links,
                "note": (
                    "Integrated from live Neo4j candidate knowledge graph."
                    if kg_available
                    else "Neo4j is offline; derived from SQL candidate profile subgraph."
                ),
            }
    except Exception as exc:
        logger.warning("Knowledge graph summary lookup skipped: %s", exc)

    return {
        "student": {
            "id": user.id,
            "name": unified.user_profile.name if unified.user_profile else user.name,
            "degree": unified.user_profile.degree if unified.user_profile else user.degree,
            "college": unified.user_profile.college if unified.user_profile else user.college,
            "graduation_year": unified.user_profile.graduation_year if unified.user_profile else user.graduation_year,
            "location": unified.user_profile.location if unified.user_profile else user.location,
        },
        "connected_sources": connected_sources,
        "available_sources": available_sources,
        "unavailable_sources": unavailable_sources,
        "profile_completeness_pct": round(profile_comp_pct, 1),
        "evidence_coverage_pct": evidence_coverage_pct,
        "verified_items_count": verified_items_count,
        "unverified_items_count": unverified_items_count,
        "confidence_by_category": confidence_by_category,
        "confidence_methodology_note": (
            "Evidence coverage measures how many CareerVerse data sources are connected. "
            "Confidence reflects the depth and verification strength of available signals (not a calibrated statistical probability)."
        ),
        "verified_skills": verified_skills,
        "unverified_skills": unverified_skills,
        "skill_names_lower": sorted(skill_names_lower),
        "projects": gh_repos[:10] if gh_repos else [
            {"title": p.title, "description": (p.description or "")[:180], "technologies": p.technologies or [], "url": p.url, "stars": p.stars or 0, "source": p.source}
            for p in (unified.projects or [])[:8]
        ],
        "github_summary": {
            "connected": gh_available,
            "username": gh.username if gh_available else None,
            "profile_url": gh.profile_url if gh_available else None,
            "total_repositories": gh.total_repositories if gh_available else 0,
            "total_stars": gh.total_stars if gh_available else 0,
            "total_forks": gh.total_forks if gh_available else 0,
            "languages": gh_languages_dict,
            "top_languages": gh_top_languages[:8],
            "top_topics": list(gh.top_topics or [])[:8] if gh_available else [],
        },
        "education": [
            {
                "institution": ed.institution,
                "degree": ed.degree,
                "field_of_study": ed.field_of_study,
                "start_date": ed.start_date,
                "end_date": ed.end_date,
                "grade": ed.grade,
            }
            for ed in (unified.education or [])
        ],
        "experience": [
            {
                "company": ex.company,
                "role": ex.role,
                "duration": ex.duration,
                "technologies": ex.technologies or [],
            }
            for ex in (unified.experience or [])
        ],
        "experience_count": len(unified.experience or []),
        "education_count": len(unified.education or []),
        "certifications_count": unified.certifications_summary.total_certifications if unified.certifications_summary else 0,
        "dsa_summary": {
            "leetcode_connected": lc_available,
            "leetcode_total": lc.total_solved if lc_available else 0,
            "easy": lc.easy_solved if lc_available else 0,
            "medium": lc.medium_solved if lc_available else 0,
            "hard": lc.hard_solved if lc_available else 0,
            "acceptance_rate": round(float(lc.acceptance_rate), 1) if (lc_available and lc.acceptance_rate is not None) else None,
            "contest_rating": round(float(lc.contest_rating), 0) if (lc_available and lc.contest_rating is not None) else None,
            "hackerrank_connected": hr_available,
            "hackerrank_total": hr.total_solved if hr_available else 0,
            "adaptive_attempts": len(dsa_attempts),
            "strong_topics": strong_dsa[:8],
            "weak_topics": weak_dsa[:8],
        },
        "interview_summary": {
            "completed_count": len(completed_interviews),
            "average_score": avg_iv_score,
            "score_distribution": _score_distribution(interview_scores),
            "strengths": interview_strengths,
            "weaknesses": interview_weaknesses,
            "recent_sessions": recent_interviews,
        },
        "roadmap_summary": {
            "has_roadmap": rm_available,
            "target_role": latest_rm.target_role if latest_rm else None,
            "completed_milestones": latest_rm.completed_milestones if latest_rm else 0,
            "total_milestones": latest_rm.total_milestones if latest_rm else 0,
            "milestones": roadmap_milestones,
        },
        "knowledge_graph": kg_summary,
        "last_synced_at": datetime.utcnow().isoformat(),
    }


def evaluate_role_readiness(evidence: Dict[str, Any], target_role: Optional[str] = None) -> Dict[str, Any]:
    """
    Deterministic, rubric-based role readiness evaluation.
    Uses qualitative labels (Strong Evidence, Developing, Needs Improvement, Insufficient Evidence)
    and explicitly documents rubric dimensions, weights, and limitations.
    """
    skill_set = set(evidence.get("skill_names_lower") or [])
    verified_names = {_norm(s["name"]) for s in evidence.get("verified_skills", [])}
    project_techs = {
        _norm(t)
        for p in evidence.get("projects", [])
        for t in (p.get("technologies") or [])
    }
    all_observed = skill_set | verified_names | project_techs

    roles_to_eval = list(ROLE_COMPETENCY_BENCHMARKS.keys())
    if target_role and target_role not in roles_to_eval:
        roles_to_eval.insert(0, target_role)

    results: List[Dict[str, Any]] = []
    for role_name in roles_to_eval:
        bench = ROLE_COMPETENCY_BENCHMARKS.get(
            role_name,
            {"core": ["python", "sql", "git", "problem solving", "system design"], "secondary": ["docker", "testing"]},
        )
        core = bench["core"]
        secondary = bench["secondary"]

        matched_core = [s for s in core if s in all_observed]
        matched_sec = [s for s in secondary if s in all_observed]
        missing_core = [s for s in core if s not in all_observed]

        core_ratio = len(matched_core) / max(1, len(core))
        sec_ratio = len(matched_sec) / max(1, len(secondary))
        weighted_signal = 0.7 * core_ratio + 0.3 * sec_ratio

        if not all_observed and evidence.get("evidence_coverage_pct", 0) < 20:
            label = "Insufficient Evidence"
        elif weighted_signal >= 0.65 and len(matched_core) >= 3:
            label = "Strong Evidence"
        elif weighted_signal >= 0.35:
            label = "Developing"
        elif len(all_observed) > 0:
            label = "Needs Improvement"
        else:
            label = "Insufficient Evidence"

        supporting_ev: List[str] = []
        if matched_core:
            supporting_ev.append(f"Verified/observed core skills: {', '.join(matched_core[:5])}")
        if evidence.get("projects"):
            supporting_ev.append(f"{len(evidence['projects'])} project(s) recorded in profile/GitHub")
        if evidence["dsa_summary"]["leetcode_total"] > 0:
            supporting_ev.append(f"{evidence['dsa_summary']['leetcode_total']} LeetCode problems solved")
        if not supporting_ev:
            supporting_ev.append("No matching verified evidence in connected sources yet.")

        next_steps = []
        if missing_core:
            next_steps.append(f"Build verified evidence in missing core competencies: {', '.join(missing_core[:3])}.")
        if not evidence["interview_summary"]["completed_count"]:
            next_steps.append(f"Complete a targeted mock interview for {role_name}.")

        results.append({
            "role": role_name,
            "is_target_role": bool(target_role and _norm(target_role) == _norm(role_name)),
            "readiness_label": label,
            "evidence_coverage_pct": round(weighted_signal * 100),
            "matching_skills": matched_core + matched_sec,
            "missing_skills": missing_core[:6],
            "supporting_evidence": supporting_ev,
            "recommended_next_steps": next_steps or ["Maintain momentum with harder system design & DSA variations."],
        })

    return {
        "roles": results,
        "rubric": {
            "dimensions": ["Core Role Competencies (70% weight)", "Secondary & Ecosystem Skills (30% weight)"],
            "labels": ["Strong Evidence", "Developing", "Needs Improvement", "Insufficient Evidence"],
            "limitations": (
                "Role alignment checks normalized skills and project technologies present in connected sources. "
                "Unconnected sources (e.g., private repositories or un-uploaded resumes) are not included."
            ),
        },
    }


def evaluate_skill_gaps(evidence: Dict[str, Any], target_role: str) -> List[Dict[str, Any]]:
    """Compute categorized skill gap breakdown across 9 core engineering domains."""
    skill_map = {_norm(s["name"]): s for s in evidence.get("verified_skills", [])}
    unverified_set = {_norm(s["name"]) for s in evidence.get("unverified_skills", [])}
    project_techs = {_norm(t) for p in evidence.get("projects", []) for t in (p.get("technologies") or [])}
    all_observed = set(skill_map.keys()) | unverified_set | project_techs

    dsa_total = evidence["dsa_summary"]["leetcode_total"] + evidence["dsa_summary"]["hackerrank_total"]
    iv_count = evidence["interview_summary"]["completed_count"]

    gaps: List[Dict[str, Any]] = []
    for dom in SKILL_DOMAIN_DEFINITIONS:
        domain_name = dom["domain"]
        kws = dom["keywords"]
        matched = [k for k in kws if k in all_observed]
        sources_used: List[str] = []
        for k in matched:
            if k in skill_map:
                for src in skill_map[k].get("sources", []):
                    if src not in sources_used:
                        sources_used.append(src)
            elif k in project_techs and "github" not in sources_used:
                sources_used.append("github")

        # Domain-specific signal adjustments
        if domain_name == "Data Structures & Algorithms":
            if dsa_total > 0:
                level_score = min(95, 25 + int(dsa_total * 0.6))
                if evidence["dsa_summary"]["leetcode_connected"]:
                    sources_used.append("leetcode")
                if evidence["dsa_summary"]["hackerrank_connected"]:
                    sources_used.append("hackerrank")
                current_ev = f"{dsa_total} solved across coding platforms; strong topics: {', '.join(evidence['dsa_summary']['strong_topics'][:3]) or 'N/A'}"
            else:
                level_score = min(40, len(matched) * 15)
                current_ev = "No connected LeetCode/HackerRank problem history" if not matched else f"Mentioned: {', '.join(matched)}"
        elif domain_name == "Communication & Behavioral":
            if iv_count > 0:
                iv_score = evidence["interview_summary"]["average_score"]
                level_score = int(iv_score) if iv_score else 55
                sources_used.append("mock_interviews")
                current_ev = f"{iv_count} completed mock interview(s)" + (f" (avg {iv_score})" if iv_score else "")
            else:
                level_score = 0
                current_ev = "No completed mock interview sessions"
        else:
            level_score = min(95, int((len(matched) / max(1, len(kws))) * 100))
            current_ev = f"Observed: {', '.join(matched)}" if matched else "No verified evidence in connected sources"

        expected = dom["expected_by_role"]
        delta = max(0, expected - level_score)
        gap_status = "On Track" if delta <= 10 else ("Moderate Gap" if delta <= 35 else "Significant Gap")

        gaps.append({
            "domain": domain_name,
            "current_level_pct": level_score,
            "expected_level_pct": expected,
            "gap_status": gap_status,
            "current_evidence": current_ev,
            "identified_gap": (
                f"Below {target_role} benchmark by ~{delta} pts" if delta > 10 else f"Meets {target_role} baseline evidence"
            ),
            "recommended_activity": dom["activity"],
            "sources": sources_used or ["Unavailable"],
        })

    return gaps


def _build_deterministic_report_sections(
    evidence: Dict[str, Any],
    role_eval: Dict[str, Any],
    skill_gaps: List[Dict[str, Any]],
    target_role: str,
) -> Dict[str, Any]:
    """Build strictly grounded, non-fabricated recommendations & 30/60/90-day plan."""
    avail = evidence["available_sources"]
    unavail = evidence["unavailable_sources"]
    now_date = datetime.utcnow().strftime("%Y-%m-%d")

    strengths = [s["name"] for s in evidence["verified_skills"][:6]]
    if evidence["projects"]:
        strengths.append(f"{len(evidence['projects'])} documented project(s)")
    if not strengths:
        strengths = ["Account created — connect Resume, GitHub, or LeetCode to verify technical strengths."]

    dev_areas = [g["domain"] for g in skill_gaps if g["gap_status"] == "Significant Gap"][:4]
    if unavail:
        dev_areas.append(f"Missing profile sources: {', '.join(unavail[:3])}")

    # Evidence-backed recommendations
    recommendations: List[Dict[str, Any]] = []
    for g in skill_gaps:
        if g["gap_status"] in ("Significant Gap", "Moderate Gap") and len(recommendations) < 6:
            src_str = ", ".join(g["sources"]) if g["sources"] != ["Unavailable"] else "Connected Profile Gap Analysis"
            recommendations.append({
                "title": f"Strengthen {g['domain']}",
                "category": g["domain"],
                "why": f"For {target_role}, {g['domain']} shows {g['gap_status'].lower()} ({g['current_evidence']}).",
                "supporting_evidence": g["current_evidence"],
                "evidence_source": src_str,
                "freshness": evidence["last_synced_at"][:10],
                "confidence": "High" if g["sources"] != ["Unavailable"] else "Low",
                "limitations": (
                    f"Unavailable sources ({', '.join(unavail)}) may hold unrecorded experience."
                    if unavail
                    else "Based on currently synced CareerVerse artifacts."
                ),
                "priority": "High" if g["gap_status"] == "Significant Gap" else "Medium",
                "estimated_effort": "Estimate: 2–3 weeks (6–8 hrs/week)",
                "next_step": g["recommended_activity"],
            })

    if unavail:
        recommendations.insert(0, {
            "title": f"Connect Missing Profile Sources ({', '.join(unavail[:3])})",
            "category": "Profile Completeness",
            "why": f"Only {evidence['evidence_coverage_pct']}% of CareerVerse data sources are connected.",
            "supporting_evidence": f"Unavailable sources: {', '.join(unavail)}.",
            "evidence_source": "CareerVerse Profile Sync",
            "freshness": now_date,
            "confidence": "High",
            "limitations": "Without these sources, readiness evaluations are necessarily conservative.",
            "priority": "High",
            "estimated_effort": "Estimate: 15–30 minutes",
            "next_step": f"Connect or upload {unavail[0]} in your CareerVerse Profile, then regenerate this report.",
        })

    # 30 / 60 / 90 day plan
    sig_gaps = [g for g in skill_gaps if g["gap_status"] == "Significant Gap"]
    mod_gaps = [g for g in skill_gaps if g["gap_status"] == "Moderate Gap"]

    # Get role-specific roadmap milestones
    role_milestones = ROLE_ROADMAP_MILESTONES.get(target_role, ROLE_ROADMAP_MILESTONES.get("Full-Stack Developer", []))

    plan_30 = [
        {
            "id": "d30_1",
            "description": f"Address top gap: {sig_gaps[0]['recommended_activity']}" if sig_gaps else f"Review core {target_role} fundamentals and patterns.",
            "priority": "High",
            "expected_outcome": f"Measurable improvement in {sig_gaps[0]['domain'] if sig_gaps else target_role} baseline.",
            "related_skill": sig_gaps[0]["domain"] if sig_gaps else target_role,
        },
        {
            "id": "d30_2",
            "description": f"Start roadmap milestone: {role_milestones[0] if role_milestones else 'Review fundamentals'}",
            "priority": "High",
            "expected_outcome": "Begin structured learning path for {target_role}",
            "related_skill": target_role,
        },
        {
            "id": "d30_3",
            "description": (
                f"Sync missing data sources ({', '.join(unavail[:2])}) to increase evidence coverage."
                if unavail
                else "Update resume bullets with quantified impact metrics from your verified GitHub repositories."
            ),
            "priority": "Medium",
            "expected_outcome": "Higher evidence coverage and stronger profile completeness.",
            "related_skill": "Profile & Resume",
        },
    ]

    plan_60 = [
        {
            "id": "d60_1",
            "description": (
                f"Build or upgrade a portfolio project demonstrating {mod_gaps[0]['domain']}."
                if mod_gaps
                else f"Add automated tests, CI/CD, and architecture docs to a flagship {target_role} GitHub repo."
            ),
            "priority": "High",
            "expected_outcome": "Production-grade repository evidence verifiable via GitHub sync.",
            "related_skill": mod_gaps[0]["domain"] if mod_gaps else "Cloud & DevOps",
        },
        {
            "id": "d60_2",
            "description": "Practice System Design trade-offs (caching, database indexing, scaling) and document 2 architecture diagrams.",
            "priority": "Medium",
            "expected_outcome": "Clearer technical depth during architecture interviews.",
            "related_skill": "System Design",
        },
    ]

    plan_90 = [
        {
            "id": "d90_1",
            "description": f"Complete 2 full-length Mock Interviews tailored to {target_role} (technical + behavioral).",
            "priority": "High",
            "expected_outcome": "Verified interview evaluation scores and STAR communication readiness.",
            "related_skill": "Communication & Behavioral",
        },
        {
            "id": "d90_2",
            "description": "Regenerate Career Intelligence Report to benchmark 90-day skill growth and readiness progression.",
            "priority": "Medium",
            "expected_outcome": "Updated multi-source dossier comparing baseline vs. current readiness.",
            "related_skill": target_role,
        },
    ]

    return {
        "executive_summary": {
            "overview": (
                f"Based on {len(avail)} connected CareerVerse source(s) ({', '.join(avail) or 'none yet'}), "
                f"your profile completeness is {evidence['profile_completeness_pct']}% with {evidence['evidence_coverage_pct']}% evidence coverage for {target_role}."
            ),
            "key_strengths": strengths,
            "major_development_areas": dev_areas,
            "main_recommendations": [r["title"] for r in recommendations[:3]],
        },
        "verified_facts": [
            f"{s['source']}: {s['summary']}" for s in evidence["connected_sources"] if s["available"]
        ],
        "inferences": [
            f"Role alignment for {target_role} is currently assessed from {len(evidence['verified_skills'])} verified skills and {len(evidence['projects'])} projects."
        ],
        "missing_information": [
            f"{s['source']} is currently unavailable ({s['summary']})." for s in evidence["connected_sources"] if not s["available"]
        ],
        "recommendations": recommendations,
        "plan_30_60_90": {
            "30_days": plan_30,
            "60_days": plan_60,
            "90_days": plan_90,
        },
        "conclusion": (
            f"Your strongest next leverage point for {target_role} is closing high-priority evidence gaps "
            f"while keeping DSA and mock interview practice verifiable inside CareerVerse."
        ),
    }


def _enrich_with_llm(
    evidence: Dict[str, Any],
    base_sections: Dict[str, Any],
    target_role: str,
    language: str,
) -> Tuple[Dict[str, Any], bool]:
    """
    Optionally refine executive summary & recommendation phrasing via configured LLM provider.
    Strictly forbids inventing facts; falls back cleanly to deterministic sections on failure.
    """
    try:
        provider = get_model_provider()
        compact_context = {
            "target_role": target_role,
            "language": language,
            "profile_completeness_pct": evidence["profile_completeness_pct"],
            "evidence_coverage_pct": evidence["evidence_coverage_pct"],
            "available_sources": evidence["available_sources"],
            "unavailable_sources": evidence["unavailable_sources"],
            "verified_skills": [s["name"] for s in evidence["verified_skills"][:15]],
            "projects": [p["title"] for p in evidence["projects"][:6]],
            "dsa_summary": evidence["dsa_summary"],
            "interview_summary": evidence["interview_summary"],
            "baseline_recommendations": base_sections["recommendations"][:5],
        }
        prompt = (
            "You are CareerVerse's AI Career Strategy Analyst. "
            "Given ONLY the verified JSON profile context below, write a concise, evidence-grounded executive summary "
            "and conclusion in the requested language (" + language + "). "
            "STRICT RULES:\n"
            "1. NEVER invent skills, solved problems, projects, scores, or experiences not in the JSON.\n"
            "2. Explicitly acknowledge unavailable sources if any exist.\n"
            "3. Return ONLY valid JSON with keys: executive_overview (string), conclusion (string).\n\n"
            f"CONTEXT:\n{json.dumps(compact_context)}"
        )
        raw = provider.generate(prompt, temperature=0.2, max_tokens=500)
        if not raw:
            return base_sections, False
        text = raw.strip()
        if text.startswith("```"):
            text = text.strip("`").lstrip("json").strip()
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            if isinstance(parsed.get("executive_overview"), str) and parsed["executive_overview"].strip():
                base_sections["executive_summary"]["overview"] = parsed["executive_overview"].strip()
            if isinstance(parsed.get("conclusion"), str) and parsed["conclusion"].strip():
                base_sections["conclusion"] = parsed["conclusion"].strip()
            return base_sections, True
    except Exception as exc:
        logger.info("LLM enrichment skipped/fallback used: %s", exc)
    return base_sections, False


def _build_grounded_project_recommendations(
    role_eval: Dict[str, Any],
    skill_gaps: List[Dict[str, Any]],
    existing_projects: List[Dict[str, Any]],
    resolved_role: str,
) -> List[Dict[str, Any]]:
    """Build concrete project recommendations addressing verified role/domain gaps."""
    target_entry = next((r for r in (role_eval.get("roles") or []) if r.get("is_target_role")), None)
    missing_skills = list((target_entry or {}).get("missing_skills") or [])
    # Use role-specific project catalogue for targeted recommendations
    catalogue_projects = ROLE_PROJECT_CATALOGUE.get(resolved_role, [])
    # Map missing skills to catalogue project themes
    focus_stack = missing_skills[:3] if missing_skills else []
    added_titles = set()
    gap_domains = [g for g in skill_gaps if g.get("gap_status") in ("Significant Gap", "Moderate Gap")]
    existing_titles = ", ".join(p.get("title", "") for p in existing_projects[:3] if p.get("title"))

    projects: List[Dict[str, Any]] = []
    if missing_skills:
        focus_stack = missing_skills[:3]
        projects.append({
            "title": f"Production {resolved_role} Capstone ({', '.join(focus_stack[:2])})",
            "target_skills": focus_stack,
            "why": f"Closes missing core competencies for {resolved_role}: {', '.join(focus_stack)}.",
            "deliverables": [
                f"Implement end-to-end service/module using {focus_stack[0]}",
                "Include automated unit/integration tests and README architecture notes",
                "Push to GitHub and sync with CareerVerse for verified project evidence",
            ],
            "estimated_effort": "2–3 weeks",
            "evidence_basis": f"Missing core skills: {', '.join(focus_stack)}" + (f" (builds beyond {existing_titles})" if existing_titles else ""),
        })

    for g in gap_domains[:2]:
        dom = g.get("domain", "Core Engineering")
        projects.append({
            "title": f"{dom} Deep-Dive Module",
            "target_skills": [dom],
            "why": g.get("identified_gap") or f"Addresses {g.get('gap_status')} in {dom}.",
            "deliverables": [
                g.get("recommended_activity") or f"Build a focused implementation demonstrating {dom}",
                "Document trade-offs and benchmarks in GitHub README",
            ],
            "estimated_effort": "1–2 weeks",
            "evidence_basis": g.get("current_evidence") or "Domain gap assessment",
        })

    if not projects:
        projects.append({
            "title": f"Flagship {resolved_role} Reliability & Scale Upgrade",
            "target_skills": ["System Design", "Testing", "CI/CD"],
            "why": f"Elevates existing {resolved_role} projects with production observability and load benchmarks.",
            "deliverables": [
                "Add CI/CD workflow, structured logging, and integration test suite",
                "Document architecture decisions and latency benchmarks",
            ],
            "estimated_effort": "1–2 weeks",
            "evidence_basis": existing_titles or "Existing portfolio evidence",
        })
    return projects


def _build_key_insights(
    evidence: Dict[str, Any],
    role_eval: Dict[str, Any],
    skill_gaps: List[Dict[str, Any]],
    recommendations: List[Dict[str, Any]],
    resolved_role: str,
) -> Dict[str, List[Dict[str, str]]]:
    """Build structured insights with explicit supporting evidence for the dashboard."""
    strengths: List[Dict[str, str]] = []
    if evidence.get("projects"):
        strengths.append({
            "title": f"Verified project portfolio ({len(evidence['projects'])} project(s))",
            "evidence": ", ".join(p.get("title", "") for p in evidence["projects"][:3] if p.get("title")) or "GitHub/Resume projects",
        })
    dsa = evidence.get("dsa_summary") or {}
    if (dsa.get("leetcode_total", 0) + dsa.get("hackerrank_total", 0)) > 0:
        strengths.append({
            "title": f"Consistent DSA problem solving ({dsa.get('leetcode_total', 0)} LeetCode, {dsa.get('hackerrank_total', 0)} HackerRank)",
            "evidence": f"Easy {dsa.get('easy', 0)} / Medium {dsa.get('medium', 0)} / Hard {dsa.get('hard', 0)}",
        })
    iv = evidence.get("interview_summary") or {}
    if iv.get("completed_count", 0) > 0:
        score_txt = f" (avg score {iv['average_score']})" if iv.get("average_score") is not None else ""
        strengths.append({
            "title": f"Technical interview practice ({iv['completed_count']} completed session(s){score_txt})",
            "evidence": ", ".join(iv.get("strengths", [])[:2]) or "Mock interview evaluations recorded",
        })
    if not strengths and evidence.get("verified_skills"):
        strengths.append({
            "title": f"{len(evidence['verified_skills'])} verified skill signal(s) detected",
            "evidence": ", ".join(s["name"] for s in evidence["verified_skills"][:4]),
        })

    weaknesses: List[Dict[str, str]] = []
    for g in [x for x in skill_gaps if x.get("gap_status") in ("Significant Gap", "Moderate Gap")][:3]:
        weaknesses.append({
            "title": f"{g['domain']}: {g['gap_status']} ({g['current_level_pct']}% vs {g['expected_level_pct']}%)",
            "evidence": g.get("current_evidence") or "Insufficient verified evidence",
        })
    if evidence.get("unavailable_sources"):
        weaknesses.append({
            "title": f"Missing source signals ({len(evidence['unavailable_sources'])} unconnected)",
            "evidence": ", ".join(evidence["unavailable_sources"]),
        })

    opportunities: List[Dict[str, str]] = []
    sorted_roles = sorted(
        role_eval.get("roles") or [],
        key=lambda r: r.get("evidence_coverage_pct", 0),
        reverse=True,
    )
    for r in sorted_roles[:2]:
        opportunities.append({
            "title": f"{r['role']} alignment ({r.get('readiness_label')}, ~{r.get('evidence_coverage_pct', 0)}% coverage)",
            "evidence": f"Matching: {', '.join((r.get('matching_skills') or [])[:4]) or 'Foundational skills'}",
        })

    priority_recs: List[Dict[str, str]] = [
        {
            "title": rec.get("title", ""),
            "evidence": rec.get("supporting_evidence") or rec.get("why") or "",
        }
        for rec in recommendations[:3]
    ]

    return {
        "demonstrated_strengths": strengths,
        "important_weaknesses": weaknesses,
        "career_opportunities": opportunities,
        "priority_recommendations": priority_recs,
    }


def generate_career_intelligence_report(
    db: Session,
    user: User,
    target_role: Optional[str] = None,
    language: str = "en",
    analysis_focus: str = "comprehensive",
) -> CareerIntelligenceReport:
    """Collect real evidence, analyze readiness/gaps, generate & persist CareerIntelligenceReport."""
    evidence = collect_profile_evidence(db, user)
    resolved_role = (
        (target_role or "").strip()
        or evidence["roadmap_summary"].get("target_role")
        or "Software Engineer"
    )
    resolved_lang = (language or "en").strip().lower() or "en"
    resolved_focus = (analysis_focus or "comprehensive").strip() or "comprehensive"

    role_eval = evaluate_role_readiness(evidence, resolved_role)
    skill_gaps = evaluate_skill_gaps(evidence, resolved_role)
    sections = _build_deterministic_report_sections(evidence, role_eval, skill_gaps, resolved_role)
    sections, llm_used = _enrich_with_llm(evidence, sections, resolved_role, resolved_lang)

    # Strip internal lookup sets before persisting
    clean_evidence = {k: v for k, v in evidence.items() if k != "skill_names_lower"}

    all_skills = list(clean_evidence.get("verified_skills") or []) + list(clean_evidence.get("unverified_skills") or [])
    all_skills.sort(key=lambda s: float(s.get("confidence", 0)), reverse=True)
    level_counts = {
        "Strong Evidence": sum(1 for s in all_skills if s.get("assessment_level") == "Strong Evidence"),
        "Developing": sum(1 for s in all_skills if s.get("assessment_level") == "Developing"),
        "Needs Improvement": sum(1 for s in all_skills if s.get("assessment_level") == "Needs Improvement"),
        "Insufficient Evidence": sum(1 for s in all_skills if s.get("assessment_level") == "Insufficient Evidence"),
    }

    target_role_entry = next(
        (r for r in (role_eval.get("roles") or []) if r.get("is_target_role")),
        (role_eval.get("roles") or [{}])[0],
    )
    best_role_entry = max(
        role_eval.get("roles") or [{"role": resolved_role, "readiness_label": "Developing", "evidence_coverage_pct": 0}],
        key=lambda r: (1 if r.get("is_target_role") else 0, r.get("evidence_coverage_pct", 0)),
    )
    overall_readiness_label = (
        target_role_entry.get("readiness_label")
        or ("Developing" if clean_evidence.get("evidence_coverage_pct", 0) >= 35 else "Insufficient Evidence")
    )

    project_recs = _build_grounded_project_recommendations(
        role_eval=role_eval,
        skill_gaps=skill_gaps,
        existing_projects=clean_evidence.get("projects") or [],
        resolved_role=resolved_role,
    )
    key_insights = _build_key_insights(
        evidence=clean_evidence,
        role_eval=role_eval,
        skill_gaps=skill_gaps,
        recommendations=sections["recommendations"],
        resolved_role=resolved_role,
    )

    rm_summary = clean_evidence.get("roadmap_summary") or {}
    rm_milestones = rm_summary.get("milestones") or []
    if not rm_milestones:
        rm_milestones = [
            {
                "title": f"Close {g['domain']} Gap",
                "category": g["domain"],
                "status": "upcoming",
                "progress_pct": g["current_level_pct"],
                "estimated_effort": "2–3 weeks",
                "skills": [g["domain"]],
            }
            for g in skill_gaps
            if g.get("gap_status") in ("Significant Gap", "Moderate Gap")
        ][:4]

    learning_objectives = [
        f"Reach benchmark proficiency in {g['domain']} ({g['current_level_pct']}% → {g['expected_level_pct']}%)"
        for g in skill_gaps
        if g.get("gap_status") in ("Significant Gap", "Moderate Gap")
    ][:5] or [f"Advance production depth and architecture mastery for {resolved_role}"]

    resource_connections = [
        {"label": "Adaptive DSA Practice Room", "route": "/dsa-practice/adaptive", "reason": "Build verified problem-solving topic mastery"},
        {"label": "AI Mock Interview Studio", "route": "/ai/interview", "reason": "Record technical & behavioral interview scores"},
        {"label": "Skill Gap Explorer", "route": "/skill-gap", "reason": "Inspect source-level competency evidence"},
        {"label": "Personalized Learning Roadmap", "route": "/career-roadmap", "reason": "Track milestone execution"},
        {"label": "Teaching Studio (Cyra)", "route": "/ai/teaching", "reason": "Practice repository & resume deep-dives"},
    ]

    swot_opportunities = [
        f"{r['role']} ({r.get('readiness_label')}, ~{r.get('evidence_coverage_pct', 0)}% coverage)"
        for r in sorted(role_eval.get("roles") or [], key=lambda x: x.get("evidence_coverage_pct", 0), reverse=True)[:3]
    ]
    swot_risks = [
        f"{src} is not connected — evidence from this source is excluded"
        for src in (clean_evidence.get("unavailable_sources") or [])
    ] + [
        f"Significant gap in {g['domain']} ({g['current_evidence']})"
        for g in skill_gaps
        if g.get("gap_status") == "Significant Gap"
    ][:3]

    missing_core_for_target = list(target_role_entry.get("missing_skills") or [])
    sig_gap_domains = [g["domain"] for g in skill_gaps if g.get("gap_status") in ("Significant Gap", "Moderate Gap")]
    five_priority_competencies = (missing_core_for_target + [d for d in sig_gap_domains if d not in missing_core_for_target])[:5]

    iv_summary = clean_evidence.get("interview_summary") or {}
    dsa_summary = clean_evidence.get("dsa_summary") or {}
    interview_priorities = list(iv_summary.get("weaknesses") or [])
    if dsa_summary.get("weak_topics"):
        interview_priorities.append(f"Drill DSA weak topics: {', '.join(dsa_summary['weak_topics'][:3])}")
    if iv_summary.get("completed_count", 0) == 0:
        interview_priorities.append(f"Complete a baseline technical & behavioral mock interview for {resolved_role}")

    plan_30 = sections["plan_30_60_90"].get("30_days", [])

    report_payload = {
        "methodology_version": METHODOLOGY_VERSION,
        "generated_at": datetime.utcnow().isoformat(),
        "target_role": resolved_role,
        "analysis_focus": resolved_focus,
        "language": resolved_lang,
        "llm_enriched": llm_used,
        "student": clean_evidence["student"],
        "profile_evidence": clean_evidence,
        "executive_summary": sections["executive_summary"],
        "key_insights": key_insights,
        "verified_facts": sections["verified_facts"],
        "inferences": sections["inferences"],
        "missing_information": sections["missing_information"],
        "role_readiness": role_eval,
        "skill_gaps": skill_gaps,
        "recommendations": sections["recommendations"],
        "plan_30_60_90": sections["plan_30_60_90"],
        "conclusion": sections["conclusion"],
        # Full 15-section report payload
        "candidate_profile_analysis": {
            "academic_background": {
                "name": clean_evidence.get("student", {}).get("name", ""),
                "degree": clean_evidence.get("student", {}).get("degree", ""),
                "college": clean_evidence.get("student", {}).get("college", ""),
                "graduation_year": clean_evidence.get("student", {}).get("graduation_year", ""),
                "location": clean_evidence.get("student", {}).get("location", ""),
            },
            "technical_profile": {
                "programming_languages": [s["name"] for s in all_skills if "language" in (s.get("category") or "").lower()][:12],
                "frontend_skills": [s["name"] for s in all_skills if "frontend" in (s.get("category") or "").lower()][:12],
                "backend_skills": [s["name"] for s in all_skills if "backend" in (s.get("category") or "").lower() or "database" in (s.get("category") or "").lower()][:12],
                "ai_and_cloud": [s["name"] for s in all_skills if any(k in (s.get("category") or "").lower() for k in ("ai", "cloud", "devops", "data"))][:12],
            },
            "education": clean_evidence.get("education", []),
            "experience": clean_evidence.get("experience", []),
            "projects": [p for p in clean_evidence.get("projects", [])[:6]],
            "experience_count": clean_evidence.get("experience_count", 0),
            "education_count": clean_evidence.get("education_count", 0),
            "certifications_count": clean_evidence.get("certifications_count", 0),
        },
        "technical_skill_assessment": {
            "total_skills": len(all_skills),
            "verified_count": len(clean_evidence.get("verified_skills") or []),
            "unverified_count": len(clean_evidence.get("unverified_skills") or []),
            "level_counts": level_counts,
            "skills": all_skills[:30],
            "domains": skill_gaps,
        },
        "dsa_analysis": {
            "leetcode_connected": dsa_summary.get("leetcode_connected", False),
            "hackerrank_connected": dsa_summary.get("hackerrank_connected", False),
            "leetcode_total": dsa_summary.get("leetcode_total", 0),
            "hackerrank_total": dsa_summary.get("hackerrank_total", 0),
            "adaptive_attempts": dsa_summary.get("adaptive_attempts", 0),
            "verified_solved_count": dsa_summary.get("leetcode_total", 0) + dsa_summary.get("hackerrank_total", 0),
            "acceptance_rate": dsa_summary.get("acceptance_rate"),
            "contest_rating": dsa_summary.get("contest_rating"),
            "difficulty_distribution": {
                "easy": dsa_summary.get("easy", 0),
                "medium": dsa_summary.get("medium", 0),
                "hard": dsa_summary.get("hard", 0),
            },
            "strong_topics": dsa_summary.get("strong_topics", [])[:10],
            "weak_topics": dsa_summary.get("weak_topics", [])[:10],
        },
        "github_project_analysis": {
            "connected": (clean_evidence.get("github_summary") or {}).get("connected", False),
            "username": (clean_evidence.get("github_summary") or {}).get("username"),
            "profile_url": (clean_evidence.get("github_summary") or {}).get("profile_url"),
            "total_repositories": (clean_evidence.get("github_summary") or {}).get("total_repositories", 0),
            "total_stars": (clean_evidence.get("github_summary") or {}).get("total_stars", 0),
            "total_forks": (clean_evidence.get("github_summary") or {}).get("total_forks", 0),
            "languages": (clean_evidence.get("github_summary") or {}).get("languages", {}),
            "top_languages": (clean_evidence.get("github_summary") or {}).get("top_languages", []),
            "repository_count": len(clean_evidence.get("projects", [])),
            "technology_diversity": sorted({tech for p in clean_evidence.get("projects", []) for tech in (p.get("technologies") or [])})[:20],
            "projects": clean_evidence.get("projects", [])[:10],
        },
        "interview_assessment": {
            "completed_sessions": iv_summary.get("completed_count", 0),
            "average_score": iv_summary.get("average_score"),
            "score_distribution": iv_summary.get("score_distribution", {}),
            "primary_strengths": iv_summary.get("strengths", [])[:5],
            "primary_weaknesses": iv_summary.get("weaknesses", [])[:5],
            "recent_sessions": iv_summary.get("recent_sessions", []),
        },
        "knowledge_graph_insights": clean_evidence.get("knowledge_graph") or {
            "source": "sql_fallback",
            "skills_connected_to_projects": [],
            "note": "Knowledge graph summary unavailable.",
        },
        "role_suitability": role_eval.get("roles", []),
        "readiness_assessment": {
            "overall_category": overall_readiness_label,
            "data_coverage_percentage": clean_evidence.get("evidence_coverage_pct", 0),
            "profile_completeness_percentage": clean_evidence.get("profile_completeness_pct", 0),
            "verified_items_count": clean_evidence.get("verified_items_count", 0),
            "unverified_items_count": clean_evidence.get("unverified_items_count", 0),
            "confidence_by_category": clean_evidence.get("confidence_by_category", []),
            "methodology_note": clean_evidence.get("confidence_methodology_note", ""),
        },
        "learning_roadmap": {
            "has_roadmap": rm_summary.get("has_roadmap", False),
            "target_role": rm_summary.get("target_role") or resolved_role,
            "completed_milestones": rm_summary.get("completed_milestones", 0),
            "total_milestones": rm_summary.get("total_milestones", 0),
            "learning_objectives": learning_objectives,
            "resource_connections": resource_connections,
            "milestones": rm_milestones,
        },
        "project_recommendations": project_recs,
        "swot_analysis": {
            "strengths": [s["name"] for s in (clean_evidence.get("verified_skills") or [])[:8]],
            "weaknesses": [
                f"{g['domain']} ({g['gap_status']})"
                for g in skill_gaps
                if g.get("gap_status") in ("Significant Gap", "Moderate Gap")
            ][:8],
            "opportunities": swot_opportunities,
            "risks": swot_risks,
        },
        "final_recommendations": {
            "primary_recommended_career_path": best_role_entry.get("role", resolved_role),
            "five_priority_competencies": five_priority_competencies,
            "interview_preparation_priorities": interview_priorities[:4],
            "learning_priorities": [r["title"] for r in sections["recommendations"][:4]],
            "immediate_next_actions": [t["description"] for t in plan_30[:3]],
        },
    }

    title = f"{resolved_role} Report"
    row = CareerIntelligenceReport(
        user_id=user.id,
        title=title,
        target_role=resolved_role,
        language=resolved_lang,
        status="completed",
        methodology_version=METHODOLOGY_VERSION,
        profile_completeness_pct=clean_evidence["profile_completeness_pct"],
        evidence_coverage_pct=clean_evidence["evidence_coverage_pct"],
        sources_snapshot={
            "available": clean_evidence["available_sources"],
            "unavailable": clean_evidence["unavailable_sources"],
        },
        report_json=report_payload,
        plan_progress={},
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def serialize_report_summary(row: CareerIntelligenceReport) -> Dict[str, Any]:
    rj = row.report_json or {}
    return {
        "id": row.id,
        "title": row.title,
        "target_role": row.target_role,
        "language": row.language,
        "analysis_focus": rj.get("analysis_focus", "comprehensive"),
        "status": row.status,
        "methodology_version": row.methodology_version,
        "profile_completeness_pct": row.profile_completeness_pct,
        "evidence_coverage_pct": row.evidence_coverage_pct,
        "sources_snapshot": row.sources_snapshot or {},
        "is_shared": bool(row.is_shared),
        "share_token": row.share_token if row.is_shared else None,
        "created_at": _iso_or_none(row.created_at),
        "updated_at": _iso_or_none(row.updated_at),
    }


def serialize_report_detail(row: CareerIntelligenceReport) -> Dict[str, Any]:
    data = serialize_report_summary(row)
    data["report"] = row.report_json or {}
    data["plan_progress"] = row.plan_progress or {}
    return data


def update_plan_task_progress(
    db: Session,
    user: User,
    report_id: str,
    task_id: str,
    completed: bool,
) -> Optional[CareerIntelligenceReport]:
    row = (
        db.query(CareerIntelligenceReport)
        .filter(
            CareerIntelligenceReport.id == report_id,
            CareerIntelligenceReport.user_id == user.id,
        )
        .first()
    )
    if not row:
        return None
    progress = dict(row.plan_progress or {})
    progress[task_id] = bool(completed)
    row.plan_progress = progress
    row.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(row)
    return row


def toggle_report_share(
    db: Session,
    user: User,
    report_id: str,
    enable: bool,
) -> Optional[CareerIntelligenceReport]:
    row = (
        db.query(CareerIntelligenceReport)
        .filter(
            CareerIntelligenceReport.id == report_id,
            CareerIntelligenceReport.user_id == user.id,
        )
        .first()
    )
    if not row:
        return None
    if enable:
        if not row.share_token:
            row.share_token = secrets.token_urlsafe(24)
        row.is_shared = True
    else:
        row.is_shared = False
    row.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(row)
    return row


# Role competency benchmarks: target skill levels and secondary skills per role
ROLE_COMPETENCY_BENCHMARKS: Dict[str, Dict[str, Any]] = {
    "AI/ML Engineer": {
        "core": [
            "ML model development and training",
            "Data preprocessing and feature engineering",
            "Algorithm design and analysis",
            "RAG/LLM pipeline architecture",
        ],
        "secondary": [
            "Containerization (Docker, Kubernetes)",
            "Model serving and deployment",
            "Version control and experiment tracking",
        ],
        "target_scores": {
            "ML model development": 85,
            "Data preprocessing": 80,
            "RAG pipeline": 75,
        },
    },
    "Full-Stack Developer": {
        "core": [
            "Frontend development (React, TypeScript)",
            "Backend development (Node.js, FastAPI)",
            "Database design and querying",
            "API design and integration",
        ],
        "secondary": [
            "Authentication and authorization",
            "CI/CD pipelines",
            "Containerization and deployment",
        ],
        "target_scores": {
            "Frontend development": 85,
            "Backend development": 80,
            "API integration": 75,
        },
    },
    "Backend Developer": {
        "core": [
            "High-throughput API services",
            "Async programming and event-driven architecture",
            "Database optimization (PostgreSQL, MongoDB)",
            "Protocol buffers and gRPC",
        ],
        "secondary": [
            "Containerization and orchestration",
            "Monitoring and observability",
            "Security and authentication",
        ],
        "target_scores": {
            "API services": 85,
            "Async architecture": 80,
            "gRPC": 75,
        },
    },
    "Data Engineer": {
        "core": [
            "ETL pipeline design and implementation",
            "Real-time stream processing",
            "Data warehouse modeling",
            "Big data technologies (Spark, Hadoop)",
        ],
        "secondary": [
            "Workflow orchestration (Airflow, Prefect)",
            "Infrastructure as Code (Terraform, Pulumi)",
            "Data quality and validation",
        ],
        "target_scores": {
            "ETL pipelines": 85,
            "Stream processing": 80,
            "Data warehousing": 75,
        },
    },
    "DevOps Engineer": {
        "core": [
            "CI/CD pipeline construction",
            "Infrastructure as Code",
            "Container orchestration",
            "Monitoring and alerting",
        ],
        "secondary": [
            "Infrastructure security",
            "Cost optimization",
            "Disaster recovery",
        ],
        "target_scores": {
            "CI/CD pipelines": 85,
            "Infrastructure as Code": 80,
            "Container orchestration": 75,
        },
    },
}

# Role-specific roadmap milestones: unique categories per target role
ROLE_ROADMAP_MILESTONES: Dict[str, List[str]] = {
    "AI/ML Engineer": [
        "Production RAG Application Engineering",
        "LLM Prompt Engineering and Optimization",
        "Model Monitoring and Drift Detection",
        "Containerized Model Deployment",
    ],
    "Full-Stack Developer": [
        "Modern Frontend Architecture",
        "State Management Mastery",
        "API Design and Versioning",
        "Full-Stack Type Safety",
    ],
    "Backend Developer": [
        "High-Throughput Service Architecture",
        "Async Event-Driven Systems",
        "Database Performance Optimization",
        "gRPC and Protocol Buffers mastery",
    ],
    "Data Engineer": [
        "Real-time Data Pipeline Construction",
        "Stream Processing Architecture",
        "Data Warehouse Optimization",
        "Big Data Tooling Mastery",
    ],
    "DevOps Engineer": [
        "CI/CD Pipeline Automation",
        "Infrastructure as Code Mastery",
        "Container Orchestration Scaling",
        "Observability and Incident Response",
    ],
}
