"""
Pydantic schemas for Career Intelligence feature.

CareerIntelligenceReportSchema captures the structured LLM/deterministic output.
All other schemas are for API request/response serialization.
"""
from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field


# ── LLM / deterministic output schema ────────────────────────────────────────

class RoleAlignmentEntry(BaseModel):
    """Readiness assessment for a single candidate role."""
    role: str
    readiness_label: Literal[
        "Strong Evidence", "Developing", "Needs Improvement", "Insufficient Evidence"
    ]
    matching_skills: List[str] = Field(default_factory=list)
    missing_skills: List[str] = Field(default_factory=list)
    evidence: List[str] = Field(default_factory=list)
    next_steps: List[str] = Field(default_factory=list)


class SkillGapEntry(BaseModel):
    """Skill gap details for a single domain/category."""
    skill: str = Field(..., description="Domain name, e.g. 'Data Structures & Algorithms'")
    category: str = Field(..., description="Same as skill; kept for compatibility")
    current_evidence: str
    expected_level: str = Field(..., description="Textual description of benchmark level for target role")
    gap: str = Field(..., description="Gap status: 'On Track' | 'Moderate Gap' | 'Significant Gap'")
    recommended_activity: str
    source: str = Field(..., description="Evidence source(s) used for this assessment")


class RoadmapTask(BaseModel):
    """A single task in the 30/60/90-day plan."""
    day_range: Literal[30, 60, 90]
    description: str
    priority: Literal["High", "Medium", "Low"]
    expected_outcome: str
    related_skill: str
    completed: bool = False


class RecommendationEntry(BaseModel):
    """Evidence-backed career recommendation."""
    type: str = Field(
        ...,
        description=(
            "Recommendation category, e.g. 'skill_improvement', 'project', "
            "'interview_practice', 'dsa', 'resume', 'github', 'role_exploration'"
        ),
    )
    description: str
    why: str = Field(..., description="Explanation grounded in verified evidence")
    evidence: List[str] = Field(default_factory=list, description="Supporting evidence items")
    priority: Literal["High", "Medium", "Low"]
    effort_estimate: str = Field(
        ...,
        description="Clearly labeled time estimate, e.g. 'Estimate: 2–3 weeks (6–8 hrs/week)'",
    )
    next_step: str = Field(..., description="Single, concrete immediate action")


class Roadmap306090(BaseModel):
    tasks: List[RoadmapTask] = Field(default_factory=list)


class CareerIntelligenceReportSchema(BaseModel):
    """
    Full structured report as produced by the analysis pipeline.
    Fields are labeled per information type to avoid conflating
    verified facts with inferences or recommendations.
    """

    # Verified facts from connected CareerVerse data sources
    executive_summary: Dict[str, Any] = Field(
        default_factory=dict,
        description=(
            "verified_fact: High-level overview derived strictly from connected sources. "
            "Keys: overview (str), key_strengths (list), major_development_areas (list), "
            "main_recommendations (list)."
        ),
    )
    verified_facts: List[str] = Field(
        default_factory=list,
        description="verified_fact: Statements directly observable in synced sources.",
    )

    # Role alignment (inference)
    role_alignment: List[RoleAlignmentEntry] = Field(
        default_factory=list,
        description=(
            "inference: Rubric-based readiness labels derived from observed skills and projects. "
            "Not a calibrated probability."
        ),
    )

    # Skill gaps (inference from observed vs. benchmark)
    skill_gaps: List[SkillGapEntry] = Field(
        default_factory=list,
        description="inference: Categorized skill gap breakdown across engineering domains.",
    )

    # Personalized recommendations
    recommendations: List[RecommendationEntry] = Field(
        default_factory=list,
        description="recommendation: Evidence-backed, prioritized actions for the student.",
    )

    # 30/60/90-day plan
    roadmap_30_60_90: Roadmap306090 = Field(
        default_factory=Roadmap306090,
        description="recommendation: Phased development plan. Task completion can be persisted via PATCH.",
    )

    # Conclusions and gaps
    conclusion: str = Field(
        default="",
        description="inference: Synthesized closing statement. Never fabricated.",
    )
    missing_information: List[str] = Field(
        default_factory=list,
        description="missing_information: Sources unavailable or not yet connected.",
    )
    profile_completeness: Dict[str, Any] = Field(
        default_factory=dict,
        description=(
            "verified_fact: Completeness and coverage metrics. "
            "Keys: profile_completeness_pct (float), evidence_coverage_pct (float), "
            "verified_items_count (int), unverified_items_count (int)."
        ),
    )
    limitations: str = Field(
        default="",
        description=(
            "missing_information: Explicit statement of what this report cannot assess "
            "due to unavailable or unverified sources."
        ),
    )


# ── API request / response schemas ───────────────────────────────────────────

class AnalyzeRequest(BaseModel):
    target_role: Optional[str] = Field(None, max_length=150)
    language: Optional[str] = Field("en", max_length=16)


class ReportResponse(BaseModel):
    status: str
    report: Dict[str, Any]


class ReportListResponse(BaseModel):
    status: str
    reports: List[Dict[str, Any]]


class ProfileEvidenceResponse(BaseModel):
    status: str
    evidence: Dict[str, Any]
