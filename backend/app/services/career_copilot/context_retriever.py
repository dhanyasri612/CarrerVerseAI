"""
Source-Aware, Owner-Scoped Context Retriever for CareerVerse Copilot.

Reuses existing CareerVerse SQL models, ChromaDB vector stores, Neo4j knowledge graph,
and domain services while retrieving ONLY sources selected by the IntentPlan.
Never exposes hidden test cases, reference solutions, passwords, tokens, or other users' data.
"""

from dataclasses import dataclass, field
import logging
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.adaptive_dsa import AdaptiveDsaAttempt, AdaptiveDsaProblem, StudentTopicMastery
from app.models.candidate_profile import CandidateProfile
from app.models.career_intelligence import CareerIntelligenceReport
from app.models.career_roadmap import CareerRoadmap, RoadmapMilestone, RoadmapVersion
from app.models.course_document import CourseDocument
from app.models.dsa_studio import CandidateProblemStatus, PlatformProblemCatalogue, PlatformSyncLog
from app.models.github_profile import GitHubProfile
from app.models.github_repository import GitHubRepository
from app.models.github_repository_document import GitHubRepositoryDocument
from app.models.hackerrank_profile import HackerRankProfile
from app.models.interview_session import InterviewSession
from app.models.leetcode_profile import LeetCodeProfile
from app.models.parsed_resume import ParsedResume
from app.models.profile_quiz_session import ProfileQuizSession
from app.models.resume import Resume
from app.models.skill_intelligence_cache import SkillIntelligenceCache
from app.models.teaching_progress import TeachingProgress
from app.models.user import User
from app.schemas.career_copilot import EvidenceReference
from app.services.career_copilot.intent_router import IntentPlan
from app.services.career_copilot.response_grounding import sanitize_untrusted_text

logger = logging.getLogger("careerverse.copilot.retriever")


@dataclass
class RetrievedStudentContext:
    evidence_references: List[EvidenceReference] = field(default_factory=list)
    context_blocks: List[str] = field(default_factory=list)
    relevant_sources: List[str] = field(default_factory=list)
    limitations: List[str] = field(default_factory=list)
    provenance_counts: Dict[str, int] = field(
        default_factory=lambda: {
            "verified_evidence": 0,
            "self_reported": 0,
            "ai_generated_assessment": 0,
            "missing_or_unavailable": 0,
        }
    )
    sources_queried: List[str] = field(default_factory=list)
    sources_skipped: List[str] = field(default_factory=list)


def _topic_matches(text: str, topic_filters: List[str]) -> bool:
    if not topic_filters:
        return True
    low = (text or "").lower()
    return any(tf in low for tf in topic_filters)


def _add_ref(
    ctx: RetrievedStudentContext,
    source_module: str,
    title: str,
    tier: str,
    summary: str,
    record_id: Optional[str] = None,
    timestamp: Optional[str] = None,
) -> None:
    clean_summary = sanitize_untrusted_text(summary, max_len=450)
    clean_title = sanitize_untrusted_text(title, max_len=140)
    ctx.evidence_references.append(
        EvidenceReference(
            source_module=source_module,
            record_id=record_id,
            title=clean_title,
            verification_tier=tier,  # type: ignore[arg-type]
            summary=clean_summary,
            timestamp=timestamp,
        )
    )
    ctx.provenance_counts[tier] = ctx.provenance_counts.get(tier, 0) + 1
    if tier != "missing_or_unavailable" and source_module not in ctx.relevant_sources:
        ctx.relevant_sources.append(source_module)
    if tier != "missing_or_unavailable":
        ctx.context_blocks.append(f"[{source_module} | {tier}] {clean_title}: {clean_summary}")


