"""
Owner-Scoped Student Evidence Collector for AI Project Builder.

Reuses CareerVerse's existing `build_unified_candidate_profile` and persisted
models (`SkillIntelligenceCache`, `CareerRoadmap`, `TeachingProgress`,
`StudentTopicMastery`, `ProjectWorkspace`) while strictly separating:
- verified_evidence
- ai_generated_assessment
- self_reported
- missing_or_unavailable
"""

from dataclasses import dataclass, field
import logging
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.adaptive_dsa import StudentTopicMastery
from app.models.candidate_profile import CandidateProfile
from app.models.career_roadmap import CareerRoadmap
from app.models.github_profile import GitHubProfile
from app.models.github_repository import GitHubRepository
from app.models.interview_session import InterviewSession
from app.models.project_builder import ProjectWorkspace
from app.models.skill_intelligence_cache import SkillIntelligenceCache
from app.models.teaching_progress import TeachingProgress
from app.models.user import User
from app.schemas.project_builder import ProjectEvidenceReference
from app.services.project_builder.security import ensure_project_builder_tables, sanitize_untrusted_text
from app.services.unified_profile_service import build_unified_candidate_profile

logger = logging.getLogger("careerverse.project_builder.evidence")


@dataclass
class StudentProjectEvidence:
    target_role: Optional[str] = None
    verified_skills: List[str] = field(default_factory=list)
    self_reported_skills: List[str] = field(default_factory=list)
    github_repos: List[Dict[str, Any]] = field(default_factory=list)
    skill_gaps: List[str] = field(default_factory=list)
    previous_projects: List[str] = field(default_factory=list)
    active_projects: List[str] = field(default_factory=list)
    learning_progress: List[str] = field(default_factory=list)
    weak_dsa_topics: List[str] = field(default_factory=list)
    interview_signals: List[str] = field(default_factory=list)
    experience_summary: Optional[str] = None
    evidence_references: List[ProjectEvidenceReference] = field(default_factory=list)
    limitations: List[str] = field(default_factory=list)


