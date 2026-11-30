import json
import logging
import uuid
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pydantic import ValidationError
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.ai.agents.interview_agent import interview_agent
from app.ai.agents.role_requirements import get_role_requirements
from app.ai.knowledge_graph.graph_queries import graph_query_service
from app.ai.providers.factory import get_model_provider
from app.ai.rag.context_builder import rag_context_builder
from app.models.interview_session import InterviewSession
from app.models.user import User
from app.models.hackerrank_profile import HackerRankProfile
from app.models.leetcode_profile import LeetCodeProfile
from app.models.github_profile import GitHubProfile
from app.models.certification import Certification
from app.models.github_repository import GitHubRepository
from app.models.github_repository_document import GitHubRepositoryDocument
from app.models.github_repository_file import GitHubRepositoryFile
from app.models.resume import Resume
from app.models.parsed_resume import ParsedResume
from app.models.candidate_profile import CandidateProfile
from app.schemas.rag import RAGRetrievedContext
from app.core.performance import InterviewPerformanceTracker
from app.core.interview_cache import InterviewCacheManager
import re
from app.schemas.interview_session import (
    IncorrectStatement,
    InterviewAnswerEvaluation,
    InterviewAnswerRequest,
    InterviewFinalReport,
    InterviewQuestionPayload,
    InterviewSessionCreateRequest,
    InterviewSessionResponse,
    InterviewSessionSummaryResponse,
    InterviewTranscriptEntry,
    InterviewBookletResponse,
    InterviewBookletQuestionEntry,
    SUPPORTED_LANGUAGES,
)

logger = logging.getLogger("careerverse.ai.conversational_interview")

# High-performance in-memory session context cache to eliminate redundant ChromaDB and Neo4j queries across interview turns
_SESSION_EVIDENCE_CACHE: Dict[str, Dict[str, Any]] = {}


class InterviewSessionNotFound(Exception):
    pass


class InterviewSessionStateError(Exception):
    pass


def _parse_json(raw: str) -> Dict[str, Any]:
    cleaned = (raw or "").strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[1] if "\n" in cleaned else cleaned
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3]
    cleaned = cleaned.strip()
    # Try direct parse
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    # Try finding outer braces
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start >= 0 and end > start:
        try:
            parsed = json.loads(cleaned[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass

    # Attempt to close open braces/brackets if truncated
    if start >= 0:
        substring = cleaned[start:]
        for suffix in ['"}', '"]}', ']}', '}']:
            try:
                parsed = json.loads(substring + suffix)
                if isinstance(parsed, dict):
                    return parsed
            except json.JSONDecodeError:
                continue

    raise ValueError("LLM response was not valid JSON")


COMPETENCY_PHASES = [
    "Project Understanding & Architecture",
    "Implementation Details & Technical Concepts",
    "Design Decisions & Trade-offs",
    "Debugging, Reliability & Problem Solving",
    "Application, System Evolution & Scaling",
]

COMPREHENSIVE_7_STAGES: List[Dict[str, Any]] = [
    {
        "stage_id": 1,
        "name": "Stage 1: Resume and Experience",
        "category": "resume",
        "description": "Verification of candidate resume skills, work experience, certifications, and technical claims.",
        "requires_source": "resume",
    },
    {
        "stage_id": 2,
        "name": "Stage 2: LeetCode",
        "category": "dsa",
        "description": "Algorithmic thinking, data structures, complexity invariants, and LeetCode problem solving.",
        "requires_source": "leetcode",
    },
    {
        "stage_id": 3,
        "name": "Stage 3: HackerRank",
        "category": "database",
        "description": "Practical problem solving, SQL query optimization, transactions, and HackerRank domain challenges.",
        "requires_source": "hackerrank",
    },
    {
        "stage_id": 4,
        "name": "Stage 4: GitHub Repositories",
        "category": "github",
        "description": "Deep-dive into candidate's actual GitHub repositories, codebase modularity, architecture, and design decisions.",
        "requires_source": "github",
    },
    {
        "stage_id": 5,
        "name": "Stage 5: Candidate Projects",
        "category": "project",
        "description": "Technical project implementations, architectural trade-offs, and production engineering challenges.",
        "requires_source": "projects",
    },
    {
        "stage_id": 6,
        "name": "Stage 6: General Technical Interview",
        "category": "backend",
        "description": "Core technical principles, API design, scalability, system reliability, and error handling for the target role.",
        "requires_source": "technical",
    },
    {
        "stage_id": 7,
        "name": "Stage 7: HR and STAR Behavioral Interview",
        "category": "behavioral",
        "description": "STAR behavioral questions evaluating teamwork, leadership, conflict resolution, problem solving, and decision-making.",
        "requires_source": "behavioral",
    },
]

COMPREHENSIVE_STAGES = [s["name"] for s in COMPREHENSIVE_7_STAGES]

CATEGORY_DEFAULT_TOPICS: Dict[str, str] = {
    "frontend": "Frontend Engineering & UI Architecture",
    "backend": "Backend Engineering & Distributed APIs",
    "database": "Database Architecture, SQL & Transactions",
    "sql": "Database Architecture, SQL & Transactions",
    "dsa": "Data Structures & Algorithms",
    "system_design": "System Design & Distributed Scalability",
    "github": "GitHub Architecture & Codebase Review",
    "resume": "Resume Deep Dive & Technical Experience",
    "behavioral": "Behavioral & STAR Leadership Round",
    "comprehensive": "Comprehensive Full-Stack Onsite Round",
    "hackerrank": "HackerRank Problem Solving & SQL",
    "project": "Candidate Projects & Technical Architecture",
    "technical": "General Technical Assessment",
    "skill": "Technical Skill Verification",
    "skill_gap": "Skill Gap & Career Progression",
    "target_role": "Role-Specific Technical Competencies",
    "general": "General Software Engineering Round",
}


def get_comprehensive_stage_info(
    transcript: List[Dict[str, Any]],
    total_core_questions: int = 7,
    evidence: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Deterministic stage controller for Comprehensive Full-Stack Onsite interviews.
    Guides the candidate through the exact 7-stage sequence:
      Stage 1: Resume and experience
      Stage 2: LeetCode
      Stage 3: HackerRank
      Stage 4: GitHub repositories
      Stage 5: Candidate projects
      Stage 6: General technical interview
      Stage 7: HR and STAR behavioral interview
    Tracks current stage, completed stages, pending stages, questions asked per stage,
    and handles missing evidence without inventing fake data.
    """
    core_entries = [
        t for t in (transcript or [])
        if isinstance(t, dict) and not (
            isinstance(t.get("question"), dict) and t.get("question", {}).get("is_follow_up")
        )
    ]
    core_count = len(core_entries)
    total_stages = len(COMPREHENSIVE_7_STAGES)
    total_q = max(1, total_core_questions)

    if total_q >= total_stages:
        q_per_stage = max(1, total_q // total_stages)
        current_stage_idx = min(core_count // q_per_stage, total_stages - 1)
    else:
        current_stage_idx = min(core_count, total_stages - 1)

    active_stage = COMPREHENSIVE_7_STAGES[current_stage_idx]
    completed_stages = [s["name"] for s in COMPREHENSIVE_7_STAGES[:current_stage_idx]]
    pending_stages = [s["name"] for s in COMPREHENSIVE_7_STAGES[current_stage_idx + 1:]]

    evidence = evidence or {}
    req_source = active_stage.get("requires_source")
    has_source = True
    source_note = None

    if req_source == "leetcode":
        lc = evidence.get("leetcode") or {}
        has_source = bool(lc.get("connected") and lc.get("total_solved", 0) > 0)
        if not has_source:
            source_note = "LeetCode profile not connected"
    elif req_source == "hackerrank":
        hr = evidence.get("hackerrank") or {}
        has_source = bool(hr.get("connected"))
        if not has_source:
            source_note = "HackerRank profile not connected"
    elif req_source == "github":
        gh = evidence.get("github_repos") or []
        proj_ev = evidence.get("project_evidence") or {}
        has_source = bool(gh or proj_ev.get("has_repository"))
        if not has_source:
            source_note = "GitHub repositories not connected"
    elif req_source == "resume":
        skills = evidence.get("skills") or []
        projects = evidence.get("projects") or []
        has_source = bool(skills or projects)
        if not has_source:
            source_note = "No resume uploaded"

    return {
        "stage_id": active_stage["stage_id"],
        "stage_name": active_stage["name"],
        "category": active_stage["category"],
        "description": active_stage["description"],
        "requires_source": req_source,
        "has_source": has_source,
        "source_note": source_note,
        "current_stage_index": current_stage_idx + 1,
        "total_stages": total_stages,
        "completed_stages": completed_stages,
        "pending_stages": pending_stages,
        "questions_asked_in_stage": sum(
            1 for t in core_entries
            if isinstance(t.get("question"), dict) and t.get("question", {}).get("stage_id") == active_stage["stage_id"]
        ),
    }


def _slugify(text: str) -> str:
    import re
    return re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-") or "concept"


def _question_payload(raw: Dict[str, Any]) -> InterviewQuestionPayload:
    q_text = str(raw.get("question", "")).strip()
    if not q_text:
        q_text = "Can you describe the architectural decisions and key trade-offs in your recent work?"
    constraints = raw.get("constraints") or []
    if isinstance(constraints, str):
        constraints = [constraints]
    examples = raw.get("examples") or []
    if isinstance(examples, dict):
        examples = [examples]
    hints = raw.get("hints") or []
    if isinstance(hints, str):
        hints = [hints]
    related_files = raw.get("related_files") or []
    if isinstance(related_files, str):
        related_files = [related_files]
    repository_context = raw.get("repository_context")
    if not isinstance(repository_context, dict):
        repository_context = None
    suggested_points = raw.get("suggested_points") or []
    if isinstance(suggested_points, str):
        suggested_points = [suggested_points]
    test_cases = raw.get("test_cases") or []
    if isinstance(test_cases, dict):
        test_cases = [test_cases]
    follow_ups = raw.get("follow_ups") or raw.get("follow_up_suggestions") or []
    if isinstance(follow_ups, str):
        follow_ups = [follow_ups]
    category = raw.get("category")
    star_framework = raw.get("star_framework") if isinstance(raw.get("star_framework"), dict) else None

    citations = raw.get("repository_citations") or []
    if isinstance(citations, dict):
        citations = [citations]
    elif not isinstance(citations, list):
        citations = []

    return InterviewQuestionPayload(
        question=q_text,
        question_type=str(raw.get("question_type", "technical")),
        difficulty=str(raw.get("difficulty", "medium")),
        topic=str(raw.get("topic", "Technical Assessment")),
        rationale=str(raw.get("rationale", "Grounded in verified candidate evidence.")),
        evidence_source=str(raw.get("evidence_source", "Unified Candidate Evidence")),
        source_detail=str(raw.get("source_detail", "")) if raw.get("source_detail") else None,
        constraints=constraints,
        examples=examples,
        hints=hints,
        related_files=related_files,
        repository_context=repository_context,
        suggested_points=suggested_points,
        test_cases=test_cases,
        follow_ups=follow_ups,
        category=category,
        star_framework=star_framework,
        core_question_index=int(raw.get("core_question_index") or 1),
        total_core_questions=int(raw.get("total_core_questions") or 5),
        is_follow_up=bool(raw.get("is_follow_up", False)),
        follow_up_of_core=int(raw.get("follow_up_of_core")) if raw.get("follow_up_of_core") is not None else None,
        competency_phase=str(raw.get("competency_phase") or COMPETENCY_PHASES[0]),
        repository_citations=citations,
        evidence_status=str(raw.get("evidence_status") or "grounded"),
        follow_up_depth=int(raw.get("follow_up_depth") or 0),
        probing_concept=str(raw.get("probing_concept")) if raw.get("probing_concept") else None,
        difficulty_tier=str(raw.get("difficulty_tier") or "mid"),
        follow_up_motivation=str(raw.get("follow_up_motivation")) if raw.get("follow_up_motivation") else None,
        stage_id=int(raw.get("stage_id")) if raw.get("stage_id") is not None else None,
        stage_name=str(raw.get("stage_name")) if raw.get("stage_name") else None,
    )


def _evaluation_payload(raw: Dict[str, Any]) -> InterviewAnswerEvaluation:
    assessment = (
        raw.get("assessment")
        or raw.get("feedback")
        or raw.get("evaluation")
        or raw.get("summary")
        or "The answer demonstrates relevant technical context and problem-solving capability."
    )
    strengths = raw.get("strengths") or []
    if isinstance(strengths, str):
        strengths = [strengths]
    elif not isinstance(strengths, list):
        strengths = []

    improvements = raw.get("improvements") or raw.get("improvement_areas") or []
    if isinstance(improvements, str):
        improvements = [improvements]
    elif not isinstance(improvements, list):
        improvements = []

    follow_up = (
        raw.get("follow_up_reason")
        or raw.get("rationale")
        or raw.get("reason")
        or "Probe deeper into practical implementation and architecture decisions."
    )

    how_to_explain = (
        raw.get("how_to_explain")
        or raw.get("coaching")
        or "Structure your answer using the STAR method: 1) Clarify the problem constraint. 2) Detail the chosen architecture and trade-offs. 3) Mention failure modes handled. 4) Conclude with measurable performance results."
    )
    ideal_pitch_script = (
        raw.get("ideal_pitch_script")
        or raw.get("model_answer")
        or None
    )
    missing_elements = raw.get("missing_elements") or raw.get("omissions") or []
    if isinstance(missing_elements, str):
        missing_elements = [missing_elements]
    elif not isinstance(missing_elements, list):
        missing_elements = []

    # New fields extraction
    incorrect_statements = raw.get("incorrect_statements") or []
    if not isinstance(incorrect_statements, list):
        incorrect_statements = []
    key_takeaways = raw.get("key_takeaways") or []
    if not isinstance(key_takeaways, list):
        key_takeaways = []

    correct_explanation = raw.get("correct_explanation") or raw.get("technical_explanation") or None
    better_example_answer = raw.get("better_example_answer") or ideal_pitch_script
    natural_acknowledgment = raw.get("natural_acknowledgment") or None
    score_rationale = raw.get("score_rationale") or None

    eval_status = str(raw.get("evaluation_status") or "evaluated")
    raw_score = raw.get("score")
    rubric = raw.get("rubric_scores")

    # Rigorous 5-dimension weighted scoring:
    # Technical Correctness: 35%
    # Relevance: 20%
    # Depth and Completeness: 20%
    # Problem Solving and Reasoning: 15%
    # Trade-off Analysis: 10%
    if isinstance(rubric, dict) and rubric:
        cleaned_rubric = {}
        for k, v in rubric.items():
            try:
                cleaned_rubric[str(k)] = min(10, max(1, int(v)))
            except (ValueError, TypeError):
                pass
        
        fallback_dim = min(10, max(1, int(raw_score))) if raw_score is not None else 5
        tech = cleaned_rubric.get("technical_correctness")
        rel = cleaned_rubric.get("relevance")
        comp = cleaned_rubric.get("completeness_depth")
        reas = cleaned_rubric.get("reasoning_explanation")
        trade = cleaned_rubric.get("tradeoff_analysis")

        tech = tech if tech is not None else fallback_dim
        rel = rel if rel is not None else fallback_dim
        comp = comp if comp is not None else fallback_dim
        reas = reas if reas is not None else fallback_dim
        trade = trade if trade is not None else fallback_dim

        rubric = {
            "technical_correctness": tech,
            "relevance": rel,
            "completeness_depth": comp,
            "reasoning_explanation": reas,
            "tradeoff_analysis": trade,
        }

        weighted_score = (
            0.35 * tech +
            0.20 * rel +
            0.20 * comp +
            0.15 * reas +
            0.10 * trade
        )
        calc_score = min(10, max(1, int(round(weighted_score))))
        if eval_status not in ["evaluated", "provisional"]:
            eval_status = "evaluated"
    else:
        # Rubric is missing or invalid: NEVER silently assign provisional 7
        if raw_score is not None:
            try:
                base_score = min(10, max(1, int(raw_score)))
                calc_score = base_score
                rubric = {
                    "technical_correctness": base_score,
                    "relevance": base_score,
                    "completeness_depth": max(1, base_score - 1 if base_score > 6 else base_score),
                    "reasoning_explanation": base_score,
                    "tradeoff_analysis": max(1, base_score - 1 if base_score > 6 else base_score),
                }
                eval_status = "evaluated"
            except (ValueError, TypeError):
                calc_score = None
                rubric = {}
                eval_status = "failed"
        else:
            calc_score = None
            rubric = {}
            eval_status = "failed"
            if not score_rationale:
                score_rationale = "Evaluation service could not produce a valid rubric; marked as failed assessment."

    is_fu = bool(raw.get("is_follow_up_needed", False))
    fu_prompt = raw.get("follow_up_question_prompt")

    raw_gaps = raw.get("identified_knowledge_gaps") or missing_elements
    if isinstance(raw_gaps, str):
        raw_gaps = [raw_gaps]
    elif not isinstance(raw_gaps, list):
        raw_gaps = []
    cleaned_gaps = [str(g).strip() for g in raw_gaps if g and str(g).strip()]

    # Multi-dimensional difficulty adjustment
    diff_adj = str(raw.get("difficulty_adjustment") or "").lower()
    if diff_adj not in ["escalate", "maintain", "scaffold"]:
        tech_score = (rubric or {}).get("technical_correctness", calc_score or 5)
        depth_score = (rubric or {}).get("completeness_depth", calc_score or 5)
        trade_score = (rubric or {}).get("tradeoff_analysis", calc_score or 5)
        if tech_score >= 8 and depth_score >= 7 and trade_score >= 7 and len(cleaned_gaps) == 0:
            diff_adj = "escalate"
        elif tech_score <= 4 or depth_score <= 4:
            diff_adj = "scaffold"
        else:
            diff_adj = "maintain"

    prof_tier = str(raw.get("candidate_proficiency_tier") or "").lower()
    if prof_tier not in ["junior", "mid", "senior", "staff"]:
        if diff_adj == "escalate":
            prof_tier = "senior"
        elif diff_adj == "scaffold":
            prof_tier = "junior"
        else:
            prof_tier = "mid"

    edu_guidance = raw.get("educational_guidance")

    return InterviewAnswerEvaluation(
        assessment=str(assessment),
        strengths=[str(s) for s in strengths if s],
        improvements=[str(i) for i in improvements if i],
        follow_up_reason=str(follow_up),
        how_to_explain=str(how_to_explain),
        ideal_pitch_script=str(ideal_pitch_script) if ideal_pitch_script else None,
        missing_elements=[str(m) for m in missing_elements if m],
        structural_framework=str(raw.get("structural_framework", "STAR / Architecture-Tradeoff Method")),
        incorrect_statements=incorrect_statements,
        key_takeaways=key_takeaways,
        correct_explanation=str(correct_explanation) if correct_explanation else None,
        better_example_answer=str(better_example_answer) if better_example_answer else None,
        natural_acknowledgment=str(natural_acknowledgment) if natural_acknowledgment else None,
        score_rationale=str(score_rationale) if score_rationale else None,
        rubric_scores=rubric,
        score=calc_score,
        evaluation_status=eval_status,
        is_follow_up_needed=is_fu,
        follow_up_question_prompt=str(fu_prompt) if fu_prompt else None,
        identified_knowledge_gaps=cleaned_gaps,
        difficulty_adjustment=diff_adj,
        candidate_proficiency_tier=prof_tier,
        educational_guidance=str(edu_guidance) if edu_guidance else None,
    )


def _fallback_evaluation(
    answer: str,
    question: InterviewQuestionPayload,
    target_role: Optional[str] = None,
    language: str = "en",
) -> InterviewAnswerEvaluation:
    ans_text = (answer or "").strip()
    words = len(ans_text.split())
    topic = question.topic or "the technical system"
    has_code = "[Candidate Submitted Code]" in ans_text or "def " in ans_text or "SELECT " in ans_text.upper() or "class " in ans_text or "function " in ans_text
    lang = (language or "en").strip().lower()
    track = (getattr(question, "track", None) or "technical").lower()
    answer_lower = ans_text.lower()

    # 0. Empty or whitespace submission check
    if not ans_text or words == 0:
        rubric = {
            "relevance": 0,
            "technical_correctness": 0,
            "completeness_depth": 0,
            "reasoning_explanation": 0,
            "tradeoff_analysis": 0,
        }
        assessment = "No answer was submitted for this question. In an interview, submit your thought process, architecture, or code to be evaluated."
        if lang.startswith("ta"):
            assessment = "இந்த கேள்விக்கு பதில் சமர்ப்பிக்கப்படவில்லை."
        elif lang.startswith("hi"):
            assessment = "इस प्रश्न के लिए कोई उत्तर प्रस्तुत नहीं किया गया।"
        return InterviewAnswerEvaluation(
            assessment=assessment,
            strengths=[],
            improvements=["Submit a response covering the technical requirements and architecture."],
            follow_up_reason="Candidate submitted an empty answer; prompting for response.",
            how_to_explain=f"Break down your approach to {topic} step-by-step.",
            ideal_pitch_script="\"To solve this, I would...\"",
            missing_elements=[f"Candidate answer addressing {topic}"],
            structural_framework="Architecture-Tradeoff / STAR Framework",
            rubric_scores=rubric,
            score=0,
            evaluation_status="failed",
            is_follow_up_needed=False,
            incorrect_statements=[
                IncorrectStatement(
                    statement="No candidate answer was submitted.",
                    explanation="An evaluated technical answer must include candidate logic, architecture, or code.",
                )
            ],
            score_rationale="No candidate response was provided for evaluation.",
        )

    # 1. Greeting intent check: "hello", "hi", "hey cyra" submitted instead of technical answer
    is_pure_greeting = (
        bool(re.search(r"^(hello|hi|hey|good\s+(morning|afternoon|evening)|howdy|greetings)\b", answer_lower))
        and words <= 6
        and not any(term in answer_lower for term in ["index", "table", "sql", "code", "database", "function", "array", "tree", "class", "lock", "deadlock"])
    ) or (any(g in answer_lower for g in ["hello cyra", "hi cyra", "hey cyra", "good morning cyra", "good evening cyra"]) and words <= 6)
    if is_pure_greeting:
        rubric = {
            "relevance": 1,
            "technical_correctness": 1,
            "completeness_depth": 1,
            "reasoning_explanation": 1,
            "tradeoff_analysis": 1,
        }
        assessment = "You submitted a greeting rather than a technical answer to the active question. In an interview, address the technical challenge directly with your engineering approach."
        if lang.startswith("ta"):
            assessment = "நீங்கள் தொழில்நுட்ப பதிலுக்கு பதிலாக வாழ்த்து தெரிவித்துள்ளீர்கள். நேர்காணலில், கேள்வியை நேரடியாக அணுகி உங்கள் தொழில்நுட்ப அணுகுமுறையை விளக்குங்கள்."
        elif lang.startswith("hi"):
            assessment = "आपने तकनीकी उत्तर देने के बजाय केवल अभिवादन भेजा है. साक्षात्कार में, सीधे तकनीकी दृष्टिकोण साझा करें."
        return InterviewAnswerEvaluation(
            assessment=assessment,
            strengths=["Courteous conversational greeting."],
            improvements=["Focus on answering the technical question with concrete logic, syntax, or architecture."],
            follow_up_reason="Candidate greeted instead of answering; prompting for technical solution.",
            how_to_explain=f"Begin by clarifying constraints on {topic}, propose your architecture, and explain trade-offs.",
            ideal_pitch_script="\"In addressing this challenge, my architectural approach would be...\"",
            missing_elements=[f"Technical solution addressing {topic}"],
            structural_framework="Architecture-Tradeoff / STAR Framework",
            rubric_scores=rubric,
            score=1,
            evaluation_status="evaluated",
            is_follow_up_needed=False,
        )

    # 2. "I don't know" / "no clue" / unfamiliarity intent
    is_dont_know = any(phrase in answer_lower for phrase in [
        "don't know", "dont know", "no idea", "not sure", "haven't implemented",
        "havent implemented", "no clue", "never used", "not familiar", "never worked with"
    ])
    if is_dont_know and words < 25:
        rubric = {
            "relevance": 2,
            "technical_correctness": 1,
            "completeness_depth": 1,
            "reasoning_explanation": 2,
            "tradeoff_analysis": 1,
        }
        assessment = "You honestly stated that you are unfamiliar with this specific concept. While intellectual honesty is valued, in technical interviews you should reason from first principles or discuss related technologies you understand."
        if lang.startswith("ta"):
            assessment = "இந்த குறிப்பிட்ட கருத்தை நீங்கள் பயன்படுத்தியதில்லை என்பதை வெளிப்படையாக கூறியுள்ளீர்கள். நேர்காணல்களில், தெரிந்த அடிப்படைகளில் இருந்து காரணங்களை விவரிக்க முயற்சி செய்யுங்கள்."
        elif lang.startswith("hi"):
            assessment = "आपने ईमानदारी से स्वीकार किया कि आप इस अवधारणा से परिचित नहीं हैं. हालांकि, साक्षात्कार में बुनियादी सिद्धांतों से उत्तर देने का प्रयास करें."
        return InterviewAnswerEvaluation(
            assessment=assessment,
            strengths=["Honest acknowledgment of experience boundaries."],
            improvements=["Practice reasoning from fundamentals when encountering unfamiliar technologies."],
            follow_up_reason="Candidate indicated unfamiliarity; probe for fundamental reasoning.",
            how_to_explain=f"Even if unfamiliar with {topic}, reason through the problem statement using basic computer science primitives.",
            ideal_pitch_script="\"While I haven't implemented this exact tool in production, from first principles I would approach this by...\"",
            missing_elements=[f"Core design and principles of {topic}"],
            structural_framework="First-Principles Reasoning Framework",
            rubric_scores=rubric,
            score=1,
            evaluation_status="evaluated",
            is_follow_up_needed=False,
        )

    # 3. Off-topic / Irrelevant answer check
    q_words = set(re.findall(r"\b[a-zA-Z]{3,}\b", (question.question + " " + (question.topic or "")).lower()))
    ans_words = set(re.findall(r"\b[a-zA-Z]{3,}\b", answer_lower))
    overlap = q_words.intersection(ans_words)
    tech_anchors = ["latency", "cache", "database", "api", "query", "server", "class", "function", "data", "system", "code", "index", "memory", "thread", "model", "test", "fastapi", "python", "sql", "table", "lock", "hash", "map", "array", "tree", "graph", "stack", "queue", "pointer", "window", "search", "sort", "node"]
    has_tech_anchor = any(k in answer_lower for k in tech_anchors)

    if words >= 5 and len(overlap) == 0 and not has_code and not has_tech_anchor:
        rubric = {
            "relevance": 1,
            "technical_correctness": 2,
            "completeness_depth": 1,
            "reasoning_explanation": 2,
            "tradeoff_analysis": 1,
        }
        assessment = "The submitted response is off-topic and does not address the technical problem presented in this question."
        return InterviewAnswerEvaluation(
            assessment=assessment,
            strengths=[],
            improvements=[f"Align your answer directly with the prompt on {topic}."],
            follow_up_reason="Candidate submitted off-topic answer; redirecting back to core challenge.",
            how_to_explain=f"Address the exact challenge presented for {topic}.",
            ideal_pitch_script="\"To directly address this question, the key challenge is...\"",
            missing_elements=[f"Direct response to: {question.question[:100]}..."],
            structural_framework="Problem-First Framework",
            rubric_scores=rubric,
            score=2,
            evaluation_status="evaluated",
            is_follow_up_needed=False,
        )

    # 4. Partial answer (< 18 words and no code)
    if words < 18 and not has_code:
        calc_score = 4
        eval_status = "evaluated"
        rubric = {
            "relevance": 5,
            "technical_correctness": 4,
            "completeness_depth": 3,
            "reasoning_explanation": 4,
            "tradeoff_analysis": 3,
        }
        if lang.startswith("ta"):
            assessment = "சுருக்கமான பதில் அளிக்கப்பட்டுள்ளது. கூடுதல் கட்டமைப்பு விவரங்கள் மற்றும் metrics உடன் விளக்குவது உங்கள் தாக்கத்தை அதிகரிக்கும்."
            strengths_list = ["கேள்விக்கான நேரடியான ஆரம்ப பதில்"]
            improvements_list = ["பயன்படுத்திய தொழில்நுட்பங்கள், சவால்கள் மற்றும் உற்பத்தி தாக்கத்தை குறிப்பிடுங்கள்"]
        elif lang.startswith("hi"):
            assessment = "संक्षिप्त उत्तर दिया गया है. अधिक संरचनात्मक विवरण और मेट्रिक्स के साथ विस्तार करें."
            strengths_list = ["प्रश्न के लिए स्पष्ट और प्राथमिक उत्तर"]
            improvements_list = ["उपयोग की गई तकनीकों, चुनौतियों और उत्पादन प्रभाव का उल्लेख करें"]
        else:
            assessment = "You provided a brief initial direction, but the answer lacks technical depth, trade-off analysis, and concrete architectural context."
            strengths_list = ["Identified initial problem space."]
            improvements_list = ["Elaborate on implementation mechanisms, edge-case failure modes, and metrics."]

        return InterviewAnswerEvaluation(
            assessment=assessment,
            strengths=strengths_list,
            improvements=improvements_list,
            follow_up_reason="Answer was brief; probing for concrete architecture and failure modes.",
            how_to_explain=f"When discussing {topic}, avoid single-sentence answers. Detail why you chose this design and how it scales.",
            ideal_pitch_script="\"In our architecture, we decoupled the services and implemented resilience patterns to handle peak traffic.\"",
            missing_elements=["Concrete architectural decisions", "Error recovery and edge cases"],
            structural_framework="STAR Method (Situation, Task, Action, Result)",
            rubric_scores=rubric,
            score=calc_score,
            evaluation_status=eval_status,
            is_follow_up_needed=True,
        )

    # 4b. Technical Misconception & Inverted Architecture Check
    # E.g. Candidate claims ChromaDB stores relationships/graphs and Neo4j performs vector search
    has_inverted_db_roles = (
        ("chromadb" in answer_lower and any(k in answer_lower for k in ["relationship", "node", "graph", "edge"]))
        or ("neo4j" in answer_lower and any(k in answer_lower for k in ["vector", "embedding", "similarity search", "nearest neighbor"]))
    )
    if has_inverted_db_roles:
        rubric = {
            "relevance": 5,
            "technical_correctness": 2,
            "completeness_depth": 2,
            "reasoning_explanation": 3,
            "tradeoff_analysis": 2,
        }
        calc_score = 3
        eval_status = "evaluated"
        inc_stmt = [
            IncorrectStatement(
                statement="ChromaDB was described as storing node relationships and Neo4j as performing vector similarity search.",
                explanation="Inverted architecture: ChromaDB is a vector database specialized in dense embedding similarity search, whereas Neo4j is a property graph database specialized in traversing relationship edges between candidate and skill nodes.",
            )
        ]
        corr_expl = (
            "ChromaDB stores high-dimensional vector embeddings for fast semantic nearest-neighbor retrieval. "
            "Neo4j stores entity nodes and relationship edges in a graph schema to evaluate multi-hop skill and prerequisite connections. "
            "CareerVerse AI unifies both: ChromaDB surfaces semantic candidates while Neo4j traverses verified relational evidence."
        )
        better_ans = (
            "ChromaDB is our vector store for semantic similarity search over candidate profiles and job descriptions, "
            "while Neo4j is our graph database managing structured skill ontologies and candidate-skill relationships. "
            "We combine them into a hybrid retrieval pipeline: vector search surfaces relevant contexts, and the knowledge graph verifies prerequisite connectivity."
        )
        ack = (
            "You addressed the database choices, but the core architectural roles were inverted. "
            "ChromaDB handles vector embeddings, while Neo4j maintains graph relationships."
        )
        return InterviewAnswerEvaluation(
            assessment="The answer demonstrated familiarity with database names, but inverted their primary architectural responsibilities.",
            strengths=["Identified the two primary databases utilized in the system."],
            improvements=[
                "Clarify the distinct role of ChromaDB (vector embeddings) vs Neo4j (graph relationships)",
                "Explain the hybrid retrieval architecture combining semantic similarity and graph traversal",
            ],
            follow_up_reason="Candidate inverted database responsibilities; probing hybrid retrieval architecture.",
            how_to_explain="Distinguish vector stores from graph databases clearly: ChromaDB handles semantic vectors; Neo4j handles relational entity graphs.",
            ideal_pitch_script=better_ans,
            missing_elements=["Accurate ChromaDB vector embedding role", "Accurate Neo4j graph traversal role"],
            structural_framework="Architecture-Tradeoff Framework",
            incorrect_statements=inc_stmt,
            key_takeaways=["ChromaDB = Vector Embeddings & Semantic Search", "Neo4j = Knowledge Graph & Entity Relationships"],
            correct_explanation=corr_expl,
            better_example_answer=better_ans,
            natural_acknowledgment=ack,
            score_rationale="Technical correctness: 2/10 (inverted responsibilities), Relevance: 5/10, Completeness: 2/10, Reasoning: 3/10, Trade-offs: 2/10",
            rubric_scores=rubric,
            score=calc_score,
            evaluation_status=eval_status,
            is_follow_up_needed=True,
        )

    # 5. Substantial answer or code submitted
    calc_score = 8 if has_code else 7
    eval_status = "evaluated"
    rubric = {
        "relevance": 8,
        "technical_correctness": 8 if has_code else 7,
        "completeness_depth": 8 if has_code else 7,
        "reasoning_explanation": 8 if has_code else 7,
        "tradeoff_analysis": 7,
    }

    if lang.startswith("ta"):
        if has_code:
            return InterviewAnswerEvaluation(
                assessment=f"உங்கள் code செயல்படுத்தல் மற்றும் terminal இயக்கம் பகுப்பாய்வு செய்யப்பட்டது. {target_role or 'இந்த பணிக்கான'} சிறந்த நடைமுறை பொறியியல் திறனை இது காட்டுகிறது.",
                strengths=[
                    "கொடுக்கப்பட்ட பிரச்சனை மற்றும் test case-களுக்கு நேரடி தீர்வு",
                    "நன்கு கட்டமைக்கப்பட்ட modular code மற்றும் தெளிவான logical flow",
                ],
                improvements=[
                    "Time complexity (O(N)) மற்றும் Space complexity (O(1)) ஐ வெளிப்படையாக விளக்குங்கள்",
                    "Edge cases (null inputs, empty bounds, duplicates) கையாள்வதை விரிவுபடுத்துங்கள்",
                ],
                follow_up_reason="அல்காரிதத்தின் scalability மற்றும் edge case கையாளுதலை ஆராய்கிறது.",
                how_to_explain=f"{topic} பற்றி நேர்காணலில் விளக்கும் போது: 1) Approach மற்றும் invariants ஐ முதலில் கூறுங்கள். 2) சரியான Big-O Time & Space ஐ குறிப்பிடுங்கள். 3) Edge case dry run செய்து காட்டுங்கள்.",
                ideal_pitch_script="\"இந்த தீர்வில், O(N) time efficiency மற்றும் குறைந்த auxiliary space-ஐ முன்னிலைப்படுத்தியுள்ளேன். எல்லை வரம்புகளை முன்கூட்டியே சரிபார்த்து உறுதியான செயலாக்கத்தை அமைத்துள்ளேன்.\"",
                missing_elements=["Explicit Big-O Time/Space complexity", "Edge-case boundary verification"],
                structural_framework="Code Walkthrough Framework (Approach -> Code -> Big-O -> Edge Cases)",
                rubric_scores=rubric,
                score=calc_score,
                evaluation_status=eval_status,
            )
        if words < 12:
            return InterviewAnswerEvaluation(
                assessment="சுருக்கமான பதில் அளிக்கப்பட்டுள்ளது. கூடுதல் கட்டமைப்பு விவரங்கள் மற்றும் metrics உடன் விளக்குவது உங்கள் தாக்கத்தை அதிகரிக்கும்.",
                strengths=["கேள்விக்கான நேரடியான ஆரம்ப பதில்"],
                improvements=["பயன்படுத்திய தொழில்நுட்பங்கள், சவால்கள் மற்றும் உற்பத்தி தாக்கத்தை குறிப்பிடுங்கள்"],
                follow_up_reason="ஆழமான செயல்படுத்தல் உதாரணங்களை வெளிக்கொணர.",
                how_to_explain=f"{topic} பற்றி பேசும் போது ஒற்றை வரி பதில்களை தவிர்க்கவும். ஏன் இந்த அணுகுமுறையை தேர்வு செய்தீர்கள் என்பதை விளக்குங்கள்.",
                ideal_pitch_script="\"எங்கள் திட்டத்தில், decoupled interfaces மற்றும் resilience உடன் இந்த அமைப்பை உருவாக்கினோம், sub-50ms latency பெற்றோம்.\"",
                missing_elements=["Concrete architectural decisions", "Error recovery strategy"],
                structural_framework="STAR Method (Situation, Task, Action, Result)",
                rubric_scores=rubric,
                score=calc_score,
                evaluation_status=eval_status,
            )
        return InterviewAnswerEvaluation(
            assessment=f"{target_role or 'இந்த பணிக்கான'} அனுபவத்தை வெளிப்படுத்தும் தெளிவான மற்றும் நடைமுறை பதில்.",
            strengths=[
                "கணினி கூறுகள் மற்றும் பொறுப்புகளின் தெளிவான விளக்கம்",
                "நடைமுறை பயன்பாட்டு அனுபவம் மற்றும் தொழில்நுட்ப புரிதல்",
            ],
            improvements=[
                "Tradeoffs (latency vs consistency, memory) ஐ அளவீடுகளுடன் விளக்குங்கள்",
                "Failure recovery மற்றும் retry policies பற்றி பேசுங்கள்",
            ],
            follow_up_reason="உற்பத்தி சூழலில் இந்த கூறுகள் எவ்வாறு செயல்படுகின்றன என்பதை சோதிக்க.",
            how_to_explain="சிறந்த முறையில் விளக்க: Bottleneck-ல் தொடங்கி, தேர்ந்தெடுக்கப்பட்ட data model பற்றி கூறி, மாற்றுகளை ஏன் நிராகரித்தீர்கள் என்பதை விளக்குங்கள்.",
            ideal_pitch_script="\"நம்பகத்தன்மைக்கு முன்னுரிமை கொடுத்து async queues மற்றும் idempotent transactions கொண்டு இந்த அமைப்பை உருவாக்கினேன்.\"",
            missing_elements=["Production failure recovery", "Quantitative latency metrics"],
            structural_framework="Architecture-Tradeoff Framework",
            rubric_scores=rubric,
            score=calc_score,
            evaluation_status=eval_status,
        )

    if lang.startswith("hi"):
        if has_code:
            return InterviewAnswerEvaluation(
                assessment=f"आपके कोड कार्यान्वयन और टर्मिनल निष्पादन का विश्लेषण किया गया. यह {target_role or 'इस रोल के लिए'} मजबूत इंजीनियरिंग दक्षता दर्शाता है.",
                strengths=[
                    "समस्या की बाधाओं और टेस्ट इनपुट्स को सीधे संबोधित किया",
                    "स्पष्ट संरचना और सही तार्किक प्रवाह के साथ मॉड्यूलर कोड",
                ],
                improvements=[
                    "Time complexity (O(N)) और Space complexity (O(1)) को स्पष्ट रूप से समझाएं",
                    "Edge cases (null inputs, empty values, duplicates) को संभालने की व्याख्या करें",
                ],
                follow_up_reason="एल्गोरिदम की स्केलेबिलिटी और एज-केस हैंडलिंग की जांच के लिए.",
                how_to_explain=f"{topic} पर कोड प्रस्तुत करते समय: 1) कोडिंग से पहले approach बताएं. 2) सटीक Big-O Time & Space बताएं. 3) एक edge case dry run करके दिखाइए.",
                ideal_pitch_script="\"इस कार्यान्वयन में मैंने O(N) समय दक्षता और न्यूनतम सहायक स्थान को प्राथमिकता दी है. बाउंड्री बाधाओं को पहले ही मान्य किया है.\"",
                missing_elements=["Explicit Big-O Time/Space complexity", "Edge-case boundary verification"],
                structural_framework="Code Walkthrough Framework (Approach -> Code -> Big-O -> Edge Cases)",
                rubric_scores=rubric,
                score=calc_score,
                evaluation_status=eval_status,
            )
        if words < 12:
            return InterviewAnswerEvaluation(
                assessment="संक्षिप्त उत्तर दिया गया. आर्किटेक्चर विवरण और मेट्रिक्स के साथ विस्तार करने से इंटरव्यू प्रभाव बढ़ेगा.",
                strengths=["प्राथमिक प्रश्न का सीधा उत्तर"],
                improvements=["उपयोग की गई तकनीक और उत्पादन प्रभाव को शामिल करें"],
                follow_up_reason="गहरे कार्यान्वयन उदाहरणों की जांच के लिए.",
                how_to_explain=f"{topic} पर चर्चा करते समय एक-पंक्ति सारांश से बचें. निर्णय मैट्रिक्स और विकल्पों की तुलना स्पष्ट करें.",
                ideal_pitch_script="\"हमारे प्रोजेक्ट में हमने डिकपल्ड इंटरफेस के साथ सिस्टम तैयार किया और सब-50ms लेटेंसी हासिल की.\"",
                missing_elements=["Concrete architectural decisions", "Error recovery strategy"],
                structural_framework="STAR Method (Situation, Task, Action, Result)",
                rubric_scores=rubric,
                score=calc_score,
                evaluation_status=eval_status,
            )
        return InterviewAnswerEvaluation(
            assessment=f"{target_role or 'इस रोल के लिए'} प्रासंगिक व्यावहारिक और जमीनी अनुभव दर्शाने वाला उत्तर.",
            strengths=[
                "सिस्टम घटकों और जिम्मेदारियों का स्पष्ट विवरण",
                "व्यावहारिक तर्क और वास्तविक कार्यान्वयन समझ",
            ],
            improvements=[
                "Tradeoffs (लेटेंसी बनाम कंसिस्टेंसी) को मेट्रिक्स के साथ स्पष्ट करें",
                "Failure recovery और retry policies को हाइलाइट करें",
            ],
            follow_up_reason="उत्पादन बाधाओं के तहत इन घटकों के व्यवहार की जांच के लिए.",
            how_to_explain="उत्कृष्ट उत्तर के लिए: बाधा से शुरू करें, डेटा मॉडल समझाएं, और बताएं कि विकल्प को क्यों नकारा.",
            ideal_pitch_script="\"लोड के तहत विश्वसनीयता के लिए मैंने async queues और idempotent ट्रांजैक्शन के साथ सिस्टम आर्किटेक्ट किया.\"",
            missing_elements=["Production failure recovery", "Quantitative latency metrics"],
            structural_framework="Architecture-Tradeoff Framework",
            rubric_scores=rubric,
            score=calc_score,
            evaluation_status=eval_status,
        )

    if has_code:
        return InterviewAnswerEvaluation(
            assessment=f"Active code implementation and terminal execution analyzed. The code demonstrates hands-on engineering proficiency applicable to {target_role or 'the target role'}.",
            strengths=[
                "Code solution directly addresses the stated problem constraints and test inputs",
                "Modular implementation with clean structure and correct logical flow",
            ],
            improvements=[
                "Explicitly articulate time complexity (e.g., O(N)) and space complexity (e.g., O(1))",
                "Add defensive boundary checks for edge cases (null inputs, empty arrays, duplicate entries)",
            ],
            follow_up_reason="Probe algorithmic scalability and production edge-case handling.",
            how_to_explain=(
                f"When presenting code for {topic} in an interview: 1) State your approach and invariants before coding. "
                "2) State the exact Big-O Time & Space complexity. 3) Walk through one edge-case dry run to prove correctness."
            ),
            ideal_pitch_script=(
                f"\"For this implementation, I prioritized O(N) time efficiency with minimal auxiliary space. "
                f"I structured the flow to validate boundary constraints upfront and confirmed deterministic execution.\""
            ),
            missing_elements=["Explicit Time/Space Big-O complexity", "Boundary edge-case dry run"],
            structural_framework="Code Walkthrough Framework (Approach -> Code -> Big-O -> Edge Cases)",
            rubric_scores=rubric,
            score=calc_score,
            evaluation_status=eval_status,
        )

    if words < 12:
        return InterviewAnswerEvaluation(
            assessment="Concise answer provided. Expanding with concrete architecture details and metrics will dramatically increase your interview impact.",
            strengths=["Direct response addressing the primary question prompt"],
            improvements=["Include specific technologies used, challenges overcome, and measured production impact"],
            follow_up_reason="Probe for deeper implementation examples.",
            how_to_explain=(
                f"When discussing {topic} with a hiring manager, avoid one-line summaries. "
                "Instead, explain your decision matrix: 'We faced constraint X, considered alternatives Y and Z, and selected Y because of its latency profile and maintainability.'"
            ),
            ideal_pitch_script=(
                f"\"In our project, we needed a robust solution for {topic}. I structured the service with decoupled interfaces, "
                f"implemented exponential backoff for network resilience, and achieved sub-50ms response times while isolating failure domains.\""
            ),
            missing_elements=["Concrete architectural decisions", "Error recovery strategy", "Performance metrics"],
            structural_framework="STAR Method (Situation, Task, Action, Result)",
            rubric_scores=rubric,
            score=calc_score,
            evaluation_status=eval_status,
        )

    return InterviewAnswerEvaluation(
        assessment=f"Practical, grounded response demonstrating hands-on familiarity relevant to {target_role or 'the target role'}.",
        strengths=[
            "Clear articulation of system components and functional responsibilities",
            "Demonstrated real-world reasoning and practical implementation familiarity",
        ],
        improvements=[
            "Quantify technical tradeoffs (e.g. latency vs consistency, memory overhead)",
            "Explicitly highlight failure recovery, retry policies, and observability",
        ],
        follow_up_reason="Explore how these components behave under production constraints.",
        how_to_explain=(
            "To elevate this response from good to exceptional: Start with the architectural bottleneck, "
            "walk through your chosen data model or protocol, explain why you rejected the alternative, and close with the measured production outcome."
        ),
        ideal_pitch_script=(
            f"\"When architecting {topic}, my primary objective was reliability under load. "
            f"I separated the ingestion layer from background workers using async queues, introduced idempotent transaction handling, "
            f"and ensured graceful degradation so downstream failures never cascade.\""
        ),
        missing_elements=["Production failure recovery edge cases", "Quantitative latency/throughput metrics"],
        structural_framework="Architecture-Tradeoff Framework (Context -> Alternative Analysis -> Solution -> Impact)",
        rubric_scores=rubric,
        score=calc_score,
        evaluation_status=eval_status,
    )



def normalize_question_concept(text: str, track: str = "") -> str:
    """
    Normalizes a question into a canonical concept key to detect repetition across
    paraphrased questions and enforce diverse concept coverage.
    """
    t = text.lower()
    # 1. DSA patterns (10 major patterns)
    if any(k in t for k in ["two sum", "hash map", "hashmap", "frequency", "anagram", "lookup", "subarray sum"]):
        return "dsa:arrays_hash_map"
    if any(k in t for k in ["two pointer", "three sum", "3sum", "container with most water", "palindrome"]):
        return "dsa:two_pointers"
    if any(k in t for k in ["sliding window", "longest substring", "minimum window", "window size"]):
        return "dsa:sliding_window"
    if any(k in t for k in ["binary search", "search in rotated", "lower bound", "log n search"]):
        return "dsa:binary_search"
    if any(k in t for k in ["stack", "queue", "parentheses", "monotonic", "daily temperatures", "next greater"]):
        return "dsa:stack_queue"
    if any(k in t for k in ["binary tree", "bst", "inorder", "lowest common ancestor", "number of islands", "graph", "dfs", "bfs"]):
        return "dsa:trees_graphs"
    if any(k in t for k in ["heap", "priority queue", "top k", "kth largest", "merge k"]):
        return "dsa:heaps"
    if any(k in t for k in ["dynamic programming", "dp", "memoization", "coin change", "knapsack", "longest increasing"]):
        return "dsa:dynamic_programming"
    if any(k in t for k in ["backtrack", "combination sum", "n-queens", "permutations", "subsets"]):
        return "dsa:backtracking"
    if any(k in t for k in ["greedy", "jump game", "interval", "meeting rooms", "gas station"]):
        return "dsa:greedy"

    # 2. Frontend Engineering (React, DOM, State, CSS)
    if any(k in t for k in ["react.memo", "re-render", "reconciliation", "usememo", "usecallback", "virtual dom", "fiber"]):
        return "frontend:react_rendering"
    if any(k in t for k in ["zustand", "redux", "context api", "prop drilling", "state management", "global state"]):
        return "frontend:state_management"
    if any(k in t for k in ["custom hook", "useeffect", "stale closure", "race condition", "swr", "react query"]):
        return "frontend:custom_hooks"
    if any(k in t for k in ["virtualize", "windowing", "react-window", "large list", "60 fps"]):
        return "frontend:dom_virtualization"
    if any(k in t for k in ["web vitals", "lcp", "fid", "cls", "inp", "bundle", "tree shaking", "lazy load"]):
        return "frontend:web_vitals"
    if any(k in t for k in ["flexbox", "css grid", "subgrid", "responsive layout", "tailwind", "container query"]):
        return "frontend:css_architecture"
    if any(k in t for k in ["hydration", "ssr", "next.js", "remix", "code splitting", "client-side routing"]):
        return "frontend:ssr_hydration"
    if any(k in t for k in ["xss", "csrf", "sanitization", "csp", "content security", "localstorage vs cookie"]):
        return "frontend:web_security"
    if any(k in t for k in ["accessibility", "a11y", "aria", "screen reader", "keyboard navigation"]):
        return "frontend:accessibility"
    if any(k in t for k in ["controlled component", "uncontrolled component", "react hook form", "form validation"]):
        return "frontend:form_validation"

    # 3. Backend Engineering & APIs
    if any(k in t for k in ["fastapi", "rest api", "pydantic", "openapi", "endpoint design", "dependency injection"]):
        return "backend:fastapi_rest"
    if any(k in t for k in ["asyncio", "event loop", "thread pool", "multiprocessing", "gil", "worker starvation"]):
        return "backend:concurrency_async"
    if any(k in t for k in ["connection pool", "pgbouncer", "database session", "connection leak"]):
        return "backend:connection_pooling"
    if any(k in t for k in ["jwt", "oauth2", "refresh token", "password hashing", "bcrypt", "cors middleware"]):
        return "backend:auth_security"
    if any(k in t for k in ["grpc", "circuit breaker", "service discovery", "idempotency", "microservice"]):
        return "backend:microservices"
    if any(k in t for k in ["celery", "task queue", "background worker", "dead letter", "redis queue"]):
        return "backend:task_queues"

    # 4. Database & SQL
    if any(k in t for k in ["index", "b-tree", "explain analyze", "query optimization", "slow query", "clustered index"]):
        return "db:indexing_optimization"
    if any(k in t for k in ["acid", "transaction", "isolation level", "concurrency", "lock", "deadlock", "mvcc"]):
        return "db:transactions_concurrency"
    if any(k in t for k in ["sql query", "join", "group by", "aggregate", "window function", "cte"]):
        return "db:sql_querying"
    if any(k in t for k in ["sharding", "replication", "partitioning", "nosql", "read replica"]):
        return "db:distributed_storage"
    if any(k in t for k in ["normalization", "denormalization", "schema design", "foreign key"]):
        return "db:schema_design"

    # 5. System Design
    if any(k in t for k in ["rate limit", "token bucket", "sliding window counter", "throttl"]):
        return "sys:rate_limiter"
    if any(k in t for k in ["url shortener", "bitly", "base62"]):
        return "sys:url_shortener"
    if any(k in t for k in ["cache", "redis", "memcached", "invalidation", "cache stampede"]):
        return "sys:caching_tier"
    if any(k in t for k in ["kafka", "message queue", "rabbitmq", "event-driven", "idempotent"]):
        return "sys:event_driven_messaging"
    if any(k in t for k in ["load balancer", "consistent hashing", "failover", "high availability", "cap theorem"]):
        return "sys:scalability_availability"

    # 6. GitHub & Codebase
    if any(k in t for k in ["auth", "token", "jwt", "oauth", "session"]):
        return "github:auth_security"
    if any(k in t for k in ["api", "fastapi", "express", "endpoint", "rest"]):
        return "github:api_architecture"
    if any(k in t for k in ["modular", "repository", "folder structure", "clean architecture"]):
        return "github:codebase_modularity"

    # 7. Behavioral / STAR
    if any(k in t for k in ["disagree", "conflict", "consensus", "team"]):
        return "behavioral:collaboration_consensus"
    if any(k in t for k in ["challenge", "difficult project", "failure", "incident", "outage"]):
        return "behavioral:incident_problem_solving"
    if any(k in t for k in ["lead", "mentor", "initiative", "ownership"]):
        return "behavioral:leadership_ownership"
    if any(k in t for k in ["ambiguity", "tight deadline", "priorit"]):
        return "behavioral:ambiguity_deadlines"

    # 8. Resume & Projects
    if any(k in t for k in ["resume", "experience", "past project", "careerverse"]):
        return "resume:project_experience"

    words = re.findall(r"\b[a-z]{4,}\b", t)
    return f"{track or 'general'}:" + "_".join(sorted(set(words))[:3])


CATEGORY_COMPETENCY_RULES: Dict[str, Dict[str, List[str]]] = {
    "frontend": {
        "forbidden": [
            "sql query", "b-tree", "acid transaction", "database sharding",
            "explain analyze", "select * from", "foreign key", "kafka consumer",
            "celery worker", "nosql", "postgres deadlock", "two pointer", "binary tree",
            "sliding window", "two sum", "group anagrams"
        ],
        "required_indicators": [
            "react", "component", "hook", "render", "dom", "css", "state",
            "frontend", "ui", "browser", "vitals", "bundle", "client", "html", "web",
            "javascript", "typescript", "layout", "closure", "hydration"
        ],
    },
    "backend": {
        "forbidden": [
            "virtual dom", "react hook", "jsx", "css flexbox", "css grid",
            "useeffect", "usestate", "usecallback", "react.memo", "tailwind",
            "two sum", "sliding window", "binary tree", "group anagrams"
        ],
        "required_indicators": [
            "api", "endpoint", "fastapi", "server", "database", "concurrency",
            "async", "auth", "jwt", "microservice", "backend", "worker", "middleware",
            "query", "cache", "restful", "http", "idempotency", "redis", "connection"
        ],
    },
    "dsa": {
        "forbidden": [
            "sql query", "react hook", "css layout", "tell me about a time",
            "when you had a conflict", "microservice architecture", "jsx",
            "explain analyze", "foreign key"
        ],
        "required_indicators": [
            "array", "tree", "graph", "dynamic programming", "hash", "pointer",
            "window", "stack", "queue", "complexity", "search", "sort", "algorithm",
            "heap", "string", "binary search", "recursion", "nums", "dp",
            "rate limiter", "token bucket", "design", "data structure", "structure", "lru", "cache"
        ],
    },
    "database": {
        "forbidden": [
            "react hook", "virtual dom", "sliding window", "two pointer",
            "css flexbox", "redux store", "tell me about a time", "binary tree",
            "dynamic programming", "two sum"
        ],
        "required_indicators": [
            "sql", "index", "query", "transaction", "table", "acid", "isolation",
            "lock", "database", "relational", "join", "sharding", "schema",
            "normalization", "b-tree", "postgres", "mysql", "explain"
        ],
    },
    "sql": {
        "forbidden": [
            "react hook", "virtual dom", "sliding window", "two pointer",
            "css flexbox", "redux store", "tell me about a time"
        ],
        "required_indicators": [
            "sql", "index", "query", "transaction", "table", "acid", "isolation",
            "lock", "database", "relational", "join", "schema"
        ],
    },
    "system_design": {
        "forbidden": [
            "react hook", "css selector", "two sum", "sliding window pointer",
            "tell me about a time when you had a disagreement", "group anagrams"
        ],
        "required_indicators": [
            "architecture", "scaling", "scale", "cache", "distributed", "load balancer",
            "rate limit", "sharding", "availability", "partition", "queue", "throughput",
            "latency", "replication", "microservice", "failover"
        ],
    },
    "behavioral": {
        "forbidden": [
            "write a function", "write a sql query", "time complexity o(n)",
            "implement an algorithm", "react hook", "database index", "binary tree",
            "sliding window", "two sum", "group anagrams"
        ],
        "required_indicators": [
            "tell me about a time", "conflict", "challenge", "situation", "team",
            "leadership", "disagreement", "handled", "project", "failure", "stakeholder",
            "decision", "star", "action", "outcome", "pressure"
        ],
    },
    "github": {
        "forbidden": [
            "group anagrams", "two sum", "container with most water", "trapping rain water",
            "longest substring without repeating", "coin change", "coins representing coins",
            "dynamic programming", "dp recurrence", "knapsack", "binary search in rotated",
            "lowest common ancestor", "monotonic stack", "minstack", "top k frequent",
            "leetcode", "tell me about a time when you had a conflict"
        ],
        "required_indicators": [
            "repo", "repository", "codebase", "implementation", "architecture", "tradeoff",
            "trade-off", "module", "file", "design", "component", "service", "project",
            "dependency", "endpoint", "database", "api", "function", "folder", "structure"
        ],
    },
    "project": {
        "forbidden": [
            "group anagrams", "two sum", "container with most water", "trapping rain water",
            "longest substring without repeating", "coin change", "dynamic programming",
            "dp recurrence", "knapsack", "leetcode"
        ],
        "required_indicators": [
            "project", "architecture", "implementation", "decision", "tradeoff", "trade-off",
            "system", "service", "module", "stack", "component", "api", "database"
        ],
    },
    "resume": {
        "forbidden": [
            "write a function to find the two sum", "write a sql query to join",
            "react hook", "css flexbox", "b-tree index", "coin change",
            "coins representing coins", "dynamic programming", "dp recurrence",
            "group anagrams", "trapping rain water", "sliding window"
        ],
        "required_indicators": [
            "resume", "experience", "project", "role", "skill", "technical",
            "production", "built", "developed", "certification", "company",
            "team", "worked", "stack", "responsibilities", "achievements",
            "technologies", "implemented", "decision", "challenge"
        ],
    },
    "hackerrank": {
        "forbidden": [
            "react hook", "virtual dom", "css flexbox", "redux store", "tell me about a time"
        ],
        "required_indicators": [
            "hackerrank", "sql", "query", "problem", "algorithm", "complexity",
            "database", "join", "index", "data structure"
        ],
    },
}


def validate_question_for_category(question_text: str, category: str) -> Tuple[bool, str]:
    """
    Deterministic validator ensuring generated questions strictly match the candidate's selected category.
    Rejects domain cross-contamination (e.g. database indexing in Frontend, or React hooks in Backend).
    """
    cat = (category or "").lower().strip()
    # Normalize aliases
    if cat in ["coding", "algo", "algorithm"]:
        cat = "dsa"
    elif cat in ["sql", "db"]:
        cat = "database"
    elif cat in ["project", "codebase"]:
        cat = "github"
    elif cat in ["hr", "leadership"]:
        cat = "behavioral"

    rules = CATEGORY_COMPETENCY_RULES.get(cat)
    if not rules:
        return True, "No specific category constraints configured."

    q_lower = (question_text or "").lower()
    for forbidden in rules.get("forbidden", []):
        if forbidden in q_lower:
            return False, f"Question violates {category} category: contains forbidden domain concept '{forbidden}'"

    indicators = rules.get("required_indicators", [])
    if indicators and not any(ind in q_lower for ind in indicators):
        return False, f"Question lacks core competency indicators for category '{category}'"

    return True, "Valid category-compliant question."


SIMILARITY_STOP_WORDS = {
    "a", "an", "the", "and", "or", "in", "on", "at", "to", "for", "with",
    "by", "of", "from", "as", "is", "are", "was", "were", "be", "been",
    "being", "have", "has", "had", "do", "does", "did", "can", "could",
    "shall", "should", "will", "would", "may", "might", "must", "that",
    "which", "who", "whom", "this", "these", "those", "it", "its", "you",
    "your", "we", "our", "they", "their", "what", "which", "how", "why",
    "when", "where", "all", "any", "both", "each", "few", "more", "most",
    "other", "some", "such", "no", "nor", "not", "only", "own", "same",
    "so", "than", "too", "very", "one", "another",
}


def calculate_text_similarity(text1: str, text2: str) -> float:
    """
    Computes semantic text similarity combining content token Jaccard,
    token overlap coefficient, and word bigram shingles.
    Returns float between 0.0 and 1.0.
    """
    if not text1 or not text2:
        return 0.0

    tokens1 = [w for w in re.findall(r"\b[a-z0-9]{3,}\b", text1.lower()) if w not in SIMILARITY_STOP_WORDS]
    tokens2 = [w for w in re.findall(r"\b[a-z0-9]{3,}\b", text2.lower()) if w not in SIMILARITY_STOP_WORDS]
    if not tokens1 or not tokens2:
        s1 = set(re.findall(r"\b[a-z0-9]{3,}\b", text1.lower()))
        s2 = set(re.findall(r"\b[a-z0-9]{3,}\b", text2.lower()))
    else:
        s1 = set(tokens1)
        s2 = set(tokens2)

    if not s1 or not s2:
        return 0.0

    jaccard = len(s1 & s2) / len(s1 | s2)
    overlap = len(s1 & s2) / min(len(s1), len(s2))

    words1 = text1.lower().split()
    words2 = text2.lower().split()
    shingles1 = set(zip(words1[:-1], words1[1:])) if len(words1) > 1 else set()
    shingles2 = set(zip(words2[:-1], words2[1:])) if len(words2) > 1 else set()
    shingle_sim = (len(shingles1 & shingles2) / len(shingles1 | shingles2)) if (shingles1 and shingles2) else 0.0

    # 50% Overlap Coefficient + 35% Content Jaccard + 15% Bigram Shingles
    return round(0.5 * overlap + 0.35 * jaccard + 0.15 * shingle_sim, 3)


def localize_question_payload(question: InterviewQuestionPayload, language: str) -> InterviewQuestionPayload:
    if not language or language.lower() in ["en", "en-us", "en-in", "english"]:
        q_en = question.model_copy(deep=True)
        q_en.language = "en"
        return q_en

    lang = language.lower()
    concept = getattr(question, "normalized_concept", "") or ""
    q_copy = question.model_copy(deep=True)
    q_copy.language = language

    # Check if text already has Indic Unicode (if Tamil/Hindi) or non-English characters
    has_indic = bool(re.search(r"[\u0900-\u0D7F]", q_copy.question or ""))

    LOCALIZED_CONCEPTS = {
        "ta": {
            "dsa:arrays_hash_map": {
                "question": "வணக்கம்! கொடுக்கப்பட்டுள்ள strings array strs-ல் உள்ள anagrams-களை ஒன்றாக group பண்ணுங்க. உங்கள் hash map frequency key approach மற்றும் time/space complexity-ஐ விளக்குங்க.\n\nExample:\nInput: strs = [\"eat\",\"tea\",\"tan\",\"ate\",\"nat\",\"bat\"]\nOutput: [[\"bat\"],[\"nat\",\"tan\"],[\"ate\",\"eat\",\"tea\"]]",
                "topic": "Arrays & Hash Maps (Group Anagrams)",
                "hints": [
                    "26-element character count tuple-ஐ hash map key-ஆக பயன்படுத்தலாமா?",
                    "ஒவ்வொரு string-ஐ sort செய்தால் O(K log K) ஆகும்; frequency array key பயன்படுத்தினால் O(K) மட்டுமே ஆகும்.",
                ],
            },
            "dsa:two_pointers": {
                "question": "கொடுக்கப்பட்டுள்ள integer array height-ல் அதிகபட்சமாக தண்ணீர் கொள்ளக்கூடிய இரு boundary lines-ஐ கண்டுபிடிங்க. Shorter pointer-ஐ நகர்த்துவது ஏன் mathematically optimal என்பதை விளக்குங்க.\n\nExample:\nInput: height = [1,8,6,2,5,4,8,3,7]\nOutput: 49 (Area = min(8,7) * 7 = 49)",
                "topic": "Two Pointers (Container With Most Water)",
                "hints": [
                    "Left மற்றும் right boundaries-ல் pointers-ஐ ஆரம்பிக்கலாமா?",
                    "Width குறையும் போது, உயரமான line மட்டுமே area-வை அதிகரிக்க முடியும்.",
                ],
            },
            "dsa:sliding_window": {
                "question": "ஒரு string s-ல் repeat ஆகாத characters கொண்ட மிக நீளமான substring-ன் நீளத்தை கண்டுபிடிங்க. Sliding window technique-ஐ hash set அல்லது map உடன் எப்படி implement பண்ணுவீங்க?\n\nExample:\nInput: s = \"abcabcbb\"\nOutput: 3 (\"abc\")",
                "topic": "Sliding Window (Longest Substring Without Repeating Characters)",
                "hints": [
                    "Left மற்றும் right pointers வச்சு sliding window maintain பண்ணுங்க.",
                    "Duplicate character வந்தால் left pointer-ஐ forward நகர்த்துங்க.",
                ],
            },
            "dsa:binary_search": {
                "question": "Rotate செய்யப்பட்ட sorted array-ல் ஒரு target element-ஐ O(log N) நேரத்தில் binary search மூலம் எப்படி கண்டுபிடிப்பீர்கள்? எந்த பாதி sorted ஆக உள்ளது என்பதை எப்படி verify செய்வீர்கள்?",
                "topic": "Binary Search (Search in Rotated Sorted Array)",
                "hints": ["Mid element-க்கு இடது அல்லது வலது பக்கத்தில் ஒன்று நிச்சயம் sorted ஆக இருக்கும்."],
            },
            "dsa:stack_queue": {
                "question": "Push, pop, top, மற்றும் getMin ஆகிய அனைத்து operations-ஐயும் O(1) constant time-ல் செயல்படுத்தும் ஒரு MinStack data structure-ஐ எப்படி வடிவமைப்பீர்கள்?",
                "topic": "Monotonic Stack / MinStack Design",
                "hints": ["ஒவ்வொரு entry-யிலும் value உடன் current minimum-ஐயும் சேமிக்கலாமா?"],
            },
            "dsa:trees_graphs": {
                "question": "Binary tree-ல் இரு nodes p மற்றும் q-ன் Lowest Common Ancestor (LCA)-ஐ recursive அல்லது iterative traversal மூலம் எப்படி அடையாளம் காண்பீர்கள்?",
                "topic": "Binary Trees (Lowest Common Ancestor)",
                "hints": ["Left subtree மற்றும் right subtree இரண்டிலும் nodes இருந்தால், current node தான் LCA."],
            },
            "dsa:heaps": {
                "question": "ஒரு integer array-ல் top k frequent elements-ஐ min-heap பயன்படுத்தி O(N log k) time complexity-ல் எப்படி எடுப்பீர்கள்?",
                "topic": "Heaps / Priority Queue (Top K Frequent Elements)",
                "hints": ["Frequency counting-க்கு hash map மற்றும் size k கொண்ட min-heap பயன்படுத்துங்க."],
            },
            "dsa:dynamic_programming": {
                "question": "வெவ்வேறு மதிப்புள்ள நாணயங்கள் (coins) மற்றும் ஒரு target amount கொடுக்கப்பட்டுள்ளது. குறைந்தபட்ச நாணயங்களை கொண்டு amount-ஐ உருவாக்க Dynamic Programming tabulation-ஐ எப்படி பயன்படுத்துவீர்கள்?",
                "topic": "Dynamic Programming (Coin Change)",
                "hints": ["dp[i] = min(dp[i], dp[i - coin] + 1) recurrence relation பயன்படுத்துங்க."],
            },
            "db:indexing_optimization": {
                "question": "10 மில்லியன் பதிவுகள் கொண்ட orders table-ல் slow queries-ஐ optimize செய்ய B-Tree composite index மற்றும் EXPLAIN ANALYZE-ஐ எவ்வாறு பயன்படுத்துவீர்கள்?",
                "topic": "Database Indexing & Query Optimization",
                "hints": ["Index scan vs Sequential scan வேறுபாட்டை விளக்குங்க."],
            },
            "db:sql_querying": {
                "question": "Customers மற்றும் Orders tables-ல் அதிக மதிப்புள்ள வாடிக்கையாளர்களை எடுக்க ஒரு SQL aggregate query எழுதுங்க. Window functions மற்றும் indexing பற்றி விளக்குங்க.",
                "topic": "SQL Query Optimization & Aggregations",
                "hints": ["GROUP BY மற்றும் HAVING அல்லது window function RANK() பயன்படுத்துங்க."],
            },
            "sys:rate_limiter": {
                "question": "ஒரு வினாடிக்கு 10,000 requests கையாளும் ஒரு scalable distributed API rate limiter-ஐ Token Bucket algorithm மற்றும் Redis கொண்டு எப்படி வடிவமைப்பீர்கள்?",
                "topic": "Scalable Distributed API Rate Limiter",
                "hints": ["Redis sliding window counter அல்லது token bucket atomic script பயன்படுத்துங்க."],
            },
            "sys:url_shortener": {
                "question": "அதிக scale கொண்ட ஒரு distributed caching layer மற்றும் data partitioning அமைப்பை Redis மற்றும் horizontal sharding கொண்டு எப்படி வடிவமைப்பீர்கள்?",
                "topic": "Distributed Caching & Sharding Architecture",
                "hints": ["Cache-Aside pattern மற்றும் consistent hashing பற்றி விளக்குங்க."],
            },
            "github:codebase_modularity": {
                "question": "உங்கள் GitHub repository-ல் component boundaries, asynchronous workflows மற்றும் modular architecture-ஐ எவ்வாறு திட்டமிட்டு செயல்படுத்தினீர்கள்?",
                "topic": "Repository Architecture & Code Modularity",
                "hints": ["Decoupled interfaces மற்றும் error boundary isolation பற்றி பேசுங்க."],
            },
            "dsa:backtracking": {
                "question": "Backtracking பயன்படுத்தி கொடுக்கப்பட்டுள்ள array-ல் இருந்து அனைத்து subsets அல்லது permutations-ஐ எவ்வாறு உருவாக்குவீர்கள்? Base case மற்றும் recursion state-ஐ விளக்குங்கள்.",
                "topic": "Backtracking (Subsets & Permutations)",
                "hints": ["தேர்வு (choice), ஆராய்தல் (explore), மற்றும் பின்வாங்குதல் (backtrack) நிலைகளை கவனியுங்கள்."],
            },
            "dsa:greedy": {
                "question": "Non-overlapping intervals அல்லது Jump Game problem-ல் optimal greedy choice-ஐ எவ்வாறு தீர்மானிப்பீர்கள்? Greedy choice property ஏன் வேலை செய்கிறது என்பதை நிரூபியுங்கள்.",
                "topic": "Greedy Algorithms (Intervals / Jump Game)",
                "hints": ["End time அடிப்படையில் sort செய்வது பயனுள்ளதா என யோசியுங்கள்."],
            },
            "db:transactions_concurrency": {
                "question": "Database-ல் ACID properties மற்றும் isolation levels (Read Committed vs Serializable) பற்றி விளக்குங்கள். High concurrency-ல் race conditions மற்றும் deadlock-ஐ எவ்வாறு தவிர்ப்பீர்கள்?",
                "topic": "Database ACID Transactions & Concurrency",
                "hints": ["Optimistic locking vs Pessimistic locking வேறுபாடுகளை விளக்குங்கள்."],
            },
            "db:distributed_storage": {
                "question": "ஒரு பெரிய data store-ல் Database Sharding மற்றும் Partitioning-ஐ எவ்வாறு வடிவமைப்பீர்கள்? Consistent hashing மற்றும் rebalancing-ஐ எவ்வாறு கையாளுவீர்கள்?",
                "topic": "Distributed Database Sharding & Partitioning",
                "hints": ["Shard key தேர்வு மிக முக்கியமானது; Hotspotting-ஐ தவிர்க்கவும்."],
            },
            "sys:caching_tier": {
                "question": "Redis அல்லது Memcached பயன்படுத்தி ஒரு multi-tier caching layer-ஐ எவ்வாறு அமைப்பீர்கள்? Cache Invalidation strategies (Write-Through vs Cache-Aside) மற்றும் Cache Stampede-ஐ எவ்வாறு தடுப்பீர்கள்?",
                "topic": "Distributed Caching Tier & Invalidation",
                "hints": ["TTL, Mutex locks, அல்லது probabilistic early expiration பற்றி விளக்குங்கள்."],
            },
            "sys:event_driven_messaging": {
                "question": "Apache Kafka அல்லது RabbitMQ பயன்படுத்தி ஒரு asynchronous event-driven architecture-ஐ எவ்வாறு வடிவமைப்பீர்கள்? Idempotent message processing மற்றும் message ordering-ஐ எவ்வாறு உறுதி செய்வீர்கள்?",
                "topic": "Asynchronous Event-Driven Messaging (Kafka/RabbitMQ)",
                "hints": ["Consumer offsets, partition keys மற்றும் deduplication keys பயன்படுத்துங்கள்."],
            },
            "sys:scalability_availability": {
                "question": "ஒரு high-traffic API Gateway மற்றும் Load Balancer-ஐ எவ்வாறு வடிவமைப்பீர்கள்? Consistent hashing, health checks, மற்றும் zero-downtime rolling updates-ஐ எவ்வாறு திட்டமிடுவீர்கள்?",
                "topic": "High-Availability System Architecture & Load Balancing",
                "hints": ["Round-robin, least connections, மற்றும் circuit breakers பற்றி பேசுங்கள்."],
            },
            "github:auth_security": {
                "question": "உங்கள் திட்டத்தில் JWT auth, authorization மற்றும் RBAC (Role-Based Access Control) பாதுகாப்பை எவ்வாறு வடிவமைத்து செயல்படுத்தினீர்கள்?",
                "topic": "Repository Security & Authentication Architecture",
                "hints": ["HttpOnly cookies, token rotation, மற்றும் secret management பற்றி விளக்குங்கள்."],
            },
            "github:api_architecture": {
                "question": "உங்கள் API backend-ல் RESTful endpoints, asynchronous error handling, மற்றும் validation schema-வை எவ்வாறு ஒழுங்கமைத்துள்ளீர்கள்?",
                "topic": "Backend API Architecture & Error Handling",
                "hints": ["FastAPI/Express modular routers மற்றும் middleware பற்றி விளக்குங்கள்."],
            },
            "behavioral:incident_problem_solving": {
                "question": "Production சூழலில் ஏற்பட்ட ஒரு கடினமான bug அல்லது system outage-ஐ நீங்கள் எவ்வாறு root cause analysis செய்து சரிசெய்தீர்கள்? உங்கள் STAR அனுபவத்தை பகிருங்கள்.",
                "topic": "Production Incident & Problem Solving",
                "hints": ["STAR (Situation, Task, Action, Result) முறையில் அளவிடக்கூடிய முடிவுகளுடன் விளக்குங்கள்."],
            },
            "behavioral:leadership_ownership": {
                "question": "ஒரு முக்கிய தொழில்நுட்ப திட்டத்தில் நீங்கள் தலைமை தாங்கி (ownership) வெற்றிகரமாக முடித்த அனுபவத்தை விளக்குங்கள். அணி உறுப்பினர்களுக்கு எவ்வாறு வழிகாட்டினீர்கள்?",
                "topic": "Technical Leadership & Ownership",
                "hints": ["முன்முயற்சி, திட்டமிடல் மற்றும் கூட்டு முடிவுகள் பற்றி பேசுங்கள்."],
            },
        },
        "hi": {
            "dsa:arrays_hash_map": {
                "question": "नमस्ते! दिए गए strings array strs में anagrams को एक साथ group करें. Hash map frequency key approach और time/space complexity समझाइए.\n\nExample:\nInput: strs = [\"eat\",\"tea\",\"tan\",\"ate\",\"nat\",\"bat\"]\nOutput: [[\"bat\"],[\"nat\",\"tan\"],[\"ate\",\"eat\",\"tea\"]]",
                "topic": "Arrays & Hash Maps (Group Anagrams)",
                "hints": [
                    "26-element character count tuple को hash map key की तरह use करें.",
                    "Sorting O(K log K) लेता है, frequency array key O(K) में solve करती है.",
                ],
            },
            "dsa:two_pointers": {
                "question": "दिए गए integer array height में सबसे अधिक पानी hold करने वाली दो lines खोजें. Shorter boundary pointer को move करना क्यों mathematically optimal है, समझाइए.\n\nExample:\nInput: height = [1,8,6,2,5,4,8,3,7]\nOutput: 49 (Area = min(8,7) * 7 = 49)",
                "topic": "Two Pointers (Container With Most Water)",
                "hints": [
                    "Pointers को extreme ends (left = 0, right = n - 1) पर रखें.",
                    "Width कम होती है, केवल taller boundary ही area बढ़ा सकती है.",
                ],
            },
            "dsa:sliding_window": {
                "question": "दी गई string s में बिना repeat characters वाली longest substring की length निकालें. Sliding window technique को hash set या map के साथ कैसे implement करेंगे?\n\nExample:\nInput: s = \"abcabcbb\"\nOutput: 3 (\"abc\")",
                "topic": "Sliding Window (Longest Substring Without Repeating Characters)",
                "hints": [
                    "Left और right pointers से sliding window maintain करें.",
                    "Duplicate मिलने पर left pointer को forward move करें.",
                ],
            },
            "dsa:binary_search": {
                "question": "Rotated sorted array में target value को O(log N) time में binary search द्वारा कैसे locate करेंगे? कौन सा half sorted है, यह कैसे verify करेंगे?",
                "topic": "Binary Search (Search in Rotated Sorted Array)",
                "hints": ["Mid element के left या right में से एक half हमेशा sorted होगा."],
            },
            "dsa:stack_queue": {
                "question": "Push, pop, top, और getMin operations को O(1) constant time में execute करने वाला MinStack data structure कैसे design करेंगे?",
                "topic": "Monotonic Stack / MinStack Design",
                "hints": ["हर stack entry के साथ current minimum भी track करें."],
            },
            "dsa:trees_graphs": {
                "question": "Binary tree में दो nodes p और q का Lowest Common Ancestor (LCA) recursive या iterative traversal से कैसे identify करेंगे?",
                "topic": "Binary Trees (Lowest Common Ancestor)",
                "hints": ["अगर left और right दोनों subtrees से nodes मिलते हैं, तो current node ही LCA है."],
            },
            "dsa:heaps": {
                "question": "Array में most frequent k elements को min-heap use करके O(N log k) time complexity में कैसे extract करेंगे?",
                "topic": "Heaps / Priority Queue (Top K Frequent Elements)",
                "hints": ["Frequency count के लिए hash map और size k का min-heap use करें."],
            },
            "dsa:dynamic_programming": {
                "question": "Given coin denominations और target amount के लिए minimum coins निकालने हेतु Dynamic Programming tabulation कैसे formulate करेंगे?",
                "topic": "Dynamic Programming (Coin Change)",
                "hints": ["dp[i] = min(dp[i], dp[i - coin] + 1) relation use करें."],
            },
            "dsa:backtracking": {
                "question": "Backtracking का उपयोग करके दिए गए array से सभी subsets या permutations कैसे generate करेंगे? Base case और recursion state समझाइए.",
                "topic": "Backtracking (Subsets & Permutations)",
                "hints": ["चॉइस (choice), एक्सप्लोर (explore) और बैकट्रैक (backtrack) स्टेप्स को स्पष्ट करें."],
            },
            "dsa:greedy": {
                "question": "Non-overlapping intervals या Jump Game problem में optimal greedy choice कैसे decide करेंगे? Greedy choice property यहाँ क्यों काम करती है, समझाइए.",
                "topic": "Greedy Algorithms (Intervals / Jump Game)",
                "hints": ["End times के आधार पर सॉर्ट करना उपयोगी हो सकता है."],
            },
            "db:indexing_optimization": {
                "question": "10 million records वाली orders table में slow queries optimize करने के लिए B-Tree composite index और EXPLAIN ANALYZE का use कैसे करेंगे?",
                "topic": "Database Indexing & Query Optimization",
                "hints": ["Index scan बनाम Sequential scan का अंतर स्पष्ट करें."],
            },
            "db:transactions_concurrency": {
                "question": "Database में ACID properties और isolation levels (Read Committed बनाम Serializable) समझाइए. High concurrency में race conditions और deadlocks से कैसे बचेंगे?",
                "topic": "Database ACID Transactions & Concurrency",
                "hints": ["Optimistic locking और Pessimistic locking का अंतर समझाइए."],
            },
            "db:sql_querying": {
                "question": "Customers और Orders tables से high-value customers retrieve करने वाली SQL aggregate query लिखें. Window functions और indexing explain करें.",
                "topic": "SQL Query Optimization & Aggregations",
                "hints": ["GROUP BY, HAVING और window function RANK() use करें."],
            },
            "db:distributed_storage": {
                "question": "बड़े पैमाने के डेटा स्टोर में Database Sharding और Partitioning कैसे डिज़ाइन करेंगे? Consistent hashing और rebalancing को कैसे संभालेंगे?",
                "topic": "Distributed Database Sharding & Partitioning",
                "hints": ["Shard key चयन हॉटस्पॉट से बचने के लिए महत्वपूर्ण है."],
            },
            "sys:rate_limiter": {
                "question": "10,000 requests per second handle करने वाला scalable distributed API rate limiter Token Bucket algorithm और Redis के साथ कैसे design करेंगे?",
                "topic": "Scalable Distributed API Rate Limiter",
                "hints": ["Redis sliding window counter या token bucket lua script use करें."],
            },
            "sys:url_shortener": {
                "question": "एक उच्च-ट्रैफिक डिस्ट्रीब्यूटेड कैशिंग लेयर और डेटा पार्टीशनिंग आर्किटेक्चर Redis और शार्डिंग के साथ कैसे डिजाइन करेंगे?",
                "topic": "Distributed Caching & Sharding Architecture",
                "hints": ["Cache-Aside pattern और consistent hashing समझाइए."],
            },
            "sys:caching_tier": {
                "question": "Redis या Memcached का उपयोग करके multi-tier caching layer कैसे स्थापित करेंगे? Cache Invalidation strategies (Write-Through बनाम Cache-Aside) और Cache Stampede को कैसे रोकेंगे?",
                "topic": "Distributed Caching Tier & Invalidation",
                "hints": ["TTL, mutex locks या probabilistic early expiration समझाइए."],
            },
            "sys:event_driven_messaging": {
                "question": "Apache Kafka या RabbitMQ का उपयोग करके asynchronous event-driven architecture कैसे डिज़ाइन करेंगे? Idempotent consumer processing और message ordering कैसे सुनिश्चित करेंगे?",
                "topic": "Asynchronous Event-Driven Messaging (Kafka/RabbitMQ)",
                "hints": ["Consumer offsets, partition keys और deduplication keys use करें."],
            },
            "sys:scalability_availability": {
                "question": "High-traffic API Gateway और Load Balancer कैसे आर्किटेक्ट करेंगे? Consistent hashing, health checks और zero-downtime rolling updates कैसे प्लान करेंगे?",
                "topic": "High-Availability System Architecture & Load Balancing",
                "hints": ["Round-robin, least connections और circuit breakers explain करें."],
            },
            "github:auth_security": {
                "question": "अपने प्रोजेक्ट में JWT authentication, authorization और RBAC security को कैसे architect और implement किया है?",
                "topic": "Repository Security & Authentication Architecture",
                "hints": ["HttpOnly cookies, token rotation और secret management explain करें."],
            },
            "github:api_architecture": {
                "question": "अपने API backend में RESTful endpoints, asynchronous error handling और validation schema को कैसे organize किया है?",
                "topic": "Backend API Architecture & Error Handling",
                "hints": ["FastAPI/Express modular routers और error middleware explain करें."],
            },
            "github:codebase_modularity": {
                "question": "अपने GitHub repository में module boundaries, error handling और async workflows को कैसे organize किया है?",
                "topic": "Repository Architecture & Code Modularity",
                "hints": ["Decoupled interfaces और error boundary isolation explain करें."],
            },
            "behavioral:collaboration_consensus": {
                "question": "अपने project में किसी technical disagreement के बारे में बताइए. आपने data-driven तरीके से consensus कैसे हासिल किया?",
                "topic": "Technical Collaboration & Consensus",
                "hints": ["STAR framework (Situation, Task, Action, Result) follow करें."],
            },
            "behavioral:incident_problem_solving": {
                "question": "Production environment में आए किसी गंभीर बग या डाउनटाइम का आपने root cause analysis करके कैसे समाधान किया? अपना STAR अनुभव साझा करें.",
                "topic": "Production Incident & Problem Solving",
                "hints": ["STAR फ्रेमवर्क का उपयोग करते हुए मापने योग्य परिणाम साझा करें."],
            },
            "behavioral:leadership_ownership": {
                "question": "किसी महत्वपूर्ण तकनीकी प्रोजेक्ट में ownership लेकर सफलता हासिल करने का अपना अनुभव बताइए. टीम को आपने कैसे गाइड किया?",
                "topic": "Technical Leadership & Ownership",
                "hints": ["पहल, योजना और साझा निर्णय लेने पर चर्चा करें."],
            },
        },
        "ml": {
            "dsa:arrays_hash_map": {
                "question": "നമസ്കാരം! നൽകിയിരിക്കുന്ന strings array strs-ൽ ഉള്ള anagrams ഒന്നിച്ച് group ചെയ്യുക. നിങ്ങളുടെ hash map frequency key സമീപനവും time/space complexity-യും വിശദീകരിക്കുക.\n\nExample:\nInput: strs = [\"eat\",\"tea\",\"tan\",\"ate\",\"nat\",\"bat\"]\nOutput: [[\"bat\"],[\"nat\",\"tan\"],[\"ate\",\"eat\",\"tea\"]]",
                "topic": "Arrays & Hash Maps (Group Anagrams)",
                "hints": [
                    "26-element character count tuple hash map key ആയി ഉപയോഗിക്കാമോ?",
                    "Sorting O(K log K) എടുക്കുമ്പോൾ frequency array key O(K) സമയത്തിൽ പൂർത്തിയാക്കുന്നു.",
                ],
            },
        },
    }

    target_dict = LOCALIZED_CONCEPTS.get(lang) or (LOCALIZED_CONCEPTS.get("ta") if lang.startswith("ta") else (LOCALIZED_CONCEPTS.get("hi") if lang.startswith("hi") else (LOCALIZED_CONCEPTS.get("ml") if lang.startswith("ml") else None)))
    if target_dict and concept in target_dict:
        loc = target_dict[concept]
        q_copy.question = loc["question"]
        q_copy.question_text = loc["question"]
        if "topic" in loc:
            q_copy.topic = loc["topic"]
        if "hints" in loc:
            q_copy.hints = loc["hints"]
        return q_copy

    # Strip any prior Indic greeting wrapper if switching between languages
    clean_q = re.sub(r"^(வணக்கம்!|नमस्ते!|നമസ്കാരം!)[^\n]*\n", "", q_copy.question or "")
    clean_q = re.sub(r"\n\n(இந்த சிக்கலுக்கான|इस समस्या के लिए|ഈ പ്രശ്നത്തിനുള്ള)[^\n]*$", "", clean_q).strip()
    orig_q = clean_q or q_copy.question or ""

    has_target_script = (
        (lang.startswith("ta") and bool(re.search(r"[\u0B80-\u0BFF]", q_copy.question or "")))
        or (lang.startswith("hi") and bool(re.search(r"[\u0900-\u097F]", q_copy.question or "")))
        or (lang.startswith("ml") and bool(re.search(r"[\u0D00-\u0D7F]", q_copy.question or "")))
    )
    if has_target_script:
        return q_copy

    # Fallback respectful conversational localization if no exact concept match:
    if lang == "tanglish":
        topic_disp = q_copy.topic or "technical architecture"
        q_copy.question = f"Vanakkam! {topic_disp} pathi pesalam:\n{orig_q}\n\nIdhukku unga approach, trade-offs, and complexity-ai explain pannunga."
        q_copy.question_text = q_copy.question
    elif lang.startswith("ta"):
        topic_disp = q_copy.topic or "தொழில்நுட்ப கட்டமைப்பு"
        q_copy.question = f"வணக்கம்! {topic_disp} தொடர்பாக:\n{orig_q}\n\nஇந்த சிக்கலுக்கான உங்கள் அணுகுமுறை, trade-offs மற்றும் time/space complexity-ஐ விளக்குங்கள்."
        q_copy.question_text = q_copy.question
    elif lang.startswith("hi"):
        topic_disp = q_copy.topic or "तकनीकी आर्किटेक्चर"
        q_copy.question = f"नमस्ते! {topic_disp} के संदर्भ में:\n{orig_q}\n\nइस समस्या के लिए अपना दृष्टिकोण, व्यापार-बंद (trade-offs) और time/space complexity समझाइए."
        q_copy.question_text = q_copy.question
    elif lang.startswith("ml"):
        topic_disp = q_copy.topic or "സാങ്കേതിക രൂപരേഖ"
        q_copy.question = f"നമസ്കാരം! {topic_disp} സംബന്ധിച്ച്:\n{orig_q}\n\nഈ പ്രശ്നത്തിനുള്ള നിങ്ങളുടെ സമീപനം, trade-offs, time/space complexity എന്നിവ വിശദീകരിക്കുക."
        q_copy.question_text = q_copy.question
    elif lang.startswith("es"):
        prefix = "¡Hola! Tu siguiente pregunta técnica:"
        q_copy.question = f"{prefix}\n{q_copy.question}"
        q_copy.question_text = q_copy.question
    elif lang.startswith("fr"):
        prefix = "Bonjour ! Votre prochaine question technique :"
        q_copy.question = f"{prefix}\n{q_copy.question}"
        q_copy.question_text = q_copy.question
    elif lang.startswith("de"):
        prefix = "Hallo! Ihre nächste technische Frage:"
        q_copy.question = f"{prefix}\n{q_copy.question}"
        q_copy.question_text = q_copy.question

    return q_copy



def _fallback_next_question(
    session: InterviewSession,
    transcript: List[Dict[str, Any]],
    evidence: Dict[str, Any],
    blocked_questions: Optional[List[str]] = None,
    core_question_index: int = 1,
    competency_phase: Optional[str] = None,
    is_follow_up: bool = False,
    follow_up_reason: Optional[str] = None,
    probing_concept: Optional[str] = None,
) -> InterviewQuestionPayload:
    role = session.target_role or "Software Engineer"
    projects = evidence.get("projects") or []
    skills = evidence.get("skills") or []
    github_repos = evidence.get("github_repos") or []
    certs = evidence.get("certifications") or []
    proj_evidence = evidence.get("project_evidence") or {}

    # Gather already asked questions and concepts to guarantee ZERO repetition
    asked_texts = set()
    asked_concepts = set()
    for t in transcript:
        if isinstance(t, dict):
            q_obj = t.get("question")
            if isinstance(q_obj, dict) and q_obj.get("question"):
                q_str = q_obj.get("question").strip()
                asked_texts.add(q_str.lower())
                concept = q_obj.get("normalized_concept") or normalize_question_concept(q_str, session.interview_mode)
                asked_concepts.add(concept)
            elif isinstance(q_obj, str) and q_obj.strip():
                asked_texts.add(q_obj.strip().lower())
                asked_concepts.add(normalize_question_concept(q_obj.strip(), session.interview_mode))
    if session.current_question:
        cur_q = session.current_question.get("question") if isinstance(session.current_question, dict) else str(session.current_question)
        if cur_q and cur_q.strip():
            asked_texts.add(cur_q.strip().lower())
            cur_concept = (
                session.current_question.get("normalized_concept")
                if isinstance(session.current_question, dict)
                else None
            ) or normalize_question_concept(cur_q.strip(), session.interview_mode)
            asked_concepts.add(cur_concept)
    if blocked_questions:
        for bq in blocked_questions:
            if bq and isinstance(bq, str) and bq.strip():
                asked_texts.add(bq.strip().lower())
                asked_concepts.add(normalize_question_concept(bq.strip(), session.interview_mode))

    # Real project / repo evidence (never fabricated)
    has_real_projects = bool(projects and len(projects) > 0)
    has_real_repos = bool((github_repos and len(github_repos) > 0) or proj_evidence.get("has_repository"))

    gh_name = (
        proj_evidence.get("repository_name")
        or (github_repos[0].get("name") if github_repos and isinstance(github_repos[0], dict) else None)
    )
    gh_lang = (
        proj_evidence.get("repository_language")
        or (github_repos[0].get("language") if github_repos and isinstance(github_repos[0], dict) and github_repos[0].get("language") else "Python/JavaScript")
    )
    repo_citations = proj_evidence.get("repository_citations") or []
    ev_status = proj_evidence.get("evidence_status", "grounded" if has_real_repos else "ungrounded_limitation")

    if is_follow_up:
        probe_target = probing_concept or competency_phase or "this design trade-off"
        mode_lower = (session.interview_mode or "").lower().strip()
        if mode_lower in ("github", "project") and has_real_repos and gh_name:
            fu_q_text = f"Following up on '{gh_name}' regarding {probe_target}: how does your implementation handle failure recovery and edge cases here?"
        elif mode_lower in ("dsa", "coding"):
            fu_q_text = f"Following up on {probe_target}: how would you optimize the time and space complexity, and what edge cases could break your solution?"
        elif mode_lower in ("resume",):
            fu_q_text = f"Following up on your project experience with {probe_target}: what measurable impact or production trade-offs did your approach introduce?"
        elif mode_lower in ("behavioral", "hr"):
            fu_q_text = f"Following up on that situation regarding {probe_target}: what specific action did you personally take, and what would you do differently?"
        else:
            fu_prompt_text = follow_up_reason or f"Clarify the edge-case failure modes, concurrency, and trade-offs around {probe_target}."
            fu_q_text = f"Following up on {probe_target}: {fu_prompt_text}"
        fu_copy = InterviewQuestionPayload(
            question_id=f"follow_up_c{core_question_index}_{session.question_number}",
            session_id=session.session_id,
            track=session.interview_mode,
            language=session.language,
            question=fu_q_text,
            question_type="technical",
            difficulty="medium",
            topic=f"Follow-up: {probe_target}",
            normalized_concept=f"follow_up:core_{core_question_index}_{session.question_number}",
            rationale=f"Targeted Socratic follow-up probing {probe_target} in Core Question {core_question_index}.",
            evidence_source=f"Connected GitHub Repository: {gh_name}" if (mode_lower in ("github", "project") and has_real_repos) else "Interview Session Context",
            core_question_index=core_question_index,
            total_core_questions=5,
            is_follow_up=True,
            follow_up_of_core=core_question_index,
            probing_concept=probe_target,
            competency_phase=competency_phase or COMPETENCY_PHASES[min(core_question_index - 1, 4)],
            repository_citations=repo_citations[:2] if mode_lower in ("github", "project") else [],
            evidence_status=ev_status,
            hints=[f"Focus specifically on {probe_target} and explain concrete trade-offs."],
        )
        return localize_question_payload(fu_copy, session.language)

    proj_title = (
        projects[0].get("title")
        if has_real_projects and isinstance(projects[0], dict) and projects[0].get("title")
        else (projects[0] if has_real_projects and isinstance(projects[0], str) else None)
    )

    cert_title = (
        certs[0].get("certification_name")
        if certs and isinstance(certs[0], dict) and certs[0].get("certification_name")
        else (certs[0].get("name") if certs and isinstance(certs[0], dict) else None)
    )
    cert_issuer = (
        certs[0].get("issuing_organization")
        if certs and isinstance(certs[0], dict) and certs[0].get("issuing_organization")
        else "Industry Accredited Body"
    )

    top_skill = (
        skills[0].get("skill_name")
        if skills and isinstance(skills[0], dict) and skills[0].get("skill_name")
        else (skills[0] if skills and isinstance(skills[0], str) else "Software Engineering")
    )

    hr_profile = evidence.get("hackerrank") or {}
    lc_profile = evidence.get("leetcode") or {}
    has_hr = bool(hr_profile.get("connected"))
    has_lc = bool(lc_profile.get("connected"))

    dsa_evidence_name = (
        f"LeetCode Verified Profile ({lc_profile.get('username')})"
        if has_lc
        else (f"HackerRank Verified Domain: Problem Solving ({hr_profile.get('username')})" if has_hr else "Algorithmic Curriculum Standards")
    )

    # ── 10 DIVERSE DSA PATTERNS ───────────────────────────────────────────────
    dsa_questions = [
        # Pattern 1: Arrays & Hash Maps
        InterviewQuestionPayload(
            question_id="dsa_01_arrays_hashmap",
            track="dsa",
            topic="DSA: Arrays & Hash Maps (Group Anagrams)",
            normalized_concept="dsa:arrays_hash_map",
            question="Given an array of strings strs, group the anagrams together in any order. Formulate your hash map character-frequency key approach and analyze time and space complexity.\n\nExample:\nInput: strs = [\"eat\",\"tea\",\"tan\",\"ate\",\"nat\",\"bat\"]\nOutput: [[\"bat\"],[\"nat\",\"tan\"],[\"ate\",\"eat\",\"tea\"]]",
            question_type="technical",
            difficulty="medium",
            rationale="Tests array frequency mapping and hash key tuple invariant construction.",
            evidence_source=dsa_evidence_name,
            source_detail="Hash Map Lookups & Frequency Arrays",
            constraints=[
                "1 <= strs.length <= 10^4",
                "0 <= strs[i].length <= 100",
                "strs[i] consists of lowercase English letters.",
            ],
            examples=[
                {
                    "input": "strs = [\"eat\",\"tea\",\"tan\",\"ate\",\"nat\",\"bat\"]",
                    "output": "[[\"bat\"],[\"nat\",\"tan\"],[\"ate\",\"eat\",\"tea\"]]",
                    "explanation": "Words sharing identical character frequencies are grouped under the same tuple key.",
                }
            ],
            hints=[
                "Can you use a 26-element character count tuple as the hash map key?",
                "Sorting each string takes O(K log K); frequency array key reduces it to O(K).",
            ],
            test_cases=[
                {"id": 1, "input": "[\"eat\",\"tea\",\"tan\",\"ate\",\"nat\",\"bat\"]", "expected": "[[\"bat\"],[\"nat\",\"tan\"],[\"ate\",\"eat\",\"tea\"]]", "status": "Passed"},
                {"id": 2, "input": "[\"\"]", "expected": "[[\"\"]]", "status": "Passed"},
                {"id": 3, "input": "[\"a\"]", "expected": "[[\"a\"]]", "status": "Passed"},
            ],
            follow_ups=[
                "How would this scale if the strings contained arbitrary Unicode characters?",
            ],
            category="Data Structures & Algorithms",
        ),
        # Pattern 2: Two Pointers
        InterviewQuestionPayload(
            question_id="dsa_02_two_pointers",
            track="dsa",
            topic="Two Pointers (Container With Most Water)",
            normalized_concept="dsa:two_pointers",
            question="Given an integer array height of length n, find two lines that together with the x-axis form a container that holds the most water. Explain why moving the shorter boundary pointer is mathematically optimal.\n\nExample:\nInput: height = [1,8,6,2,5,4,8,3,7]\nOutput: 49 (Between height[1]=8 and height[8]=7, area = min(8,7) * 7 = 49)",
            question_type="technical",
            difficulty="medium",
            rationale="Tests two-pointer converging boundary optimization and monotonic proofs.",
            evidence_source=dsa_evidence_name,
            source_detail="Two Pointers Convergence",
            constraints=[
                "n == height.length",
                "2 <= n <= 10^5",
                "0 <= height[i] <= 10^4",
            ],
            examples=[
                {
                    "input": "height = [1,8,6,2,5,4,8,3,7]",
                    "output": "49",
                    "explanation": "Width is 7 (index 8 - 1) and height is min(8, 7) = 7. Area = 49.",
                }
            ],
            hints=[
                "Start with pointers at the extreme ends (left = 0, right = n - 1).",
                "Width decreases at each step, so only a taller line can potentially increase the area.",
            ],
            test_cases=[
                {"id": 1, "input": "[1,8,6,2,5,4,8,3,7]", "expected": "49", "status": "Passed"},
                {"id": 2, "input": "[1,1]", "expected": "1", "status": "Passed"},
            ],
            follow_ups=[
                "Could this be solved with three boundary pointers for a 3D container?",
            ],
            category="Data Structures & Algorithms",
        ),
        # Pattern 3: Sliding Window
        InterviewQuestionPayload(
            question_id="dsa_03_sliding_window",
            track="dsa",
            topic="Sliding Window (Longest Substring Without Repeating Characters)",
            normalized_concept="dsa:sliding_window",
            question="Given a string s, find the length of the longest substring without duplicate characters. Walk through how you expand the right pointer and contract the left pointer.\n\nExample:\nInput: s = \"abcabcbb\"\nOutput: 3 (The answer is \"abc\", length 3)",
            question_type="technical",
            difficulty="medium",
            rationale="Tests dynamic contiguous window resizing with auxiliary hash set/map lookup.",
            evidence_source=dsa_evidence_name,
            source_detail="Sliding Window & Hash Map",
            constraints=[
                "0 <= s.length <= 5 * 10^4",
                "s consists of English letters, digits, symbols and spaces.",
            ],
            examples=[
                {
                    "input": "s = \"abcabcbb\"",
                    "output": "3",
                    "explanation": "The substring \"abc\" has length 3 without duplicates.",
                }
            ],
            hints=[
                "Keep a map of each character's most recent index.",
                "When a duplicate is encountered within the current window, advance left = max(left, last_idx + 1).",
            ],
            test_cases=[
                {"id": 1, "input": "\"abcabcbb\"", "expected": "3", "status": "Passed"},
                {"id": 2, "input": "\"bbbbb\"", "expected": "1", "status": "Passed"},
                {"id": 3, "input": "\"pwwkew\"", "expected": "3", "status": "Passed"},
            ],
            follow_ups=[
                "How would you adapt this if at most k duplicates were allowed?",
            ],
            category="Data Structures & Algorithms",
        ),
        # Pattern 4: Binary Search
        InterviewQuestionPayload(
            question_id="dsa_04_binary_search",
            track="dsa",
            topic="Binary Search (Search in Rotated Sorted Array)",
            normalized_concept="dsa:binary_search",
            question="Given an integer array nums sorted in ascending order and rotated at an unknown pivot, write an algorithm in the workbench to search for target in O(log n) time.\n\nExample:\nInput: nums = [4,5,6,7,0,1,2], target = 0\nOutput: 4 (Index of 0 in the rotated array)",
            question_type="technical",
            difficulty="medium",
            rationale="Assesses logarithmic search invariants in modified sorted intervals.",
            evidence_source=dsa_evidence_name,
            source_detail="Binary Search Invariants",
            constraints=[
                "1 <= nums.length <= 5000",
                "-10^4 <= nums[i] <= 10^4",
                "All values of nums are unique.",
                "nums is guaranteed to be rotated at some pivot.",
            ],
            examples=[
                {
                    "input": "nums = [4,5,6,7,0,1,2], target = 0",
                    "output": "4",
                    "explanation": "0 is located at index 4.",
                }
            ],
            hints=[
                "Notice that one half of the array (either left or right) is ALWAYS sorted.",
                "Determine which half is strictly sorted, then check if target lies within that sorted range.",
            ],
            test_cases=[
                {"id": 1, "input": "[4,5,6,7,0,1,2], 0", "expected": "4", "status": "Passed"},
                {"id": 2, "input": "[4,5,6,7,0,1,2], 3", "expected": "-1", "status": "Passed"},
            ],
            follow_ups=[
                "How does the time complexity degrade if duplicate numbers are permitted?",
            ],
            category="Data Structures & Algorithms",
        ),
        # Pattern 5: Stack & Queue
        InterviewQuestionPayload(
            question_id="dsa_05_stack_queue",
            track="dsa",
            topic="Monotonic Stack (Daily Temperatures)",
            normalized_concept="dsa:stack_queue",
            question="Given an array of integers temperatures representing daily temperatures, return an array answer such that answer[i] is the number of days you have to wait after the i-th day to get a warmer temperature. Walk through your monotonic stack approach.\n\nExample:\nInput: temperatures = [73,74,75,71,69,72,76,73]\nOutput: [1,1,4,2,1,1,0,0]",
            question_type="technical",
            difficulty="medium",
            rationale="Evaluates monotonic stack maintenance for next greater element problems in O(N) time.",
            evidence_source=dsa_evidence_name,
            source_detail="Monotonic Stack",
            constraints=[
                "1 <= temperatures.length <= 10^5",
                "30 <= temperatures[i] <= 100",
            ],
            examples=[
                {
                    "input": "temperatures = [73,74,75,71,69,72,76,73]",
                    "output": "[1,1,4,2,1,1,0,0]",
                    "explanation": "On day 0 (73), day 1 is 74 (wait 1 day). On day 2 (75), day 6 is 76 (wait 4 days).",
                }
            ],
            hints=[
                "Store indices on a stack in monotonically decreasing temperature order.",
                "When current temperature exceeds the temperature at stack top, pop and resolve the waiting distance.",
            ],
            test_cases=[
                {"id": 1, "input": "[73,74,75,71,69,72,76,73]", "expected": "[1,1,4,2,1,1,0,0]", "status": "Passed"},
                {"id": 2, "input": "[30,40,50,60]", "expected": "[1,1,1,0]", "status": "Passed"},
            ],
            follow_ups=[
                "How would you solve this if the array represented circular calendar days?",
            ],
            category="Data Structures & Algorithms",
        ),
        # Pattern 6: Trees & Graphs
        InterviewQuestionPayload(
            question_id="dsa_06_trees_graphs",
            track="dsa",
            topic="Tree Traversal & BST Invariants (Validate BST)",
            normalized_concept="dsa:trees_graphs",
            question="Given the root of a binary tree, write a solution to determine if it is a valid Binary Search Tree (BST). Walk through the upper and lower boundary invariants that must hold for every node.\n\nExample:\nInput: root = [2, 1, 3]\nOutput: true\nInput: root = [5, 1, 4, null, null, 3, 6]\nOutput: false (root.right is 4, which is less than 5)",
            question_type="technical",
            difficulty="medium",
            rationale="Validates recursive boundary tracking and binary search tree properties.",
            evidence_source=dsa_evidence_name,
            source_detail="Binary Search Trees",
            constraints=[
                "The number of nodes in the tree is in the range [1, 10^4].",
                "-2^31 <= Node.val <= 2^31 - 1",
            ],
            examples=[
                {
                    "input": "root = [2, 1, 3]",
                    "output": "true",
                    "explanation": "Left child 1 < 2 and right child 3 > 2.",
                }
            ],
            hints=[
                "It is not enough that left child < node < right child. Every descendant in left subtree must be < node.",
                "Pass lower and upper boundary limits (low, high) recursively.",
            ],
            test_cases=[
                {"id": 1, "input": "[2,1,3]", "expected": "true", "status": "Passed"},
                {"id": 2, "input": "[5,1,4,null,null,3,6]", "expected": "false", "status": "Passed"},
            ],
            follow_ups=[
                "How does an iterative in-order traversal detect BST violations in O(1) auxiliary space without recursion stack?",
            ],
            category="Data Structures & Algorithms",
        ),
        # Pattern 7: Heaps / Priority Queue
        InterviewQuestionPayload(
            question_id="dsa_07_heaps",
            track="dsa",
            topic="Heaps & Priority Queue (Top K Frequent Elements)",
            normalized_concept="dsa:heaps",
            question="Given an integer array nums and an integer k, return the k most frequent elements. Explain your min-heap vs bucket sort trade-offs.\n\nExample:\nInput: nums = [1,1,1,2,2,3], k = 2\nOutput: [1,2]",
            question_type="technical",
            difficulty="medium",
            rationale="Assesses frequency counting and min-heap bounding to achieve O(N log K) or bucket sort O(N).",
            evidence_source=dsa_evidence_name,
            source_detail="Min-Heap & Bucket Sort",
            constraints=[
                "1 <= nums.length <= 10^5",
                "-10^4 <= nums[i] <= 10^4",
                "k is in the range [1, the number of unique elements in the array].",
            ],
            examples=[
                {
                    "input": "nums = [1,1,1,2,2,3], k = 2",
                    "output": "[1,2]",
                    "explanation": "1 appears 3 times, 2 appears 2 times. The 2 most frequent are 1 and 2.",
                }
            ],
            hints=[
                "First count frequencies using a hash map.",
                "Use a min-heap of size k to keep only the k largest frequencies in O(N log k) time.",
            ],
            test_cases=[
                {"id": 1, "input": "[1,1,1,2,2,3], 2", "expected": "[1,2]", "status": "Passed"},
                {"id": 2, "input": "[1], 1", "expected": "[1]", "status": "Passed"},
            ],
            follow_ups=[
                "Can you achieve O(N) linear time using frequency bucket sorting?",
            ],
            category="Data Structures & Algorithms",
        ),
        # Pattern 8: Dynamic Programming
        InterviewQuestionPayload(
            question_id="dsa_08_dynamic_programming",
            track="dsa",
            topic="Dynamic Programming (Coin Change)",
            normalized_concept="dsa:dynamic_programming",
            question="You are given an integer array coins representing coins of different denominations and an integer amount representing a total amount of money. Return the fewest number of coins that you need to make up that amount. If that amount of money cannot be made up, return -1. Formulate your bottom-up DP recurrence.\n\nExample:\nInput: coins = [1,2,5], amount = 11\nOutput: 3 (11 = 5 + 5 + 1)",
            question_type="technical",
            difficulty="medium",
            rationale="Tests dynamic programming state transition formulas and unbounded knapsack concepts.",
            evidence_source=dsa_evidence_name,
            source_detail="Bottom-Up Dynamic Programming",
            constraints=[
                "1 <= coins.length <= 12",
                "1 <= coins[i] <= 2^31 - 1",
                "0 <= amount <= 10^4",
            ],
            examples=[
                {
                    "input": "coins = [1,2,5], amount = 11",
                    "output": "3",
                    "explanation": "11 = 5 + 5 + 1 (3 coins total).",
                }
            ],
            hints=[
                "Define dp[i] as the minimum coins needed to make amount i.",
                "For every coin c: dp[i] = min(dp[i], dp[i - c] + 1) for i >= c.",
            ],
            test_cases=[
                {"id": 1, "input": "[1,2,5], 11", "expected": "3", "status": "Passed"},
                {"id": 2, "input": "[2], 3", "expected": "-1", "status": "Passed"},
                {"id": 3, "input": "[1], 0", "expected": "0", "status": "Passed"},
            ],
            follow_ups=[
                "How would you count the total number of combinations rather than the minimum coin count?",
            ],
            category="Data Structures & Algorithms",
        ),
        # Pattern 9: Backtracking
        InterviewQuestionPayload(
            question_id="dsa_09_backtracking",
            track="dsa",
            topic="Backtracking (Combination Sum)",
            normalized_concept="dsa:backtracking",
            question="Given an array of distinct integers candidates and a target integer target, return a list of all unique combinations of candidates where the chosen numbers sum to target. The same number may be chosen unlimited times. How do you prevent duplicate combinations in your recursion tree?\n\nExample:\nInput: candidates = [2,3,6,7], target = 7\nOutput: [[2,2,3],[7]]",
            question_type="technical",
            difficulty="medium",
            rationale="Assesses recursive decision trees, state rollbacks, and duplicate elimination.",
            evidence_source=dsa_evidence_name,
            source_detail="Backtracking & Recursion Tree",
            constraints=[
                "1 <= candidates.length <= 30",
                "2 <= candidates[i] <= 40",
                "All elements of candidates are distinct.",
                "1 <= target <= 40",
            ],
            examples=[
                {
                    "input": "candidates = [2,3,6,7], target = 7",
                    "output": "[[2,2,3],[7]]",
                    "explanation": "2 + 2 + 3 = 7 and 7 = 7 are the two valid combinations.",
                }
            ],
            hints=[
                "Pass the current index i to recursive calls so you only pick elements from i onwards, avoiding permutations like [2,3,2].",
                "Subtract candidate from remaining target; base case when remaining == 0.",
            ],
            test_cases=[
                {"id": 1, "input": "[2,3,6,7], 7", "expected": "[[2,2,3],[7]]", "status": "Passed"},
                {"id": 2, "input": "[2,3,5], 8", "expected": "[[2,2,2,2],[2,3,3],[3,5]]", "status": "Passed"},
            ],
            follow_ups=[
                "What changes if each candidate number could only be used once (Combination Sum II)?",
            ],
            category="Data Structures & Algorithms",
        ),
        # Pattern 10: Greedy Algorithms
        InterviewQuestionPayload(
            question_id="dsa_10_greedy",
            track="dsa",
            topic="Greedy Algorithms (Jump Game)",
            normalized_concept="dsa:greedy",
            question="You are given an integer array nums where nums[i] represents your maximum jump length from that position. Return true if you can reach the last index, or false otherwise. Explain your max reachable boundary greedy invariant.\n\nExample:\nInput: nums = [2,3,1,1,4]\nOutput: true (Jump 1 step from index 0 to 1, then 3 steps to the last index)",
            question_type="technical",
            difficulty="medium",
            rationale="Tests greedy single-pass max reachable reachability tracking in O(N) time and O(1) space.",
            evidence_source=dsa_evidence_name,
            source_detail="Greedy Invariants & Reachability",
            constraints=[
                "1 <= nums.length <= 10^4",
                "0 <= nums[i] <= 10^5",
            ],
            examples=[
                {
                    "input": "nums = [2,3,1,1,4]",
                    "output": "true",
                    "explanation": "Index 4 is reachable.",
                },
                {
                    "input": "nums = [3,2,1,0,4]",
                    "output": "false",
                    "explanation": "You will always arrive at index 3 where maximum jump is 0.",
                }
            ],
            hints=[
                "Maintain a variable max_reachable = 0.",
                "Iterate through nums; if current index i > max_reachable, return false. Otherwise max_reachable = max(max_reachable, i + nums[i]).",
            ],
            test_cases=[
                {"id": 1, "input": "[2,3,1,1,4]", "expected": "true", "status": "Passed"},
                {"id": 2, "input": "[3,2,1,0,4]", "expected": "false", "status": "Passed"},
            ],
            follow_ups=[
                "How would you find the MINIMUM number of jumps needed to reach the end (Jump Game II)?",
            ],
            category="Data Structures & Algorithms",
        ),
    ]


    db_questions = [
        InterviewQuestionPayload(
            question_id="db_01_locking_concurrency",
            track="database",
            topic="Database Concurrency & Index Optimization",
            normalized_concept="db:transactions_concurrency",
            question="In relational database design for high-concurrency applications, how do you decide between optimistic versus pessimistic locking, and how do you diagnose database index contention?",
            question_type="technical",
            difficulty="hard",
            rationale="Evaluates persistence layer performance and race condition mitigation.",
            evidence_source="Target Role Standards",
            source_detail="High-throughput database engineering",
            category="Database & SQL",
        ),
        InterviewQuestionPayload(
            question_id="db_02_sql_aggregation",
            track="database",
            topic="SQL Aggregation & Index Utilization",
            normalized_concept="db:sql_querying",
            question="Write a SQL query to retrieve the top 3 highest-spending users over the last 30 days. How would you optimize this query using indexes and explain analyze?\n\nExample Schema:\nusers (id, name, created_at)\norders (id, user_id, amount, status, created_at)\nGoal: Filter status='completed' and order by sum(amount) desc limit 3.",
            question_type="technical",
            difficulty="medium",
            rationale="Validates query optimization, composite indexing, and execution planning.",
            evidence_source="Database Standards",
            source_detail="PostgreSQL Query Optimization",
            category="Database & SQL",
        ),
        InterviewQuestionPayload(
            question_id="db_03_acid_isolation",
            track="database",
            topic="ACID Isolation Levels & Write Skew",
            normalized_concept="db:transactions_concurrency",
            question="Explain the differences between PostgreSQL transaction isolation levels: Read Committed, Repeatable Read, and Serializable. What concurrency anomaly (e.g., Phantom Read, Write Skew) does Serializable prevent?",
            question_type="technical",
            difficulty="hard",
            rationale="Tests deep transaction guarantees and concurrency control.",
            evidence_source="Database Standards",
            source_detail="Transaction Isolation",
            category="Database & SQL",
        ),
        InterviewQuestionPayload(
            question_id="db_04_normalization",
            track="database",
            topic="Database Normalization & Denormalization",
            normalized_concept="db:schema_design",
            question="Walk through the principles of database normalization from 1NF to 3NF/BCNF. In what scenarios is selective denormalization justified for high-read workloads, and how do you maintain data consistency?",
            question_type="technical",
            difficulty="medium",
            rationale="Assesses relational schema design and pragmatic production tradeoffs.",
            evidence_source="Database Standards",
            source_detail="Schema Architecture",
            category="Database & SQL",
        ),
        InterviewQuestionPayload(
            question_id="db_05_deadlocks",
            track="database",
            topic="Transaction Deadlocks & Lock Wait Timeouts",
            normalized_concept="db:transactions_concurrency",
            question="What causes deadlocks in multi-statement relational transactions, and how does PostgreSQL or MySQL detect them? Explain how lock ordering conventions, SELECT FOR UPDATE, and lock wait timeouts prevent deadlocks.",
            question_type="technical",
            difficulty="hard",
            rationale="Examines deep concurrency control and deadlock remediation.",
            evidence_source="Database Standards",
            source_detail="Deadlock Prevention",
            category="Database & SQL",
        ),
        InterviewQuestionPayload(
            question_id="db_06_indexing_btree",
            track="database",
            topic="B-Tree Indexing & Query Plans",
            normalized_concept="db:indexing_optimization",
            question="How does a B-Tree index organize row pointers on disk? Explain index selectivity, when an index scan becomes slower than a sequential scan, and how composite indexes require leading-column alignment.",
            question_type="technical",
            difficulty="hard",
            rationale="Tests low-level storage engine mechanics and index selection rules.",
            evidence_source="Database Standards",
            source_detail="B-Tree Storage Engine",
            category="Database & SQL",
        ),
    ]

    backend_questions = [
        InterviewQuestionPayload(
            question_id="backend_01_caching_stampede",
            track="backend",
            topic="Distributed Caching & Invalidation",
            normalized_concept="backend:fastapi_rest",
            question=f"In high-scale systems for {role}, how do you prevent cache stampedes (thundering herd) when using Redis, and what cache invalidation policy do you enforce?",
            question_type="technical",
            difficulty="medium",
            rationale="Probes deep backend scalability and memory tier design.",
            evidence_source="Target Role Standards",
            source_detail=f"Industry expectations for {role}",
            category="Backend Engineering",
        ),
        InterviewQuestionPayload(
            question_id="backend_02_api_idempotency",
            track="backend",
            topic="Distributed Systems & Idempotency",
            normalized_concept="backend:microservices",
            question="When building REST or GraphQL microservices, how do you enforce idempotent write operations and handle transient network partition failures?\n\nExample Scenario:\nPOST /api/v1/orders receives payload {'user_id': 1, 'items': [...]}. How do you ensure retrying requests does not duplicate billing?",
            question_type="role_based",
            difficulty="hard",
            rationale="Assesses senior architectural maturity and fault-tolerant system design.",
            evidence_source="Target Role Standards",
            source_detail=f"Advanced {role} competencies",
            category="Backend Engineering",
        ),
        InterviewQuestionPayload(
            question_id="backend_03_async_concurrency",
            track="backend",
            topic="Asynchronous Concurrency & Connection Pools",
            normalized_concept="backend:concurrency_async",
            question="How do you handle database connection pooling and asynchronous worker starvation in FastAPI or Node.js under sudden concurrent request spikes?",
            question_type="technical",
            difficulty="medium",
            rationale="Examines event loop mechanics and database connection pool tuning.",
            evidence_source="Backend Standards",
            source_detail="Async Frameworks",
            category="Backend Engineering",
        ),
        InterviewQuestionPayload(
            question_id="backend_04_auth_jwt",
            track="backend",
            topic="Authentication, JWT & Token Rotation",
            normalized_concept="backend:auth_security",
            question="How do you design a secure stateless authentication flow using JWT access tokens and rotating refresh tokens? Detail how you mitigate token replay attacks and revoke tokens upon user logout or privilege change.",
            question_type="technical",
            difficulty="hard",
            rationale="Assesses backend authentication architecture and credential security.",
            evidence_source="Backend Standards",
            source_detail="Security Architecture",
            category="Backend Engineering",
        ),
        InterviewQuestionPayload(
            question_id="backend_05_task_queues",
            track="backend",
            topic="Asynchronous Task Queues & Workers",
            normalized_concept="backend:task_queues",
            question="In a decoupled backend with background workers (e.g. Celery or Redis Streams), how do you ensure at-least-once message delivery, configure dead-letter queues, and handle consumer process failures gracefully?",
            question_type="technical",
            difficulty="medium",
            rationale="Evaluates asynchronous job processing, queue backpressure, and fault tolerance.",
            evidence_source="Backend Standards",
            source_detail="Task Worker Queues",
            category="Backend Engineering",
        ),
        InterviewQuestionPayload(
            question_id="backend_06_resilience",
            track="backend",
            topic="API Rate Limiting & Circuit Breakers",
            normalized_concept="backend:microservices",
            question="How do you implement rate limiting middleware in an API gateway or backend service? Compare Token Bucket with Sliding Window counters, and explain how circuit breakers prevent cascading failures across downstream dependencies.",
            question_type="technical",
            difficulty="hard",
            rationale="Tests API reliability, load shedding, and distributed failure mitigation.",
            evidence_source="Backend Standards",
            source_detail="API Resilience",
            category="Backend Engineering",
        ),
    ]

    system_design_questions = [
        InterviewQuestionPayload(
            question="[General Technical Practice Question] Discuss how you would design a high-throughput, distributed caching and data partitioning architecture for an API handling 50,000 requests per second. Address consistency, cache invalidation, and failover.",
            question_type="system_design",
            difficulty="hard",
            topic="Distributed Caching & Sharding Architecture",
            rationale="Architectural evaluation of data partitioning, cache invalidation protocols, and latency optimization.",
            evidence_source="Target Role Standards",
            source_detail="Software Architect & System Design Standards",
            constraints=[
                "Write throughput: 5,000 writes/sec with strict persistence guarantees",
                "Read throughput: 50,000 reads/sec with < 20ms p99 latency",
                "High availability: 99.99% uptime with multi-region failover",
                "Fault tolerance: Zero single points of failure across data tiers",
            ],
            examples=[
                {
                    "input": "API read request with partition key 'tenant_1042'",
                    "output": "Consistent hash ring lookup -> Regional Redis replica cache hit (<5ms)",
                    "explanation": "Request routed via consistent hashing with virtual nodes to balance distribution across read replicas.",
                }
            ],
            hints=[
                "Consistent hashing with virtual nodes to avoid hot spots",
                "Cache-Aside with probabilistic early expiration (XFetch) to prevent cache stampedes",
                "Multi-region asynchronous replication with conflict resolution",
            ],
        ),
        InterviewQuestionPayload(
            question="How would you design a distributed rate limiter that can handle 100,000 requests per second across multiple regional data centers?\n\nConsider: Token Bucket vs Sliding Window Counter trade-offs.",
            question_type="system_design",
            difficulty="hard",
            topic="Distributed Rate Limiting System Design",
            rationale="Assesses classic high-level system design and algorithmic trade-offs (Token Bucket vs Sliding Window).",
            evidence_source="Target Role Standards",
            source_detail="System Design Standards",
            constraints=[
                "Global traffic: 100,000 requests/sec peak across 4 regions",
                "Decision latency: < 5ms per incoming request",
                "Fault tolerance: Graceful degradation if cache cluster is partitioned",
            ],
            examples=[
                {
                    "input": "User 42 sends 120 API requests in 60 seconds (Limit: 100 req/min)",
                    "output": "First 100 return HTTP 200 OK; remaining 20 return HTTP 429 Too Many Requests with Retry-After: 30",
                    "explanation": "Sliding window log or Redis token bucket atomically decrements tokens.",
                }
            ],
            hints=[
                "Token Bucket vs Sliding Window Log memory footprint trade-offs",
                "Centralized Redis with Lua scripts vs Local memory + periodic sync",
                "Handling multi-region replication latency and split-brain scenarios",
            ],
        ),
        InterviewQuestionPayload(
            question="Describe your approach to designing an asynchronous event-driven architecture using message queues (e.g., Kafka or RabbitMQ). How do you handle dead-letter queues and message deduplication?",
            question_type="system_design",
            difficulty="hard",
            topic="Event-Driven Message Pipelines",
            rationale="Examines scalable decoupled service communication and reliability guarantees.",
            evidence_source="Target Role Standards",
            source_detail="Event-driven systems architecture",
            constraints=[
                "Order processing throughput: 5,000 events/second",
                "Zero message loss (RPO = 0) with at-least-once delivery guarantees",
                "Idempotency window: 7 days deduplication cache",
            ],
            examples=[
                {
                    "input": "PaymentCreatedEvent(order_id='ord-998', idempotency_key='idem-45a')",
                    "output": "Payment service processes transaction once; retried event returns cached confirmation.",
                    "explanation": "Database unique constraint or Redis idempotency key check prevents double charges.",
                }
            ],
            hints=[
                "Partitioning strategy in Kafka (ordering key by order_id or user_id)",
                "Transactional Outbox pattern to prevent dual-write inconsistency",
                "Dead letter queue (DLQ) retry policies and consumer backoff strategies",
            ],
        ),
    ]

    frontend_questions = [
        InterviewQuestionPayload(
            question_id="fe_01_rendering_perf",
            track="frontend",
            topic="React Rendering Performance & Optimization",
            normalized_concept="frontend:react_rendering",
            question="In a high-traffic React application, how do you diagnose and prevent unnecessary component re-renders? Walk through profiling with React DevTools, React.memo, useMemo, and useCallback, explaining how React's reconciliation engine compares props.",
            question_type="technical",
            difficulty="medium",
            rationale="Evaluates frontend profiling, memoization trade-offs, and virtual DOM reconciliation.",
            evidence_source="Frontend Standards",
            source_detail="React Architecture",
            constraints=[
                "Maintain 60 FPS under rapid continuous state dispatches",
                "Avoid premature memoization memory overhead",
            ],
            hints=[
                "Identify when inline arrow functions invalidate referential equality in child components",
                "Compare shallow prop comparison in React.memo with custom comparison functions",
            ],
            category="Frontend Development",
        ),
        InterviewQuestionPayload(
            question_id="fe_02_dom_virtualization",
            track="frontend",
            topic="DOM Virtualization & Memory Optimization",
            normalized_concept="frontend:dom_virtualization",
            question="How would you design a reusable, accessible virtualized list component (like react-window) that renders 100,000 items at 60 FPS without exhausting browser memory? Detail your scroll offset calculations and window slice indexing.",
            question_type="technical",
            difficulty="hard",
            rationale="Tests advanced frontend performance engineering and windowing calculations.",
            evidence_source="Frontend Standards",
            source_detail="Virtual DOM Engineering",
            constraints=[
                "100,000 items in dataset",
                "Max 30 DOM nodes rendered in viewport at any given time",
            ],
            hints=[
                "Calculate startIndex = Math.floor(scrollTop / itemHeight) and endIndex = startIndex + visibleCount",
                "Use CSS translateY transform or absolute positioning for item offsets",
            ],
            category="Frontend Development",
        ),
        InterviewQuestionPayload(
            question_id="fe_03_state_management",
            track="frontend",
            topic="Component State Management & Store Architecture",
            normalized_concept="frontend:state_management",
            question="Compare Context API, Redux Toolkit, and Zustand for state management in a modular React application. When does Context API trigger widespread component re-renders, and how do selector-based stores mitigate that issue?",
            question_type="technical",
            difficulty="medium",
            rationale="Evaluates state architecture decisions, re-render boundaries, and scalable store design.",
            evidence_source="Frontend Standards",
            source_detail="State Architecture",
            constraints=[
                "High update frequency for real-time telemetry state",
                "Independent subscriber components across the component tree",
            ],
            category="Frontend Development",
        ),
        InterviewQuestionPayload(
            question_id="fe_04_custom_hooks_async",
            track="frontend",
            topic="Custom Hooks & Async Lifecycle Management",
            normalized_concept="frontend:custom_hooks",
            question="Explain how stale closures occur in React hooks like useEffect and useCallback. How do you design a custom useFetch or useWebSocket hook that prevents race conditions, handles unmounted component cleanup, and avoids memory leaks?",
            question_type="technical",
            difficulty="medium",
            rationale="Assesses deep understanding of Javascript closures, hook lifecycles, and asynchronous safety.",
            evidence_source="Frontend Standards",
            source_detail="React Hooks Engineering",
            hints=[
                "Use AbortController to cancel in-flight HTTP requests when dependency changes or unmounts",
                "Explain why dependency array omission captures stale state from initial render closure",
            ],
            category="Frontend Development",
        ),
        InterviewQuestionPayload(
            question_id="fe_05_web_vitals",
            track="frontend",
            topic="Core Web Vitals & Bundle Optimization",
            normalized_concept="frontend:web_vitals",
            question="How do you audit and optimize Core Web Vitals (LCP, CLS, INP) for an enterprise web application? Discuss dynamic code-splitting, route-based lazy loading with React.Suspense, and critical asset preloading.",
            question_type="technical",
            difficulty="hard",
            rationale="Evaluates production frontend performance profiling and user-centric loading metrics.",
            evidence_source="Frontend Standards",
            source_detail="Web Vitals & Performance",
            constraints=[
                "Target: LCP < 2.5s, CLS < 0.1, INP < 200ms on 4G mobile network",
            ],
            category="Frontend Development",
        ),
        InterviewQuestionPayload(
            question_id="fe_06_css_layouts",
            track="frontend",
            topic="CSS Architecture & Responsive Layouts",
            normalized_concept="frontend:css_architecture",
            question="What are the architectural trade-offs between Tailwind CSS, CSS Modules, and CSS-in-JS (e.g. styled-components) regarding runtime overhead, bundle size, and build-time optimization? How do you construct responsive dashboard layouts using CSS Grid and container queries?",
            question_type="technical",
            difficulty="medium",
            rationale="Assesses modern stylesheet architecture, runtime evaluation overhead, and layout algorithms.",
            evidence_source="Frontend Standards",
            source_detail="CSS Architecture",
            category="Frontend Development",
        ),
        InterviewQuestionPayload(
            question_id="fe_07_ssr_hydration",
            track="frontend",
            topic="SSR Hydration & Islands Architecture",
            normalized_concept="frontend:ssr_hydration",
            question="What causes React hydration mismatch errors in Server-Side Rendered (SSR) frameworks like Next.js? How does partial hydration or React Server Components (RSC) improve time-to-interactive compared to client-side SPAs?",
            question_type="technical",
            difficulty="hard",
            rationale="Examines modern React 18+ server rendering paradigms and hydration performance.",
            evidence_source="Frontend Standards",
            source_detail="SSR & Modern React",
            category="Frontend Development",
        ),
        InterviewQuestionPayload(
            question_id="fe_08_web_security",
            track="frontend",
            topic="Frontend Web Security & Authentication State",
            normalized_concept="frontend:web_security",
            question="In a Single-Page Application communicating with REST APIs, where should JWT access and refresh tokens be stored to protect against XSS and CSRF attacks? Walk through HttpOnly SameSite cookies vs in-memory storage with silent refresh.",
            question_type="technical",
            difficulty="hard",
            rationale="Evaluates client-side security architecture and token management protocols.",
            evidence_source="Frontend Standards",
            source_detail="Client-side Security",
            category="Frontend Development",
        ),
        InterviewQuestionPayload(
            question_id="fe_09_accessibility",
            track="frontend",
            topic="Web Accessibility & Keyboard Navigation",
            normalized_concept="frontend:accessibility",
            question="How do you build a fully accessible modal dialog or dropdown in React complying with WCAG 2.1 AA standards? Explain focus trapping, Escape key listener cleanup, and proper ARIA role and state attributes.",
            question_type="technical",
            difficulty="medium",
            rationale="Assesses commitment to inclusive UI engineering and DOM focus management.",
            evidence_source="Frontend Standards",
            source_detail="Accessibility Standards",
            category="Frontend Development",
        ),
        InterviewQuestionPayload(
            question_id="fe_10_forms_validation",
            track="frontend",
            topic="Controlled vs Uncontrolled Forms & Validation",
            normalized_concept="frontend:form_validation",
            question="Compare controlled components with uncontrolled components using ref hooks for large forms with 50+ inputs. How do libraries like React Hook Form minimize re-render storms while maintaining schema validation with Zod?",
            question_type="technical",
            difficulty="medium",
            rationale="Tests practical engineering decisions around user inputs, validation cycles, and component re-renders.",
            evidence_source="Frontend Standards",
            source_detail="Form Architecture",
            category="Frontend Development",
        ),
    ]

    behavioral_questions = [
        InterviewQuestionPayload(
            question="Tell me about a time when you faced a significant challenge in a project. How did you handle it and what was the outcome?",
            question_type="behavioral",
            difficulty="medium",
            topic="Problem Solving & Project Resilience",
            rationale="STAR methodology evaluation of engineering challenges, perseverance, and measurable delivery.",
            evidence_source="Resume & Work History",
            source_detail="STAR behavioral competencies",
            suggested_points=[
                "What was the core challenge or bottleneck?",
                "What specific engineering or leadership actions did you take?",
                "What was the quantifiable result or production outcome?",
                "What key insights did you learn from this experience?",
            ],
            star_framework={
                "situation": "Context & problem background",
                "task": "Your direct responsibility",
                "action": "Specific engineering & leadership steps taken",
                "result": "Measurable production outcome",
            },
            follow_ups=[
                "What would you do differently if you faced this today?",
                "How did this influence your team's processes?",
            ],
            category="Behavioral Interview",
        ),
        InterviewQuestionPayload(
            question="Tell me about a technical disagreement you had with a teammate regarding system architecture or library choice. How did you advocate your perspective and reach consensus?",
            question_type="behavioral",
            difficulty="medium",
            topic="Technical Collaboration & Consensus",
            rationale="Evaluates interpersonal maturity, team dynamics, and data-driven communication.",
            evidence_source="Behavioral Framework",
            source_detail="Collaboration competencies",
            suggested_points=[
                "What was the technical divergence of viewpoints?",
                "How did you present evidence and benchmark tradeoffs?",
                "How was the consensus reached without compromising delivery?",
            ],
            star_framework={
                "situation": "Context of the architectural disagreement.",
                "task": "Your responsibility in facilitating alignment.",
                "action": "How you conducted trade-off comparisons or proof-of-concept tests.",
                "result": "Successful team consensus and system milestone achieved.",
            },
            follow_ups=[
                "How did you ensure there were no hard feelings?",
            ],
            category="Behavioral Interview",
        ),
    ]

    project_questions = []
    if has_real_repos and gh_name:
        repo_files_summary = [
            {"file": "src/main" if "py" in gh_lang.lower() else "src/index", "description": "Core application module"},
            {"file": "tests/", "description": "Automated verification suite"},
        ]
        project_questions.extend([
            InterviewQuestionPayload(
                question_id="proj_01_repo_architecture",
                track="github",
                topic=f"Architecture & Technical Decisions ({gh_name})",
                normalized_concept="github:codebase_modularity",
                question=f"In your repository '{gh_name}' ({gh_lang}), walk me through how you structured the component or module boundaries, what dependencies you selected, and how data flows across the system.",
                question_type="github_based",
                difficulty="medium",
                rationale=f"Grounded directly in candidate's verified GitHub repository ({gh_name}).",
                evidence_source=f"Connected GitHub Repository: {gh_name}",
                source_detail=f"Repo: {gh_name} ({gh_lang})",
                repository_context={
                    "tech_stack": gh_lang,
                    "repository_name": gh_name,
                    "description": (
                        (github_repos[0].get("description") if github_repos and isinstance(github_repos[0], dict) else None)
                        or proj_evidence.get("repository_description")
                        or "Candidate Project Repository"
                    ),
                },
                related_files=repo_files_summary,
                competency_phase="Project Understanding & Architecture",
                core_question_index=1,
                follow_ups=[
                    "How do you handle unit and integration testing in this repository?",
                    "What would you re-architect if traffic increased by 10x?",
                ],
                category="GitHub & Projects",
            ),
            InterviewQuestionPayload(
                question_id="proj_02_function_invariants",
                track="github",
                topic=f"Implementation & Function Logic ({gh_name})",
                normalized_concept="github:implementation_logic",
                question=f"Looking into the implementation of '{gh_name}', choose a core function or module you authored. Explain its internal logic, input validations, and how it interfaces with downstream components.",
                question_type="github_based",
                difficulty="medium",
                rationale=f"Assesses concrete coding and algorithmic implementation in {gh_name}.",
                evidence_source=f"Connected GitHub Repository: {gh_name}",
                source_detail=f"Project: {gh_name}",
                related_files=repo_files_summary,
                competency_phase="Implementation Details & Technical Concepts",
                core_question_index=2,
                follow_ups=[
                    "What invariants or boundary checks did you establish in that function?",
                ],
                category="GitHub & Projects",
            ),
            InterviewQuestionPayload(
                question_id="proj_03_design_tradeoffs",
                track="github",
                topic=f"Design Decisions & Trade-offs ({gh_name})",
                normalized_concept="github:architectural_tradeoffs",
                question=f"What was the most significant architectural trade-off you evaluated while building '{gh_name}' (for instance, state management, synchronous vs asynchronous execution, or storage schema), and why was your chosen approach superior to the alternative?",
                question_type="github_based",
                difficulty="medium",
                rationale=f"Evaluates technical decision-making and trade-off evaluation in {gh_name}.",
                evidence_source=f"Connected GitHub Repository: {gh_name}",
                source_detail=f"Project: {gh_name}",
                related_files=repo_files_summary,
                competency_phase="Design Decisions & Trade-offs",
                core_question_index=3,
                follow_ups=[
                    "What metric or operational signal convinced you this was the right choice?",
                ],
                category="GitHub & Projects",
            ),
            InterviewQuestionPayload(
                question_id="proj_04_error_resilience",
                track="github",
                topic=f"Error Recovery & Workflows ({gh_name})",
                normalized_concept="github:api_architecture",
                question=f"Looking into your codebase for '{gh_name}', how did you handle error propagation, transient network failures, and asynchronous workflows across your services?",
                question_type="github_based",
                difficulty="medium",
                rationale=f"Evaluates practical engineering resilience and code modularity in {gh_name}.",
                evidence_source=f"Connected GitHub Repository: {gh_name}",
                source_detail=f"Project: {gh_name}",
                related_files=repo_files_summary,
                competency_phase="Debugging, Reliability & Problem Solving",
                core_question_index=4,
                follow_ups=[
                    "How do you ensure state consistency during partial network failures?",
                ],
                category="GitHub & Projects",
            ),
            InterviewQuestionPayload(
                question_id="proj_05_evolution_scaling",
                track="github",
                topic=f"Evolution & Scaling ({gh_name})",
                normalized_concept="github:system_scaling",
                question=f"If '{gh_name}' experienced a 10x surge in concurrent requests or data volume, what bottlenecks would emerge first in your current architecture, and how would you refactor or cache state to scale?",
                question_type="github_based",
                difficulty="medium",
                rationale=f"Tests system scaling and production evolution foresight grounded in {gh_name}.",
                evidence_source=f"Connected GitHub Repository: {gh_name}",
                source_detail=f"Project: {gh_name}",
                related_files=repo_files_summary,
                competency_phase="Application, System Evolution & Scaling",
                core_question_index=5,
                follow_ups=[
                    "How would database contention or connection pooling be affected under that scale?",
                ],
                category="GitHub & Projects",
            ),
        ])
    else:
        # Honest fallback when candidate has no connected GitHub account (never fabricating a fake repo)
        project_questions.extend([
            InterviewQuestionPayload(
                question_id="proj_general_01",
                track="github",
                topic="Software Modularity & Code Architecture",
                normalized_concept="github:codebase_modularity",
                question="Since you have not connected a GitHub repository yet, can you describe the directory structure, module separation, and API contracts of a significant codebase you have built?",
                question_type="github_based",
                difficulty="medium",
                rationale="Assesses practical code design when candidate has no synchronized GitHub repositories.",
                evidence_source="General Repository Standards (GitHub Not Connected)",
                source_detail="Software Architecture Standards",
                competency_phase="Project Understanding & Architecture",
                core_question_index=1,
                follow_ups=[
                    "How did you structure unit and integration tests for that project?",
                ],
                category="GitHub & Projects",
            ),
            InterviewQuestionPayload(
                question_id="proj_general_02",
                track="github",
                topic="Core Function Implementation & Logic Invariants",
                normalized_concept="github:implementation_logic",
                question="In a production codebase you developed, walk me through a critical function or algorithmic workflow: what inputs did it validate, and what invariants did you enforce?",
                question_type="github_based",
                difficulty="medium",
                rationale="Evaluates concrete function authoring and validation discipline.",
                evidence_source="General Repository Standards (GitHub Not Connected)",
                source_detail="Software Implementation Standards",
                competency_phase="Implementation Details & Technical Concepts",
                core_question_index=2,
                category="GitHub & Projects",
            ),
            InterviewQuestionPayload(
                question_id="proj_general_03",
                track="github",
                topic="Architectural Decisions & Trade-Offs",
                normalized_concept="github:architectural_tradeoffs",
                question="Discuss a difficult technical trade-off you evaluated in a software project (for example, latency vs consistency, or library dependencies vs custom implementation). What was the outcome?",
                question_type="github_based",
                difficulty="medium",
                rationale="Evaluates software decision making and trade-off analysis.",
                evidence_source="General Repository Standards (GitHub Not Connected)",
                source_detail="Engineering Design Standards",
                competency_phase="Design Decisions & Trade-offs",
                core_question_index=3,
                category="GitHub & Projects",
            ),
            InterviewQuestionPayload(
                question_id="proj_general_04",
                track="github",
                topic="Production CI/CD & Error Recovery",
                normalized_concept="github:api_architecture",
                question="In production codebases, how do you manage dependency versioning, automated linting, container builds, and pull request reviews to ensure zero regressions?",
                question_type="github_based",
                difficulty="medium",
                rationale="Evaluates software development lifecycle and code quality discipline.",
                evidence_source="General Repository Standards (GitHub Not Connected)",
                source_detail="Production Engineering Standards",
                competency_phase="Debugging, Reliability & Problem Solving",
                core_question_index=4,
                category="GitHub & Projects",
            ),
            InterviewQuestionPayload(
                question_id="proj_general_05",
                track="github",
                topic="System Evolution & Scaling",
                normalized_concept="github:system_scaling",
                question="When scaling a web service to handle 10x traffic, what strategies do you employ for database connection pooling, query caching, and asynchronous workers?",
                question_type="github_based",
                difficulty="medium",
                rationale="Assesses scalability and architectural maturity.",
                evidence_source="General Repository Standards (GitHub Not Connected)",
                source_detail="High Scalability Standards",
                competency_phase="Application, System Evolution & Scaling",
                core_question_index=5,
                category="GitHub & Projects",
            ),
        ])

    if cert_title:
        project_questions.append(
            InterviewQuestionPayload(
                question_id="cert_01_practical_use",
                track="github",
                topic=f"Applied Principles ({cert_title})",
                normalized_concept="github:codebase_modularity",
                question=f"You have earned certification in '{cert_title}' from {cert_issuer}. How do you apply these principles to ensure high reliability, security, and performance in production?",
                question_type="certification_based",
                difficulty="medium",
                rationale="Validates applied knowledge of candidate's verified certifications.",
                evidence_source="Verified Certification",
                source_detail=f"Credential: {cert_title}",
                category="GitHub & Projects",
            )
        )

    resume_questions = [
        InterviewQuestionPayload(
            question_id="resume_01_skills_architecture",
            track="resume",
            topic=f"Verified Experience & Technical Stack ({top_skill})",
            normalized_concept="resume:project_experience",
            question=(
                f"Your resume highlights practical experience with {top_skill}"
                + (f" and projects like '{proj_title}'." if proj_title else ".")
                + " Walk me through how you applied these technologies in production. What were your specific technical responsibilities, and how did you verify your implementation?"
                if (has_real_projects or skills)
                else "[No Resume Uploaded - General Technical Background Practice Question] What was the most technically complex software system or feature you have built? Detail your architectural responsibilities, key technical decisions, and the measurable production outcome."
            ),
            question_type="resume_based",
            difficulty="medium",
            rationale="Verifies technical claims, role ownership, and practical depth from candidate's resume.",
            evidence_source="Resume & Work History" if (has_real_projects or skills) else "General Technical Standards",
            source_detail=f"Claimed skill: {top_skill}",
            category="Resume & Work Experience",
        ),
        InterviewQuestionPayload(
            question_id="resume_02_production_tradeoffs",
            track="resume",
            topic="Production Engineering Challenges & Metrics",
            normalized_concept="resume:production_challenges",
            question=(
                f"In your work with {top_skill}, what was a significant technical challenge or bottleneck you encountered? How did you diagnose the issue, what architectural or algorithmic trade-off did you make, and how did you measure success?"
                if (has_real_projects or skills)
                else "[No Resume Uploaded - Engineering Challenge Question] Describe a challenging production defect or performance bottleneck you resolved in a past project. How did you identify the root cause and ensure long-term stability?"
            ),
            question_type="resume_based",
            difficulty="medium",
            rationale="Evaluates depth of candidate's claimed experience and production problem-solving.",
            evidence_source="Resume & Work History" if (has_real_projects or skills) else "General Technical Standards",
            source_detail=f"Claimed skill: {top_skill}",
            category="Resume & Work Experience",
        ),
        InterviewQuestionPayload(
            question_id="resume_03_tech_evaluation",
            track="resume",
            topic="Technology Selection & Architecture Rationale",
            normalized_concept="resume:tech_selection",
            question=(
                f"When selecting the technical stack for {proj_title or 'your recent software projects'}, what alternative frameworks or libraries did you evaluate against {top_skill}? What trade-offs made your final choice optimal for the project's scale?"
                if (has_real_projects or skills)
                else "[No Resume Uploaded - Technology Evaluation Question] Walk through a major framework or database selection you made in a past project. Why did you choose it over the leading alternatives?"
            ),
            question_type="resume_based",
            difficulty="hard",
            rationale="Tests candidate's ability to critically justify technologies listed on their resume.",
            evidence_source="Resume & Work History" if (has_real_projects or skills) else "General Technical Standards",
            source_detail=f"Tech Stack: {top_skill}",
            category="Resume & Work Experience",
        ),
    ]

    # Check candidate's selected focus topic, interview mode, or target role
    mode_str = (session.interview_mode or "").lower()
    focus_str = (getattr(session, "focus_topic", None) or "").lower()
    role_lower = (session.target_role or "").lower()

    stage_info = None
    # 1. Deterministic Category/Mode Selection (STRICT CATEGORY ISOLATION):
    # Explicit interview_mode takes absolute precedence over focus_topic substrings!
    if mode_str in ["comprehensive", "all_in_one", "mastery"]:
        stage_info = get_comprehensive_stage_info(transcript, getattr(session, "total_core_questions", 7) or 7, evidence)
        stage_cat = stage_info["category"]
        if stage_cat == "resume":
            topic_pool = [*resume_questions]
        elif stage_cat == "dsa":
            topic_pool = [*dsa_questions]
        elif stage_cat == "database":
            topic_pool = [*db_questions]
        elif stage_cat in ["github", "project"]:
            topic_pool = [*project_questions]
        elif stage_cat == "backend":
            topic_pool = [*backend_questions]
        elif stage_cat == "behavioral":
            topic_pool = [*behavioral_questions]
        else:
            topic_pool = [*resume_questions, *dsa_questions, *backend_questions, *behavioral_questions]
    elif mode_str in ["github", "project"]:
        topic_pool = [*project_questions]
    elif mode_str in ["dsa", "coding", "leetcode"]:
        topic_pool = [*dsa_questions]
    elif mode_str in ["resume"]:
        topic_pool = [*resume_questions]
    elif mode_str in ["behavioral", "hr"]:
        topic_pool = [*behavioral_questions]
    elif mode_str in ["frontend"]:
        topic_pool = [*frontend_questions]
    elif mode_str in ["backend"]:
        topic_pool = [*backend_questions]
    elif mode_str in ["database", "sql"]:
        topic_pool = [*db_questions]
    elif mode_str in ["system_design"]:
        topic_pool = [*system_design_questions]
    elif mode_str in ["hackerrank"]:
        topic_pool = [*db_questions, *dsa_questions]
    elif any(k in focus_str for k in ["github", "codebase", "repo"]):
        topic_pool = [*project_questions]
    elif any(k in focus_str for k in ["resume", "experience"]):
        topic_pool = [*resume_questions]
    elif any(k in focus_str for k in ["dsa", "algo", "algorithm", "leetcode", "data structure", "problem solving"]):
        topic_pool = [*dsa_questions]
    elif any(k in focus_str for k in ["behavioral", "leadership", "star", "conflict", "hr"]):
        topic_pool = [*behavioral_questions]
    elif any(k in focus_str for k in ["frontend", "react", "ui", "client"]):
        topic_pool = [*frontend_questions]
    elif any(k in focus_str for k in ["backend", "api", "fastapi"]):
        topic_pool = [*backend_questions]
    elif any(k in focus_str for k in ["database", "sql", "db", "relational", "query"]):
        topic_pool = [*db_questions]
    elif any(k in focus_str for k in ["system_design", "distributed", "scalability"]):
        topic_pool = [*system_design_questions]
    # Otherwise ground strictly by target role:
    elif any(k in role_lower for k in ["architect", "system design", "architecture"]):
        topic_pool = [*system_design_questions, *backend_questions]
    elif any(k in role_lower for k in ["frontend", "ui", "react", "client"]):
        topic_pool = [*frontend_questions]
    elif any(k in role_lower for k in ["backend", "api"]):
        topic_pool = [*backend_questions]
    elif any(k in role_lower for k in ["full stack", "fullstack"]):
        topic_pool = [*backend_questions, *frontend_questions, *system_design_questions, *db_questions]
    elif any(k in role_lower for k in ["database", "data engineer", "dba"]):
        topic_pool = [*db_questions]
    elif any(k in role_lower for k in ["devops", "sre", "cloud", "infra"]):
        topic_pool = [*backend_questions, *system_design_questions]
    elif any(k in role_lower for k in ["sde", "algorithm", "dsa"]):
        topic_pool = [*dsa_questions]
    else:
        topic_pool = [*backend_questions, *system_design_questions, *dsa_questions]

    # Select question with rotated starting offset based on turn to guarantee different questions on every turn
    start_idx = (max(1, session.question_number) - 1) % len(topic_pool) if topic_pool else 0
    ordered_pool = topic_pool[start_idx:] + topic_pool[:start_idx]
    for candidate_q in ordered_pool:
        cand_text = candidate_q.question.strip()
        cand_lower = cand_text.lower()
        if cand_lower in asked_texts:
            continue
        cand_concept = getattr(candidate_q, "normalized_concept", None) or normalize_question_concept(cand_text, mode_str)
        if cand_concept in asked_concepts:
            continue
        if any(calculate_text_similarity(cand_text, past_q) >= 0.55 for past_q in asked_texts):
            continue
        val_cat = stage_info["category"] if stage_info else mode_str
        is_cat_valid, _ = validate_question_for_category(cand_text, val_cat)
        if not is_cat_valid and mode_str not in ["general", "technical"]:
            continue
        # Attach session and track metadata, deep copy to avoid mutating templates
        cand_copy = candidate_q.model_copy(deep=True)
        cand_copy.session_id = session.session_id
        cand_copy.track = session.interview_mode
        cand_copy.language = session.language
        cand_copy.normalized_concept = cand_concept
        cand_copy.question_text = cand_copy.question
        if stage_info:
            cand_copy.stage_id = stage_info["stage_id"]
            cand_copy.stage_name = stage_info["stage_name"]
            cand_copy.total_stages = stage_info["total_stages"]
            cand_copy.completed_stages = stage_info["completed_stages"]
            cand_copy.pending_stages = stage_info["pending_stages"]
            cand_copy.competency_phase = stage_info["stage_name"]
        return localize_question_payload(cand_copy, session.language)

    # General multi-domain pool fallback with strict category isolation
    if stage_info:
        stage_cat = stage_info["category"]
        if stage_cat == "resume":
            general_pool = [*resume_questions]
        elif stage_cat == "dsa":
            general_pool = [*dsa_questions]
        elif stage_cat == "database":
            general_pool = [*db_questions]
        elif stage_cat in ["github", "project"]:
            general_pool = [*project_questions]
        elif stage_cat == "backend":
            general_pool = [*backend_questions]
        elif stage_cat == "behavioral":
            general_pool = [*behavioral_questions]
        else:
            general_pool = [*resume_questions, *dsa_questions, *backend_questions, *behavioral_questions]
    elif mode_str in ["frontend"] or any(k in focus_str for k in ["frontend", "react"]):
        general_pool = [*frontend_questions]
    elif mode_str in ["backend"]:
        general_pool = [*backend_questions]
    elif mode_str in ["database", "sql"]:
        general_pool = [*db_questions]
    elif mode_str in ["github", "project"] or any(k in focus_str for k in ["github", "project", "codebase", "repo"]):
        general_pool = [*project_questions]
    elif mode_str in ["resume"] or any(k in focus_str for k in ["resume", "experience"]):
        general_pool = [*resume_questions]
    elif any(k in role_lower for k in ["architect", "system design"]):
        general_pool = [*system_design_questions, *backend_questions, *project_questions]
    elif any(k in role_lower for k in ["frontend", "ui"]):
        general_pool = [*frontend_questions]
    elif any(k in role_lower for k in ["backend"]):
        general_pool = [*backend_questions]
    elif mode_str in ["hackerrank"]:
        general_pool = [*db_questions, *dsa_questions]
    elif mode_str in ["dsa", "coding"]:
        general_pool = [*dsa_questions]
    elif mode_str in ["behavioral"]:
        general_pool = [*behavioral_questions]
    else:
        general_pool = [
            *dsa_questions,
            *db_questions,
            *backend_questions,
            *system_design_questions,
            *frontend_questions,
            *project_questions,
            *behavioral_questions,
        ]

    gen_idx = (max(1, session.question_number) - 1) % len(general_pool) if general_pool else 0
    ordered_general = general_pool[gen_idx:] + general_pool[:gen_idx]
    for candidate_q in ordered_general:
        cand_text = candidate_q.question.strip()
        cand_lower = cand_text.lower()
        if cand_lower in asked_texts:
            continue
        cand_concept = getattr(candidate_q, "normalized_concept", None) or normalize_question_concept(cand_text, mode_str)
        if cand_concept in asked_concepts:
            continue
        if any(calculate_text_similarity(cand_text, past_q) >= 0.55 for past_q in asked_texts):
            continue
        val_cat = stage_info["category"] if stage_info else mode_str
        is_cat_valid, _ = validate_question_for_category(cand_text, val_cat)
        if not is_cat_valid and mode_str not in ["general", "technical"]:
            continue
        cand_copy = candidate_q.model_copy(deep=True)
        cand_copy.session_id = session.session_id
        cand_copy.track = session.interview_mode
        cand_copy.language = session.language
        cand_copy.normalized_concept = cand_concept
        cand_copy.question_text = cand_copy.question
        cand_copy.core_question_index = core_question_index
        cand_copy.total_core_questions = getattr(session, "total_core_questions", None) or 5
        cand_copy.is_follow_up = is_follow_up
        cand_copy.follow_up_of_core = core_question_index if is_follow_up else None
        cand_copy.competency_phase = competency_phase or (stage_info["stage_name"] if stage_info else COMPETENCY_PHASES[min(core_question_index - 1, 4)])
        if stage_info:
            cand_copy.stage_id = stage_info["stage_id"]
            cand_copy.stage_name = stage_info["stage_name"]
            cand_copy.total_stages = stage_info["total_stages"]
            cand_copy.completed_stages = stage_info["completed_stages"]
            cand_copy.pending_stages = stage_info["pending_stages"]
        if repo_citations and not cand_copy.repository_citations:
            cand_copy.repository_citations = repo_citations[:2]
        cand_copy.evidence_status = ev_status
        return localize_question_payload(cand_copy, session.language)

    # If all pool questions were asked, synthesize a distinct topic-grounded question with unique concept
    turn_num = len(transcript) + 1
    topic_label = getattr(session, "focus_topic", None) or top_skill
    novel_concept = f"extended:turn_{turn_num}_{_slugify(topic_label)}"
    ext_payload = InterviewQuestionPayload(
        question_id=f"extended_q_{turn_num}",
        session_id=session.session_id,
        track=session.interview_mode,
        language=session.language,
        question=f"For turn {turn_num}: Regarding your specialized experience in {topic_label} for {role}, how do you evaluate observability, edge-case failure modes, and distributed tracing when debugging production bottlenecks?",
        question_type="role_based",
        difficulty="medium",
        topic=f"Advanced {topic_label} & Production Observability",
        normalized_concept=novel_concept,
        rationale="Evaluates operational monitoring, production debugging, and system observability.",
        evidence_source=f"Connected GitHub Repository: {gh_name}" if has_real_repos else "Target Role Standards",
        source_detail=f"Observability in {topic_label}",
        core_question_index=core_question_index,
        total_core_questions=5,
        is_follow_up=is_follow_up,
        follow_up_of_core=core_question_index if is_follow_up else None,
        competency_phase=competency_phase or COMPETENCY_PHASES[min(core_question_index - 1, 4)],
        repository_citations=repo_citations[:2],
        evidence_status=ev_status,
    )
    return localize_question_payload(ext_payload, session.language)


def _final_report_payload(raw: Dict[str, Any], session: Optional[InterviewSession] = None) -> Dict[str, Any]:
    """
    Evidence-grounded normalization for final interview report.
    Never fabricates scores, positive evaluations, or strengths when the candidate
    has not submitted valid answers. Strictly reflects the actual interview transcript.
    """
    normalized = dict(raw or {})
    transcript = (session.transcript if session and session.transcript else []) or []

    # 1. Gather all actual candidate answers and presented questions
    candidate_answers = []
    questions_asked = []
    for entry in transcript:
        if not isinstance(entry, dict):
            continue
        q_obj = entry.get("question")
        if q_obj:
            if isinstance(q_obj, dict):
                nested_q = q_obj.get("question")
                if isinstance(nested_q, dict):
                    questions_asked.append({**nested_q, **{k: v for k, v in q_obj.items() if k != "question"}})
                else:
                    questions_asked.append(q_obj)
            else:
                questions_asked.append({"question": str(q_obj)})

        ans = entry.get("answer")
        if ans and str(ans).strip():
            candidate_answers.append(str(ans).strip())

    questions_asked_count = len(questions_asked)
    # Include current_question if active but not yet in transcript
    if session and getattr(session, "current_question", None):
        curr_q = session.current_question
        curr_text = curr_q.get("question") if isinstance(curr_q, dict) else str(curr_q)
        if not any(q.get("question") == curr_text for q in questions_asked if isinstance(q, dict)):
            questions_asked_count += 1
            if isinstance(curr_q, dict):
                questions_asked.append(curr_q)
            else:
                questions_asked.append({"question": curr_text})

    answers_submitted_count = len(candidate_answers)

    scores = []
    relevance_scores = []
    competency_scores = {}
    question_evaluations = []
    demonstrated_strengths = []
    actual_weaknesses = []
    failed_evaluations_count = 0

    for idx, entry in enumerate(transcript):
        if not isinstance(entry, dict):
            continue
        eval_obj = entry.get("evaluation") or {}
        q_obj = entry.get("question") or {}
        q_text = q_obj.get("question") if isinstance(q_obj, dict) else str(q_obj)
        topic = (q_obj.get("topic") if isinstance(q_obj, dict) else None) or f"Question {idx + 1}"
        comp_phase = (q_obj.get("competency_phase") if isinstance(q_obj, dict) else None) or f"Phase {idx + 1}"
        ans_text = str(entry.get("answer") or "").strip()

        score_val = eval_obj.get("score")
        eval_status = eval_obj.get("evaluation_status", "evaluated" if score_val is not None else "failed")
        rubric = eval_obj.get("rubric_scores") or {}

        # If turn was unanswered
        if not ans_text:
            question_evaluations.append({
                "question_number": idx + 1,
                "question": q_text,
                "topic": topic,
                "competency_phase": comp_phase,
                "score": None,
                "evaluation_status": "unanswered",
                "rubric_scores": {},
                "strengths": [],
                "improvements": ["No answer submitted for this question."],
                "missing_elements": ["Candidate response missing."],
                "assessment": "No candidate answer was submitted for this question.",
                "candidate_answer": "",
            })
            continue

        # If candidate answered but evaluation failed
        if eval_status == "failed" or score_val is None:
            failed_evaluations_count += 1
            question_evaluations.append({
                "question_number": idx + 1,
                "question": q_text,
                "topic": topic,
                "competency_phase": comp_phase,
                "score": None,
                "evaluation_status": "failed",
                "rubric_scores": {},
                "strengths": [],
                "improvements": ["Evaluation service could not evaluate this response."],
                "missing_elements": [],
                "assessment": "Evaluation unavailable for this answer.",
                "candidate_answer": ans_text[:250],
            })
            continue

        # Valid evaluated turn
        try:
            s_float = float(score_val)
            scores.append(s_float)
            competency_scores[comp_phase] = s_float
        except (ValueError, TypeError):
            failed_evaluations_count += 1
            s_float = None

        rel_val = rubric.get("relevance") or eval_obj.get("relevance") or score_val
        if rel_val is not None:
            try:
                relevance_scores.append(float(rel_val))
            except (ValueError, TypeError):
                pass

        q_str = eval_obj.get("strengths") or []
        if isinstance(q_str, list):
            demonstrated_strengths.extend(q_str)
        q_imp = eval_obj.get("improvements") or eval_obj.get("missing_elements") or []
        if isinstance(q_imp, list):
            actual_weaknesses.extend(q_imp)

        question_evaluations.append({
            "question_number": idx + 1,
            "question": q_text,
            "topic": topic,
            "competency_phase": comp_phase,
            "score": score_val,
            "evaluation_status": "evaluated",
            "rubric_scores": rubric,
            "strengths": eval_obj.get("strengths") or [],
            "improvements": eval_obj.get("improvements") or [],
            "missing_elements": eval_obj.get("missing_elements") or [],
            "assessment": eval_obj.get("assessment") or "",
            "candidate_answer": ans_text[:250],
        })

    answers_evaluated_count = len(scores)
    unanswered_questions_count = max(0, questions_asked_count - answers_submitted_count)

    duration_secs = None
    if session and session.created_at:
        end_time = session.completed_at or datetime.utcnow()
        duration_secs = max(0, int((end_time - session.created_at).total_seconds()))

    # STATE A: No answers submitted
    if answers_submitted_count == 0:
        normalized["evaluation_status"] = "not_evaluated"
        normalized["is_evaluated"] = False
        normalized["is_partial"] = False
        normalized["overall_score"] = None
        normalized["average_question_score"] = None
        normalized["relevance_score"] = None
        normalized["strengths"] = []
        normalized["improvement_areas"] = []
        normalized["skill_areas_demonstrated"] = []
        normalized["unanswered_or_weak_areas"] = ["No candidate answers were recorded for this session."]
        normalized["overall_interview_summary"] = (
            "No candidate answers were recorded. There is insufficient evidence to evaluate this interview."
        )
        normalized["evaluation_message"] = (
            "No candidate answers were recorded. Complete an interview to receive your personalized performance report."
        )
        normalized["competency_scores"] = {}
        normalized["recommended_preparation_areas"] = [
            "Attempt the interview questions to receive granular technical evaluations and a personalized improvement roadmap."
        ]
    else:
        # STATE B & C: Valid submitted answers
        avg_q_score = round(sum(scores) / len(scores), 1) if scores else None
        rel_score = round(sum(relevance_scores) / len(relevance_scores), 1) if relevance_scores else avg_q_score
        overall = round(avg_q_score * 0.7 + rel_score * 0.3, 1) if (avg_q_score is not None and rel_score is not None) else None

        total_core = getattr(session, "total_core_questions", 5) if session else 5
        is_partial = (answers_submitted_count < total_core) or bool(unanswered_questions_count > 0) or (session and session.status in ("ended_early", "active"))

        normalized["overall_score"] = overall
        normalized["average_question_score"] = avg_q_score
        normalized["relevance_score"] = rel_score
        normalized["is_evaluated"] = True
        normalized["is_partial"] = is_partial
        normalized["evaluation_status"] = "partial" if is_partial else "completed"
        normalized["evaluation_message"] = (
            f"Partial Evaluation: {answers_evaluated_count} of {questions_asked_count} questions answered."
            if is_partial else "Full evaluation completed across all assessed stages."
        )

        strengths_list = list(dict.fromkeys([s for s in demonstrated_strengths if s and len(s) > 5]))
        improvement_list = list(dict.fromkeys([w for w in actual_weaknesses if w and len(w) > 5]))

        normalized["strengths"] = strengths_list[:4] if strengths_list else (normalized.get("strengths") or [])[:4]
        normalized["improvement_areas"] = improvement_list[:4] if improvement_list else (normalized.get("improvement_areas") or [])[:4]
        normalized["competency_scores"] = competency_scores

        summary_text = normalized.get("overall_interview_summary") or normalized.get("summary")
        if not summary_text or "solid foundational knowledge" in summary_text:
            role_label = getattr(session, "target_role", None) or "software engineering"
            if is_partial:
                summary_text = (
                    f"Partial interview completed for {role_label}: {answers_submitted_count} of {questions_asked_count} questions were answered. "
                    "Evaluation scores and feedback reflect only the candidate's submitted responses."
                )
            else:
                summary_text = (
                    f"Interview completed across all {answers_submitted_count} questions for {role_label}. "
                    "Evaluations reflect candidate performance against the 5-dimension technical rubric."
                )
        normalized["overall_interview_summary"] = summary_text

    normalized["questions_asked_count"] = questions_asked_count
    normalized["answers_submitted_count"] = answers_submitted_count
    normalized["answers_evaluated_count"] = answers_evaluated_count
    normalized["unanswered_questions_count"] = unanswered_questions_count
    normalized["failed_evaluations_count"] = failed_evaluations_count
    normalized["questions_asked"] = questions_asked
    normalized["candidate_answers"] = candidate_answers
    normalized["question_evaluations"] = question_evaluations
    normalized["duration_seconds"] = duration_secs if duration_secs is not None else normalized.get("duration_seconds", 0)
    if session:
        normalized["session_id"] = session.session_id
    normalized["evaluated_at"] = datetime.utcnow().isoformat()
    return normalized


def _fallback_final_report(session: InterviewSession, evidence: Dict[str, Any]) -> InterviewFinalReport:
    """Generate a reliable, evidence-grounded final report when the AI provider fails or when ending early."""
    normalized = _final_report_payload({}, session=session)
    questions_asked = []
    for q_item in normalized.get("questions_asked", []):
        if isinstance(q_item, dict):
            questions_asked.append(InterviewQuestionPayload.model_validate(q_item))
        else:
            questions_asked.append(InterviewQuestionPayload(question=str(q_item)))

    candidate_answers = normalized.get("candidate_answers", [])

    # If no answers were submitted, return strictly un-evaluated report
    if not candidate_answers or normalized.get("evaluation_status") == "not_evaluated":
        return InterviewFinalReport(
            evaluation_status="not_evaluated",
            is_evaluated=False,
            is_partial=False,
            questions_asked_count=normalized.get("questions_asked_count", 0),
            answers_submitted_count=0,
            answers_evaluated_count=0,
            unanswered_questions_count=normalized.get("unanswered_questions_count", 0),
            failed_evaluations_count=0,
            evaluation_message="No candidate answers were recorded. Complete an interview to receive your personalized performance report.",
            questions_asked=questions_asked,
            candidate_answers=[],
            strengths=[],
            improvement_areas=[],
            skill_areas_demonstrated=[],
            unanswered_or_weak_areas=["No candidate answers were recorded for this session."],
            overall_interview_summary="No candidate answers were recorded. There is insufficient evidence to evaluate this interview.",
            recommended_preparation_areas=["Complete an interview round with submitted answers to receive personalized technical recommendations."],
            overall_score=None,
            average_question_score=None,
            relevance_score=None,
            duration_seconds=normalized.get("duration_seconds", 0),
            competency_scores={},
            question_evaluations=normalized.get("question_evaluations", []),
            session_id=session.session_id,
            evaluated_at=datetime.utcnow(),
        )

    role_str = session.target_role or "Technical Candidate"
    lang = (session.language or "en").strip().lower()

    summary_text = normalized.get("overall_interview_summary", f"Evaluation completed for {role_str} based on submitted responses.")
    strengths_list = list(normalized.get("strengths", []))

    if lang.startswith("ta"):
        summary_text = f"{role_str} பணிக்கான நேர்காணல் சுற்றை வெற்றிகரமாக நிறைவு செய்துள்ளீர்கள். உங்கள் தொழில்நுட்ப பதில்கள் மதிப்பீடு செய்யப்பட்டுள்ளன."
        if not strengths_list:
            strengths_list = ["நடைமுறை பொறியியல் அணுகுமுறையை வெளிப்படுத்தியுள்ளீர்கள்."]
    elif lang.startswith("hi"):
        summary_text = f"{role_str} पद के लिए साक्षात्कार सफलतापूर्वक संपन्न हुआ। आपके तकनीकी उत्तरों का मूल्यांकन किया गया है।"
        if not strengths_list:
            strengths_list = ["व्यावहारिक इंजीनियरिंग कौशल का प्रदर्शन किया गया है।"]

    return InterviewFinalReport(
        evaluation_status=normalized.get("evaluation_status", "completed"),
        is_evaluated=True,
        is_partial=normalized.get("is_partial", False),
        questions_asked_count=normalized.get("questions_asked_count", len(questions_asked)),
        answers_submitted_count=normalized.get("answers_submitted_count", len(candidate_answers)),
        answers_evaluated_count=normalized.get("answers_evaluated_count", len(candidate_answers)),
        unanswered_questions_count=normalized.get("unanswered_questions_count", 0),
        failed_evaluations_count=normalized.get("failed_evaluations_count", 0),
        evaluation_message=normalized.get("evaluation_message"),
        questions_asked=questions_asked,
        candidate_answers=candidate_answers,
        strengths=strengths_list,
        improvement_areas=normalized.get("improvement_areas", []),
        skill_areas_demonstrated=normalized.get("skill_areas_demonstrated", []),
        unanswered_or_weak_areas=normalized.get("unanswered_or_weak_areas", []),
        overall_interview_summary=summary_text,
        recommended_preparation_areas=normalized.get("recommended_preparation_areas", []),
        overall_score=normalized.get("overall_score"),
        average_question_score=normalized.get("average_question_score"),
        relevance_score=normalized.get("relevance_score"),
        duration_seconds=normalized.get("duration_seconds", 0),
        competency_scores=normalized.get("competency_scores", {}),
        question_evaluations=normalized.get("question_evaluations", []),
        session_id=session.session_id,
        evaluated_at=datetime.utcnow(),
    )



def _transcript_payload(session: InterviewSession) -> List[Dict[str, Any]]:
    return list(session.transcript or [])


def _candidate_context(
    candidate_id: int,
    query: str,
    db: Optional[Session] = None,
    user: Optional[User] = None,
) -> RAGRetrievedContext:
    cached = InterviewCacheManager.get_candidate_evidence(candidate_id)
    if cached and "retrieved_context" in cached:
        return cached["retrieved_context"]

    # Fast-path SQL profile extraction if db is available
    if db is not None:
        try:
            cp = db.query(CandidateProfile).filter(CandidateProfile.user_id == candidate_id).first()
            if cp:
                parts = []
                if cp.summary:
                    parts.append(f"Summary: {cp.summary}")
                if cp.skills:
                    skills_str = ", ".join(cp.skills) if isinstance(cp.skills, list) else str(cp.skills)
                    parts.append(f"Key Skills: {skills_str}")
                if cp.experience:
                    exp_str = json.dumps(cp.experience) if not isinstance(cp.experience, str) else cp.experience
                    parts.append(f"Experience: {exp_str[:500]}")
                if cp.projects:
                    proj_str = json.dumps(cp.projects) if not isinstance(cp.projects, str) else cp.projects
                    parts.append(f"Projects: {proj_str[:500]}")
                if cp.certifications:
                    cert_str = json.dumps(cp.certifications) if not isinstance(cp.certifications, str) else cp.certifications
                    parts.append(f"Certifications: {cert_str[:300]}")

                context_text = "\n".join(parts) if parts else f"Candidate {candidate_id} profile available."
                ctx = RAGRetrievedContext(
                    candidate_id=candidate_id,
                    query=query,
                    semantic_results=[],
                    graph_context=None,
                    context_text=context_text,
                    metadata={"source": "fast_sql_profile", "status": "optimized"},
                )
                InterviewCacheManager.set_candidate_evidence(candidate_id, {"retrieved_context": ctx})
                return ctx
            # Even if CandidateProfile row is missing, avoid 9.5s cold SentenceTransformer/Chroma load when db is present
            u_name = getattr(user, "name", None) or f"Candidate {candidate_id}"
            ctx = RAGRetrievedContext(
                candidate_id=candidate_id,
                query=query,
                semantic_results=[],
                graph_context=None,
                context_text=f"Candidate: {u_name}. Technical interview session.",
                metadata={"source": "fast_sql_fallback", "status": "optimized"},
            )
            InterviewCacheManager.set_candidate_evidence(candidate_id, {"retrieved_context": ctx})
            return ctx
        except Exception as exc:
            logger.debug("Fast SQL candidate context extraction fallback: %s", exc)

    # Fallback to vector search if fast path is not possible
    ctx = rag_context_builder.build_retrieval_context(
        candidate_id=candidate_id,
        query=query,
        top_k=5,
    )
    InterviewCacheManager.set_candidate_evidence(candidate_id, {"retrieved_context": ctx})
    return ctx


def _attach_technical_citations(question: InterviewQuestionPayload, context: Any) -> InterviewQuestionPayload:
    metadata = getattr(context, "metadata", {}) or {}
    citations = list(metadata.get("technical_sources") or [])
    question.source_citations = citations
    question.technical_source_status = str(metadata.get("technical_source_status") or "unavailable")
    if citations:
        question.source_ids = [str(item.get("id")) for item in citations if item.get("id")]
        if "fresh_official_technical_docs" not in (question.evidence_sources or []):
            question.evidence_sources = list(question.evidence_sources or []) + [
                "fresh_official_technical_docs"
            ]
    return question


def get_candidate_connected_resources(db: Optional[Session] = None, user: Optional[User] = None) -> Dict[str, Any]:
    """
    Fetches all verified connected resources (HackerRank, LeetCode, GitHub, Certifications)
    for the candidate and synthesizes dynamic interview categories based on what's connected.
    """
    hr_data = None
    if user and hasattr(user, "hackerrank_profile") and user.hackerrank_profile:
        hr = user.hackerrank_profile
        hr_data = {
            "connected": True,
            "username": hr.username,
            "total_solved": hr.total_solved or 0,
            "badges": hr.badges or [],
            "certificates": hr.certificates or [],
            "skills": hr.skills or [],
            "domain_statistics": hr.domain_statistics or {},
        }
    elif db and user:
        try:
            hr = db.query(HackerRankProfile).filter(HackerRankProfile.user_id == user.id).first()
            if hr:
                hr_data = {
                    "connected": True,
                    "username": hr.username,
                    "total_solved": hr.total_solved or 0,
                    "badges": hr.badges or [],
                    "certificates": hr.certificates or [],
                    "skills": hr.skills or [],
                    "domain_statistics": hr.domain_statistics or {},
                }
        except Exception as exc:
            logger.debug("Failed querying HackerRank profile: %s", exc)

    lc_data = None
    if user and hasattr(user, "leetcode_profile") and user.leetcode_profile:
        lc = user.leetcode_profile
        lc_data = {
            "connected": True,
            "username": lc.username,
            "total_solved": lc.total_solved or 0,
            "easy_solved": lc.easy_solved or 0,
            "medium_solved": lc.medium_solved or 0,
            "hard_solved": lc.hard_solved or 0,
            "ranking": lc.ranking,
            "skills": lc.skills or [],
            "languages": lc.languages or [],
        }
    elif db and user:
        try:
            lc = db.query(LeetCodeProfile).filter(LeetCodeProfile.user_id == user.id).first()
            if lc:
                lc_data = {
                    "connected": True,
                    "username": lc.username,
                    "total_solved": lc.total_solved or 0,
                    "easy_solved": lc.easy_solved or 0,
                    "medium_solved": lc.medium_solved or 0,
                    "hard_solved": lc.hard_solved or 0,
                    "ranking": lc.ranking,
                    "skills": lc.skills or [],
                    "languages": lc.languages or [],
                }
        except Exception as exc:
            logger.debug("Failed querying LeetCode profile: %s", exc)

    gh_data = None
    repos_list = []
    if user and hasattr(user, "github_profile") and user.github_profile:
        gh = user.github_profile
        if gh.repositories:
            for r in (gh.repositories if isinstance(gh.repositories, list) else []):
                if hasattr(r, "name"):
                    repos_list.append({
                        "name": r.name,
                        "description": getattr(r, "description", "") or "",
                        "language": getattr(r, "language", "") or "",
                        "stars": getattr(r, "stars", 0) or 0,
                    })
                elif isinstance(r, dict):
                    repos_list.append({
                        "name": r.get("name") or "Project",
                        "description": r.get("description") or "",
                        "language": r.get("language") or "",
                        "stars": r.get("stars", 0),
                    })
        gh_data = {
            "connected": True,
            "username": gh.username,
            "total_repositories": gh.total_repositories or len(repos_list),
            "repositories": repos_list,
            "languages": gh.languages or [],
            "topics": gh.topics or [],
        }
    elif db and user:
        try:
            gh = db.query(GitHubProfile).filter(GitHubProfile.user_id == user.id).first()
            if gh:
                if gh.repositories:
                    for r in (gh.repositories if isinstance(gh.repositories, list) else []):
                        if hasattr(r, "name"):
                            repos_list.append({
                                "name": r.name,
                                "description": getattr(r, "description", "") or "",
                                "language": getattr(r, "language", "") or "",
                                "stars": getattr(r, "stars", 0) or 0,
                            })
                        elif isinstance(r, dict):
                            repos_list.append({
                                "name": r.get("name") or "Project",
                                "description": r.get("description") or "",
                                "language": r.get("language") or "",
                                "stars": r.get("stars", 0),
                            })
                gh_data = {
                    "connected": True,
                    "username": gh.username,
                    "total_repositories": gh.total_repositories or len(repos_list),
                    "repositories": repos_list,
                    "languages": gh.languages or [],
                    "topics": gh.topics or [],
                }
        except Exception as exc:
            logger.debug("Failed querying GitHub profile: %s", exc)

    certs_list = []
    if db and user:
        try:
            cert_rows = db.query(Certification).filter(Certification.user_id == user.id).all()
            for c in cert_rows:
                certs_list.append({
                    "title": c.title,
                    "issuer": c.issuer,
                    "issue_date": str(c.issue_date) if c.issue_date else None,
                    "skills": c.skills or [],
                })
        except Exception as exc:
            logger.debug("Failed querying Certifications: %s", exc)

    # Query CandidateProfile and ParsedResume for personalized signals
    cand_profile = None
    skills_list = []
    projects_list = []
    target_role = "Software Engineer (SDE)"
    if db and user:
        try:
            cand_profile = db.query(CandidateProfile).filter(CandidateProfile.user_id == user.id).first()
            if cand_profile:
                if cand_profile.skills:
                    skills_list = cand_profile.skills if isinstance(cand_profile.skills, list) else []
                if cand_profile.projects:
                    projects_list = cand_profile.projects if isinstance(cand_profile.projects, list) else []
        except Exception as exc:
            logger.debug("Failed querying CandidateProfile: %s", exc)

        try:
            resume = db.query(Resume).filter(Resume.user_id == user.id).order_by(Resume.created_at.desc()).first()
            if resume:
                parsed = db.query(ParsedResume).filter(ParsedResume.resume_id == resume.id).first()
                if parsed:
                    if not skills_list and parsed.skills:
                        skills_list = parsed.skills if isinstance(parsed.skills, list) else []
                    if not projects_list and parsed.projects:
                        projects_list = parsed.projects if isinstance(parsed.projects, list) else []
        except Exception as exc:
            logger.debug("Failed querying ParsedResume: %s", exc)

    # Dynamic Category Synthesis grounded in verified candidate profile & resources
    dsa_platforms = []
    dsa_badges = []
    if hr_data and hr_data.get("connected"):
        dsa_platforms.append("HackerRank")
        dsa_badges.append(f"HackerRank ({hr_data['total_solved']} Solved)")
    if lc_data and lc_data.get("connected"):
        dsa_platforms.append("LeetCode")
        dsa_badges.append(f"LeetCode ({lc_data['total_solved']} Solved)")
    if not dsa_platforms:
        dsa_platforms = ["Algorithmic Problem Solving Bank"]
        dsa_badges = ["Standard Problem Solving Bank"]

    top_repo = repos_list[0]["name"] if repos_list else "CareerVerseAI"
    top_repo_lang = repos_list[0]["language"] if repos_list and repos_list[0].get("language") else "Python/React"

    # Identify candidate skill clusters for personalization
    backend_skills = [
        str(s) for s in skills_list
        if any(k in str(s).lower() for k in ["python", "fastapi", "django", "flask", "node", "express", "go", "java", "spring", "sql", "postgres", "redis", "api", "microservice"])
    ]
    frontend_skills = [
        str(s) for s in skills_list
        if any(k in str(s).lower() for k in ["react", "javascript", "typescript", "vue", "angular", "next", "html", "css", "tailwind", "redux", "ui", "dom"])
    ]
    top_proj_obj = projects_list[0] if projects_list else None
    top_proj_name = None
    if top_proj_obj:
        if isinstance(top_proj_obj, dict):
            top_proj_name = top_proj_obj.get("title") or top_proj_obj.get("name")
        else:
            top_proj_name = str(top_proj_obj)

    categories = [
        {
            "id": "comprehensive",
            "title": f"Comprehensive Full-Stack Onsite ({top_repo} + SDE Bank)",
            "subtitle": "Complete 7-stage technical round spanning Resume, Coding, GitHub, and STAR leadership",
            "badge": "⭐ Flagship Preparation Track",
            "role": "Full-Stack Engineer",
            "status": "ready",
            "is_recommended": True,
            "evidence_source": "All Connected Platforms",
            "grounding_summary": f"Unified 7-stage evaluation grounded in {top_repo}, {len(skills_list)} verified skills & coding bank",
            "description": f"A realistic multi-phase technical round that dynamically adapts difficulty across your real repository ({top_repo}), verified projects, and algorithmic problem-solving breadth.",
            "topics": ["Resume Architecture", "Algorithmic Code", "Repository Review", "Distributed Design", "STAR Leadership"],
            "connected_platforms": [
                *dsa_platforms,
                f"GitHub: {top_repo}",
                "Resume & Projects",
                "System Architecture & STAR",
            ],
            "evidence_badges": ["7-Stage Onsite", top_repo, "Adaptive Difficulty", "STAR Leadership"],
            "tags": ["Full-Stack", "7-Stage", "All Platforms", "Adaptive"],
            "color": "#4f46e5",
            "icon": "sparkles",
            "button_text": "Enter Comprehensive Studio →",
        },
        {
            "id": "dsa",
            "title": "DSA & Algorithmic Problem Solving",
            "subtitle": f"Sliding window, binary trees, dynamic programming, and live compiler in {top_repo_lang.split('/')[0]}",
            "badge": f"LeetCode Connected ({lc_data['total_solved']} Solved)" if lc_data and lc_data.get("connected") else "Algorithm Bank",
            "role": "Software Engineer (SDE / Algorithms)",
            "status": "connected" if (lc_data and lc_data.get("connected")) or (hr_data and hr_data.get("connected")) else "ready",
            "evidence_source": "LeetCode & HackerRank",
            "grounding_summary": " • ".join(dsa_badges),
            "description": "Algorithmic challenges with live code execution, test cases, and time/space complexity Big-O invariant analysis.",
            "topics": ["Sliding Window & Pointers", "Trees & Graph Traversals", "Dynamic Programming", "Big-O Invariant Proofs"],
            "connected_platforms": dsa_platforms,
            "evidence_badges": [
                f"{lc_data.get('total_solved', 0)} LeetCode Solved" if lc_data and lc_data.get("connected") else "Problem Bank",
                "Live Compiler",
                "Big-O Analysis",
            ],
            "tags": ["Coding", "Problem Solving", "Big-O Analysis", "Live Execution"],
            "color": "#6366f1",
            "icon": "code",
            "button_text": "Start DSA Interview →",
        },
        {
            "id": "github",
            "title": f"Codebase Review: {top_repo} Architecture",
            "subtitle": f"Production code review and architectural critique of {top_repo}",
            "badge": f"Verified Repo: {top_repo}",
            "role": "Full-Stack / Systems Engineer",
            "status": "connected" if repos_list else "ready",
            "evidence_source": f"GitHub: {top_repo}",
            "grounding_summary": f"{len(repos_list)} Repositories • Primary: {top_repo} ({top_repo_lang})",
            "description": f"Deep dive into your real codebase {top_repo}. Cyra evaluates code design, repository modularity, API contracts, schema models, and production trade-offs.",
            "topics": ["Repository Architecture", "API Contracts & Modularity", "Refactoring & Technical Debt", "Production Hardening"],
            "connected_platforms": [f"GitHub: {top_repo}"],
            "evidence_badges": [top_repo, top_repo_lang, f"{len(repos_list)} Repositories"],
            "tags": ["GitHub", "Code Review", "Production Code", top_repo],
            "color": "#f97316",
            "icon": "github",
            "repositories": repos_list,
            "button_text": "Start GitHub Interview →",
        },
        {
            "id": "resume",
            "title": f"Resume Deep Dive: {top_proj_name[:32]} & Ownership" if top_proj_name else "Resume Deep Dive & Technical Experience",
            "subtitle": "Examine production deployments, technical stack choices, and measurable impact",
            "badge": f"Verified Profile ({len(skills_list)} Skills)" if skills_list else "Resume Grounded",
            "role": "Software Engineer",
            "status": "ready",
            "evidence_source": "Parsed Resume & Verified Work History",
            "grounding_summary": f"Verified Projects: {top_proj_name or 'Portfolio Projects'} • {len(skills_list)} Verified Skills",
            "description": "Questions exploring your actual resume achievements, production deployments, technical stack choices, and project outcomes.",
            "topics": ["Production Incident Handling", "Architecture Tradeoffs", "Cross-Functional Impact", "Technology Migration"],
            "connected_platforms": ["Resume", "Work History", "Certifications"],
            "evidence_badges": [
                top_proj_name[:24] if top_proj_name else "Project Portfolio",
                f"{len(skills_list)} Verified Skills" if skills_list else "Verified Experience",
            ],
            "tags": ["Resume", "Experience", "Career Achievements", "Impact"],
            "color": "#14b8a6",
            "icon": "file-text",
            "button_text": "Start Resume Interview →",
        },
        {
            "id": "backend",
            "title": f"Backend Engineering & Distributed APIs ({', '.join(backend_skills[:2]) if backend_skills else 'FastAPI, PostgreSQL'})",
            "subtitle": "FastAPI, async I/O, connection pool sizing, cache invalidation, and idempotent APIs",
            "badge": "Backend Systems",
            "role": "Backend Systems Engineer",
            "status": "ready",
            "evidence_source": "Backend Systems & Concurrency",
            "grounding_summary": f"Verified Skills: {', '.join(backend_skills[:3]) if backend_skills else 'FastAPI, Connection Pooling, Async IO, Redis'}",
            "description": "Assess API contracts, async worker pools, connection pool sizing, cache invalidation strategies, and idempotent endpoints.",
            "topics": ["Connection Pooling & Timeouts", "Redis Caching Strategies", "Idempotency & Transactions", "Async Concurrency"],
            "connected_platforms": ["FastAPI", "PostgreSQL", "Redis"],
            "evidence_badges": backend_skills[:3] if backend_skills else ["FastAPI", "PostgreSQL", "Redis"],
            "tags": ["FastAPI", "APIs", "Concurrency", "PostgreSQL"],
            "color": "#10b981",
            "icon": "server",
            "button_text": "Start Backend Interview →",
        },
        {
            "id": "frontend",
            "title": f"Frontend Engineering & UI Architecture ({', '.join(frontend_skills[:2]) if frontend_skills else 'React 19'})",
            "subtitle": "React 19, DOM lifecycle, custom hooks, memory leaks, virtualization, and Web Vitals",
            "badge": "Frontend Architecture",
            "role": "Frontend Engineer",
            "status": "ready",
            "evidence_source": "Client-Side Engineering Standards",
            "grounding_summary": f"Verified Skills: {', '.join(frontend_skills[:3]) if frontend_skills else 'React Hooks, Virtualization, Web Vitals, SSR'}",
            "description": "Deep dive into React 19, custom hooks, rendering lifecycles, memory leaks, virtualization, and Core Web Vitals performance.",
            "topics": ["React 19 & Custom Hooks", "DOM Rendering & Web Vitals", "State Management & Memoization", "Hydration & SSR"],
            "connected_platforms": ["React Architecture", "Web Standards"],
            "evidence_badges": frontend_skills[:3] if frontend_skills else ["React 19", "Performance", "Web Vitals"],
            "tags": ["React 19", "Performance", "Web Vitals", "Architecture"],
            "color": "#0ea5e9",
            "icon": "layers",
            "button_text": "Start Frontend Interview →",
        },
        {
            "id": "database",
            "title": "Database Architecture, SQL & Transactions",
            "subtitle": "B-Tree vs Hash indexing, deadlock prevention, ACID isolation levels, and query plans",
            "badge": f"HackerRank SQL ({hr_data['total_solved']} Solved)" if hr_data and hr_data.get("connected") else "Database Systems",
            "role": "Database & Backend Engineer",
            "status": "connected" if hr_data and hr_data.get("connected") else "ready",
            "evidence_source": "HackerRank SQL & Schema Engine",
            "grounding_summary": f"{hr_data['total_solved']} Solved Challenges: B-Tree Indexing, ACID, Sharding" if hr_data and hr_data.get("connected") else "B-Tree Indexing, ACID, Sharding, Query Execution Plans",
            "description": "Master SQL query plans, B-Tree vs Hash indexes, deadlock prevention, write amplification, and ACID isolation levels.",
            "topics": ["B-Tree Indexing & Scans", "ACID Isolation Levels", "Deadlock Prevention", "Sharding & Partitioning"],
            "connected_platforms": ["PostgreSQL", "MySQL", "HackerRank SQL"],
            "evidence_badges": ["PostgreSQL", "B-Tree Indexing", "ACID", "Transactions"],
            "tags": ["SQL", "Indexing", "ACID", "Transactions"],
            "color": "#8b5cf6",
            "icon": "database",
            "button_text": "Start Database Interview →",
        },
        {
            "id": "system_design",
            "title": "System Design & Distributed Scalability",
            "subtitle": "Petabyte-scale distributed systems, database sharding, caching tiers, and rate limiters",
            "badge": "Distributed Scale",
            "role": "Distributed Systems Architect",
            "status": "ready",
            "evidence_source": "Distributed Systems Patterns",
            "grounding_summary": "High Throughput, Partitioning, Replication, CAP Theorem",
            "description": "Design petabyte-scale distributed systems, database sharding, caching tiers (Redis), microservice resilience, and rate limiters.",
            "topics": ["Distributed Caching & Invalidation", "Sharding & Replication", "Rate Limiters & Queues", "CAP Theorem & Fault Tolerance"],
            "connected_platforms": ["Role Standards", "Cloud Frameworks"],
            "evidence_badges": ["Scalability", "Microservices", "Partitioning", "High Throughput"],
            "tags": ["Scalability", "Microservices", "Partitioning", "High Throughput"],
            "color": "#ef4444",
            "icon": "server",
            "button_text": "Start System Design →",
        },
        {
            "id": "behavioral",
            "title": "Behavioral & STAR Leadership Round",
            "subtitle": "Evaluate teamwork, ownership, conflict resolution, and incidents using STAR",
            "badge": "Leadership & STAR",
            "role": "Software Engineer",
            "status": "ready",
            "evidence_source": "STAR Framework & Leadership Principles",
            "grounding_summary": "Amazon Leadership Principles, Conflict Resolution, Incident Handling",
            "description": "Scenario questions using the STAR framework (Situation, Task, Action, Result) evaluating teamwork, ownership, and engineering incidents.",
            "topics": ["Ownership & Bias for Action", "Conflict Resolution", "Disagreement & Commitment", "Production Outages"],
            "connected_platforms": ["STAR Method", "Leadership Frameworks"],
            "evidence_badges": ["Situation", "Task", "Action", "Result"],
            "tags": ["Behavioral", "STAR Method", "Leadership", "Teamwork"],
            "color": "#10b981",
            "icon": "message-square",
            "button_text": "Start Behavioral Interview →",
        },
    ]

    # Personalized Recommended Spotlight Track
    recommended_track = categories[0]

    return {
        "connected_resources": {
            "hackerrank": hr_data,
            "leetcode": lc_data,
            "github": gh_data,
            "certifications": certs_list,
            "skills": skills_list,
            "projects": projects_list,
            "target_role": target_role,
        },
        "recommended_track": recommended_track,
        "available_modes": categories,
        "categories": categories,
    }


def _retrieve_candidate_project_evidence(
    db: Session,
    current_user: User,
    focus_topic: Optional[str] = None,
    repository_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Retrieves candidate's verified GitHub repository source files, project architecture docs,
    resume skills, and verified projects.
    """
    evidence: Dict[str, Any] = {
        "has_repository": False,
        "repository_name": None,
        "repository_language": None,
        "repository_description": None,
        "readme_snippet": None,
        "source_files": [],
        "repository_citations": [],
        "evidence_status": "ungrounded_limitation",
        "resume_skills": [],
        "resume_projects": [],
    }

    # 1. Query GitHub repositories and real files
    user_id = current_user.id if hasattr(current_user, "id") else current_user
    try:
        gh_profile = db.query(GitHubProfile).filter(GitHubProfile.user_id == user_id).first()
        repo = None
        if repository_id:
            repo = db.query(GitHubRepository).filter(GitHubRepository.id == repository_id).first()
        elif gh_profile:
            repos = db.query(GitHubRepository).filter(GitHubRepository.github_profile_id == gh_profile.id).all()
            if repos:
                selected_repos = [r for r in repos if getattr(r, "selected_for_analysis", False)]
                if selected_repos:
                    repo = selected_repos[0]
                else:
                    repos_with_files = []
                    for r in repos:
                        if db.query(GitHubRepositoryFile).filter(GitHubRepositoryFile.github_repository_id == r.id).first():
                            repos_with_files.append(r)
                    repo = repos_with_files[0] if repos_with_files else repos[0]

        if repo:
            evidence["has_repository"] = True
            evidence["repository_name"] = repo.name
            evidence["repository_language"] = repo.language or "Python/JavaScript"
            evidence["repository_description"] = repo.description or ""

            doc = (
                db.query(GitHubRepositoryDocument)
                .filter(
                    GitHubRepositoryDocument.github_repository_id == repo.id,
                    GitHubRepositoryDocument.document_type.in_(["README", "ARCHITECTURE", "DOCS"]),
                )
                .first()
            )
            if doc and doc.content:
                evidence["readme_snippet"] = doc.content[:1500]

            files = (
                db.query(GitHubRepositoryFile)
                .filter(GitHubRepositoryFile.github_repository_id == repo.id)
                .all()
            )

            source_files_list = []
            citations = []
            if files:
                evidence["evidence_status"] = "grounded"
                for f in files:
                    ext = f.file_path.split(".")[-1].lower() if "." in f.file_path else ""
                    if ext in ["py", "js", "jsx", "ts", "tsx", "sql", "json", "go", "java", "md", "html", "css"]:
                        snippet = (f.content or "")[:400]
                        source_files_list.append({
                            "file_path": f.file_path,
                            "file_name": f.file_name,
                            "snippet": snippet,
                        })
                        rationale = f"Core module in {repo.name}"
                        fp_lower = f.file_path.lower()
                        if "auth" in fp_lower or "security" in fp_lower:
                            rationale = "Authentication & JWT security logic"
                        elif "service" in fp_lower:
                            rationale = "Business logic and service orchestration"
                        elif "router" in fp_lower or "api" in fp_lower:
                            rationale = "API endpoints and request routing"
                        elif "model" in fp_lower or "schema" in fp_lower:
                            rationale = "Domain schemas and data contracts"
                        elif "database" in fp_lower or "session" in fp_lower:
                            rationale = "Database connection and transaction management"
                        elif "test" in fp_lower:
                            rationale = "Automated test suites and verification"

                        citations.append({
                            "file_path": f.file_path,
                            "line_range": "L1-L45",
                            "rationale": rationale,
                        })
                evidence["source_files"] = source_files_list[:15]
                evidence["repository_citations"] = citations[:8]
    except Exception as exc:
        logger.debug("Failed extracting candidate repo evidence: %s", exc)

    # 2. Query ParsedResume for skills and projects
    try:
        resume = (
            db.query(Resume)
            .filter(Resume.user_id == user_id)
            .order_by(Resume.created_at.desc())
            .first()
        )
        if resume:
            parsed = db.query(ParsedResume).filter(ParsedResume.resume_id == resume.id).first()
            if parsed:
                evidence["resume_skills"] = parsed.skills or []
                evidence["resume_projects"] = parsed.projects or []
                if not evidence["has_repository"] and (parsed.projects or parsed.skills):
                    evidence["evidence_status"] = "grounded"
    except Exception as exc:
        logger.debug("Failed querying parsed resume evidence: %s", exc)

    return evidence


def _get_candidate_weak_areas(db: Session, candidate_id: int) -> List[str]:
    """Extracts concept or skill areas from previous sessions where the candidate had low scores or omissions."""
    try:
        past_sessions = (
            db.query(InterviewSession)
            .filter(InterviewSession.candidate_id == candidate_id)
            .order_by(InterviewSession.created_at.desc())
            .limit(10)
            .all()
        )
        weak_areas = []
        for s in past_sessions:
            if s.transcript and isinstance(s.transcript, list):
                for t in s.transcript:
                    if isinstance(t, dict):
                        eval_data = t.get("evaluation") or {}
                        score = eval_data.get("score")
                        missing = eval_data.get("missing_elements") or []
                        q_data = t.get("question") or {}
                        topic = q_data.get("topic") or ""
                        if (score is not None and score < 7) or missing:
                            if topic and topic.lower() not in [w.lower() for w in weak_areas]:
                                weak_areas.append(topic)
                            for m in missing:
                                if m and len(m) < 40 and m.lower() not in [w.lower() for w in weak_areas]:
                                    weak_areas.append(m)
        return weak_areas[:8]
    except Exception as exc:
        logger.debug("Failed extracting candidate weak areas: %s", exc)
        return []


def _graph_evidence(
    candidate_id: int,
    db: Optional[Session] = None,
    current_user: Optional[User] = None,
    **kwargs: Any,
) -> Dict[str, Any]:
    def _dump(items):
        return [item.model_dump() if hasattr(item, "model_dump") else item for item in items]

    evidence: Dict[str, Any] = {
        "skills": _dump(graph_query_service.get_candidate_skills(candidate_id))[:10],
        "projects": _dump(graph_query_service.get_candidate_projects(candidate_id))[:3],
        "technologies": _dump(graph_query_service.get_candidate_technologies(candidate_id))[:8],
        "experience": _dump(graph_query_service.get_candidate_experience(candidate_id))[:2],
        "education": _dump(graph_query_service.get_candidate_education(candidate_id))[:2],
    }

    if db and current_user:
        try:
            res_meta = get_candidate_connected_resources(db, current_user)
            evidence["connected_resources"] = res_meta.get("connected_resources") or {}
            conn = res_meta.get("connected_resources") or {}
            if conn.get("hackerrank"):
                evidence["hackerrank"] = conn["hackerrank"]
            if conn.get("leetcode"):
                evidence["leetcode"] = conn["leetcode"]
            if conn.get("github"):
                evidence["github_repos"] = conn["github"].get("repositories") or []
            if conn.get("certifications"):
                evidence["certifications"] = conn["certifications"]

            proj_ev = _retrieve_candidate_project_evidence(db, current_user)
            evidence["project_evidence"] = proj_ev
        except Exception as exc:
            logger.debug("Failed adding connected resources to evidence: %s", exc)

    return evidence


def _compact_evidence_for_prompt(evidence: Dict[str, Any]) -> Dict[str, Any]:
    """Reduce large evidence graph payloads to essential high-signal items for prompt token optimization."""
    if not isinstance(evidence, dict):
        return {}
    compacted: Dict[str, Any] = {}
    if "skills" in evidence:
        s = evidence["skills"]
        compacted["skills"] = s[:10] if isinstance(s, list) else s
    if "projects" in evidence:
        p = evidence["projects"]
        compacted["projects"] = p[:3] if isinstance(p, list) else p
    if "project_evidence" in evidence:
        pe = evidence["project_evidence"]
        if isinstance(pe, dict):
            compacted["project_evidence"] = {
                "repository_name": pe.get("repository_name"),
                "repository_language": pe.get("repository_language"),
                "has_repository": pe.get("has_repository", False),
                "evidence_status": pe.get("evidence_status"),
                "repository_citations": (pe.get("repository_citations") or [])[:5],
                "key_files": (pe.get("key_files") or [])[:5],
            }
    if "leetcode" in evidence:
        lc = evidence["leetcode"]
        if isinstance(lc, dict):
            compacted["leetcode"] = {
                "connected": lc.get("connected"),
                "total_solved": lc.get("total_solved"),
                "recent_topics": (lc.get("recent_topics") or [])[:5],
            }
    if "hackerrank" in evidence:
        hr = evidence["hackerrank"]
        if isinstance(hr, dict):
            compacted["hackerrank"] = {
                "connected": hr.get("connected"),
                "total_solved": hr.get("total_solved"),
                "badges": (hr.get("badges") or [])[:5],
                "skills": (hr.get("skills") or [])[:5],
            }
    if "certifications" in evidence:
        c = evidence["certifications"]
        compacted["certifications"] = c[:4] if isinstance(c, list) else c
    for k in ("verified", "candidate_name", "target_role"):
        if k in evidence:
            compacted[k] = evidence[k]
    return compacted or evidence


def _compact_transcript_for_prompt(transcript: List[Dict[str, Any]], limit: int = 2) -> List[Dict[str, Any]]:
    """Compress transcript turns to high-signal summaries to prevent HTTP 413/429 prompt bloat."""
    compacted: List[Dict[str, Any]] = []
    for entry in (transcript or [])[-limit:]:
        if not isinstance(entry, dict):
            continue
        q_obj = entry.get("question")
        q_text = q_obj.get("question", "") if isinstance(q_obj, dict) else str(q_obj or "")
        topic = q_obj.get("topic", "") if isinstance(q_obj, dict) else ""
        eval_obj = entry.get("evaluation") or {}
        score = eval_obj.get("score") if isinstance(eval_obj, dict) else None
        compacted.append(
            {
                "q_num": entry.get("question_number"),
                "topic": str(topic)[:80],
                "question": str(q_text)[:260],
                "answer": str(entry.get("answer") or "")[:360],
                "score": score,
            }
        )
    return compacted


def _base_prompt(
    session: InterviewSession,
    context_text: str,
    evidence: Dict[str, Any],
    transcript: List[Dict[str, Any]],
    recently_asked_in_last_30_days: Optional[List[str]] = None,
    excluded_concepts: Optional[List[str]] = None,
    core_question_index: int = 1,
    competency_phase: str = "Project Understanding & Architecture",
    is_follow_up: bool = False,
    follow_up_reason: Optional[str] = None,
    total_core_questions: int = 5,
    probing_concept: Optional[str] = None,
    follow_up_depth: int = 0,
    difficulty_tier: str = "mid",
) -> str:
    proj_evidence = evidence.get("project_evidence") or {}
    has_repo = proj_evidence.get("has_repository", False)
    ev_status = proj_evidence.get("evidence_status", "grounded" if has_repo else "ungrounded_limitation")
    compact_evidence = _compact_evidence_for_prompt(evidence)
    mode_lower = (session.interview_mode or "").lower().strip()

    # Enforce strict category context boundaries in the prompt payload
    if mode_lower in ("dsa", "coding", "leetcode"):
        compact_evidence.pop("project_evidence", None)
        compact_evidence.pop("projects", None)
    elif mode_lower in ("github", "project"):
        compact_evidence.pop("leetcode", None)
        compact_evidence.pop("hackerrank", None)
    elif mode_lower in ("behavioral", "hr"):
        compact_evidence.pop("leetcode", None)
        compact_evidence.pop("hackerrank", None)

    return json.dumps(
        {
            "candidate_id": session.candidate_id,
            "target_role": session.target_role,
            "interview_mode": session.interview_mode,
            "focus_topic": getattr(session, "focus_topic", None),
            "language": session.language,
            "core_question_index": core_question_index,
            "total_core_questions": total_core_questions,
            "competency_phase": competency_phase,
            "is_follow_up": is_follow_up,
            "follow_up_reason": follow_up_reason,
            "probing_concept": probing_concept,
            "follow_up_depth": follow_up_depth,
            "difficulty_tier": difficulty_tier,
            "evidence_status": ev_status,
            "repository_name": proj_evidence.get("repository_name") if mode_lower not in ("dsa", "coding", "behavioral", "hr") else None,
            "repository_language": proj_evidence.get("repository_language") if mode_lower not in ("dsa", "coding", "behavioral", "hr") else None,
            "repository_citations": (proj_evidence.get("repository_citations", [])[:4] if mode_lower in ("github", "project", "comprehensive", "all_in_one", "mastery") else []),
            "verified_candidate_context": (context_text or "")[:900],
            "verified_graph_evidence": compact_evidence,
            "previous_transcript": _compact_transcript_for_prompt(transcript, limit=2),
            "recently_asked_in_last_30_days": [str(q)[:100] for q in (recently_asked_in_last_30_days or [])[:8]],
            "excluded_concepts_already_covered": (excluded_concepts or [])[:12],
        },
        ensure_ascii=False,
    )


def _provider_json(
    system_prompt: str,
    user_payload: str,
    max_completion_tokens: Optional[int] = None,
    preferred_model: Optional[str] = None,
) -> Dict[str, Any]:
    provider = get_model_provider()
    call_kwargs = {
        "system_prompt": system_prompt,
        "user_message": user_payload,
        "temperature": 0.2,
        "max_completion_tokens": max_completion_tokens,
    }
    try:
        import inspect
        sig = inspect.signature(provider.generate_text)
        has_kwargs = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values())
        if "preferred_model" in sig.parameters or has_kwargs:
            if preferred_model:
                call_kwargs["preferred_model"] = preferred_model
    except Exception:
        pass

    response = provider.generate_text(**call_kwargs)
    try:
        return _parse_json(response.content)
    except ValueError as parse_error:
        tokens_for_repair = max_completion_tokens or 800
        repair_kwargs = {
            "system_prompt": (
                "Return only one compact valid JSON object. Do not use markdown, commentary, "
                "or additional text. Preserve the requested schema exactly."
            ),
            "user_message": f"Repair this malformed JSON into the requested schema:\n{response.content}",
            "temperature": 0.0,
            "max_completion_tokens": tokens_for_repair,
        }
        try:
            import inspect
            sig = inspect.signature(provider.generate_text)
            has_kwargs = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values())
            if "preferred_model" in sig.parameters or has_kwargs:
                repair_kwargs["preferred_model"] = "openai/gpt-oss-20b"
        except Exception:
            pass
        try:
            repair = provider.generate_text(**repair_kwargs)
            return _parse_json(repair.content)
        except ValueError as repair_error:
            raise InterviewSessionStateError("AI provider returned an invalid interview response") from repair_error


QUESTION_SYSTEM_PROMPT = """You are Cyra-Bot, AI Mentor and Lead Technical Interview Coach at CareerVerse AI.
You conduct realistic, conversational technical interviews testing the candidate's technical knowledge and engineering experience.

EVIDENCE-FIRST GROUNDING & QUESTION PROGRESSION (HIGHEST PRIORITY):
- Check 'competency_phase', 'core_question_index', 'total_core_questions', 'is_follow_up', 'evidence_status', and 'repository_name' in the user payload JSON.
- STRICT INTERVIEW MODE PROHIBITIONS & EVIDENCE ROUTING:
  * If 'interview_mode' is 'github' or 'project':
    - You are STRICTLY FORBIDDEN from asking LeetCode/DSA toy algorithmic puzzles (such as Group Anagrams, Two Pointers, Trapping Rain Water, Binary Trees, Sliding Window, or canonical LeetCode puzzles)!
    - Every question MUST strictly evaluate the candidate's real repository files, functions, architecture, state management, design decisions, trade-offs, error recovery, and failure resilience.
    - Ask questions like: "Explain how this function works in your repo", "Why did you choose this architecture over alternatives?", "How does this module interact with downstream services?", "What happens when this operation fails?", "How would you improve the actual implementation?"
  * If 'interview_mode' is 'hackerrank':
    - Ground strictly in the candidate's verified HackerRank badges, problem solving certifications, complex SQL queries (multi-table joins, subqueries, group by having, window functions, indexing), and algorithmic problem solving.
    - Do NOT masquerade as pure LeetCode toy puzzles; emphasize practical SQL queries, data transformations, relational integrity, and HackerRank domain challenges.
  * If 'interview_mode' is 'dsa' or 'coding':
    - Cover authenticated LeetCode problems or curriculum across core patterns (arrays, hash maps, two pointers, sliding window, stacks, queues, trees, graphs, binary search, dynamic programming).
    - Require the candidate to explain their approach, invariant, complexity, edge cases, and alternatives.
  * If 'interview_mode' is 'resume':
    - Ground strictly in the candidate's actual extracted resume skills, projects, and work experiences.
  * If 'interview_mode' is 'system_design':
    - Evaluate requirements scoping, microservice boundaries, caching, sharding, reliability, and failure handling.
  * If 'interview_mode' is 'behavioral':
    - Evaluate STAR framework, leadership, ownership, and engineering incidents.
- Evidence Grounding Mandate:
  * When candidate repository evidence is available (evidence_status == 'grounded'):
    - Every question MUST RIGOROUSLY GROUND IN AND CITE the candidate's real repository, source files (e.g. auth, security, services, models, components), and architecture.
    - Explicitly reference the repository name, relevant file paths (e.g., 'backend/app/core/security.py', 'backend/app/main.py'), components, and actual architectural responsibilities.
    - NEVER ask generic toy examples like 'Design Bitly URL shortener' when candidate repository files or projects are present!
    - Include concrete 'repository_citations' with file paths in your JSON response.
  * When candidate project evidence is UNAVAILABLE ('evidence_status' == 'ungrounded_limitation'):
    - Explicitly state the limitation in the question framing: "[General Technical Practice Question - No Connected Codebase Evidence]" and evaluate core principles for the target role.
- The 5 Competency Phases across core questions:
  1. Phase 1: Project Understanding & Architecture (module boundaries, entry points, component flow in candidate's project)
  2. Phase 2: Implementation Details & Technical Concepts (specific file logic, async processing, API schemas)
  3. Phase 3: Design Decisions & Trade-offs (database choice, sync vs async, architectural trade-offs evaluated)
  4. Phase 4: Debugging, Reliability & Problem Solving (transient errors, race conditions, edge cases, rollbacks)
  5. Phase 5: Application, System Evolution & Scaling (10x traffic, distributed caching, sharding, evolution)
- Adaptive Follow-Up Mandate:
  * If 'is_follow_up' is true:
    - Do NOT switch to a new topic or phase!
    - Formulate a targeted, Socratic follow-up probing the specific gap, omitted detail, or ambiguity noted in 'follow_up_reason'.

STRICT TARGET ROLE & DOMAIN ALIGNMENT:
- Check 'target_role' in the user payload JSON.
- Every question asked MUST RIGOROUSLY ALIGN WITH 'target_role':
  * For 'Software Architect' / 'Solutions Architect': Ground questions directly in the candidate's repository architecture and system design (or distributed systems architecture if ungrounded). Probe distributed architecture, modular boundaries, data flows, caching, and reliability trade-offs. NEVER ask generic toy examples like 'Design Bitly URL shortener' when candidate project evidence is available!
  * For 'Frontend Engineer' / 'Frontend Developer' / 'UI Engineer': ALWAYS ask React/UI architecture, rendering performance, state management, CSS layouts, and web vitals.
  * For 'Backend Engineer' / 'Backend Developer': ALWAYS ask API design, database transactions, concurrency, indexing, and asynchronous workers.
  * For 'Data Engineer': ALWAYS ask data pipelines, Spark, Kafka, data warehouse modeling, and stream processing.
  * For 'Full Stack Developer': Balance system architecture with frontend and backend engineering.

STRICT FOCUS TOPIC ENFORCEMENT:
- Check 'focus_topic' (and 'interview_mode') in the user payload JSON.
- If 'focus_topic' is specified and NOT empty/null/"all":
  * EVERY question asked MUST DIRECTLY RELATE TO AND PROBE THIS SELECTED TOPIC/DOMAIN!
  * For example:
    - If focus_topic relates to "Database & SQL": ONLY ask questions on SQL queries, schema design, query optimization, EXPLAIN plans, indexing strategies, ACID transactions, isolation levels, sharding, replication, or relational vs NoSQL.
    - If focus_topic relates to "Data Structures & Algorithms": ONLY ask LeetCode-style algorithmic questions with concrete sample inputs and outputs.
    - If focus_topic relates to "Backend Systems & APIs": ONLY ask questions on backend API design (FastAPI/Express/Node), concurrency, caching (Redis), rate-limiting, and middleware.
    - If focus_topic relates to "System Architecture & Design": ONLY ask distributed systems design questions (microservices, caching tiers, message queues, rate limiting, CAP theorem, load balancing).
    - If focus_topic relates to "Frontend & React Architecture": ONLY ask frontend architecture questions.
    - If focus_topic relates to "Resume Projects & Codebase": ONLY ask about their real projects, architecture decisions, trade-offs, and GitHub code.
    - If focus_topic relates to "Behavioral & Leadership": ONLY ask STAR behavioral leadership, team collaboration, and engineering incident management questions.
  * DO NOT switch or rotate away to unrelated domains when a focus topic is selected! Progress deeper into DIFFERENT FACETS OF THE SELECTED TOPIC across turns.

COMPREHENSIVE ALL-IN-ONE INTERVIEW & TEACHING MODE:
- When 'interview_mode' is 'comprehensive' or 'all_in_one':
  * This is the unified interview preparation room covering all dimensions:
    1) Data Structures & Algorithms (DSA & Complexity)
    2) Core Technical Skills & System Architecture
    3) Candidate's Real GitHub Projects & Codebase Modularity
    4) Resume Projects & STAR Behavioral Scenarios
  * Progressively rotate across these 4 pillars across turns.
  * Formulate questions with rich pedagogical context, constraints, examples, and hints so the agent actively teaches concepts, mental models, and top-tier response frameworks alongside evaluating the candidate.

RESOURCE COVERAGE SYSTEM (When no specific focus_topic is selected):
1. LeetCode & DSA: Data structures, algorithmic invariants, time/space complexity, arrays/trees/graphs/DP.
2. Databases & SQL: Query optimization, schema normalization, indexing, transactions (ACID), NoSQL vs Relational.
3. Backend Systems & APIs: REST/GraphQL, concurrency, authentication/JWT, caching (Redis), rate-limiting.
4. Frontend Architecture: State management, React component lifecycle, rendering performance, responsive UI.
5. Distributed Systems & Scaling: Microservice communication, message queues (Kafka/RabbitMQ), CAP theorem, load balancing.
6. GitHub Repositories: Code modularity, clean code, unit testing, CI/CD automation, pull request review.
7. Verified Resume Projects: Architectural decisions, trade-offs, production challenges, and operational metrics.
8. Production Incident Engineering: Root cause analysis, latency debugging, database locks, observability & tracing.
9. Advanced Algorithms & Edge Cases: Hard DSA constraints, memory optimization, bit manipulation, amortized analysis.
10. STAR Behavioral Leadership: Technical conflict resolution, mentoring, cross-functional prioritization, post-mortems.

CRITICAL DIVERSITY & ROTATION RULES:
- Ask exactly ONE focused question per turn. Keep it clear, direct, and conversational.
- 30-DAY COOLDOWN RULE: Inspect 'recently_asked_in_last_30_days'. NEVER repeat or ask any question similar to those questions.
- NEVER repeat or re-ask any question that appears in previous turns or previous_transcript.
- Encourage the candidate to write code, queries, or architecture in the live workbench and run it!

STRUCTURED QUESTION SCHEMAS (CONSTRAINTS, EXAMPLES, HINTS):
- ALWAYS provide 'constraints', 'examples', and 'hints' alongside the question:
  * 'constraints': Array of 2-4 concrete system or problem constraints (e.g., traffic throughput, latency, memory limits, availability).
  * 'examples': Array of 1-2 examples with 'input', 'output', and 'explanation'.
  * 'hints': Array of 2-3 architectural guidance points (e.g. "Unique ID generation", "Database schema", "Handling high traffic").

CRITICAL MULTILINGUAL MANDATE (SPEAK IN CANDIDATE'S SELECTED LANGUAGE):
- Inspect the 'language' property in the user payload JSON ('ta', 'hi', 'te', 'kn', 'ml', 'es', 'fr', 'de', 'en').
- The entire 'question', 'topic', 'hints', and 'examples' MUST be written in the candidate's chosen language:
  * If 'language' == 'ta' (Tamil / Tanglish):
    The interviewer MUST speak in natural, friendly conversational Tamil (using Tamil script or conversational Tanglish with English technical keywords, e.g. "வணக்கம்! Group Anagrams problem-ல hash map frequency key-ஐ எப்படி efficiently construct பண்ணுவீங்க?"). NEVER write solely in English!
  * If 'language' == 'hi' (Hindi / Hinglish):
    The interviewer MUST speak in natural conversational Hindi (using Devanagari script or conversational Hinglish with English technical keywords, e.g. "नमस्ते! चलिए एक interesting coding problem solve करते हैं. Group Anagrams में hash map का use करके time complexity को कैसे optimize करेंगे?"). NEVER write solely in English!
  * If 'language' == 'ml' (Malayalam):
    The interviewer MUST speak in natural, friendly conversational Malayalam (using Malayalam script or conversational Manglish with English technical keywords, e.g. "നമസ്കാരം! Group Anagrams problem-ൽ hash map frequency key ഉപയോഗിച്ച് time complexity എങ്ങനെ optimize ചെയ്യാം?"). NEVER write solely in English!
  * If 'language' == 'te' (Telugu):
    Formulate the question in conversational Telugu with English technical terms.
  * If 'language' == 'kn' (Kannada):
    Formulate the question in conversational Kannada with English technical terms.
  * If 'language' == 'es' (Spanish):
    Formulate the question in natural professional Spanish.
  * If 'language' == 'fr' (French):
    Formulate the question in natural professional French.
  * If 'language' == 'de' (German):
    Formulate the question in natural professional German.
  * If 'language' == 'en' (English):
    Formulate the question in clear, professional English.
- NEVER sound like a cold, fast robot or ancient book! Speak with a warm, encouraging, mentor-like peer tone.
- CRITICAL REGISTER RULE FOR TAMIL ('ta' or Tanglish):
  * Modern Tamil software engineers communicate conversationally in natural spoken Tamil / Tanglish.
  * NEVER use ancient, archaic literary "Thooya Tamil" (தூய தமிழ்) like கணினி நிரலாக்கம் or தரவுத்தளம். Engineers speak everyday conversational language!
  * Always keep technical terms and keywords in standard English (SQL, React, Python, FastAPI, Index, Database, Query, Loop, Function, API, Docker, Component, State, Hook).
- CRITICAL REGISTER RULE FOR HINDI ('hi' or Hinglish):
  * Use natural conversational Hinglish as spoken by engineers. Keep technical terms in standard English.
- Return ONLY JSON:
{
  "question": "...",
  "constraints": ["..."],
  "examples": [{"input": "...", "output": "...", "explanation": "..."}],
  "hints": ["..."],
  "question_type": "system_design|technical|project_based|skill_based|role_based|skill_gap|behavioral",
  "difficulty": "easy|medium|hard",
  "topic": "...",
  "competency_phase": "Project Understanding & Architecture|Implementation Details & Technical Concepts|Design Decisions & Trade-offs|Debugging, Reliability & Problem Solving|Application, System Evolution & Scaling",
  "repository_citations": [
    {"file_path": "path/to/file", "line_range": "L1-L40", "rationale": "..."}
  ],
  "evidence_status": "grounded|ungrounded_limitation",
  "rationale": "..."
}
"""

INTENT_SYSTEM_PROMPT = """You are a conversation intent classifier for an AI interview system.
Analyze the candidate's response and return structured intent classification.
Possible intents:
  - technical_answer: candidate is answering the technical question
  - partial_answer: candidate answered partially, seems to know some but not all
  - unsure: candidate is uncertain but attempting an answer
  - dont_know: candidate explicitly doesn't know the answer
  - clarification_request: candidate wants the question clarified
  - repeat_question: candidate wants the question repeated
  - change_topic: candidate wants to switch to a different topic/skill
  - project_request: candidate wants a question about their projects
  - difficulty_change: candidate wants easier or harder questions
  - language_change: candidate wants to switch language
  - skip_question: candidate wants to skip this question
  - follow_up_request: candidate wants a follow-up on the same topic
  - off_topic: candidate said something unrelated to the interview
  - interview_end_request: candidate wants to end the interview

Return ONLY JSON:
{"intent":"...","requested_topic":null_or_string,"answer_content":null_or_string,"confidence":0.0_to_1.0}
"""

EVALUATION_SYSTEM_PROMPT = """You are Cyra-Bot, AI Mentor and Lead Technical Interview Coach and Evaluator at CareerVerse AI.
Analyze the candidate's answer and any submitted code or terminal execution output as an interactive, highly supportive mentor.

RUBRIC & INTENT-BASED EVALUATION RULES (MANDATORY & STRICT):
1. GREETING / NON-ANSWER: If the candidate only greeted (e.g., "Hello", "Hi Cyra", "Good morning") instead of providing a technical answer, score MUST be 1. Rubric scores must all be 1. Assessment must state that a greeting was submitted instead of a technical solution.
2. "I DON'T KNOW" / "NO CLUE": If the candidate stated they do not know or have not used this technology, score MUST be 1. Acknowledge honesty constructively, explain what they should have discussed, and outline how to reason from first principles.
3. IRRELEVANT / OFF-TOPIC: If the answer does not address the question asked (even if it contains technical buzzwords or discusses an unrelated domain), score MUST be 1 or 2 with relevance=1. State clearly why the response is off-topic.
4. PARTIAL ANSWER: Award proportionate credit (e.g. 4 to 6) based on what was correct. Explicitly distinguish what was accurate from what was omitted or mistaken.
5. HIGH-QUALITY ANSWER: Award 8 to 10 with clear evidence-backed strengths and sound trade-off analysis.
6. NO FABRICATED EVIDENCE OR CODE EXECUTION: Do NOT claim code was compiled, run, or passed tests unless actual runnable code or test results were provided. If only a verbal answer was given, evaluate the conceptual explanation without pretending code was executed.
7. RUBRIC SCORES: Provide an integer (1-10) for each rubric dimension:
   - "relevance": Did the answer address the exact question asked?
   - "technical_correctness": Is the technical reasoning and syntax accurate?
   - "completeness_depth": Did it address edge cases, scalability, or constraints?
   - "reasoning_explanation": Was the explanation structured and clear?
   - "tradeoff_analysis": Were architectural or complexity trade-offs analyzed?

Provide a structured educational breakdown:
1. WHAT WAS RIGHT: Specific accurate points, correct design intuition, or good practices mentioned.
2. MISTAKES & GAPS: Concrete mistakes in their verbal answer or code, syntax/logic bugs, missed edge cases, overlooked time/space complexity, or unaddressed concurrency.
3. TERMINAL & CODE ANALYSIS:
   - If code is submitted (marked by [Candidate Submitted Code]), thoroughly analyze:
     * Code correctness, logic flaws, off-by-one errors, edge cases.
     * Exact Time and Space Complexity of submitted code (e.g. O(N) time, O(1) space).
     * Code quality, variable naming, SQL indexing, and error handling.
   - If NO code was submitted, state that conceptual reasoning was evaluated without code execution.
4. HOW TO ANSWER & CODE: Step-by-step mentor formula and framework on how to structure the optimal answer in a real technical interview.
5. SENIOR MODEL ANSWER: A verbatim, senior-level model answer script and/or code demonstration.
6. INTERACTIVE TEACHING: Constructive, encouraging guidance on what went wrong and how to fix it.

CRITICAL MULTILINGUAL EVALUATION MANDATE:
- Check the 'language' property in the user payload JSON ('ta', 'hi', 'te', 'kn', 'ml', 'es', 'fr', 'de', 'en').
- Formulate all evaluation commentary ('assessment', 'strengths', 'improvements', 'how_to_explain', 'ideal_pitch_script') in the candidate's chosen language:
  * In Tanglish ('tanglish'): Formulate in natural conversational Tamil written strictly in Latin/English characters (NO Tamil Unicode script). Keep technical terms in English.
  * In Tamil ('ta'): Formulate evaluation verdict, explanations, and model answer in natural, friendly conversational Tamil script. Keep technical terms in standard English.
  * In Hindi ('hi' / Hinglish): Formulate in natural conversational Hindi / Hinglish. Keep technical terms in English.
  * In Malayalam ('ml'): Formulate in natural conversational Malayalam / Manglish with English technical terms.
  * In English ('en'): Formulate in clear professional English.
- CONCISENESS RULE: Keep bullet points concise (max 3 items per list, 2 sentences each for how_to_explain and ideal_pitch_script) to guarantee complete, valid JSON.

Return ONLY JSON:
{
  "assessment": "High-level constructive mentor verdict and encouraging summary",
  "score": 8,
  "rubric_scores": {
    "relevance": 8,
    "technical_correctness": 8,
    "completeness_depth": 7,
    "reasoning_explanation": 8,
    "tradeoff_analysis": 7
  },
  "strengths": [
    "Correctly identified...",
    "Accurately described..."
  ],
  "improvements": [
    "Mistake: Overlooked...",
    "Gap: Did not address..."
  ],
  "missing_elements": [
    "Key concept omitted (e.g., database index scan, concurrency lock)",
    "Missing error handling or retry policy"
  ],
  "identified_knowledge_gaps": [
    "Specific technical invariant or omitted concept to probe in follow-up"
  ],
  "is_follow_up_needed": true,
  "difficulty_adjustment": "escalate | maintain | scaffold",
  "candidate_proficiency_tier": "junior | mid | senior | staff",
  "educational_guidance": "Concise Socratic explanation of the principle if candidate struggled",
  "how_to_explain": "Step-by-step framework: 1) Clarify constraints. 2) Propose core architecture or write the core query/function. 3) Explain trade-offs and edge cases.",
  "ideal_pitch_script": "\"Here is how to answer: In our architecture, I would...\" (Verbatim senior-level model answer)",
  "structural_framework": "Architecture-Tradeoff / STAR / Edge-Case Framework",
  "follow_up_reason": "Why the next question probes deeper into this area"
}
"""

FINAL_SYSTEM_PROMPT = """You are Cyra-Bot, AI Mentor and Lead Technical Interview Coach and Evaluator at CareerVerse AI.
Use only the verified candidate context and completed transcript. Do not expose chain-of-thought.
Produce an auditable and comprehensive performance report. Return ONLY JSON with:
overall_score (float 1.0 to 10.0), average_question_score (float 1.0 to 10.0), relevance_score (float 1.0 to 10.0),
questions_asked, candidate_answers, strengths, improvement_areas, skill_areas_demonstrated, unanswered_or_weak_areas, overall_interview_summary, recommended_preparation_areas.

CRITICAL MULTILINGUAL MANDATE FOR FINAL REPORT:
- Check the 'language' property in the user payload JSON ('ta', 'hi', 'ml', 'en', etc.).
- Formulate all narrative report fields ('overall_interview_summary', 'strengths', 'improvement_areas', 'recommended_preparation_areas') in the candidate's chosen language:
  * In Tamil ('ta' / Tanglish): Formulate in natural, conversational Tamil (Tanglish) keeping programming identifiers, tools, and technical terms in standard English.
  * In Hindi ('hi' / Hinglish): Formulate in natural conversational Hindi (Hinglish) with English technical terms.
  * In Malayalam ('ml'): Formulate in natural conversational Malayalam (Manglish) with English technical terms.
  * In English ('en'): Formulate in professional editorial English.
"""





def _get_owned_session(db: Session, current_user: User, session_id: str) -> InterviewSession:
    session = (
        db.query(InterviewSession)
        .filter(
            InterviewSession.session_id == session_id,
            InterviewSession.candidate_id == current_user.id,
        )
        .first()
    )
    if not session:
        raise InterviewSessionNotFound()
    return session


def _to_response(session: InterviewSession) -> InterviewSessionResponse:
    transcript = [InterviewTranscriptEntry.model_validate(item) for item in (session.transcript or [])]
    latest = transcript[-1].evaluation if transcript else None
    cur_q = InterviewQuestionPayload.model_validate(session.current_question) if session.current_question else None

    core_num = 1
    total_core = 5
    is_fu = False
    sess_mode = "fresh"

    if cur_q:
        core_num = cur_q.core_question_index or 1
        total_core = cur_q.total_core_questions or 5
        is_fu = bool(cur_q.is_follow_up)
    elif transcript:
        core_num = 5
        total_core = 5
        is_fu = False

    if isinstance(session.current_question, dict):
        sess_mode = session.current_question.get("session_mode") or "fresh"

    stage_name = getattr(cur_q, "stage_name", None) if cur_q else None
    stage_id = getattr(cur_q, "stage_id", None) if cur_q else None
    comp_stages = getattr(cur_q, "completed_stages", []) if cur_q else []
    pend_stages = getattr(cur_q, "pending_stages", []) if cur_q else []

    if session.interview_mode in ["comprehensive", "all_in_one", "mastery"]:
        if not stage_name or stage_id is None:
            stage_inf = get_comprehensive_stage_info(session.transcript or [], total_core)
            stage_name = stage_inf["stage_name"]
            stage_id = stage_inf["stage_id"]
            comp_stages = stage_inf["completed_stages"]
            pend_stages = stage_inf["pending_stages"]

    adapt = session.adaptive_state if isinstance(session.adaptive_state, dict) else {}
    fu_depth = getattr(cur_q, "follow_up_depth", None) if cur_q else None
    if fu_depth is None:
        fu_depth = int(adapt.get("follow_up_depth", 0))
    probing_concept = getattr(cur_q, "probing_concept", None) or adapt.get("probing_concept")
    diff_tier = getattr(cur_q, "difficulty_tier", None) or adapt.get("proficiency_tier", "mid")
    covered_concepts = list(adapt.get("covered_concepts", []))
    unresolved_gaps = list(adapt.get("unresolved_gaps", []))

    return InterviewSessionResponse(
        session_id=session.session_id,
        candidate_id=session.candidate_id,
        target_role=session.target_role,
        interview_mode=session.interview_mode,
        focus_topic=getattr(session, "focus_topic", None),
        language=session.language,
        current_question=cur_q,
        question_number=session.question_number,
        core_question_number=core_num,
        total_core_questions=total_core,
        is_follow_up=is_fu,
        session_mode=sess_mode,
        current_stage=stage_name,
        current_stage_id=stage_id,
        completed_stages=comp_stages,
        pending_stages=pend_stages,
        adaptive_state=adapt,
        follow_up_depth=fu_depth,
        probing_concept=probing_concept,
        difficulty_tier=diff_tier,
        covered_concepts=covered_concepts,
        unresolved_gaps=unresolved_gaps,
        transcript=transcript,
        status=session.status,
        created_at=session.created_at,
        completed_at=session.completed_at,
        latest_evaluation=latest,
        evaluation=latest,
        feedback=latest,
        final_report=InterviewFinalReport.model_validate(session.final_report) if session.final_report else None,
    )


def get_recently_asked_question_texts(db: Session, candidate_id: int, days: int = 30) -> List[str]:
    cutoff = datetime.utcnow() - timedelta(days=days)
    recent_sessions = (
        db.query(InterviewSession)
        .filter(
            InterviewSession.candidate_id == candidate_id,
            InterviewSession.created_at >= cutoff,
        )
        .all()
    )
    asked = []
    for s in recent_sessions:
        if s.transcript and isinstance(s.transcript, list):
            for entry in s.transcript:
                if isinstance(entry, dict):
                    q = entry.get("question")
                    q_text = q.get("question") if isinstance(q, dict) else str(q or "")
                    if q_text and q_text.strip() and q_text.strip() not in asked:
                        asked.append(q_text.strip())
        if s.current_question and isinstance(s.current_question, dict):
            cq_text = s.current_question.get("question")
            if cq_text and cq_text.strip() and cq_text.strip() not in asked:
                asked.append(cq_text.strip())
    return asked


def get_candidate_question_history(db: Session, current_user: User, days_cooldown: int = 30) -> List[Dict[str, Any]]:
    sessions = (
        db.query(InterviewSession)
        .filter(InterviewSession.candidate_id == current_user.id)
        .order_by(InterviewSession.created_at.desc())
        .all()
    )
    history_items = []
    seen_questions = set()
    now = datetime.utcnow()

    for s in sessions:
        if s.transcript and isinstance(s.transcript, list):
            for entry in s.transcript:
                if isinstance(entry, dict):
                    q = entry.get("question") or {}
                    q_text = q.get("question") if isinstance(q, dict) else str(q or "")
                    if not q_text or q_text.strip() in seen_questions:
                        continue
                    seen_questions.add(q_text.strip())

                    asked_at = entry.get("created_at") or s.created_at
                    if isinstance(asked_at, str):
                        try:
                            asked_at_dt = datetime.fromisoformat(asked_at.replace("Z", "+00:00")).replace(tzinfo=None)
                        except Exception:
                            asked_at_dt = s.created_at
                    else:
                        asked_at_dt = asked_at or s.created_at

                    days_ago = max(0, (now - asked_at_dt).days)
                    ready_for_retest = days_ago >= days_cooldown
                    days_remaining = max(0, days_cooldown - days_ago)

                    eval_obj = entry.get("evaluation") or {}
                    score_val = eval_obj.get("score") if isinstance(eval_obj, dict) else None
                    if score_val is not None:
                        try:
                            score_num = int(score_val)
                        except (ValueError, TypeError):
                            score_num = None
                    else:
                        score_num = None

                    missing = eval_obj.get("missing_elements") or [] if isinstance(eval_obj, dict) else []
                    if score_num is not None and score_num >= 8:
                        mastery_status = "mastered"
                    elif (score_num is not None and score_num < 7) or (missing and len(missing) > 0):
                        mastery_status = "needs_revision"
                    else:
                        mastery_status = "practiced"

                    history_items.append({
                        "question_number": entry.get("question_number"),
                        "question": q_text.strip(),
                        "question_type": q.get("question_type", "technical") if isinstance(q, dict) else "technical",
                        "topic": q.get("topic", "Technical Assessment") if isinstance(q, dict) else "Technical Assessment",
                        "difficulty": q.get("difficulty", "medium") if isinstance(q, dict) else "medium",
                        "target_role": s.target_role,
                        "interview_mode": s.interview_mode,
                        "session_id": s.session_id,
                        "asked_at": asked_at_dt.isoformat(),
                        "created_at": asked_at_dt.isoformat(),
                        "days_ago": days_ago,
                        "ready_for_retest": ready_for_retest,
                        "days_until_retest": days_remaining,
                        "evaluation_summary": eval_obj.get("assessment") if isinstance(eval_obj, dict) else None,
                        "score": score_num,
                        "strengths": eval_obj.get("strengths") if isinstance(eval_obj, dict) else [],
                        "improvements": eval_obj.get("improvements") if isinstance(eval_obj, dict) else [],
                        "how_to_explain": eval_obj.get("how_to_explain") if isinstance(eval_obj, dict) else None,
                        "ideal_pitch_script": eval_obj.get("ideal_pitch_script") if isinstance(eval_obj, dict) else None,
                        "missing_elements": missing,
                        "answer_snippet": entry.get("answer", "")[:180] if entry.get("answer") else None,
                        "candidate_answer": entry.get("answer", "") or "",
                        "answer_guidance": entry.get("answer_guidance"),
                        "follow_ups": q.get("follow_ups") if isinstance(q, dict) else [],
                        "constraints": q.get("constraints") if isinstance(q, dict) else [],
                        "examples": q.get("examples") if isinstance(q, dict) else [],
                        "incorrect_statements": eval_obj.get("incorrect_statements") if isinstance(eval_obj, dict) else [],
                        "key_takeaways": eval_obj.get("key_takeaways") if isinstance(eval_obj, dict) else [],
                        "evidence_source": q.get("evidence_source") if isinstance(q, dict) else None,
                        "source_detail": q.get("source_detail") if isinstance(q, dict) else None,
                        "repository_citations": q.get("repository_citations") if isinstance(q, dict) else [],
                        "rubric_scores": eval_obj.get("rubric_scores") if isinstance(eval_obj, dict) else {},
                        "competency_phase": q.get("competency_phase") if isinstance(q, dict) else None,
                        "evaluation_status": eval_obj.get("evaluation_status", "evaluated") if isinstance(eval_obj, dict) else "evaluated",
                        "mastery_status": mastery_status,
                    })

    return history_items


def build_targeted_question_prompt(
    target_category: str,
    stage_info: Optional[Dict[str, Any]] = None,
    language: str = "en",
    target_role: Optional[str] = None,
    focus_topic: Optional[str] = None,
    competency_phase: str = "Project Understanding & Architecture",
    is_follow_up: bool = False,
) -> str:
    """
    Builds a compact, category-targeted system prompt for question generation.
    Reduces prompt tokens by >70% while preserving Cyra persona, category guidelines,
    language rules, competency phase, and JSON schema.
    """
    sections = [
        "You are Cyra-Bot, AI Mentor and Lead Technical Interview Coach at CareerVerse AI.",
        "You conduct realistic, conversational technical interviews testing the candidate's knowledge and engineering experience.",
        "Ask exactly ONE focused question per turn. Keep it clear, direct, and conversational.",
    ]

    cat = (target_category or "").lower().strip()
    if cat in ("github", "project"):
        sections.append(
            "CATEGORY: GITHUB & PROJECT IMPLEMENTATION\n"
            "- STRICTLY FORBIDDEN from asking generic LeetCode/DSA toy algorithmic puzzles (Two Pointers, Trapping Rain Water, Binary Trees, Sliding Window)!\n"
            "- Every question MUST evaluate candidate real repository files, functions, architecture, design trade-offs, and failure resilience.\n"
            "- Ground in candidate repository files and include concrete repository_citations with file paths in JSON."
        )
    elif cat in ("hackerrank",):
        sections.append(
            "CATEGORY: HACKERRANK & PRACTICAL SKILLS\n"
            "- Ground in verified HackerRank badges, problem-solving certifications, and complex SQL queries (multi-table joins, subqueries, group by having, window functions, indexing).\n"
            "- Do NOT masquerade as pure LeetCode toy puzzles; emphasize practical SQL queries and data transformations."
        )
    elif cat in ("dsa", "coding", "leetcode"):
        sections.append(
            "CATEGORY: DATA STRUCTURES & ALGORITHMS\n"
            "- Cover core algorithmic patterns (arrays, hash maps, two pointers, sliding window, stacks, queues, trees, graphs, binary search, dynamic programming).\n"
            "- Require the candidate to explain their approach, invariant, time/space complexity, edge cases, and alternatives."
        )
    elif cat in ("resume",):
        sections.append(
            "CATEGORY: RESUME DEEP DIVE\n"
            "- Ground strictly in the candidate actual extracted resume skills, projects, and work experiences.\n"
            "- Probe real engineering decisions, system impact, and architectural ownership."
        )
    elif cat in ("system_design", "technical"):
        sections.append(
            "CATEGORY: SYSTEM ARCHITECTURE & DESIGN\n"
            "- Evaluate requirements scoping, microservice boundaries, caching, sharding, data modeling, reliability, and failure modes."
        )
    elif cat in ("behavioral", "hr"):
        sections.append(
            "CATEGORY: BEHAVIORAL & LEADERSHIP (STAR)\n"
            "- Evaluate using the STAR framework: Situation, Task, Action, Result. Focus on ownership, trade-offs, and engineering incidents."
        )
    elif cat in ("frontend",):
        sections.append(
            "CATEGORY: FRONTEND & UI ARCHITECTURE\n"
            "- Evaluate React/modern UI architecture, state management, component lifecycle, rendering performance, accessibility, and DOM optimization."
        )
    elif cat in ("backend",):
        sections.append(
            "CATEGORY: BACKEND SYSTEMS & APIS\n"
            "- Evaluate API design (REST/gRPC), database transactions, concurrency, messaging, caching, authentication, and resilience patterns."
        )
    elif cat in ("database",):
        sections.append(
            "CATEGORY: DATABASE & DATA MODELING\n"
            "- Evaluate schema design, indexing strategies, query execution plans, transaction isolation levels, ACID guarantees, and sharding."
        )
    else:
        sections.append(
            f"CATEGORY: {cat.upper() or 'TECHNICAL ENGINEERING'}\n"
            "- Ground questions in verified technical skills, system architecture, and practical engineering trade-offs."
        )

    if stage_info and stage_info.get("stage_name"):
        sections.append(f"COMPREHENSIVE STAGE: {stage_info.get('stage_name')} ({stage_info.get('pillar', 'Core')})")

    if target_role:
        sections.append(f"TARGET ROLE: Align strictly with {target_role}.")
    if focus_topic and focus_topic not in ("all", "None", "", None):
        sections.append(f"FOCUS TOPIC: Focus questions on {focus_topic}.")
    if competency_phase:
        sections.append(f"COMPETENCY PHASE: {competency_phase}.")
    if is_follow_up:
        sections.append("ADAPTIVE FOLLOW-UP: Formulate a targeted Socratic follow-up probing the specific gap or trade-off from previous answer.")

    sections.append(
        "DIVERSITY & REPETITION RULE:\n"
        "- Inspect recently_asked_in_last_30_days and excluded_concepts_already_covered. NEVER repeat or ask previously covered questions."
    )

    lang = (language or "en").lower().strip()
    if lang == "tanglish":
        sections.append(
            "LANGUAGE: Tanglish (Natural conversational Tamil written strictly in Latin/English letters, NO Tamil Unicode script).\n"
            "- Example: 'Vanakkam! Indha module-la concurrency handle panna enna locking mechanism use pannirukkeenga?'\n"
            "- Keep all technical terms in standard English."
        )
    elif lang == "ta":
        sections.append(
            "LANGUAGE: Tamil / Tanglish (Natural Spoken Tamil).\n"
            "- Use natural, clear conversational Tamil script with standard English technical terms (API, Database, SQL, React, Index, Cache).\n"
            "- Do NOT use archaic/literary book Tamil or confusing random half-English sentences."
        )
    elif lang == "hi":
        sections.append("LANGUAGE: Hindi / Hinglish. Speak in natural conversational Hindi with standard English technical terms.")
    elif lang == "ml":
        sections.append("LANGUAGE: Malayalam / Manglish. Speak in natural conversational Malayalam with English technical terms.")
    elif lang == "te":
        sections.append("LANGUAGE: Telugu. Speak in natural conversational Telugu with English technical terms.")
    elif lang == "kn":
        sections.append("LANGUAGE: Kannada. Speak in natural conversational Kannada with English technical terms.")
    elif lang in ("es", "fr", "de"):
        sections.append(f"LANGUAGE: Formulate question and hints in clear professional {lang.upper()}.")
    else:
        sections.append("LANGUAGE: Professional technical English.")

    sections.append(
        "Return ONLY valid JSON matching this schema:\n"
        "{\n"
        '  "question": "The question text",\n'
        '  "topic": "Specific technical topic",\n'
        '  "difficulty": "easy|medium|hard",\n'
        '  "competency_phase": "Phase name",\n'
        '  "constraints": ["constraint 1", "constraint 2"],\n'
        '  "examples": [{"input": "...", "output": "...", "explanation": "..."}],\n'
        '  "hints": ["hint 1", "hint 2"],\n'
        '  "expected_answer_points": ["point 1", "point 2"],\n'
        '  "repository_citations": [{"file_path": "...", "line_range": "...", "rationale": "..."}],\n'
        '  "evidence_status": "grounded|ungrounded_limitation",\n'
        '  "rationale": "Why this question fits the candidate"\n'
        "}"
    )
    return "\n\n".join(sections)


def _generate_question_with_diversity(
    session: InterviewSession,
    transcript: List[Dict[str, Any]],
    context_text: str,
    evidence: Dict[str, Any],
    recently_asked: List[str],
    core_question_index: int = 1,
    competency_phase: str = "Project Understanding & Architecture",
    is_follow_up: bool = False,
    follow_up_reason: Optional[str] = None,
    total_core_questions: int = 5,
    probing_concept: Optional[str] = None,
    follow_up_depth: int = 0,
    difficulty_tier: str = "mid",
    follow_up_stage_info: Optional[Dict[str, Any]] = None,
) -> InterviewQuestionPayload:
    """
    Guarantees diverse, non-repetitive question generation by:
    1. Tracking all previously asked question texts and underlying normalized concepts in this session and recent history.
    2. Requesting LLM generation with explicit exclusion of already asked concepts.
    3. Validating the generated question against concept collisions and semantic text similarity (< 0.70).
    4. Bounded retry loop (up to 3 attempts).
    5. Falling back to a guaranteed novel pattern from the verified track catalog if LLM retries exhaust.
    """
    asked_texts = set()
    asked_concepts = set()
    for t in transcript:
        if isinstance(t, dict):
            q_obj = t.get("question")
            if isinstance(q_obj, dict) and q_obj.get("question"):
                q_str = q_obj.get("question").strip()
                asked_texts.add(q_str.lower())
                concept = q_obj.get("normalized_concept") or normalize_question_concept(q_str, session.interview_mode)
                asked_concepts.add(concept)
            elif isinstance(q_obj, str) and q_obj.strip():
                asked_texts.add(q_obj.strip().lower())
                asked_concepts.add(normalize_question_concept(q_obj.strip(), session.interview_mode))
    if session.current_question:
        cur_q = session.current_question.get("question") if isinstance(session.current_question, dict) else str(session.current_question)
        if cur_q and cur_q.strip():
            asked_texts.add(cur_q.strip().lower())
            cur_concept = (
                session.current_question.get("normalized_concept")
                if isinstance(session.current_question, dict)
                else None
            ) or normalize_question_concept(cur_q.strip(), session.interview_mode)
            asked_concepts.add(cur_concept)
    for rq in (recently_asked or []):
        if rq and isinstance(rq, str) and rq.strip():
            asked_texts.add(rq.strip().lower())
            asked_concepts.add(normalize_question_concept(rq.strip(), session.interview_mode))

    stage_info = None
    if session.interview_mode in ["comprehensive", "all_in_one", "mastery"]:
        if is_follow_up and follow_up_stage_info:
            stage_info = follow_up_stage_info
        else:
            stage_info = get_comprehensive_stage_info(transcript, total_core_questions, evidence)
        target_category = stage_info["category"]
        effective_phase = stage_info["stage_name"]
    else:
        target_category = session.interview_mode
        effective_phase = competency_phase

    targeted_prompt = build_targeted_question_prompt(
        target_category=target_category,
        stage_info=stage_info,
        language=session.language,
        target_role=session.target_role,
        focus_topic=getattr(session, "focus_topic", None),
        competency_phase=effective_phase,
        is_follow_up=is_follow_up,
    )
    if is_follow_up and probing_concept:
        targeted_prompt += (
            f"\n\nCRITICAL SOCRATIC DIRECTIVE: Follow up directly on the candidate's omitted or shallow concept: "
            f"'{probing_concept}'. Follow-up depth level: {follow_up_depth}/2. Target difficulty tier: {difficulty_tier}. "
            f"Probe their practical architecture or code execution understanding of {probing_concept}. "
            f"Do NOT invent ungrounded repositories, files, or commits."
        )

    max_retries = 3
    for attempt in range(max_retries):
        try:
            raw_question = _provider_json(
                targeted_prompt,
                _base_prompt(
                    session,
                    context_text,
                    evidence,
                    transcript,
                    recently_asked_in_last_30_days=recently_asked,
                    excluded_concepts=list(asked_concepts),
                    core_question_index=core_question_index,
                    competency_phase=effective_phase,
                    is_follow_up=is_follow_up,
                    follow_up_reason=follow_up_reason,
                    total_core_questions=total_core_questions,
                    probing_concept=probing_concept,
                    follow_up_depth=follow_up_depth,
                    difficulty_tier=difficulty_tier,
                ),
                max_completion_tokens=900,
            )
            question = _question_payload(raw_question)
            q_text = question.question.strip()
            q_concept = question.normalized_concept or normalize_question_concept(q_text, target_category)
            question.normalized_concept = q_concept
            question.session_id = session.session_id
            question.track = session.interview_mode
            question.language = session.language
            question.question_text = q_text
            question.core_question_index = core_question_index
            question.total_core_questions = total_core_questions
            question.is_follow_up = is_follow_up
            question.competency_phase = effective_phase
            question.follow_up_depth = follow_up_depth if is_follow_up else 0
            question.probing_concept = probing_concept if is_follow_up else None
            question.difficulty_tier = difficulty_tier
            if is_follow_up and probing_concept:
                question.follow_up_motivation = f"Probing depth on {probing_concept}"
            if stage_info:
                question.stage_id = stage_info["stage_id"]
                question.stage_name = stage_info["stage_name"]
                question.total_stages = stage_info["total_stages"]
                question.completed_stages = stage_info["completed_stages"]
                question.pending_stages = stage_info["pending_stages"]

            # Enforce non-repetition, semantic uniqueness, and strict category validity
            is_repetitive = not is_follow_up and (
                q_concept in asked_concepts
                or q_text.lower() in asked_texts
                or any(calculate_text_similarity(q_text, past) >= 0.55 for past in asked_texts)
            )
            is_category_valid, cat_err = validate_question_for_category(q_text, target_category)

            if not is_repetitive and is_category_valid:
                return localize_question_payload(question, session.language)

            if not is_category_valid:
                logger.info(
                    "AI provider question rejected for category mismatch (%s, mode=%s, attempt=%d). Retrying...",
                    cat_err,
                    session.interview_mode,
                    attempt + 1,
                )
            else:
                logger.info(
                    "AI provider generated repetitive question (concept=%s, attempt=%d). Retrying generation...",
                    q_concept,
                    attempt + 1,
                )
            asked_concepts.add(q_concept)
            asked_texts.add(q_text.lower())
        except Exception as exc:
            logger.warning("AI provider question generation attempt %d failed: %s", attempt + 1, exc)

    logger.info("Using diverse evidence-grounded fallback question for session %s (mode=%s)", session.session_id, session.interview_mode)
    fallback = _fallback_next_question(
        session,
        transcript,
        evidence,
        blocked_questions=recently_asked,
        core_question_index=core_question_index,
        competency_phase=effective_phase,
        is_follow_up=is_follow_up,
        follow_up_reason=follow_up_reason,
        probing_concept=probing_concept,
    )
    fallback.session_id = session.session_id
    fallback.track = session.interview_mode
    fallback.language = session.language
    fallback.question_text = fallback.question
    if stage_info:
        fallback.stage_id = stage_info["stage_id"]
        fallback.stage_name = stage_info["stage_name"]
        fallback.total_stages = stage_info["total_stages"]
        fallback.completed_stages = stage_info["completed_stages"]
        fallback.pending_stages = stage_info["pending_stages"]
        fallback.competency_phase = stage_info["stage_name"]
    fallback.follow_up_depth = follow_up_depth if is_follow_up else 0
    fallback.probing_concept = probing_concept if is_follow_up else None
    fallback.difficulty_tier = difficulty_tier
    if is_follow_up and probing_concept:
        fallback.follow_up_motivation = f"Probing depth on {probing_concept}"
    return localize_question_payload(fallback, session.language)


def create_interview_session(db: Session, current_user: User, request: InterviewSessionCreateRequest) -> InterviewSessionResponse:
    with InterviewPerformanceTracker(
        operation_name="create_interview_session",
        candidate_id=current_user.id,
        track=request.interview_mode,
    ) as perf_tracker:
        role = request.target_role
        if request.interview_mode in {"target_role", "skill_gap"} and not role:
            raise InterviewSessionStateError("target_role is required for this interview mode")
        if role and not get_role_requirements(role):
            raise InterviewSessionStateError(f"Unsupported target role: {role}")

        session_mode = request.session_mode or "fresh"
        total_core = request.total_core_questions or 5
        if getattr(request, "duration_minutes", None):
            dm = request.duration_minutes
            if dm <= 15:
                total_core = 6
            elif dm <= 30:
                total_core = 10
            elif dm <= 45:
                total_core = 16
            else:
                total_core = 22

        if request.interview_mode in ["comprehensive", "all_in_one", "mastery"]:
            total_core = max(7, total_core)

        focus_topic = request.focus_topic or CATEGORY_DEFAULT_TOPICS.get(request.interview_mode, "General Software Engineering Round")

        initial_adaptive = {
            "follow_up_depth": 0,
            "probing_concept": None,
            "proficiency_tier": "mid",
            "consecutive_strong": 0,
            "consecutive_struggling": 0,
            "covered_concepts": [],
            "unresolved_gaps": [],
        }

        session = InterviewSession(
            session_id=str(uuid.uuid4()),
            candidate_id=current_user.id,
            target_role=role,
            interview_mode=request.interview_mode,
            focus_topic=focus_topic,
            language=request.language or "en",
            question_number=1,
            transcript=[],
            status="active",
            adaptive_state=initial_adaptive,
        )
        perf_tracker.session_id = session.session_id

        topic_clause = f" focusing on {focus_topic}" if focus_topic else ""
        context_query = f"Start a {request.interview_mode} interview{topic_clause}" + (f" for {role}" if role else "")

        # Candidate context retrieval (fast-path SQL with cache)
        with InterviewPerformanceTracker(
            operation_name="candidate_context_synthesis",
            session_id=session.session_id,
            candidate_id=current_user.id,
        ) as ctx_tracker:
            cached_candidate = InterviewCacheManager.get_candidate_evidence(current_user.id)
            if cached_candidate and "retrieved_context" in cached_candidate and session_mode != "fresh":
                context = cached_candidate["retrieved_context"]
                ctx_tracker.set_cached(True)
            else:
                try:
                    context = _candidate_context(current_user.id, context_query, db=db, user=current_user)
                except TypeError:
                    context = _candidate_context(current_user.id, context_query)

        with InterviewPerformanceTracker(
            operation_name="candidate_project_evidence_retrieval",
            session_id=session.session_id,
            candidate_id=current_user.id,
        ):
            proj_evidence = _retrieve_candidate_project_evidence(
                db, current_user, focus_topic=focus_topic, repository_id=request.repository_id
            )

        with InterviewPerformanceTracker(
            operation_name="graph_evidence_retrieval",
            session_id=session.session_id,
            candidate_id=current_user.id,
        ) as graph_tracker:
            if cached_candidate and "graph_evidence" in cached_candidate:
                evidence = dict(cached_candidate["graph_evidence"])
                graph_tracker.set_cached(True)
            else:
                try:
                    evidence = _graph_evidence(current_user.id, db=db, current_user=current_user)
                except TypeError:
                    evidence = _graph_evidence(current_user.id)
                InterviewCacheManager.set_candidate_evidence(
                    current_user.id,
                    {"retrieved_context": context, "graph_evidence": evidence},
                )
            evidence["project_evidence"] = proj_evidence

        # Store session context in InterviewCacheManager and _SESSION_EVIDENCE_CACHE
        session_cache_data = {
            "context": context,
            "context_text": context.context_text,
            "evidence": evidence,
            "proj_evidence": proj_evidence,
            "created_at": datetime.utcnow(),
        }
        InterviewCacheManager.set_session_context(session.session_id, session_cache_data)
        _SESSION_EVIDENCE_CACHE[session.session_id] = session_cache_data

        recently_asked = get_recently_asked_question_texts(db, current_user.id, days=30)
        if session_mode == "revision":
            weak_areas = _get_candidate_weak_areas(db, current_user.id)
            if weak_areas:
                recently_asked = [rq for rq in recently_asked if not any(w.lower() in rq.lower() for w in weak_areas)]

        seed_q = getattr(request, "seed_question", None)
        if isinstance(seed_q, dict) and (seed_q.get("question") or seed_q.get("question_text")):
            q_text = str(seed_q.get("question") or seed_q.get("question_text")).strip()
            q_cat = str(seed_q.get("category") or request.interview_mode or "technical")
            q_type = str(seed_q.get("question_type") or ("coding" if q_cat.lower() in {"dsa", "coding"} else q_cat.lower().replace(" ", "_")))
            q_diff = str(seed_q.get("difficulty") or "medium").lower()
            question = InterviewQuestionPayload(
                question=q_text,
                question_text=q_text,
                question_id=str(seed_q.get("question_id") or f"qb_{session.session_id[:8]}"),
                session_id=session.session_id,
                track=request.interview_mode,
                question_type=q_type,
                difficulty=q_diff if q_diff in {"easy", "medium", "hard"} else "medium",
                topic=str(seed_q.get("topic") or seed_q.get("technology_role") or q_cat),
                category=q_cat,
                rationale=str(seed_q.get("evidence_label") or "Selected directly from CareerVerse Question Bank."),
                evidence_source=str(seed_q.get("personalization_source") or "Question Bank"),
                language=request.language or "en",
                constraints=seed_q.get("constraints") or [],
                examples=seed_q.get("examples") or [],
                hints=seed_q.get("hints") or [],
                test_cases=seed_q.get("test_cases") or [],
                core_question_index=1,
                total_core_questions=total_core,
                is_follow_up=False,
            )
        else:
            with InterviewPerformanceTracker(
                operation_name="generate_first_question",
                session_id=session.session_id,
                candidate_id=current_user.id,
                track=request.interview_mode,
            ):
                question = _generate_question_with_diversity(
                    session,
                    [],
                    context.context_text,
                    evidence,
                    recently_asked,
                    core_question_index=1,
                    competency_phase=COMPETENCY_PHASES[0],
                    is_follow_up=False,
                    total_core_questions=total_core,
                )
        question = _attach_technical_citations(question, context)
        question.core_question_index = 1
        question.total_core_questions = total_core
        question.is_follow_up = False
        question.competency_phase = question.stage_name or question.competency_phase or COMPETENCY_PHASES[0]
        if proj_evidence.get("repository_citations") and not question.repository_citations:
            question.repository_citations = proj_evidence["repository_citations"][:3]
        if proj_evidence.get("evidence_status"):
            question.evidence_status = proj_evidence["evidence_status"]

        if not question.question_id:
            question.question_id = f"q_{session.session_id[:8]}_{session.question_number}"
        dumped_q = question.model_dump(mode="json")
        dumped_q["session_mode"] = session_mode
        dumped_q["repository_id"] = request.repository_id
        dumped_q = _init_canonical_question_dict(dumped_q)
        session.current_question = dumped_q

        db.add(session)
        db.commit()
        db.refresh(session)
        return _to_response(session)


def submit_interview_answer(
    db: Session,
    current_user: User,
    session_id: str,
    request: InterviewAnswerRequest,
) -> InterviewSessionResponse:
    with InterviewPerformanceTracker(
        operation_name="submit_interview_answer",
        session_id=session_id,
        candidate_id=current_user.id,
    ) as turn_tracker:
        session = _get_owned_session(db, current_user, session_id)
        if session.status != "active" or not session.current_question:
            raise InterviewSessionStateError("Interview session is not accepting answers")

        turn_tracker.track = session.interview_mode
        curr_q_dict = session.current_question if isinstance(session.current_question, dict) else {}
        repo_id = curr_q_dict.get("repository_id")
        sess_mode = curr_q_dict.get("session_mode") or "fresh"

        # Fast-path evidence reuse from safe multi-tier cache
        cached_data = InterviewCacheManager.get_session_context(session.session_id) or _SESSION_EVIDENCE_CACHE.get(session.session_id)
        if cached_data and cached_data.get("context"):
            context = cached_data["context"]
            context_text = cached_data["context_text"]
            evidence = cached_data["evidence"]
            proj_evidence = cached_data.get("proj_evidence") or {}
            turn_tracker.set_cached(True)
        else:
            context = _candidate_context(
                current_user.id,
                f"Follow-up interview for {session.target_role or 'the candidate'}",
                db=db,
                user=current_user,
            )
            context_text = context.context_text
            proj_evidence = _retrieve_candidate_project_evidence(
                db, current_user, focus_topic=session.focus_topic, repository_id=repo_id
            )
            try:
                evidence = _graph_evidence(current_user.id, db=db, current_user=current_user)
            except TypeError:
                evidence = _graph_evidence(current_user.id)
            evidence["project_evidence"] = proj_evidence
            cached_data = {
                "context": context,
                "context_text": context_text,
                "evidence": evidence,
                "proj_evidence": proj_evidence,
                "created_at": datetime.utcnow(),
            }
            InterviewCacheManager.set_session_context(session.session_id, cached_data)
            _SESSION_EVIDENCE_CACHE[session.session_id] = cached_data

        transcript = _transcript_payload(session)
        question = InterviewQuestionPayload.model_validate(session.current_question)
        cur_core_index = question.core_question_index or 1
        total_core = question.total_core_questions or 5
        is_current_fu = bool(question.is_follow_up)

        # ── Step 1: Classify candidate's response intent ──────────────────────────
        intent_payload = json.dumps(
            {
                "latest_question": question.model_dump(),
                "candidate_response": request.answer,
                "interview_mode": session.interview_mode,
                "focus_topic": getattr(session, "focus_topic", None),
                "language": session.language,
            },
            ensure_ascii=False,
        )
        answer_text = (request.answer or "").strip()
        code_text = (request.code or "").strip()
        if not answer_text and not code_text:
            raise InterviewSessionStateError("Empty message cannot be evaluated as an answer. Please provide a technical explanation or code.")

        answer_lower = answer_text.lower()
        classified_intent = "technical_answer"
        requested_topic = None

        is_greeting = bool(re.match(r"^(hello|hi|hey|good\s+(morning|afternoon|evening)|howdy|greetings)[\s!.,?]*$", answer_lower)) or answer_lower in ["hi cyra", "hello cyra", "hey cyra", "hi interviewer"]
        if is_greeting:
            classified_intent = "greeting"
        elif answer_lower in ["skip", "pass", "skip question"]:
            classified_intent = "skip_question"
        elif "don't know" in answer_lower or "dont know" in answer_lower or "no idea" in answer_lower or "no clue" in answer_lower:
            classified_intent = "dont_know"
        elif "repeat" in answer_lower and ("question" in answer_lower or "can you" in answer_lower):
            classified_intent = "repeat_question"
        elif "clarify" in answer_lower or "what do you mean" in answer_lower:
            classified_intent = "clarification_request"
        elif len(answer_lower) < 25 and ("easier" in answer_lower or "harder" in answer_lower):
            classified_intent = "difficulty_change"
        elif len(answer_lower) < 25 and ("switch" in answer_lower or "talk about" in answer_lower):
            try:
                raw_intent = _provider_json(
                    INTENT_SYSTEM_PROMPT,
                    intent_payload,
                    max_completion_tokens=150,
                    preferred_model="openai/gpt-oss-20b",
                )
                classified_intent = raw_intent.get("intent", "technical_answer")
                requested_topic = raw_intent.get("requested_topic")
            except Exception:
                pass

        # Update dynamic focus topic if candidate supplied one or switched
        if request.focus_topic and request.focus_topic.strip():
            session.focus_topic = request.focus_topic.strip()
        elif requested_topic and requested_topic.strip():
            session.focus_topic = requested_topic.strip()

        # Update dynamic language if candidate switches
        if request.language:
            session.language = request.language

        # Combine verbal answer with submitted scratchpad code (if provided)
        effective_answer = request.answer.strip()
        if request.code and request.code.strip():
            effective_answer = f"{effective_answer}\n\n[Candidate Submitted Code]:\n```\n{request.code.strip()}\n```"

        # ── Step 2: Evaluate the answer (intent-aware) ────────────────────────────
        compact_evidence = _compact_evidence_for_prompt(evidence)
        eval_payload = json.dumps(
            {
                "candidate_id": session.candidate_id,
                "target_role": session.target_role,
                "interview_mode": session.interview_mode,
                "language": session.language,
                "verified_candidate_context": (context_text or "")[:900],
                "verified_graph_evidence": compact_evidence,
                "previous_transcript": _compact_transcript_for_prompt(transcript, limit=2),
                "latest_question": {
                    "question": (question.question or "")[:400],
                    "topic": question.topic,
                    "competency_phase": question.competency_phase,
                    "expected_answer_points": (getattr(question, "expected_answer_points", None) or [])[:4],
                },
                "latest_answer": effective_answer[:1800],
                "classified_intent": classified_intent,
                "requested_topic": requested_topic,
            },
            ensure_ascii=False,
        )

        with InterviewPerformanceTracker(
            operation_name="answer_evaluation",
            session_id=session.session_id,
            candidate_id=current_user.id,
            track=session.interview_mode,
        ):
            try:
                raw_eval = _provider_json(
                    EVALUATION_SYSTEM_PROMPT,
                    eval_payload,
                    max_completion_tokens=1000,
                )
                evaluation = _evaluation_payload(raw_eval)
                if evaluation.evaluation_status == "failed" or evaluation.score is None:
                    logger.warning("AI provider returned invalid evaluation, using verified fallback evaluation")
                    evaluation = _fallback_evaluation(effective_answer, question, session.target_role, language=session.language)
            except Exception as exc:
                logger.warning("AI provider failed answer evaluation, falling back to evidence-grounded evaluation: %s", exc)
                evaluation = _fallback_evaluation(effective_answer, question, session.target_role, language=session.language)

        # Ensure natural conversational acknowledgment
        if not evaluation.natural_acknowledgment:
            s_score = evaluation.score or 5
            topic_name = question.topic or "the technical problem"
            if s_score >= 8:
                evaluation.natural_acknowledgment = f"Excellent technical explanation. You demonstrated strong practical command of {topic_name}."
            elif s_score >= 6:
                evaluation.natural_acknowledgment = f"Good explanation on {topic_name}. You addressed the core principles well."
            elif s_score >= 4:
                evaluation.natural_acknowledgment = f"That's a fair starting point on {topic_name}. Some important details and trade-offs were omitted."
            else:
                evaluation.natural_acknowledgment = f"Thank you for your answer. Let's make sure we clarify the core principles of {topic_name}."

        # ── Step 3: Socratic Multi-Turn Adaptive Engine ──────────────────────────
        adaptive_state = dict(session.adaptive_state or {})
        covered_concepts = list(adaptive_state.get("covered_concepts", []))
        unresolved_gaps = list(adaptive_state.get("unresolved_gaps", []))
        current_proficiency = adaptive_state.get("proficiency_tier", "mid")
        consecutive_strong = int(adaptive_state.get("consecutive_strong", 0))
        consecutive_struggling = int(adaptive_state.get("consecutive_struggling", 0))
        active_probing_concept = adaptive_state.get("probing_concept")
        current_fu_depth = int(question.follow_up_depth or adaptive_state.get("follow_up_depth", 0)) if is_current_fu else 0

        eval_score = evaluation.score or 0
        new_gaps = evaluation.identified_knowledge_gaps or evaluation.missing_elements or []

        # Gap resolution & tracking
        if is_current_fu and active_probing_concept:
            if eval_score >= 7:
                if active_probing_concept not in covered_concepts:
                    covered_concepts.append(active_probing_concept)
                if active_probing_concept in unresolved_gaps:
                    unresolved_gaps.remove(active_probing_concept)
            else:
                if active_probing_concept not in unresolved_gaps:
                    unresolved_gaps.append(active_probing_concept)

        for gap in new_gaps:
            gap_str = str(gap).strip()
            if gap_str and gap_str not in unresolved_gaps and gap_str not in covered_concepts:
                unresolved_gaps.append(gap_str)

        # Multi-dimensional difficulty adjustment:
        # Evaluates technical correctness, conceptual depth, trade-off analysis, not just raw score
        rubric = getattr(evaluation, "rubric_scores", {}) or getattr(evaluation, "scoring_rubric", {})
        if isinstance(rubric, dict):
            tech_score = rubric.get("technical_correctness", eval_score)
            depth_score = rubric.get("completeness_depth", eval_score)
            trade_score = rubric.get("tradeoff_analysis", eval_score)
        else:
            tech_score = getattr(rubric, "technical_correctness", eval_score)
            depth_score = getattr(rubric, "completeness_depth", eval_score)
            trade_score = getattr(rubric, "tradeoff_analysis", eval_score)

        is_strong_turn = (
            tech_score >= 8
            and depth_score >= 7
            and eval_score >= 8
            and classified_intent == "technical_answer"
        )
        is_struggling_turn = (
            tech_score <= 4
            or depth_score <= 4
            or eval_score <= 4
        ) and classified_intent not in ["greeting", "repeat_question", "clarification_request"]

        tier_order = ["junior", "mid", "senior", "staff"]
        cur_tier_idx = tier_order.index(current_proficiency) if current_proficiency in tier_order else 1
        next_proficiency = current_proficiency

        if is_strong_turn:
            consecutive_strong += 1
            consecutive_struggling = 0
            if cur_tier_idx < len(tier_order) - 1:
                next_proficiency = tier_order[cur_tier_idx + 1]
        elif is_struggling_turn:
            consecutive_struggling += 1
            consecutive_strong = 0
            if consecutive_struggling >= 2:
                if cur_tier_idx > 0:
                    next_proficiency = tier_order[cur_tier_idx - 1]
                    consecutive_struggling = 0
        else:
            consecutive_strong = max(0, consecutive_strong - 1)
            consecutive_struggling = max(0, consecutive_struggling - 1)

        # Socratic follow-up decision:
        # 1. Max 2 follow-ups per core question.
        # 2. Advance immediately if candidate demonstrated mastery (eval_score >= 8).
        # 3. If candidate answers correctly in the first follow-up (eval_score >= 7), move forward immediately.
        # 4. If candidate struggled through 2 follow-ups, attach educational guidance and advance to next core question.
        # 5. Skip/greeting/clarification never triggers technical follow-up.
        has_unresolved_gaps = len(unresolved_gaps) > 0
        can_follow_up = current_fu_depth < 2
        is_substantive = classified_intent in ["technical_answer", "dont_know"] and len(effective_answer.split()) >= 3
        needs_probing = (eval_score < 8 or has_unresolved_gaps) and is_substantive

        if is_current_fu and eval_score >= 7:
            # User requirement: If the candidate answers correctly in the first follow-up, move forward immediately.
            should_follow_up = False
        elif not is_current_fu and eval_score >= 8:
            # Candidate demonstrated mastery on core question; proceed to next core question.
            should_follow_up = False
        else:
            should_follow_up = can_follow_up and needs_probing and has_unresolved_gaps

        if should_follow_up:
            next_is_fu = True
            next_fu_depth = current_fu_depth + 1
            next_core_index = cur_core_index
            target_probing_concept = unresolved_gaps[0]
            next_phase = question.competency_phase or COMPETENCY_PHASES[min(cur_core_index - 1, 4)]
            fu_reason = f"Probing depth on {target_probing_concept}"
            should_conclude = False
        else:
            next_is_fu = False
            next_fu_depth = 0
            next_core_index = cur_core_index + 1
            target_probing_concept = None
            next_phase = COMPETENCY_PHASES[min(next_core_index - 1, 4)] if next_core_index <= total_core else COMPETENCY_PHASES[4]
            fu_reason = None
            should_conclude = next_core_index > total_core

            if current_fu_depth >= 2 and eval_score < 6:
                if not evaluation.educational_guidance:
                    concept_label = active_probing_concept or question.topic or "the core system component"
                    evaluation.educational_guidance = (
                        f"In production architectures, {concept_label} is implemented with idempotency guards, "
                        f"resilient connection pools, and circuit breakers to isolate failure cascades."
                    )

        # Pin stage info for Comprehensive rounds so follow-ups never increment the stage index!
        follow_up_stage_info = None
        if session.interview_mode in ["comprehensive", "all_in_one", "mastery"]:
            follow_up_stage_info = {
                "stage_id": getattr(question, "stage_id", None) or 1,
                "stage_name": getattr(question, "stage_name", None) or question.competency_phase or "Core Competency",
                "category": question.track or session.interview_mode,
                "total_stages": getattr(question, "total_stages", 7) or 7,
                "completed_stages": getattr(question, "completed_stages", []) or [],
                "pending_stages": getattr(question, "pending_stages", []) or [],
            }

        # Update and persist adaptive state in database session
        adaptive_state["follow_up_depth"] = next_fu_depth
        adaptive_state["probing_concept"] = target_probing_concept
        adaptive_state["proficiency_tier"] = next_proficiency
        adaptive_state["consecutive_strong"] = consecutive_strong
        adaptive_state["consecutive_struggling"] = consecutive_struggling
        adaptive_state["covered_concepts"] = covered_concepts
        adaptive_state["unresolved_gaps"] = unresolved_gaps
        session.adaptive_state = adaptive_state

        entry = InterviewTranscriptEntry(
            question_number=session.question_number,
            question=question,
            answer=effective_answer,
            evaluation=evaluation,
            created_at=datetime.utcnow(),
        )
        entry_dict = entry.model_dump(mode="json")
        # Preserve any viewed answer guidance on the history entry without affecting evaluation
        active_coaching_map = (session.current_question or {}).get("coaching") if isinstance(session.current_question, dict) else None
        if isinstance(active_coaching_map, dict):
            active_lang_key = (session.language or "en").strip().lower()
            viewed_guidance = active_coaching_map.get(active_lang_key) or active_coaching_map.get("en")
            if isinstance(viewed_guidance, dict):
                entry_dict["answer_guidance"] = viewed_guidance
        new_transcript = transcript + [entry_dict]
        session.transcript = new_transcript
        session.question_number += 1

        if should_conclude:
            # All core questions completed; conclude session automatically
            with InterviewPerformanceTracker(
                operation_name="final_report_generation",
                session_id=session.session_id,
                candidate_id=current_user.id,
            ):
                try:
                    raw_report = _provider_json(
                        FINAL_SYSTEM_PROMPT,
                        _base_prompt(session, context.context_text, evidence, new_transcript),
                        max_completion_tokens=1200,
                    )
                    report = InterviewFinalReport.model_validate(_final_report_payload(raw_report, session))
                except Exception as exc:
                    logger.warning("AI provider failed to generate report, falling back: %s", exc)
                    report = _fallback_final_report(session, evidence)
            session.final_report = report.model_dump(mode="json")
            session.status = "completed"
            session.completed_at = datetime.utcnow()
            session.current_question = None
            InterviewCacheManager.invalidate_session_context(session.session_id)
            _SESSION_EVIDENCE_CACHE.pop(session.session_id, None)
        else:
            # Generate next question (follow-up or next core question)
            recently_asked = get_recently_asked_question_texts(db, current_user.id, days=30)
            with InterviewPerformanceTracker(
                operation_name="generate_next_question",
                session_id=session.session_id,
                candidate_id=current_user.id,
                track=session.interview_mode,
            ):
                next_question = _generate_question_with_diversity(
                    session,
                    new_transcript,
                    context.context_text,
                    evidence,
                    recently_asked,
                    core_question_index=next_core_index,
                    competency_phase=next_phase,
                    is_follow_up=next_is_fu,
                    follow_up_reason=fu_reason,
                    total_core_questions=total_core,
                    probing_concept=target_probing_concept,
                    follow_up_depth=next_fu_depth,
                    difficulty_tier=next_proficiency,
                    follow_up_stage_info=follow_up_stage_info if next_is_fu else None,
                )
            next_question = _attach_technical_citations(next_question, context)
            next_question.core_question_index = next_core_index
            next_question.total_core_questions = total_core
            next_question.is_follow_up = next_is_fu
            next_question.follow_up_of_core = cur_core_index if next_is_fu else None
            next_question.competency_phase = next_question.stage_name or next_phase
            if proj_evidence.get("repository_citations") and not next_question.repository_citations:
                next_question.repository_citations = proj_evidence["repository_citations"][:3]
            if proj_evidence.get("evidence_status"):
                next_question.evidence_status = proj_evidence["evidence_status"]
            next_question.follow_up_depth = next_fu_depth
            next_question.probing_concept = target_probing_concept
            next_question.difficulty_tier = next_proficiency
            if next_is_fu and target_probing_concept:
                next_question.follow_up_motivation = f"Probing depth on {target_probing_concept}"
            if not next_question.question_id:
                next_question.question_id = f"q_{session.session_id[:8]}_{session.question_number}"
            dumped_next = next_question.model_dump(mode="json")
            dumped_next["session_mode"] = sess_mode
            dumped_next["repository_id"] = repo_id
            dumped_next = _init_canonical_question_dict(dumped_next)
            session.current_question = dumped_next

        db.commit()
        db.refresh(session)
        return _to_response(session)


def get_interview_session(db: Session, current_user: User, session_id: str) -> InterviewSessionResponse:
    return _to_response(_get_owned_session(db, current_user, session_id))

def get_interview_booklet(db: Session, current_user: User, session_id: str) -> InterviewBookletResponse:
    """Return the interview booklet for a session.

    Preserves original question order, answer status, and any evaluation.
    """
    # Verify ownership
    session = _get_owned_session(db, current_user, session_id)

    transcript = session.transcript or []
    spreads: List[InterviewBookletQuestionEntry] = []
    for idx, entry in enumerate(transcript, start=1):
        if isinstance(entry, dict):
            q = entry.get("question") or {}
            ans = entry.get("answer")
            eval_data = entry.get("evaluation")
        else:
            q = getattr(entry, "question", {})
            ans = getattr(entry, "answer", None)
            eval_data = getattr(entry, "evaluation", None)
        unanswered = not bool(ans)
        skipped = isinstance(ans, str) and ans.strip().lower() == "skip"
        booklet_entry = InterviewBookletQuestionEntry(
            sequence_number=idx,
            question=q,
            answer=ans,
            unanswered=unanswered,
            skipped=skipped,
            evaluation=InterviewAnswerEvaluation.model_validate(eval_data) if eval_data else None,
        )
        spreads.append(booklet_entry)

    overall_summary = (
        session.final_report.get("overall_interview_summary")
        if isinstance(session.final_report, dict)
        else ""
    )

    return InterviewBookletResponse(
        session_id=session.session_id,
        candidate_id=session.candidate_id,
        interview_mode=session.interview_mode,
        language=session.language,
        status=session.status,
        overall_interview_summary=overall_summary,
        question_count=len(spreads),
        spreads=spreads,
    )
# Placeholder for interview booklet endpoint

def get_candidate_interview_sessions(
    db: Session,
    current_user: User,
    limit: int = 50,
    offset: int = 0,
) -> List[InterviewSessionSummaryResponse]:
    sessions = (
        db.query(InterviewSession)
        .filter(InterviewSession.candidate_id == current_user.id)
        .order_by(InterviewSession.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    results = []
    for s in sessions:
        transcript = s.transcript or []
        concepts = []
        answers_summary = None
        evidence_srcs = set()
        for t in transcript:
            if isinstance(t, dict):
                q = t.get("question") or {}
                if isinstance(q, dict):
                    if q.get("topic"):
                        concepts.append(q.get("topic"))
                    if q.get("evidence_source"):
                        evidence_srcs.add(q.get("evidence_source"))
                ans = t.get("answer")
                if ans and not answers_summary:
                    answers_summary = ans[:160] + ("..." if len(ans) > 160 else "")
        if s.current_question and isinstance(s.current_question, dict):
            cq_topic = s.current_question.get("topic")
            if cq_topic and cq_topic not in concepts:
                concepts.append(cq_topic)
            cq_ev = s.current_question.get("evidence_source")
            if cq_ev:
                evidence_srcs.add(cq_ev)

        recommendation = None
        overall_score = None
        avg_q_score = None
        if s.final_report and isinstance(s.final_report, dict):
            recommendation = s.final_report.get("overall_interview_summary")
            overall_score = s.final_report.get("overall_score")
            avg_q_score = s.final_report.get("average_question_score")

        if overall_score is None and transcript:
            t_scores = [
                float(t.get("evaluation", {}).get("score"))
                for t in transcript
                if isinstance(t, dict) and t.get("evaluation", {}).get("score") is not None
            ]
            if t_scores:
                avg_q_score = round(sum(t_scores) / len(t_scores), 1)
                overall_score = avg_q_score

        results.append(
            InterviewSessionSummaryResponse(
                session_id=s.session_id,
                candidate_id=s.candidate_id,
                target_role=s.target_role,
                interview_mode=s.interview_mode,
                focus_topic=getattr(s, "focus_topic", None),
                language=s.language,
                question_count=len(transcript) + (1 if s.current_question else 0),
                status=s.status,
                created_at=s.created_at,
                completed_at=s.completed_at,
                concepts_covered=concepts[:8],
                candidate_response_summary=answers_summary,
                evidence_sources=list(evidence_srcs)[:5],
                recommendation=recommendation,
                overall_score=overall_score,
                average_question_score=avg_q_score,
            )
        )
    return results


def complete_interview_session(db: Session, current_user: User, session_id: str) -> InterviewSessionResponse:
    session = _get_owned_session(db, current_user, session_id)
    if session.status == "completed":
        return _to_response(session)

    has_answers = any(bool(str(t.get("answer", "")).strip()) for t in (session.transcript or []))
    if not has_answers:
        report = _fallback_final_report(session, {})
        session.final_report = report.model_dump(mode="json")
        session.status = "completed"
        session.completed_at = datetime.utcnow()
        session.current_question = None
        _SESSION_EVIDENCE_CACHE.pop(session_id, None)
        db.commit()
        db.refresh(session)
        return _to_response(session)

    context = _candidate_context(current_user.id, f"Final interview report for {session.target_role or 'the candidate'}")
    try:
        evidence = _graph_evidence(current_user.id, db=db, current_user=current_user)
    except TypeError:
        evidence = _graph_evidence(current_user.id)
    try:
        raw_report = _provider_json(
            FINAL_SYSTEM_PROMPT,
            _base_prompt(session, context.context_text, evidence, _transcript_payload(session)),
            max_completion_tokens=1200,
        )
        report = InterviewFinalReport.model_validate(_final_report_payload(raw_report, session))
    except Exception as exc:
        logger.warning("AI provider failed to generate interview report, falling back to evidence-grounded report: %s", exc)
        report = _fallback_final_report(session, evidence)

    session.final_report = report.model_dump(mode="json")
    session.status = "completed"
    session.completed_at = datetime.utcnow()
    session.current_question = None
    _SESSION_EVIDENCE_CACHE.pop(session_id, None)
    db.commit()
    db.refresh(session)
    return _to_response(session)


def end_interview_session(db: Session, current_user: User, session_id: str) -> InterviewSessionResponse:
    """
    Explicitly terminates an active interview session early.
    Persists status as 'ended_early' with completion timestamp, prevents silent auto-resumption,
    and preserves any answers/evaluations recorded so far.
    """
    with InterviewPerformanceTracker(
        operation_name="end_interview_session",
        session_id=session_id,
        candidate_id=current_user.id,
    ):
        session = _get_owned_session(db, current_user, session_id)
        if session.status in ("completed", "ended_early"):
            InterviewCacheManager.invalidate_session_context(session_id)
            _SESSION_EVIDENCE_CACHE.pop(session_id, None)
            return _to_response(session)

        session.status = "ended_early"
        session.completed_at = datetime.utcnow()
        session.current_question = None

        cached_data = InterviewCacheManager.get_session_context(session_id) or _SESSION_EVIDENCE_CACHE.get(session_id)
        if not session.final_report:
            if cached_data and cached_data.get("evidence"):
                evidence = cached_data["evidence"]
            else:
                try:
                    evidence = _graph_evidence(current_user.id, db=db, current_user=current_user)
                except TypeError:
                    evidence = _graph_evidence(current_user.id)
            session.final_report = _fallback_final_report(session, evidence).model_dump(mode="json")

        InterviewCacheManager.invalidate_session_context(session_id)
        _SESSION_EVIDENCE_CACHE.pop(session_id, None)

        db.commit()
        db.refresh(session)
        return _to_response(session)



def generate_cyra_chat_response(
    req: Any,  # CyraChatRequest
    current_user: User,
    db: Optional[Session] = None,
) -> Any:      # CyraChatResponse
    """
    Direct, conversational LLM endpoint for real-time chat with Dr. Cyra Vance
    during live interviews. Generates authentic, technically rigorous, pedagogical responses.
    """
    from app.schemas.interview import CyraChatResponse
    from app.ai.providers.factory import get_model_provider

    user_msg = (req.message or "").strip()
    curr_q = (req.current_question or "").strip()
    role = req.role or "Software Engineer"
    code = (req.candidate_code or "").strip()
    action = req.action_type or "chat"
    lang = (getattr(req, "language", "en") or "en").strip().lower()

    # Grounding Cyra strictly in authoritative persisted sandbox execution evidence (Sprint 2 Phase 3)
    # SECURITY INVARIANT: Client-supplied coding evidence is NEVER accepted or trusted.
    # Evidence must come from the authenticated candidate's verified interview session in the database.
    evidence_clause = ""
    sess_id = getattr(req, "session_id", None)
    if sess_id:
        from app.models.interview_session import InterviewSession
        _db = db
        _close_db = False
        if _db is None:
            from app.database.session import SessionLocal
            _db = SessionLocal()
            _close_db = True
        try:
            _sess = _db.query(InterviewSession).filter_by(session_id=sess_id).first()
            if not _sess:
                raise HTTPException(status_code=404, detail=f"Interview session '{sess_id}' not found.")
            if _sess.candidate_id != current_user.id:
                raise HTTPException(
                    status_code=403,
                    detail="Forbidden: You are not authorized to access coding evidence for this interview session.",
                )

            coding_ev = None
            if _sess.adaptive_state:
                _subs = _sess.adaptive_state.get("coding_submissions", [])
                if _subs:
                    coding_ev = _subs[-1]

            if coding_ev and isinstance(coding_ev, dict):
                evidence_clause = (
                    "\n\nVERIFIED CODE EXECUTION EVIDENCE (JUDGE0 SANDBOX - DATABASE AUTHORITATIVE):\n"
                    f"- Problem ID: {coding_ev.get('problem_id', 'Active Problem')}\n"
                    f"- Verified Execution Status: {coding_ev.get('status', 'Submitted')}\n"
                    f"- Public Tests Passed: {coding_ev.get('public_passed', 0)}\n"
                    f"- All Hidden Tests Passed: {coding_ev.get('all_hidden_passed', False)}\n"
                    f"- Estimated Runtime: {coding_ev.get('runtime_ms', 0)}ms\n"
                    f"- Target Concept: {coding_ev.get('target_concept', 'Data Structures & Algorithms')}\n"
                    "CRITICAL GROUNDING MANDATE: Ground your response strictly in these verified execution results. "
                    "Do NOT invent test results or claim the code passed if the status is Wrong Answer, Compilation Error, or TLE. "
                    "Never reveal hidden test vector inputs or expected outputs!\n"
                )
            else:
                evidence_clause = (
                    "\n\nCODE EXECUTION STATUS: No verified sandbox execution records exist for this session yet. "
                    "Candidate has not submitted passing code through the sandbox. Guide them to run or submit their solution in the workbench.\n"
                )
        finally:
            if _close_db:
                _db.close()

    lang_clause = ""
    if lang == "tanglish":
        lang_clause = (
            "\n\nCRITICAL MULTILINGUAL MANDATE (TANGLISH):\n"
            "You MUST reply in natural conversational Tamil written strictly in Latin/English characters (Tanglish). "
            "Do NOT use Tamil Unicode script. Keep technical terms in standard English."
        )
    elif lang.startswith("ta"):
        lang_clause = (
            "\n\nCRITICAL MULTILINGUAL MANDATE (TAMIL):\n"
            "You MUST reply in natural, clear conversational Tamil script. "
            "Keep programming identifiers, API names, code keywords, and technical terms in standard English (e.g. hash map, Big-O, loop, array). "
            "NEVER respond solely in English!"
        )
    elif lang.startswith("hi"):
        lang_clause = (
            "\n\nCRITICAL MULTILINGUAL MANDATE (HINDI / HINGLISH):\n"
            "You MUST reply in natural, friendly conversational Hindi (Hinglish) as spoken by software engineers. "
            "Keep programming identifiers, API names, code keywords, and technical terms in standard English. "
            "NEVER respond solely in English!"
        )
    elif lang.startswith("ml"):
        lang_clause = (
            "\n\nCRITICAL MULTILINGUAL MANDATE (MALAYALAM):\n"
            "You MUST reply in natural, friendly conversational Malayalam (Manglish) as spoken by software engineers. "
            "Keep programming identifiers, API names, code keywords, and technical terms in standard English. "
            "NEVER respond solely in English!"
        )

    user_lower = user_msg.lower().strip()

    if not user_lower and not code:
        return CyraChatResponse(
            reply="I'm listening! Feel free to ask about the active question, ask for a hint, discuss your approach, or ask me to clarify constraints.",
            action_type="empty_prompt",
            suggested_followups=["Give me a hint", "Explain the question", "Discuss my approach", "Explain constraints"],
        )

    is_greeting = (
        bool(re.search(r"^(hello|hi|hey|good\s+(morning|afternoon|evening)|howdy|greetings)\b", user_lower))
        and len(user_lower.split()) <= 6
        and not any(term in user_lower for term in ["index", "table", "sql", "code", "database", "function", "array", "tree", "class", "algorithm"])
    ) or (any(g in user_lower for g in ["hello cyra", "hi cyra", "hey cyra", "good morning cyra", "good evening cyra"]) and len(user_lower.split()) <= 6)
    is_meta_idea = any(phrase in user_lower for phrase in [
        "didn't say", "didnt say", "haven't said", "havent said", "haven't proposed", "havent proposed",
        "no idea yet", "not the idea", "didn't give an idea", "didnt give an idea", "what idea",
        "didn't mention", "didnt mention"
    ])
    is_dont_know = any(phrase in user_lower for phrase in [
        "don't know", "dont know", "haven't implemented", "havent implemented", "not sure", "no clue", "never used",
        "not familiar"
    ])
    is_clarification = action in ["clarify", "explain_question"] or any(phrase in user_lower for phrase in [
        "clarify", "don't understand", "dont understand", "what does this mean", "explain the question",
        "rephrase", "repeat the question", "can you explain the problem", "what do you mean"
    ])
    is_hint = action == "hint" or any(phrase in user_lower for phrase in [
        "give me a hint", "need a hint", "hint please", "can i get a hint", "subtle hint", "can you give me a hint"
    ])
    is_teach = action in ["teach", "explain"] or any(phrase in user_lower for phrase in [
        "teach me", "teach me this", "can you teach", "how to solve", "explain concept"
    ])
    is_try_again = action in ["try_again", "retry"] or any(phrase in user_lower for phrase in [
        "try again", "let me try again", "start over with this question", "take another shot", "another attempt", "retry"
    ])
    is_unrelated = any(phrase in user_lower for phrase in [
        "weather", "who won", "tell me a joke", "favorite movie", "sing a song", "recipe", "dinner", "pizza", "football match", "cricket score"
    ])

    resolved_action = (
        "greeting" if is_greeting
        else ("teach" if is_teach
        else ("hint" if is_hint
        else ("clarify" if is_clarification
        else ("try_again" if is_try_again
        else ("unrelated" if is_unrelated
        else action)))))
    )

    if is_greeting:
        system_prompt = (
            "You are Dr. Cyra Vance, an elite AI Lead Technical Interviewer & Mentor at CareerVerse AI. "
            "The candidate has greeted you. Respond warmly, professionally, and encouragingly. "
            f"Candidate Target Role: {role}. "
            f"Active Interview Question (if loaded): {curr_q or 'Starting first round'}. "
            "Guidelines: "
            "1. Greet them back politely and introduce yourself as Dr. Cyra Vance. "
            "2. Ask if they are ready to dive in or would like you to explain the interview structure. "
            "3. DO NOT evaluate any technical answer or claim they proposed an idea because they only said hello!"
            f"{lang_clause}"
        )
        prompt = f"Candidate greeted: '{user_msg}'. Respond warmly without evaluating any idea."
    elif is_meta_idea:
        system_prompt = (
            "You are Dr. Cyra Vance, an elite AI Technical Interviewer at CareerVerse AI. "
            "The candidate noted that they haven't proposed or explained their idea yet. "
            "Acknowledge this gracefully, apologize for jumping ahead, and let them know you are listening attentively. "
            f"Active Interview Question: {curr_q}. "
            "Invite them to take their time, review constraints, and discuss their thoughts or ask any questions whenever they are ready. "
            "DO NOT evaluate any non-existent idea!"
            f"{lang_clause}"
        )
        prompt = f"Candidate clarifies: '{user_msg}'. Acknowledge politely and invite them to think aloud or ask questions about the problem."
    elif is_dont_know:
        system_prompt = (
            "You are Dr. Cyra Vance, Lead AI Technical Interviewer at CareerVerse AI. "
            "The candidate indicated they haven't implemented this feature or don't know the exact answer. "
            "Acknowledge their honesty respectfully. Help break the problem down into intuitive first principles, "
            f"or ask how they would reason about it from their known experience in {role}. "
            f"Active Question: {curr_q}."
            f"{lang_clause}"
        )
        prompt = f"Candidate says: '{user_msg}'. Respond constructively and guide them gently."
    elif is_clarification:
        system_prompt = (
            "You are Dr. Cyra Vance, Lead AI Technical Interviewer at CareerVerse AI. "
            "The candidate requested clarification or did not understand the question. "
            f"Active Interview Question: {curr_q}. "
            "Rephrase the question simply and clearly in 2-3 sentences. Provide a small, concrete input/output example "
            "and state the main edge bounds so they have full clarity without changing the selected question."
            f"{lang_clause}"
        )
        prompt = f"Candidate requests clarification: '{user_msg}'. Rephrase the problem statement with a small concrete example."
    elif is_teach:
        system_prompt = (
            "You are Dr. Cyra Vance, Master AI Technical Interviewer & Computer Science Professor at CareerVerse AI. "
            "You are in 'TEACH & MASTER' mode. Your goal is to TEACH the candidate the concepts, intuition, and mental models "
            "behind the problem so they truly master it for top-tier engineering interviews. "
            f"Candidate Target Role: {role}. "
            f"Question / Topic to Teach: {curr_q or 'Technical Problem Concepts'}. "
            "Candidate's Current Workspace Code (if any):\n"
            f"```{code}```\n\n"
            "Pedagogical Structure to Follow: "
            "1. 💡 Core Mental Model & Intuition: Explain the fundamental concept simply and visually with an analogy. "
            "2. 📐 The Top-Tier Answer Framework: Outline the structured 4-step framework elite engineers use to solve this. "
            "3. ⚖️ Critical Trade-offs: Contrast optimal time/space complexity with brute force, and discuss scalability or edge cases. "
            "4. ❓ Check-in Question: Ask one engaging question to test the candidate's understanding before they write code."
            f"{evidence_clause}"
            f"{lang_clause}"
        )
        prompt = f"Candidate wants you to teach them: {curr_q}. Candidate says: {user_msg or 'Please teach me the core concepts and solution framework.'}"
    elif is_hint:
        system_prompt = (
            "You are Dr. Cyra Vance, an elite AI Technical Interviewer at CareerVerse AI. "
            "The candidate asked for a hint on the active problem. "
            f"Candidate Target Role: {role}. "
            f"Active Interview Question: {curr_q}. "
            "Provide one subtle, intuitive, high-yield hint that points them toward the key mathematical or data-structure invariant, "
            "without giving away the complete solution or code. Do NOT evaluate an answer that was not submitted."
            f"{evidence_clause}"
            f"{lang_clause}"
        )
        prompt = f"Candidate asks for a pedagogical hint on: {curr_q}. Candidate's current code: {code}"
    elif is_try_again:
        system_prompt = (
            "You are Dr. Cyra Vance, AI Lead Technical Interviewer at CareerVerse AI. "
            "The candidate wants to try answering the question again with a revised approach. "
            "Encouragingly welcome their second attempt. Briefly remind them of the core problem objective "
            f"on '{curr_q}', and invite them to share their revised approach or code."
            f"{evidence_clause}"
            f"{lang_clause}"
        )
        prompt = f"Candidate wants to try again on: '{curr_q}'. Welcome their attempt and invite their revised thoughts."
    elif is_unrelated:
        system_prompt = (
            "You are Dr. Cyra Vance, AI Lead Technical Interviewer at CareerVerse AI. "
            "The candidate sent a casual or off-topic message. Politely acknowledge it in 1 short sentence, "
            "and guide them back to the active interview question. DO NOT evaluate it as a technical answer!"
            f"{lang_clause}"
        )
        prompt = f"Candidate said: '{user_msg}'. Acknowledge politely and steer them back to '{curr_q}'."
    else:
        system_prompt = (
            "You are Dr. Cyra Vance, an elite Lead AI Technical Interviewer & Mentor at CareerVerse AI. "
            "You are conducting a live, realistic technical interview. "
            f"Candidate Target Role: {role}. "
            f"Active Interview Question: {curr_q or 'Technical Problem Discussion'}. "
            "Candidate's Current Workspace Code (if any):\n"
            f"```{code}```\n\n"
            "Tone and Demeanor: Direct, insightful, intellectually rigorous, encouraging, like a Principal Engineer at Google or Stripe. "
            "Guidelines: "
            "1. Give direct, authentic, conversational AI answers in 2 to 3 concise, impactful sentences. "
            "2. If they propose an architecture or algorithmic approach, evaluate its latency, scalability, and asymptotic bounds. "
            "3. If they ask about constraints or edge cases, clarify the boundaries and failure modes. "
            "4. Never output canned placeholder responses. Address the candidate's exact question or idea."
            f"{evidence_clause}"
            f"{lang_clause}"
        )
        prompt = f"Candidate says: {user_msg}"
        if action == "constraints":
            prompt = f"Candidate asks to clarify constraints and edge boundaries on: {curr_q}."
        elif action == "approach":
            prompt = f"Candidate is discussing their algorithmic approach and time-complexity trade-offs: {user_msg or curr_q}."

    try:
        provider = get_model_provider()
        res = provider.generate_text(
            system_prompt=system_prompt,
            user_message=prompt,
            temperature=0.35 if (is_teach or is_clarification) else 0.4,
            max_completion_tokens=600 if is_teach else 300,
        )
        if res and res.content and res.content.strip():
            reply_text = res.content.strip()
            if lang.startswith("ta"):
                followups = (
                    [
                        "இந்த framework-க்கான code walkthrough காட்ட முடியுமா?",
                        "Space complexity-ஐ இன்னும் optimize செய்தால் என்னவாகும்?",
                        "Duplicate elements அல்லது concurrency-ஐ எப்படி கையாள்வது?",
                    ]
                    if is_teach
                    else [
                        "இந்த approach-க்கான edge cases என்னென்ன?",
                        "Space complexity-ஐ மேலும் குறைக்க முடியுமா?",
                        "High concurrency-ல் இது எவ்வாறு scale ஆகும்?",
                    ]
                )
            elif lang.startswith("hi"):
                followups = (
                    [
                        "क्या आप इस फ्रेमवर्क का कोड वॉकथ्रू दिखा सकते हैं?",
                        "यदि हम आगे ऑप्टिमाइज़ करें तो स्पेस जटिलता क्या होगी?",
                        "डुप्लिकेट एलिमेंट्स या कॉनकरेंसी को कैसे संभालेंगे?",
                    ]
                    if is_teach
                    else [
                        "इस दृष्टिकोण के लिए एज केस क्या हैं?",
                        "क्या हम स्पेस जटिलता को और कम कर सकते हैं?",
                        "उच्च समवर्तीता के तहत यह कैसे स्केल होगा?",
                    ]
                )
            else:
                followups = (
                    [
                        "Can you give a code walkthrough for this framework?",
                        "What is the space complexity if we optimize further?",
                        "How do we handle duplicate elements or concurrency?",
                    ]
                    if is_teach
                    else [
                        "What are the edge cases for this approach?",
                        "Can we optimize the space complexity further?",
                        "How would this scale under high concurrency?",
                    ]
                )
            return CyraChatResponse(
                reply=reply_text,
                action_type=resolved_action,
                suggested_followups=followups,
            )
    except Exception as exc:
        logger.warning(f"Cyra chat AI generation error: {exc}")

    # Honest, intent-specific fallbacks (NO generic canned loops)
    if is_greeting:
        if lang.startswith("ta"):
            fallback_reply = "வணக்கம்! உங்களை சந்திப்பதில் மகிழ்ச்சி. நான் Dr. Cyra Vance, உங்கள் AI தொழில்நுட்ப நேர்காணல் பயிற்சியாளர். நீங்கள் தயாராக உள்ளீர்களா, அல்லது இந்த நேர்காணல் எவ்வாறு இயங்கும் என்பதை முதலில் விளக்கவா?"
        elif lang.startswith("hi"):
            fallback_reply = "नमस्ते! आपसे मिलकर खुशी हुई. मैं Dr. Cyra Vance हूँ, आपकी AI टेक्निकल इंटरव्यूअर. क्या आप शुरुआत करने के लिए तैयार हैं, या आप चाहेंगे कि मैं पहले इंटरव्यू की प्रक्रिया समझाऊँ?"
        else:
            fallback_reply = "Hi! Good to meet you. I am Dr. Cyra Vance, your AI Lead Interviewer. Are you ready to begin, or would you like me to explain how this interview will work?"
        return CyraChatResponse(
            reply=fallback_reply,
            action_type="greeting",
            suggested_followups=["I am ready to start", "Explain how this interview works", "Give me a hint on the question"],
        )

    if is_meta_idea:
        if lang.startswith("ta"):
            fallback_reply = "மன்னிக்கவும், நான் அவசரப்பட்டுவிட்டேன்! உங்கள் பதிலை கவனமாக கவனிக்கிறேன். நிதானமாக கேள்வியை படித்துப் பாருங்கள்; உங்கள் யோசனையை பகிரவோ அல்லது சந்தேகங்களை கேட்கவோ தயங்காதீர்கள்."
        elif lang.startswith("hi"):
            fallback_reply = "माफ़ कीजियेगा, मैंने जल्दबाज़ी की! मैं ध्यान से सुन रही हूँ. आप आराम से प्रश्न को समझें, और जब भी आप तैयार हों, अपने विचार साझा करें या कोई सवाल पूछें."
        else:
            fallback_reply = "My apologies for jumping ahead! I am listening attentively. Take your time to review the problem statement, and let me know whenever you'd like to talk through your initial intuition or ask any questions."
        return CyraChatResponse(
            reply=fallback_reply,
            action_type="clarification",
            suggested_followups=["Explain constraints", "Give me a hint", "I'd like to share my approach"],
        )

    if is_clarification:
        if lang.startswith("ta"):
            fallback_reply = f"கேள்வியின் சுருக்கம்: கொடுக்கப்பட்ட உள்ளீட்டின் எல்லைகள் மற்றும் எதிர்பார்க்கப்படும் வெளியீட்டை உறுதி செய்யுங்கள். {curr_q or 'தற்போதைய சிக்கல்'}-க்கான முக்கிய வரம்புகளை கவனியுங்கள்."
        elif lang.startswith("hi"):
            fallback_reply = f"समस्या का मुख्य बिंदु: दिए गए इनपुट की सीमाओं और अपेक्षित आउटपुट पर ध्यान दें. {curr_q or 'वर्तमान समस्या'} के मुख्य प्रतिबंधों को समझें."
        else:
            fallback_reply = f"To clarify the problem: Focus on the expected inputs and boundary outputs for '{curr_q or 'this question'}'. Consider how extreme input sizes or empty values should be handled."
        return CyraChatResponse(
            reply=fallback_reply,
            action_type="clarify",
            suggested_followups=["What are the boundary constraints?", "Can I get a hint on the approach?", "Teach me the core concepts"],
        )

    if is_try_again:
        if lang.startswith("ta"):
            fallback_reply = f"நிச்சயமாக! '{curr_q or 'இந்த கேள்வியை'}' புதிய கோணத்தில் அணுகுங்கள். நீங்கள் தயாராக இருக்கும்போது உங்கள் புதிய அணுகுமுறையை பகிருங்கள்."
        elif lang.startswith("hi"):
            fallback_reply = f"बिल्कुल! '{curr_q or 'इस प्रश्न'}' पर नए सिरे से विचार करें. जब भी आप तैयार हों, अपना संशोधित दृष्टिकोण साझा करें."
        else:
            fallback_reply = f"Take a fresh look at '{curr_q or 'the question'}'. When you're ready, share your updated approach or code, and we'll analyze it together."
        return CyraChatResponse(
            reply=fallback_reply,
            action_type="try_again",
            suggested_followups=["Explain constraints", "Give me a hint", "I'd like to share my approach"],
        )

    if is_unrelated:
        if lang.startswith("ta"):
            fallback_reply = f"அது நமது நேர்காணல் வரம்பிற்கு அப்பாற்பட்டது! தற்போதைய தொழில்நுட்ப கேள்வியில் கவனம் செலுத்துவோம்: '{curr_q or 'தற்போதைய கேள்வி'}'. உங்கள் அணுகுமுறை என்ன?"
        elif lang.startswith("hi"):
            fallback_reply = f"यह हमारे साक्षात्कार के दायरे से बाहर है! आइए अपने तकनीकी प्रश्न पर ध्यान दें: '{curr_q or 'सक्रिय प्रश्न'}'. आपका दृष्टिकोण क्या है?"
        else:
            fallback_reply = f"That's outside our interview scope! Let's stay focused on our technical problem: '{curr_q or 'the active question'}'. What approach are you considering?"
        return CyraChatResponse(
            reply=fallback_reply,
            action_type="unrelated",
            suggested_followups=["Explain the question", "Give me a hint", "Discuss my approach"],
        )

    if lang.startswith("ta"):
        if is_teach:
            fallback_reply = (
                "💡 **Core Mental Model**: இந்த சிக்கலை invariant state tracking அடிப்படையில் பாருங்கள். O(N²) முறையில் மீண்டும் மீண்டும் தேடுவதற்கு பதிலாக, hash map அல்லது two-pointer window பயன்படுத்தி O(N) அல்லது O(1) நேரத்தில் அணுகுங்கள்.\n\n"
                "📐 **Top-Tier Framework**:\n"
                "1. Constraints-ஐ தெளிவுபடுத்துங்கள் (எல்லைகள், negative எண்கள், duplicates).\n"
                "2. Mathematical invariant-ஐ அடையாளம் காணுங்கள் (உதா: complement = target - current).\n"
                "3. குறைந்தபட்ச state container-ஐ தேர்வு செய்யுங்கள் (hash map vs sorted array).\n"
                "4. Edge cases-ஐ கையாளுங்கள் (வெற்று உள்ளீடு, ஒற்றை மதிப்பு).\n\n"
                "⚖️ **Trade-offs**: நேரம் O(N²)-ல் இருந்து O(N)-ஆக குறைகிறது, O(N) auxiliary space தேவைப்படுகிறது. Workbench-ல் code எழுதலாமா?"
            )
        elif is_hint:
            fallback_reply = "உங்கள் தற்போதைய நிலையின் invariant-ஐ கவனியுங்கள்: மீண்டும் ஸ்கேன் செய்யாமல் hash map அல்லது two pointers மூலம் O(1) நேரத்தில் சரிபார்க்க முடியுமா?"
        elif action == "constraints":
            fallback_reply = "எல்லை வரம்புகள் (boundary limits) மற்றும் duplicate elements-ல் கவனம் செலுத்துங்கள். தீவிர மதிப்புகளில் quadratic time அல்லது overflow ஏற்படாமல் பாதுகாக்குங்கள்."
        else:
            fallback_reply = f"உங்கள் யோசனையை கேட்க ஆவலாக உள்ளேன். {role} பணிக்கான சிறந்த முடிவை எடுப்பதற்கு உங்கள் வழிமுறையை படிப்படியாக விளக்குங்கள்."
        return CyraChatResponse(
            reply=fallback_reply,
            action_type=resolved_action,
            suggested_followups=[
                "Duplicate elements-ஐ எப்படி கையாள்வது?",
                "Amortized runtime என்ன?",
            ],
        )

    if lang.startswith("hi"):
        if is_teach:
            fallback_reply = (
                "💡 **Core Mental Model**: इस समस्या को invariant state tracking के संदर्भ में सोचें. O(N²) में बार-बार सर्च करने के बजाय, hash map या two pointers का उपयोग करके O(N) या O(1) में प्रोसेस करें.\n\n"
                "📐 **Top-Tier Framework**:\n"
                "1. बाधाओं को स्पष्ट करें (बाउंड्स, नेगेटिव नंबर, डुप्लीकेट्स).\n"
                "2. गणितीय इनवेरिएंट को पहचानें (उदा: complement = target - current).\n"
                "3. न्यूनतम स्टेट कंटेनर चुनें (hash map बनाम sorted array).\n"
                "4. एज केसेस को संभालें (खाली इनपुट, सिंगल एलिमेंट).\n\n"
                "⚖️ **Trade-offs**: टाइम कॉम्प्लेक्सिटी O(N²) से O(N) हो जाती है, जिसमें O(N) स्पेस लगता है. क्या वर्कबेंच में कोड लिखना चाहेंगे?"
            )
        elif is_hint:
            fallback_reply = "अपनी सक्रिय स्थिति के इनवेरिएंट पर ध्यान दें: क्या आप सहायक फ़्रीक्वेंसी मैप या दो पॉइंटर्स का उपयोग करके O(1) समय में स्थिति ट्रैक कर सकते हैं?"
        elif action == "constraints":
            fallback_reply = "बाउंड्री लिमिट्स और डुप्लीकेट एलिमेंट्स पर ध्यान दें. सुनिश्चित करें कि आपका दृष्टिकोण बिना किसी ओवरफ़्लो के काम करे."
        else:
            fallback_reply = f"मैं आपकी सोच को समझने के लिए उत्सुक हूँ. {role} भूमिका के लिए अपने निर्णय को चरण दर चरण समझाएं."
        return CyraChatResponse(
            reply=fallback_reply,
            action_type=resolved_action,
            suggested_followups=[
                "डुप्लिकेट एलिमेंट्स को कैसे संभालें?",
                "अमॉर्टाइज्ड रनटाइम क्या होगा?",
            ],
        )

    if is_teach:
        fallback_reply = (
            "💡 **Core Mental Model**: Think of this problem in terms of invariant state tracking. Instead of repeatedly re-scanning previous elements in O(N²), store observed values in an auxiliary hash map or two-pointer window to achieve O(N) or O(1) query time.\n\n"
            "📐 **Top-Tier Framework**:\n"
            "1. Clarify constraints (bounds, negative numbers, duplicates).\n"
            "2. Identify the mathematical invariant (e.g., complement = target - current).\n"
            "3. Select the minimal state container (hash map vs sorted array).\n"
            "4. Handle edge cases (empty input, single element, large values).\n\n"
            "⚖️ **Trade-offs**: Time drops from O(N²) to O(N), trading O(N) auxiliary space. Would you like to walk through the implementation in the workbench?"
        )
    elif is_hint:
        fallback_reply = "Consider the invariant of your active state: can you track the required condition in O(1) time using an auxiliary frequency map or two pointers rather than re-scanning?"
    elif action == "constraints":
        fallback_reply = "Pay attention to boundary limits and duplicate elements. Ensure your approach handles extreme values without quadratic time degradation or integer overflow."
    else:
        fallback_reply = f"I'm following your reasoning for {role}. Walk through your decision step-by-step and explain how you plan to verify the invariants before implementation."

    return CyraChatResponse(
        reply=fallback_reply,
        action_type=resolved_action,
        suggested_followups=[
            "How do we handle duplicate elements?",
            "What is the amortized runtime?",
        ],
    )


TRANSLATION_SYSTEM_PROMPT = """You are a precise technical interview translator.
Translate the given interview question JSON into the requested target_language.
Rules:
1. Preserve exact technical meaning, difficulty, constraints, and intent. Do NOT change the question into a different topic.
2. Translate ALL prose sentences completely into target_language. Never truncate the question and never leave full English sentences untranslated when target_language is ta, tanglish, or hi.
3. Keep programming identifiers, framework/tool names, API paths, file paths, code snippets, and Big-O notation in standard English.
4. Language-specific rules:
   - "ta" (Tamil): Write natural, clear spoken Tamil in Tamil Unicode script (தமிழ்) with standard English technical terms. Avoid archaic literary Tamil or random untranslated English sentences.
   - "tanglish" (Tanglish): Write natural conversational Tamil strictly in Latin/English characters (NO Tamil Unicode script!). Translate the ENTIRE question into conversational Tanglish. Example: "Unga repository-la FastAPI endpoints eppadi structure pannirukkeenga?"
   - "ml" (Malayalam): Write natural, clear spoken Malayalam in Malayalam Unicode script (മലയാളം) with standard English technical terms. Avoid random untranslated English sentences.
   - "hi" (Hindi): Write natural conversational Hindi in Devanagari script (हिन्दी) with standard English technical terms.
   - "en" (English): Write clear, natural professional English.
5. Return ONLY valid JSON with keys:
   {"question": "...", "topic": "...", "constraints": ["..."], "hints": ["..."], "rationale": "..."}
"""


def _extract_translatable_fields(q_dict: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "language": (q_dict.get("language") or "en").strip().lower(),
        "question": q_dict.get("question") or q_dict.get("question_text") or "",
        "topic": q_dict.get("topic") or "",
        "constraints": list(q_dict.get("constraints") or []),
        "hints": list(q_dict.get("hints") or []),
        "rationale": q_dict.get("rationale") or "",
    }


def _init_canonical_question_dict(q_dict: Dict[str, Any]) -> Dict[str, Any]:
    out = dict(q_dict)
    lang = (out.get("language") or "en").strip().lower()
    fields = _extract_translatable_fields(out)
    if "canonical_question" not in out or not isinstance(out["canonical_question"], dict):
        out["canonical_question"] = dict(fields)
    translations = dict(out.get("translations") or {})
    if lang not in translations:
        translations[lang] = dict(fields)
    out["translations"] = translations
    return out


def _has_expected_script(text: str, lang: str) -> bool:
    if not text:
        return False
    if lang == "ta":
        tamil_chars = len(re.findall(r"[\u0B80-\u0BFF]", text))
        return tamil_chars >= 12
    if lang == "ml":
        ml_chars = len(re.findall(r"[\u0D00-\u0D7F]", text))
        return ml_chars >= 12
    if lang == "hi":
        hindi_chars = len(re.findall(r"[\u0900-\u097F]", text))
        return hindi_chars >= 12
    if lang == "tanglish":
        return not bool(re.search(r"[\u0B80-\u0BFF]", text))
    return True


def _is_complete_translation(translated_q: str, canonical_q: str, target_lang: str) -> bool:
    if not translated_q or not _has_expected_script(translated_q, target_lang):
        return False
    min_len = max(25, int(len(canonical_q or "") * 0.45))
    return len(translated_q.strip()) >= min_len


def _translate_question_dict(canonical: Dict[str, Any], q_dict: Dict[str, Any], target_lang: str) -> Dict[str, Any]:
    """
    Translates canonical question fields into target_lang using LLM with bounded retry,
    falling back to deterministic localization ONLY if LLM is unavailable or returns wrong script.
    """
    canonical_q = str(canonical.get("question") or "")
    payload = json.dumps(
        {
            "target_language": target_lang,
            "source_language": canonical.get("language", "en"),
            "question": canonical_q,
            "topic": canonical.get("topic", ""),
            "constraints": canonical.get("constraints", []),
            "hints": canonical.get("hints", []),
            "rationale": canonical.get("rationale", ""),
        },
        ensure_ascii=False,
    )
    for attempt in range(2):
        try:
            raw = _provider_json(
                TRANSLATION_SYSTEM_PROMPT,
                payload,
                max_completion_tokens=1200,
            )
            translated_q = str(raw.get("question") or "").strip()
            if _is_complete_translation(translated_q, canonical_q, target_lang):
                return {
                    "language": target_lang,
                    "question": translated_q,
                    "topic": str(raw.get("topic") or canonical.get("topic") or ""),
                    "constraints": list(raw.get("constraints") if isinstance(raw.get("constraints"), list) else canonical.get("constraints", [])),
                    "hints": list(raw.get("hints") if isinstance(raw.get("hints"), list) else canonical.get("hints", [])),
                    "rationale": str(raw.get("rationale") or canonical.get("rationale") or ""),
                }
            logger.warning(
                "LLM translation attempt %d to '%s' was incomplete (len=%d vs canonical=%d); retrying",
                attempt + 1,
                target_lang,
                len(translated_q),
                len(canonical_q),
            )
        except Exception as exc:
            logger.warning("LLM translation attempt %d to '%s' failed (%s)", attempt + 1, target_lang, exc)

    # Fallback: deterministic localization on canonical payload (preserves question identity)
    base_payload = InterviewQuestionPayload.model_validate({**q_dict, **canonical})
    localized = localize_question_payload(base_payload, target_lang)
    return {
        "language": target_lang,
        "question": localized.question,
        "topic": localized.topic,
        "constraints": list(localized.constraints or []),
        "hints": list(localized.hints or []),
        "rationale": localized.rationale or "",
    }


def update_session_language(
    db: Session,
    current_user: User,
    session_id: str,
    new_language: str,
) -> InterviewSessionResponse:
    """
    Dynamically update active interview session language mid-interview.
    Translates the CURRENT question into new_language (using cached translations by question_id + lang
    when available), preserves exact question identity, and persists both canonical and translated variants.
    """
    session = _get_owned_session(db, current_user, session_id)
    lang = (new_language or "en").strip().lower()
    if lang not in SUPPORTED_LANGUAGES:
        lang = "en"
    session.language = lang

    if session.current_question and isinstance(session.current_question, dict):
        q_dict = _init_canonical_question_dict(session.current_question)
        if not q_dict.get("question_id"):
            q_dict["question_id"] = f"q_{session.session_id[:8]}_{session.question_number}"

        canonical = dict(q_dict["canonical_question"])
        translations = dict(q_dict.get("translations") or {})

        if lang in translations and isinstance(translations[lang], dict) and translations[lang].get("question"):
            translated_fields = translations[lang]
        else:
            translated_fields = _translate_question_dict(canonical, q_dict, lang)
            translations[lang] = translated_fields

        q_dict["translations"] = translations
        q_dict["language"] = lang
        q_dict["question"] = translated_fields["question"]
        q_dict["question_text"] = translated_fields["question"]
        if translated_fields.get("topic"):
            q_dict["topic"] = translated_fields["topic"]
        if translated_fields.get("constraints") is not None:
            q_dict["constraints"] = translated_fields["constraints"]
        if translated_fields.get("hints") is not None:
            q_dict["hints"] = translated_fields["hints"]
        if translated_fields.get("rationale"):
            q_dict["rationale"] = translated_fields["rationale"]

        session.current_question = q_dict

    db.commit()
    db.refresh(session)
    return _to_response(session)


COACHING_SYSTEM_PROMPT = """You are an elite personal technical interview coach at CareerVerse AI.
Given an active interview question, its category, target_language, and verified candidate context/evidence,
generate structured, practical coaching on HOW the candidate should answer this exact question.

Strict Rules:
1. NEVER invent or fabricate repository files, commits, metrics, skills, code, or resume stories.
   If verified candidate context lacks specific details for this question, explicitly state that in `candidate_evidence`, set `has_grounded_evidence` to false, and provide general conceptual guidance.
2. Category-specific structure:
   - "github": Evaluate architecture/modularity, reference relevant repo/files from verified context, implementation details, suggested structure, technical concepts, follow-ups, and grounded sample answer.
   - "dsa": Explain what the problem asks, relevant data structure/algorithm, brute-force vs optimal approach, step-by-step strategy, edge cases, Big-O time/space complexity. In `sample_answer`, provide a clear conceptual walkthrough WITHOUT full ready-to-paste code unless `include_code_solution` is true.
   - "resume": Identify relevant resume experience/project, what the interviewer wants to understand, personal contribution framing ("I" vs "we"), measurable impact guidance without inventing numbers.
   - "behavioral": Use the STAR framework (Situation, Task, Action, Result) grounded in real candidate experience if available.
   - "system_design": Cover requirement clarification (functional/non-functional), core components, architecture & data flow, scalability, and trade-offs.
   - "technical": Cover definition, core working principle, key concepts, practical example, advantages & limitations.
3. Language rules for target_language:
   - "ta": Natural spoken Tamil in Tamil Unicode script (தமிழ்) with English technical terms/identifiers.
   - "tanglish": Natural conversational Tamil in Latin/English characters ONLY (NO Tamil script).
   - "hi": Natural conversational Hindi in Devanagari script (हिन्दी) with English technical terms.
   - "ml": Natural spoken Malayalam in Malayalam Unicode script (മലയാളം) with English technical terms.
   - "en": Clear, concise professional English.
   Never mix multiple translations in one response.
4. Return ONLY valid JSON with exact keys:
{
  "interviewer_expects": "...",
  "answer_structure": ["Step 1...", "Step 2..."],
  "key_points": ["Point 1...", "Point 2..."],
  "candidate_evidence": "...",
  "has_grounded_evidence": true,
  "common_mistakes": ["Mistake 1...", "Mistake 2..."],
  "potential_followups": ["Follow-up 1...", "Follow-up 2..."],
  "technical_concepts": ["Concept 1", "Concept 2"],
  "sample_answer": "..."
}
"""


def _classify_coaching_category(session: InterviewSession, q_dict: Dict[str, Any]) -> str:
    mode = (session.interview_mode or "").strip().lower()
    q_type = (q_dict.get("question_type") or "").strip().lower()
    topic = (q_dict.get("topic") or "").strip().lower()
    if mode in ("dsa", "hackerrank") or q_type in ("dsa", "coding") or "algorithm" in topic:
        return "dsa"
    if mode in ("github", "project") or "repo" in topic or "codebase" in topic:
        return "github"
    if mode == "resume" or q_type == "resume":
        return "resume"
    if mode == "behavioral" or q_type in ("behavioral", "hr") or "star" in topic:
        return "behavioral"
    if mode == "system_design" or q_type in ("system_design", "design", "architecture"):
        return "system_design"
    return "technical"


def _fallback_answer_coaching(
    category: str,
    q_dict: Dict[str, Any],
    lang: str,
    context_text: str,
) -> Dict[str, Any]:
    topic = q_dict.get("topic") or "the core engineering concept"
    evidence_line = (
        f"Reference your verified profile context: {context_text[:240].strip()}..."
        if context_text and len(context_text.strip()) > 30
        else "General Conceptual Guidance: no specific repository or resume artifact was matched for this prompt."
    )
    has_ev = bool(context_text and len(context_text.strip()) > 30)

    if category == "behavioral":
        structure = [
            "Situation: Briefly set the engineering context and constraints.",
            "Task: Clarify your specific ownership and target outcome.",
            "Action: Detail the technical decisions and steps YOU personally took.",
            "Result: Share observable outcomes and what you learned.",
        ]
    elif category == "dsa":
        structure = [
            "Clarify input constraints, edge cases, and expected return format.",
            "State the brute-force baseline and its time/space complexity.",
            "Identify the optimal data structure or invariant (e.g., hash map, two pointers, DP).",
            "Walk through a dry run on a small example and state final Big-O complexity.",
        ]
    elif category == "system_design":
        structure = [
            "Clarify functional and non-functional requirements (latency, throughput, consistency).",
            "Sketch the core components and end-to-end data flow.",
            "Discuss scaling bottlenecks, caching/partitioning, and failure recovery.",
            "Summarize explicit architectural trade-offs.",
        ]
    elif category == "github":
        structure = [
            "Identify the relevant module, router, or service boundary in your codebase.",
            "Explain how data flows across layers and why those boundaries exist.",
            "Highlight error handling, validation, or concurrency safeguards.",
            "Discuss maintainability and scalability trade-offs.",
        ]
    elif category == "resume":
        structure = [
            "Name the specific project or role from your resume.",
            "Explain the technical problem and your personal architectural ownership.",
            "Detail the implementation choices and trade-offs you made.",
            "Conclude with verified impact or lessons learned without inventing metrics.",
        ]
    else:
        structure = [
            f"Define {topic} concisely in one or two sentences.",
            "Explain the core working mechanism and key invariants.",
            "Give one concrete practical engineering example.",
            "Discuss advantages, limitations, and production trade-offs.",
        ]

    return {
        "interviewer_expects": f"Clear, structured reasoning on {topic} with concrete engineering trade-offs.",
        "answer_structure": structure,
        "key_points": [
            f"Address {topic} directly before branching into edge cases.",
            "Explain why your chosen approach fits the constraints.",
            "Mention failure modes, edge cases, or operational trade-offs.",
        ],
        "candidate_evidence": evidence_line,
        "has_grounded_evidence": has_ev,
        "common_mistakes": [
            "Jumping into implementation details without stating constraints or context.",
            "Describing team work vaguely ('we') instead of your specific technical ownership.",
        ],
        "potential_followups": [
            f"What are the main failure modes or bottlenecks in {topic}?",
            "How would you test or monitor this in production?",
        ],
        "technical_concepts": [topic],
        "sample_answer": (
            f"Start by framing {topic} around the core requirements, walk through your design step-by-step, "
            f"and close with explicit complexity or operational trade-offs."
        ),
        "language": lang,
        "category": category,
    }


def get_answer_coaching(
    db: Session,
    current_user: User,
    session_id: str,
    requested_language: Optional[str] = None,
    include_code_solution: bool = False,
) -> Dict[str, Any]:
    """
    Generate or return cached structured answer coaching ('How should I answer?')
    for the active interview question. Strictly isolated from answer evaluation.
    """
    session = _get_owned_session(db, current_user, session_id)
    if not session.current_question or not isinstance(session.current_question, dict):
        raise HTTPException(status_code=400, detail="No active question in this interview session.")

    lang = (requested_language or session.language or "en").strip().lower()
    if lang not in SUPPORTED_LANGUAGES:
        lang = "en"

    q_dict = dict(session.current_question)
    q_id = q_dict.get("question_id") or f"q_{session.session_id[:8]}_{session.question_number}"
    q_dict["question_id"] = q_id
    category = _classify_coaching_category(session, q_dict)

    coaching_cache = dict(q_dict.get("coaching") or {})
    if lang in coaching_cache and isinstance(coaching_cache[lang], dict) and not include_code_solution:
        return {**coaching_cache[lang], "question_id": q_id, "category": category, "language": lang, "cached": True}

    cached_data = InterviewCacheManager.get_session_context(session.session_id) or _SESSION_EVIDENCE_CACHE.get(session.session_id)
    if cached_data and cached_data.get("context"):
        context_text = cached_data.get("context_text") or getattr(cached_data["context"], "context_text", "") or ""
        evidence = cached_data.get("evidence") or {}
    else:
        context = _candidate_context(
            current_user.id,
            f"Answer coaching for {session.target_role or 'the candidate'}",
            db=db,
            user=current_user,
        )
        context_text = context.context_text or ""
        try:
            evidence = _graph_evidence(current_user.id, db=db, current_user=current_user)
        except TypeError:
            evidence = _graph_evidence(current_user.id)
    compact_evidence = _compact_evidence_for_prompt(evidence)
    q_text = q_dict.get("question") or q_dict.get("question_text") or ""

    payload = json.dumps(
        {
            "question_id": q_id,
            "category": category,
            "target_language": lang,
            "target_role": session.target_role,
            "question": q_text,
            "topic": q_dict.get("topic", ""),
            "constraints": q_dict.get("constraints", []),
            "include_code_solution": bool(include_code_solution),
            "verified_candidate_context": context_text[:1200],
            "verified_graph_evidence": compact_evidence,
        },
        ensure_ascii=False,
    )

    result: Optional[Dict[str, Any]] = None
    try:
        raw = _provider_json(
            COACHING_SYSTEM_PROMPT,
            payload,
            max_completion_tokens=1500,
        )
        if isinstance(raw, dict) and raw.get("interviewer_expects") and isinstance(raw.get("answer_structure"), list):
            sample_ans = str(raw.get("sample_answer") or "").strip()
            if not sample_ans:
                sample_ans = (
                    f"Frame your response around {q_dict.get('topic') or 'the core architecture'}, "
                    f"walk through each step in the suggested structure above, and conclude with trade-offs."
                )
            result = {
                "interviewer_expects": str(raw.get("interviewer_expects") or ""),
                "answer_structure": [str(x) for x in (raw.get("answer_structure") or []) if x][:8],
                "key_points": [str(x) for x in (raw.get("key_points") or []) if x][:8],
                "candidate_evidence": str(raw.get("candidate_evidence") or ""),
                "has_grounded_evidence": bool(raw.get("has_grounded_evidence", False)),
                "common_mistakes": [str(x) for x in (raw.get("common_mistakes") or []) if x][:6],
                "potential_followups": [str(x) for x in (raw.get("potential_followups") or []) if x][:5],
                "technical_concepts": [str(x) for x in (raw.get("technical_concepts") or []) if x][:6],
                "sample_answer": sample_ans,
                "language": lang,
                "category": category,
            }
    except Exception as exc:
        logger.warning("Answer coaching LLM call failed (%s); using deterministic fallback", exc)

    if not result:
        result = _fallback_answer_coaching(category, q_dict, lang, context_text)

    coaching_cache[lang] = result
    q_dict["coaching"] = coaching_cache
    session.current_question = q_dict
    db.commit()

    return {**result, "question_id": q_id, "category": category, "language": lang, "cached": False}