def _retrieve_dsa_practice(db: Session, user: User, topics: List[str], ctx: RetrievedStudentContext) -> None:
    mastery_rows = (
        db.query(StudentTopicMastery)
        .filter(StudentTopicMastery.user_id == user.id)
        .all()
    )
    attempts = (
        db.query(AdaptiveDsaAttempt, AdaptiveDsaProblem.title, AdaptiveDsaProblem.topic, AdaptiveDsaProblem.difficulty, AdaptiveDsaProblem.pattern)
        .join(AdaptiveDsaProblem, AdaptiveDsaAttempt.problem_id == AdaptiveDsaProblem.id)
        .filter(AdaptiveDsaAttempt.user_id == user.id, AdaptiveDsaProblem.user_id == user.id)
        .order_by(AdaptiveDsaAttempt.created_at.desc())
        .limit(20)
        .all()
    )
    studio_solved = (
        db.query(CandidateProblemStatus, PlatformProblemCatalogue)
        .join(PlatformProblemCatalogue, CandidateProblemStatus.problem_id == PlatformProblemCatalogue.id)
        .filter(CandidateProblemStatus.user_id == user.id)
        .order_by(CandidateProblemStatus.updated_at.desc())
        .limit(25)
        .all()
    )

    matched_mastery = [m for m in mastery_rows if _topic_matches(m.topic, topics)] or mastery_rows[:8]
    matched_attempts = [a for a in attempts if _topic_matches(f"{a[1]} {a[2]} {a[4]}", topics)] or attempts[:8]
    matched_studio = [s for s in studio_solved if _topic_matches(f"{s[1].title} {s[1].topic}", topics)] or studio_solved[:8]

    if not matched_mastery and not matched_attempts and not matched_studio:
        ctx.limitations.append("DSA Practice: No recorded adaptive DSA attempts or topic mastery rows found.")
        ctx.provenance_counts["missing_or_unavailable"] += 1
        return

    for m in matched_mastery[:6]:
        _add_ref(
            ctx,
            "dsa_practice",
            f"Topic Mastery — {m.topic}",
            "verified_evidence",
            (
                f"level={m.level}, confidence={round(m.confidence, 2)}, "
                f"verified_solved={m.verified_solved_count}, attempts={m.attempts_count}, "
                f"difficulty={m.current_difficulty}, weak_patterns={m.weak_patterns_json or []}"
            ),
            record_id=str(m.id),
            timestamp=m.last_practiced_at.isoformat() if m.last_practiced_at else None,
        )

    for att, title, topic, diff, pattern in matched_attempts[:8]:
        eval_notes = ""
        if isinstance(att.evaluation_json, dict):
            mistakes = att.evaluation_json.get("incorrect_concepts") or att.evaluation_json.get("next_steps") or []
            if mistakes:
                eval_notes = f"; notes={mistakes[:2]}"
        # Strictly exclude hidden tests and reference solution
        _add_ref(
            ctx,
            "dsa_practice",
            f"Attempt: {title} ({topic}, {diff})",
            "verified_evidence",
            (
                f"verdict={att.verdict}, passed={att.passed_count}/{att.total_count}, "
                f"hints_used={att.hints_used}, pattern={pattern}{eval_notes}"
            ),
            record_id=str(att.id),
            timestamp=att.created_at.isoformat() if att.created_at else None,
        )

    for st, cat in matched_studio[:6]:
        tier = "verified_evidence" if st.solved_source in ("careerverse_sandbox", "leetcode_recent") else "self_reported"
        _add_ref(
            ctx,
            "dsa_practice",
            f"{cat.platform} Problem: {cat.title} ({cat.topic})",
            tier,
            f"status={st.status}, revision={st.revision_status}, source={st.solved_source or 'platform'}",
            record_id=str(st.id),
        )


def _retrieve_leetcode_and_hackerrank(db: Session, user: User, sources: List[str], ctx: RetrievedStudentContext) -> None:
    if "leetcode" in sources:
        lc = db.query(LeetCodeProfile).filter(LeetCodeProfile.user_id == user.id).first()
        sync = (
            db.query(PlatformSyncLog)
            .filter(PlatformSyncLog.user_id == user.id, PlatformSyncLog.platform == "LeetCode")
            .order_by(PlatformSyncLog.synced_at.desc())
            .first()
        )
        if lc:
            tier = "verified_evidence" if (sync and sync.verified_solved_count > 0) else "self_reported"
            _add_ref(
                ctx,
                "leetcode",
                f"LeetCode (@{lc.username})",
                tier,
                (
                    f"total_solved={lc.total_solved or 0} (easy={lc.easy_solved or 0}, "
                    f"medium={lc.medium_solved or 0}, hard={lc.hard_solved or 0}), "
                    f"sync_completeness={sync.history_completeness if sync else 'aggregate_only'}"
                ),
                record_id=str(lc.id),
                timestamp=lc.updated_at.isoformat() if lc.updated_at else None,
            )
        else:
            ctx.limitations.append("LeetCode: No connected LeetCode profile found.")
            ctx.provenance_counts["missing_or_unavailable"] += 1

    if "hackerrank" in sources:
        hr = db.query(HackerRankProfile).filter(HackerRankProfile.user_id == user.id).first()
        if hr:
            _add_ref(
                ctx,
                "hackerrank",
                f"HackerRank (@{hr.username})",
                "self_reported",
                f"total_solved={hr.total_solved or 0}, skills={hr.skills or []}",
                record_id=str(hr.id),
                timestamp=hr.updated_at.isoformat() if hr.updated_at else None,
            )
        else:
            ctx.limitations.append("HackerRank: No connected HackerRank profile found.")
            ctx.provenance_counts["missing_or_unavailable"] += 1


