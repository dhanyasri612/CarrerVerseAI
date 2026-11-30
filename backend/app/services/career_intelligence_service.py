import json
import logging
import secrets
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.ai.providers.factory import get_model_provider
from app.models.adaptive_dsa import AdaptiveDsaAttempt, StudentTopicMastery
from app.models.career_intelligence import CareerIntelligenceReport
from app.models.career_roadmap import CareerRoadmap
from app.models.interview_session import InterviewSession
from app.models.user import User
from app.services.unified_profile_service import build_unified_candidate_profile

logger = logging.getLogger("careerverse.career_intelligence")

METHODOLOGY_VERSION = "v2.0"

ROLE_COMPETENCY_BENCHMARKS: Dict[str, Dict[str, List[str]]] = {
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
    if not dt:
        return None
    if isinstance(dt, str):
        return dt
    if isinstance(dt, datetime):
        return dt.isoformat()
    return str(dt)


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

    # Extract normalized skills and their evidence counts
    unified_skills = unified.unified_skills or []
    verified_skills: List[Dict[str, Any]] = []
    unverified_skills: List[Dict[str, Any]] = []
    skill_names_lower: set[str] = set()

    for sk in unified_skills:
        name = sk.skill_name
        skill_names_lower.add(_norm(name))
        sources = [ev.source for ev in (sk.evidence or [])]
        # Skills backed by GitHub, LeetCode, HackerRank, Certification, or Parsed Resume are verified signals
        is_verified = any(
            s in ("github", "leetcode", "hackerrank", "certification", "resume")
            for s in sources
        )
        entry = {
            "name": name,
            "category": sk.category,
            "confidence": round(float(sk.confidence or 0.0), 2),
            "sources": sources,
            "verified": is_verified,
        }
        if is_verified:
            verified_skills.append(entry)
        else:
            unverified_skills.append(entry)

    # Resume source
    rs = unified.resume_summary
    resume_available = bool(rs and rs.uploaded)
    resume_source = {
        "source": "Resume",
        "key": "resume",
        "information": "Skills and experience",
        "available": resume_available,
        "status": "Synced" if resume_available else "Unavailable",
        "last_updated": _iso_or_none(rs.latest_uploaded_at if rs else None),
        "verified_count": (rs.parsed_skills_count or 0) if resume_available else 0,
        "summary": (
            f"{rs.total_resumes} uploaded, {rs.parsed_skills_count} parsed skills"
            if resume_available
            else "No uploaded resume found"
        ),
    }

    # GitHub source
    gh = unified.github_summary
    gh_available = bool(gh and gh.connected)
    gh_repos = [
        {
            "title": p.title,
            "description": (p.description or "")[:180],
            "technologies": p.technologies or [],
            "url": p.url,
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
        "last_updated": _iso_or_none(gh.last_synced_at if gh else None),
        "verified_count": (gh.public_repos or 0) if gh_available else 0,
        "summary": (
            f"@{gh.username}: {gh.public_repos} repos, top languages {', '.join((gh.top_languages or [])[:3]) or 'N/A'}"
            if gh_available
            else "GitHub account not connected"
        ),
    }

    # LeetCode source
    lc = unified.leetcode_summary
    lc_available = bool(lc and lc.connected)
    leetcode_source = {
        "source": "LeetCode",
        "key": "leetcode",
        "information": "Solved problems and topic strengths",
        "available": lc_available,
        "status": "Synced" if lc_available else "Unavailable",
        "last_updated": _iso_or_none(lc.last_synced_at if lc else None),
        "verified_count": (lc.total_solved or 0) if lc_available else 0,
        "summary": (
            f"{lc.total_solved} solved (E:{lc.easy_solved} M:{lc.medium_solved} H:{lc.hard_solved})"
            if lc_available
            else "LeetCode account not connected"
        ),
    }

    # HackerRank source
    hr = unified.hackerrank_summary
    hr_available = bool(hr and hr.connected)
    hackerrank_source = {
        "source": "HackerRank",
        "key": "hackerrank",
        "information": "Solved problems and domain performance",
        "available": hr_available,
        "status": "Synced" if hr_available else "Unavailable",
        "last_updated": _iso_or_none(hr.last_synced_at if hr else None),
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
    profile_comp_pct = float(unified.profile_completeness.overall_score if unified.profile_completeness else 0.0)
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
    if lc_available and lc.topics:
        for t in (lc.topics or [])[:8]:
            tname = t.get("topic") if isinstance(t, dict) else str(t)
            if tname and tname not in strong_dsa:
                strong_dsa.append(tname)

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
            {"title": p.title, "description": (p.description or "")[:180], "technologies": p.technologies or [], "source": p.source}
            for p in (unified.projects or [])[:8]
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
            "hackerrank_connected": hr_available,
            "hackerrank_total": hr.total_solved if hr_available else 0,
            "adaptive_attempts": len(dsa_attempts),
            "strong_topics": strong_dsa[:8],
            "weak_topics": weak_dsa[:8],
        },
        "interview_summary": {
            "completed_count": len(completed_interviews),
            "average_score": avg_iv_score,
            "strengths": interview_strengths,
            "weaknesses": interview_weaknesses,
        },
        "roadmap_summary": {
            "has_roadmap": rm_available,
            "target_role": latest_rm.target_role if latest_rm else None,
            "completed_milestones": latest_rm.completed_milestones if latest_rm else 0,
            "total_milestones": latest_rm.total_milestones if latest_rm else 0,
        },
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
            "description": "Complete 10 targeted problems in the AI Adaptive DSA Practice Room focusing on weak/unpractised topics.",
            "priority": "High",
            "expected_outcome": "Verified sandbox submissions and increased topic mastery confidence.",
            "related_skill": "Data Structures & Algorithms",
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


def generate_career_intelligence_report(
    db: Session,
    user: User,
    target_role: Optional[str] = None,
    language: str = "en",
) -> CareerIntelligenceReport:
    """Collect real evidence, analyze readiness/gaps, generate & persist CareerIntelligenceReport."""
    evidence = collect_profile_evidence(db, user)
    resolved_role = (
        (target_role or "").strip()
        or evidence["roadmap_summary"].get("target_role")
        or "Software Engineer"
    )
    resolved_lang = (language or "en").strip().lower() or "en"

    role_eval = evaluate_role_readiness(evidence, resolved_role)
    skill_gaps = evaluate_skill_gaps(evidence, resolved_role)
    sections = _build_deterministic_report_sections(evidence, role_eval, skill_gaps, resolved_role)
    sections, llm_used = _enrich_with_llm(evidence, sections, resolved_role, resolved_lang)

    # Strip internal lookup sets before persisting
    clean_evidence = {k: v for k, v in evidence.items() if k != "skill_names_lower"}

    report_payload = {
        "methodology_version": METHODOLOGY_VERSION,
        "generated_at": datetime.utcnow().isoformat(),
        "target_role": resolved_role,
        "language": resolved_lang,
        "llm_enriched": llm_used,
        "student": clean_evidence["student"],
        "profile_evidence": clean_evidence,
        "executive_summary": sections["executive_summary"],
        "verified_facts": sections["verified_facts"],
        "inferences": sections["inferences"],
        "missing_information": sections["missing_information"],
        "role_readiness": role_eval,
        "skill_gaps": skill_gaps,
        "recommendations": sections["recommendations"],
        "plan_30_60_90": sections["plan_30_60_90"],
        "conclusion": sections["conclusion"],
    }

    title = f"{resolved_role} Career Intelligence Report ({datetime.utcnow().strftime('%b %d, %Y')})"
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
    return {
        "id": row.id,
        "title": row.title,
        "target_role": row.target_role,
        "language": row.language,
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
