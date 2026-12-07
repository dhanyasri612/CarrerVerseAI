"""
Intent Router for CareerVerse Copilot.

Deterministically classifies student prompts into targeted intents and computes
the minimal set of student data sources required to answer accurately without
loading irrelevant modules.
"""

from dataclasses import dataclass, field
import re
from typing import Dict, List, Optional

ALL_SUPPORTED_SOURCES = [
    "dsa_practice",
    "leetcode",
    "hackerrank",
    "interview_studio",
    "learning_studio",
    "learning_roadmap",
    "career_intelligence",
    "career_compass",
    "resume",
    "github",
    "knowledge_graph",
    "chromadb",
]

TOPIC_KEYWORDS = [
    "dynamic programming",
    "dp",
    "sliding window",
    "two pointers",
    "binary search",
    "graph",
    "graphs",
    "tree",
    "trees",
    "bst",
    "linked list",
    "recursion",
    "backtracking",
    "greedy",
    "heap",
    "trie",
    "stack",
    "queue",
    "hash map",
    "arrays",
    "string",
    "sql",
    "database",
    "system design",
    "api",
    "react",
    "python",
    "java",
    "fastapi",
]


@dataclass
class IntentPlan:
    intent: str
    sources: List[str] = field(default_factory=list)
    topic_filters: List[str] = field(default_factory=list)
    target_role_hint: Optional[str] = None
    requires_personal_context: bool = True
    suggested_future_action_types: List[str] = field(default_factory=list)


def _extract_topic_filters(msg_lower: str) -> List[str]:
    found: List[str] = []
    for kw in TOPIC_KEYWORDS:
        if re.search(rf"\b{re.escape(kw)}\b", msg_lower):
            if kw == "dp":
                if "dynamic programming" not in found:
                    found.append("dynamic programming")
            elif kw not in found:
                found.append(kw)
    return found[:6]