def _retrieve_interviews(db: Session, user: User, topics: List[str], ctx: RetrievedStudentContext) -> None:
    sessions = (
        db.query(InterviewSession)
        .filter(InterviewSession.candidate_id == user.id)
        .order_by(InterviewSession.created_at.desc())
        .limit(8)
        .all()
    )
    if not sessions:
        ctx.limitations.append("Interview Studio: No recorded mock interview sessions found.")
        ctx.provenance_counts["missing_or_unavailable"] += 1
        return

    matched = [
        s for s in sessions
        if _topic_matches(f"{s.focus_topic or ''} {s.interview_mode} {s.target_role or ''}", topics)
    ] or sessions[:4]

    for s in matched[:4]:
        turns = s.transcript if isinstance(s.transcript, list) else []
        answered_turns = [t for t in turns if isinstance(t, dict) and str(t.get("answer") or "").strip()]
        feedback_snippets: List[str] = []
        for t in answered_turns[-3:]:
            ev = t.get("evaluation") if isinstance(t.get("evaluation"), dict) else {}
            if ev:
                feedback_snippets.append(
                    f"score={ev.get('score')}, gaps={ev.get('incorrect_concepts') or ev.get('improvements') or []}"
                )
        final_summary = ""
        if isinstance(s.final_report, dict) and s.final_report.get("overall_interview_summary"):
            final_summary = f"; report={s.final_report.get('overall_interview_summary')}"
        _add_ref(
            ctx,
            "interview_studio",
            f"Interview ({s.interview_mode} · {s.target_role or 'General'})",
            "ai_generated_assessment",
            (
                f"status={s.status}, answered_turns={len(answered_turns)}, "
                f"evaluations=[{'; '.join(feedback_snippets) or 'none'}]{final_summary}"
            ),
            record_id=s.session_id,
            timestamp=s.created_at.isoformat() if s.created_at else None,
        )