def gather_student_project_evidence(
    db: Session,
    user: User,
    target_role_override: Optional[str] = None,
) -> StudentProjectEvidence:
    ensure_project_builder_tables()
    ev = StudentProjectEvidence()
    ev.target_role = (target_role_override or "").strip() or None

    # 1. Reuse existing Unified Profile service safely
    try:
        unified = build_unified_candidate_profile(db, user)
        for sk in unified.unified_skills or []:
            name = getattr(sk, "skill", None) or getattr(sk, "name", None)
            sources = [str(s).lower() for s in (getattr(sk, "sources", None) or [])]
            if not name:
                continue
            if any(src in ("github", "leetcode", "hackerrank", "verified") for src in sources):
                if name not in ev.verified_skills:
                    ev.verified_skills.append(name)
            else:
                if name not in ev.self_reported_skills:
                    ev.self_reported_skills.append(name)

        for proj in unified.projects or []:
            title = getattr(proj, "title", None) or getattr(proj, "name", None)
            if title and title not in ev.previous_projects:
                ev.previous_projects.append(sanitize_untrusted_text(title, 120))

        if unified.resume_summary:
            ev.evidence_references.append(
                ProjectEvidenceReference(
                    source_module="resume",
                    title="Parsed Resume & Unified Profile",
                    verification_tier="self_reported",
                    summary=sanitize_untrusted_text(
                        f"self_reported_skills={ev.self_reported_skills[:8]}, projects_listed={len(unified.projects or [])}",
                        260,
                    ),
                )
            )
    except Exception as exc:
        logger.warning("Unified profile fetch fell back gracefully: %s", exc)

    # Always enrich cleanly from CandidateProfile summary, skills, experience, and listed projects
    cp = db.query(CandidateProfile).filter(CandidateProfile.user_id == user.id).first()
    if cp:
        if cp.skills:
            for s in cp.skills[:15]:
                s_clean = (
                    str(s.get("skill") or s.get("name") or "").strip()
                    if isinstance(s, dict)
                    else str(s).strip()
                )
                if s_clean and s_clean not in ev.verified_skills and s_clean not in ev.self_reported_skills:
                    ev.self_reported_skills.append(s_clean)
        if cp.summary and not ev.experience_summary:
            ev.experience_summary = sanitize_untrusted_text(cp.summary, 280)
        if isinstance(cp.experience, list) and cp.experience:
            exp_titles = [
                sanitize_untrusted_text(
                    (e.get("role") or e.get("title") or str(e)) if isinstance(e, dict) else str(e),
                    80,
                )
                for e in cp.experience[:3]
                if isinstance(e, (dict, str)) and str(e).strip()
            ]
            if exp_titles:
                ev.experience_summary = (
                    (ev.experience_summary + " | " if ev.experience_summary else "")
                    + "Experience: " + ", ".join(exp_titles)
                )[:320]
        if isinstance(cp.projects, list):
            for p in cp.projects[:6]:
                ptitle = p.get("title") if isinstance(p, dict) else str(p)
                if ptitle and ptitle not in ev.previous_projects:
                    ev.previous_projects.append(sanitize_untrusted_text(ptitle, 120))

    # 2. GitHub Profile & Repositories (verified external metadata stored for current_user)
    gh_profile = db.query(GitHubProfile).filter(GitHubProfile.user_id == user.id).first()
    if gh_profile:
        repos = (
            db.query(GitHubRepository)
            .filter(GitHubRepository.github_profile_id == gh_profile.id)
            .order_by(GitHubRepository.stars.desc())
            .limit(8)
            .all()
        )
        for r in repos:
            repo_lang = r.language or ""
            if repo_lang and repo_lang not in ev.verified_skills:
                ev.verified_skills.append(repo_lang)
            ev.github_repos.append(
                {
                    "id": r.id,
                    "name": r.name,
                    "full_name": r.full_name,
                    "language": repo_lang,
                    "topics": r.topics or [],
                }
            )
        if repos:
            ev.evidence_references.append(
                ProjectEvidenceReference(
                    source_module="github",
                    record_id=str(gh_profile.id),
                    title=f"GitHub Repositories (@{gh_profile.username})",
                    verification_tier="verified_evidence",
                    summary=sanitize_untrusted_text(
                        f"{len(repos)} repos synced; languages/topics={[r.language for r in repos if r.language][:6]}",
                        260,
                    ),
                )
            )
    else:
        ev.limitations.append("GitHub: No connected GitHub profile found.")

    # 3. Existing Skill Intelligence / Gaps (ai_generated_assessment)
    skill_cache = (
        db.query(SkillIntelligenceCache)
        .filter(SkillIntelligenceCache.user_id == user.id)
        .order_by(SkillIntelligenceCache.updated_at.desc())
        .first()
    )
    if skill_cache and isinstance(skill_cache.payload, dict):
        if not ev.target_role and skill_cache.target_role_key and skill_cache.target_role_key != "general":
            ev.target_role = skill_cache.target_role_key
        missing = skill_cache.payload.get("missing_skills") or []
        for m in missing[:10]:
            label = m.get("skill") if isinstance(m, dict) else str(m)
            if label and label not in ev.skill_gaps:
                ev.skill_gaps.append(sanitize_untrusted_text(label, 80))
        if ev.skill_gaps:
            ev.evidence_references.append(
                ProjectEvidenceReference(
                    source_module="skill_gap",
                    record_id=str(skill_cache.id),
                    title="Skill Gap Intelligence",
                    verification_tier="ai_generated_assessment",
                    summary=sanitize_untrusted_text(
                        f"target_role={ev.target_role}, missing_skills={ev.skill_gaps[:6]}",
                        260,
                    ),
                )
            )

    # 4. Learning Roadmap & Teaching Progress
    roadmap = (
        db.query(CareerRoadmap)
        .filter(CareerRoadmap.user_id == user.id)
        .order_by(CareerRoadmap.updated_at.desc())
        .first()
    )
    if roadmap:
        if not ev.target_role and roadmap.target_role:
            ev.target_role = roadmap.target_role
        ev.learning_progress.append(
            f"Roadmap ({roadmap.target_role}): {roadmap.completed_milestones}/{roadmap.total_milestones} milestones"
        )
        ev.evidence_references.append(
            ProjectEvidenceReference(
                source_module="learning_roadmap",
                record_id=str(roadmap.id),
                title=f"Learning Roadmap ({roadmap.target_role})",
                verification_tier="self_reported",
                summary=f"completed={roadmap.completed_milestones}/{roadmap.total_milestones}",
            )
        )

    tp_rows = (
        db.query(TeachingProgress)
        .filter(TeachingProgress.candidate_id == user.id)
        .order_by(TeachingProgress.updated_at.desc())
        .limit(5)
        .all()
    )
    if tp_rows:
        topics = [f"{tp.lesson_id} ({tp.section_id}:{tp.status})" for tp in tp_rows]
        ev.learning_progress.extend(topics)
        ev.evidence_references.append(
            ProjectEvidenceReference(
                source_module="learning_studio",
                title="Teaching Studio Progress",
                verification_tier="self_reported",
                summary=sanitize_untrusted_text(", ".join(topics), 260),
            )
        )

    # 5. Verified Adaptive DSA topic weaknesses
    mastery_rows = (
        db.query(StudentTopicMastery)
        .filter(StudentTopicMastery.user_id == user.id)
        .all()
    )
    for row in mastery_rows:
        if row.attempts_count > 0 and row.verified_solved_count < row.attempts_count:
            ev.weak_dsa_topics.append(row.topic)
    if mastery_rows:
        ev.evidence_references.append(
            ProjectEvidenceReference(
                source_module="dsa_practice",
                title="Adaptive DSA Topic Mastery",
                verification_tier="verified_evidence",
                summary=f"topics_tracked={len(mastery_rows)}, weak_topics={ev.weak_dsa_topics[:5]}",
            )
        )

    # 6. Existing Project Workspaces (both completed and active/in-progress)
    user_workspaces = (
        db.query(ProjectWorkspace)
        .filter(ProjectWorkspace.user_id == user.id)
        .order_by(ProjectWorkspace.updated_at.desc())
        .all()
    )
    for ws in user_workspaces:
        if ws.status == "completed":
            if ws.title not in ev.previous_projects:
                ev.previous_projects.append(ws.title)
        elif ws.title not in ev.active_projects:
            ev.active_projects.append(ws.title)

    # 7. Recent Interview Sessions (role / focus topic / areas for improvement)
    interviews = (
        db.query(InterviewSession)
        .filter(InterviewSession.candidate_id == user.id)
        .order_by(InterviewSession.created_at.desc())
        .limit(3)
        .all()
    )
    for sess in interviews:
        if not ev.target_role and sess.target_role:
            ev.target_role = sess.target_role
        if sess.focus_topic and sess.focus_topic not in ev.interview_signals:
            ev.interview_signals.append(sanitize_untrusted_text(sess.focus_topic, 80))
        if isinstance(sess.final_report, dict):
            for wk in (sess.final_report.get("areas_for_improvement") or sess.final_report.get("weaknesses") or [])[:3]:
                wk_clean = sanitize_untrusted_text(str(wk), 80)
                if wk_clean and wk_clean not in ev.interview_signals:
                    ev.interview_signals.append(wk_clean)
    if interviews:
        ev.evidence_references.append(
            ProjectEvidenceReference(
                source_module="interview",
                title="Interview Performance Signals",
                verification_tier="ai_generated_assessment",
                summary=sanitize_untrusted_text(
                    f"sessions={len(interviews)}, focus={ev.interview_signals[:4]}",
                    240,
                ),
            )
        )

    if not ev.verified_skills and not ev.self_reported_skills:
        ev.limitations.append(
            "Profile/Resume: Limited skill evidence available; upload a resume or connect GitHub for stronger personalization."
        )
    if not ev.skill_gaps:
        ev.limitations.append(
            "Skill Gap Intelligence: No stored skill-gap report found yet; using profile skills and target role directly."
        )
    if not ev.target_role:
        ev.limitations.append("Target Role: No target career role specified on profile or request.")

    return ev