def classify_copilot_intent(
    message: str,
    preferred_sources: Optional[List[str]] = None,
    excluded_sources: Optional[List[str]] = None,
    explicit_target_role: Optional[str] = None,
) -> IntentPlan:
    """Routes student queries to only the necessary student records."""
    text = (message or "").strip()
    low = text.lower()
    topics = _extract_topic_filters(low)

    personal_markers = (
        r"\bmy\b", r"\bi\b", r"\bi'm\b", r"\bim\b", r"\bme\b", r"\bam i\b",
        r"\bwhy am i\b", r"\bhow did i\b", r"\bshould i\b", r"\bimprove\b",
        r"\breadiness\b", r"\bresume\b", r"\bgithub\b", r"\brepo\b", r"\brepos\b",
        r"\bleetcode\b", r"\bhackerrank\b", r"\broadmap\b", r"\binterview\b",
        r"\binterviews\b", r"\bprogress\b", r"\bcareer compass\b",
        r"\bcareer intelligence\b", r"\bdsa\b", r"\battempt\b", r"\battempts\b",
        r"\bfeedback\b", r"\bjob\b", r"\brole\b",
    )
    has_personal_ref = any(re.search(pat, low) for pat in personal_markers)

    # Pure conceptual / general knowledge queries with zero personal references
    general_concept_patterns = (
        r"^what is\b",
        r"^explain\b",
        r"^difference between\b",
        r"^how does\b",
        r"^define\b",
    )
    if not has_personal_ref and any(re.search(pat, low) for pat in general_concept_patterns):
        return IntentPlan(
            intent="general_knowledge",
            sources=[],
            topic_filters=topics,
            target_role_hint=explicit_target_role,
            requires_personal_context=False,
        )

    def _add_sources(dst: List[str], items: List[str]) -> None:
        for s in items:
            if s not in dst:
                dst.append(s)

    intent = "career_readiness"
    sources: List[str] = []
    actions: List[str] = []

    asks_dsa = any(k in low for k in ("dynamic programming", "leetcode", "hackerrank", "dsa", "coding practice", "problem solving", "weak in", "attempt"))
    asks_interview = any(k in low for k in ("interview", "mock round", "cyra evaluation", "turn score", "proctoring"))
    asks_resume = any(k in low for k in ("resume", "cv", "bullet point", "ats"))
    asks_github = any(k in low for k in ("github", "repository", "repositories", "repo", "commit", "project architecture"))
    asks_learning = any(k in low for k in ("roadmap", "milestone", "learn next", "study plan", "course", "teaching studio", "lesson"))
    asks_jd = any(k in low for k in ("job description", "jd ", "apply for", "target role", "fit for", "job match"))
    asks_readiness = any(k in low for k in ("ready", "readiness", "career intelligence", "career compass", "skill gap", "overall standing", "strengths", "weaknesses"))

    # Determine primary intent cleanly
    if asks_jd:
        intent = "job_description_analysis"
        _add_sources(sources, ["resume", "github", "dsa_practice", "leetcode", "career_intelligence", "knowledge_graph"])
        _add_sources(actions, ["generate_job_prep_plan", "start_interview"])
    elif asks_dsa and not asks_interview:
        intent = "dsa_weakness"
        _add_sources(sources, ["dsa_practice", "leetcode", "hackerrank", "learning_studio"])
        _add_sources(actions, ["generate_dsa_set", "create_revision_session"])
    elif asks_interview:
        intent = "interview_performance"
        _add_sources(sources, ["interview_studio", "career_intelligence"])
        if asks_dsa:
            _add_sources(sources, ["dsa_practice"])
        _add_sources(actions, ["start_interview", "create_revision_session"])
    elif asks_resume:
        intent = "resume_improvement"
        _add_sources(sources, ["resume", "github", "chromadb", "career_intelligence"])
        _add_sources(actions, ["analyze_github_project", "generate_job_prep_plan"])
    elif asks_github:
        intent = "github_analysis"
        _add_sources(sources, ["github", "knowledge_graph", "resume"])
        _add_sources(actions, ["analyze_github_project"])
    elif asks_learning:
        intent = "learning_recommendation"
        _add_sources(sources, ["learning_roadmap", "learning_studio", "dsa_practice", "chromadb", "knowledge_graph"])
        _add_sources(actions, ["recommend_roadmap_update", "create_revision_session"])
    elif asks_readiness:
        intent = "career_readiness"
        _add_sources(sources, [
            "career_intelligence",
            "career_compass",
            "dsa_practice",
            "leetcode",
            "interview_studio",
            "learning_roadmap",
            "github",
            "knowledge_graph",
        ])
        _add_sources(actions, ["recommend_roadmap_update", "generate_dsa_set"])
    else:
        intent = "career_readiness"
        _add_sources(sources, [
            "career_intelligence",
            "dsa_practice",
            "interview_studio",
            "learning_roadmap",
            "resume",
            "github",
        ])

    # Also include explicitly named modules in multi-module requests without broadening unrelated queries
    if asks_resume:
        _add_sources(sources, ["resume"])
    if asks_github:
        _add_sources(sources, ["github"])
    if asks_dsa:
        _add_sources(sources, ["dsa_practice", "leetcode", "hackerrank"])
    if asks_interview:
        _add_sources(sources, ["interview_studio"])
    if asks_learning:
        _add_sources(sources, ["learning_roadmap", "learning_studio"])
    if asks_readiness:
        _add_sources(sources, ["career_intelligence", "career_compass"])

    # Honor explicit user preferences safely
    if preferred_sources:
        valid_pref = [s for s in preferred_sources if s in ALL_SUPPORTED_SOURCES]
        if valid_pref:
            sources = valid_pref
    if excluded_sources:
        excl = set(excluded_sources)
        sources = [s for s in sources if s not in excl]

    return IntentPlan(
        intent=intent,
        sources=sources,
        topic_filters=topics,
        target_role_hint=explicit_target_role,
        requires_personal_context=bool(sources),
        suggested_future_action_types=actions,
    )