def _retrieve_learning(db: Session, user: User, sources: List[str], topics: List[str], ctx: RetrievedStudentContext) -> None:
    if "learning_studio" in sources:
        progress_rows = (
            db.query(TeachingProgress)
            .filter(TeachingProgress.candidate_id == user.id)
            .order_by(TeachingProgress.updated_at.desc())
            .limit(12)
            .all()
        )
        matched_prog = [p for p in progress_rows if _topic_matches(f"{p.section_id} {p.lesson_id}", topics)] or progress_rows[:5]
        for p in matched_prog[:5]:
            _add_ref(
                ctx,
                "learning_studio",
                f"Lesson {p.lesson_id} ({p.section_id})",
                "ai_generated_assessment" if p.assessment_score is not None else "verified_evidence",
                f"status={p.status}, stage={p.current_stage}, score={p.assessment_score}, hints_used={p.hints_used}",
                record_id=str(p.id),
                timestamp=p.updated_at.isoformat() if p.updated_at else None,
            )
        course_docs = (
            db.query(CourseDocument)
            .filter(CourseDocument.user_id == user.id)
            .order_by(CourseDocument.updated_at.desc())
            .limit(5)
            .all()
        )
        for cd in course_docs:
            _add_ref(
                ctx,
                "learning_studio",
                f"Uploaded Course Material: {cd.original_filename}",
                "self_reported",
                f"type={cd.file_type}, status={cd.status}, chunks={cd.total_chunks}",
                record_id=str(cd.id),
            )
        if not matched_prog and not course_docs:
            ctx.limitations.append("Learning Studio: No lesson progress or uploaded course materials found.")
            ctx.provenance_counts["missing_or_unavailable"] += 1

    if "learning_roadmap" in sources:
        roadmaps = (
            db.query(CareerRoadmap)
            .filter(CareerRoadmap.user_id == user.id)
            .order_by(CareerRoadmap.updated_at.desc())
            .limit(3)
            .all()
        )
        if not roadmaps:
            ctx.limitations.append("Learning Roadmap: No personalized career roadmap found.")
            ctx.provenance_counts["missing_or_unavailable"] += 1
            return

        for rm in roadmaps[:2]:
            active_ver = (
                db.query(RoadmapVersion)
                .filter(RoadmapVersion.roadmap_id == rm.id)
                .order_by(RoadmapVersion.version_number.desc())
                .first()
            )
            ms_summary = ""
            if active_ver:
                milestones = (
                    db.query(RoadmapMilestone)
                    .filter(RoadmapMilestone.version_id == active_ver.id)
                    .order_by(RoadmapMilestone.stage_order.asc())
                    .limit(6)
                    .all()
                )
                ms_list = [f"{m.title} [{m.status}]" for m in milestones]
                ms_summary = f"; milestones={ms_list}"
            _add_ref(
                ctx,
                "learning_roadmap",
                f"Roadmap: {rm.target_role} (v{rm.current_version})",
                "ai_generated_assessment",
                f"completed={rm.completed_milestones}/{rm.total_milestones}{ms_summary}",
                record_id=str(rm.id),
                timestamp=rm.updated_at.isoformat() if rm.updated_at else None,
            )


def _retrieve_career_intel_and_compass(
    db: Session,
    user: User,
    sources: List[str],
    target_role: Optional[str],
    ctx: RetrievedStudentContext,
) -> None:
    if "career_intelligence" in sources:
        reports = (
            db.query(CareerIntelligenceReport)
            .filter(CareerIntelligenceReport.user_id == user.id)
            .order_by(CareerIntelligenceReport.created_at.desc())
            .limit(3)
            .all()
        )
        if reports:
            for r in reports[:2]:
                rep = r.report_json if isinstance(r.report_json, dict) else {}
                gaps = rep.get("skill_gaps") or rep.get("priority_gaps") or []
                strengths = rep.get("verified_strengths") or rep.get("strengths") or []
                _add_ref(
                    ctx,
                    "career_intelligence",
                    f"Career Intelligence Report ({r.target_role or 'General'})",
                    "ai_generated_assessment",
                    (
                        f"profile_completeness={r.profile_completeness_pct}%, "
                        f"evidence_coverage={r.evidence_coverage_pct}%, "
                        f"strengths={str(strengths)[:140]}, gaps={str(gaps)[:140]}"
                    ),
                    record_id=r.id,
                    timestamp=r.created_at.isoformat() if r.created_at else None,
                )
        else:
            cached = (
                db.query(SkillIntelligenceCache)
                .filter(SkillIntelligenceCache.user_id == user.id)
                .order_by(SkillIntelligenceCache.updated_at.desc())
                .first()
            )
            if cached and isinstance(cached.payload, dict):
                _add_ref(
                    ctx,
                    "career_intelligence",
                    f"Skill Intelligence ({cached.target_role_key})",
                    "ai_generated_assessment",
                    str(cached.payload)[:300],
                    record_id=str(cached.id),
                )
            else:
                ctx.limitations.append("Career Intelligence: No Career Intelligence report generated yet.")
                ctx.provenance_counts["missing_or_unavailable"] += 1

    if "career_compass" in sources:
        quizzes = (
            db.query(ProfileQuizSession)
            .filter(ProfileQuizSession.candidate_id == user.id)
            .order_by(ProfileQuizSession.created_at.desc())
            .limit(2)
            .all()
        )
        if quizzes:
            for q in quizzes[:1]:
                _add_ref(
                    ctx,
                    "career_compass",
                    f"Career Compass Assessment ({q.status})",
                    "self_reported",
                    f"answers_recorded={len(q.answers or [])}, result={str(q.result or {})[:220]}",
                    record_id=q.session_id,
                    timestamp=q.created_at.isoformat() if q.created_at else None,
                )
        else:
            ctx.limitations.append("Career Compass: No Career Compass quiz session recorded yet.")
            ctx.provenance_counts["missing_or_unavailable"] += 1

    if target_role:
        try:
            from app.ai.agents.role_requirements import get_role_requirements

            req = get_role_requirements(target_role)
            if req:
                _add_ref(
                    ctx,
                    "career_intelligence",
                    f"Role Benchmark: {target_role}",
                    "verified_evidence",
                    f"expected_requirements={str(req)[:300]}",
                )
        except Exception:
            pass


def _retrieve_resume_and_github(db: Session, user: User, sources: List[str], ctx: RetrievedStudentContext) -> None:
    if "resume" in sources:
        cp = db.query(CandidateProfile).filter(CandidateProfile.user_id == user.id).first()
        latest_resume = (
            db.query(Resume)
            .filter(Resume.user_id == user.id)
            .order_by(Resume.id.desc())
            .first()
        )
        parsed = (
            db.query(ParsedResume)
            .filter(ParsedResume.resume_id == latest_resume.id)
            .first()
            if latest_resume
            else None
        )
        if parsed or cp:
            skills = (parsed.skills if parsed and parsed.skills else None) or (cp.skills if cp else None) or []
            exps = (parsed.experience if parsed and parsed.experience else None) or (cp.experience if cp else None) or []
            projs = (parsed.projects if parsed and parsed.projects else None) or (cp.projects if cp else None) or []
            _add_ref(
                ctx,
                "resume",
                f"Resume & Candidate Profile ({latest_resume.file_name if latest_resume else 'Profile'})",
                "self_reported",
                f"skills={str(skills)[:150]}, experience_count={len(exps)}, projects_count={len(projs)}",
                record_id=str(latest_resume.id if latest_resume else cp.id),
            )
        else:
            ctx.limitations.append("Resume: No uploaded resume or candidate profile found.")
            ctx.provenance_counts["missing_or_unavailable"] += 1

    if "github" in sources:
        gp = db.query(GitHubProfile).filter(GitHubProfile.user_id == user.id).first()
        if not gp:
            ctx.limitations.append("GitHub: No connected GitHub account found.")
            ctx.provenance_counts["missing_or_unavailable"] += 1
            return

        repos = (
            db.query(GitHubRepository)
            .filter(GitHubRepository.github_profile_id == gp.id)
            .order_by(GitHubRepository.stars.desc())
            .limit(6)
            .all()
        )
        _add_ref(
            ctx,
            "github",
            f"GitHub (@{gp.username})",
            "verified_evidence",
            f"total_repos={gp.total_repositories or len(repos)}, stars={gp.total_stars or 0}, languages={gp.languages or []}",
            record_id=str(gp.id),
        )
        for repo in repos[:4]:
            doc = (
                db.query(GitHubRepositoryDocument)
                .filter(GitHubRepositoryDocument.github_repository_id == repo.id)
                .first()
            )
            doc_note = f"; doc={sanitize_untrusted_text(doc.content, 120)}" if doc and doc.content else ""
            _add_ref(
                ctx,
                "github",
                f"Repository: {repo.name}",
                "verified_evidence",
                f"language={repo.language}, stars={repo.stars}, topics={repo.topics or []}{doc_note}",
                record_id=str(repo.id),
            )


def _retrieve_vector_and_graph(
    user: User,
    query: str,
    sources: List[str],
    include_semantic: bool,
    include_graph: bool,
    ctx: RetrievedStudentContext,
) -> None:
    if include_semantic and "chromadb" in sources:
        found_vec = False
        try:
            from app.ai.vector_store.semantic_search import semantic_search_engine

            sem = semantic_search_engine.search_candidates(
                query=query,
                top_k=3,
                where={"candidate_id": int(user.id)},
                owner_candidate_id=int(user.id),
            )
            for item in sem.results or []:
                if int(item.candidate_id) == int(user.id):
                    found_vec = True
                    _add_ref(
                        ctx,
                        "chromadb",
                        f"Semantic Profile Match (sim={item.similarity_score})",
                        "self_reported",
                        sanitize_untrusted_text(item.document, 240),
                        record_id=str(item.id),
                    )
        except Exception as exc:
            logger.info("Copilot semantic_search_engine skipped: %s", exc)

        try:
            from app.services.course_document_service import search_course_materials

            c_docs = search_course_materials(query=query, user_id=int(user.id), top_k=3)
            for cd in c_docs or []:
                found_vec = True
                _add_ref(
                    ctx,
                    "chromadb",
                    f"Course Doc Match: {getattr(cd, 'filename', 'Document')} p.{getattr(cd, 'page_number', 1)}",
                    "self_reported",
                    sanitize_untrusted_text(getattr(cd, "content", ""), 220),
                    record_id=str(getattr(cd, "document_id", "")),
                )
        except Exception as exc:
            logger.info("Copilot course document Chroma search skipped: %s", exc)

        if not found_vec:
            ctx.limitations.append("ChromaDB: No semantic embeddings matched this query for your account.")
            ctx.provenance_counts["missing_or_unavailable"] += 1

    if include_graph and "knowledge_graph" in sources:
        try:
            from app.ai.knowledge_graph.graph_queries import candidate_graph_queries

            subgraph = candidate_graph_queries.get_candidate_subgraph(int(user.id))
            if subgraph and (subgraph.skills or subgraph.projects):
                skill_names = [s.name for s in (subgraph.skills or [])[:8]]
                proj_names = [p.title for p in (subgraph.projects or [])[:4]]
                is_live_neo4j = bool(getattr(candidate_graph_queries.client, "is_connected", lambda: False)())
                _add_ref(
                    ctx,
                    "knowledge_graph",
                    "Candidate Knowledge Graph" + (" (Neo4j)" if is_live_neo4j else " (SQL Fallback)"),
                    "verified_evidence" if is_live_neo4j else "self_reported",
                    f"connected_skills={skill_names}, connected_projects={proj_names}",
                    record_id=str(user.id),
                )
                if not is_live_neo4j:
                    ctx.limitations.append("Neo4j Knowledge Graph is offline; used SQL candidate subgraph fallback.")
            else:
                ctx.limitations.append("Knowledge Graph: No skill/project graph nodes found for your account.")
                ctx.provenance_counts["missing_or_unavailable"] += 1
        except Exception as exc:
            logger.warning("Knowledge graph retrieval error: %s", exc)
            ctx.limitations.append("Knowledge Graph unavailable for this request.")
            ctx.provenance_counts["missing_or_unavailable"] += 1


def retrieve_student_context(
    db: Session,
    user: User,
    message: str,
    intent_plan: IntentPlan,
    include_semantic: bool = True,
    include_graph: bool = True,
) -> RetrievedStudentContext:
    """
    Executes intent-scoped, strictly owner-filtered retrieval across CareerVerse sources.
    """
    from app.services.career_copilot.intent_router import ALL_SUPPORTED_SOURCES

    ctx = RetrievedStudentContext()
    sources = list(intent_plan.sources)
    ctx.sources_queried = sources
    ctx.sources_skipped = [s for s in ALL_SUPPORTED_SOURCES if s not in sources]

    if not intent_plan.requires_personal_context or not sources:
        return ctx

    if "dsa_practice" in sources:
        _retrieve_dsa_practice(db, user, intent_plan.topic_filters, ctx)
    if "leetcode" in sources or "hackerrank" in sources:
        _retrieve_leetcode_and_hackerrank(db, user, sources, ctx)
    if "interview_studio" in sources:
        _retrieve_interviews(db, user, intent_plan.topic_filters, ctx)
    if "learning_studio" in sources or "learning_roadmap" in sources:
        _retrieve_learning(db, user, sources, intent_plan.topic_filters, ctx)
    if "career_intelligence" in sources or "career_compass" in sources or intent_plan.target_role_hint:
        _retrieve_career_intel_and_compass(db, user, sources, intent_plan.target_role_hint, ctx)
    if "resume" in sources or "github" in sources:
        _retrieve_resume_and_github(db, user, sources, ctx)
    if "chromadb" in sources or "knowledge_graph" in sources:
        _retrieve_vector_and_graph(user, message, sources, include_semantic, include_graph, ctx)

    return ctx
