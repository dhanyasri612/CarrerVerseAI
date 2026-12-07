"""
Career Intelligence Router
Provides evidence-based career report generation, history, PDF download, and 30/60/90-day plan tracking.
"""
import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database.session import get_db
from app.models.career_intelligence import CareerIntelligenceReport
from app.models.user import User
from app.services.career_intelligence_pdf import render_career_report_pdf
from app.services.career_intelligence_service import (
    collect_profile_evidence,
    generate_career_intelligence_report,
    serialize_report_detail,
    serialize_report_summary,
    toggle_report_share,
    update_plan_task_progress,
)

logger = logging.getLogger("careerverse.career_intelligence.router")

router = APIRouter(prefix="/career-intelligence", tags=["Career Intelligence"])

SUPPORTED_ROLES = [
    "Software Engineer",
    "Backend Developer",
    "Frontend Developer",
    "Full-Stack Developer",
    "Data Engineer",
    "AI/ML Engineer",
    "DevOps Engineer",
]
SUPPORTED_LANGUAGES = ["en", "ta", "hi", "te", "mr", "kn"]


class GenerateReportRequest(BaseModel):
    target_role: Optional[str] = Field(None, max_length=150)
    language: Optional[str] = Field("en", max_length=16)
    analysis_focus: Optional[str] = Field("comprehensive", max_length=64)


class PlanTaskUpdate(BaseModel):
    task_id: str = Field(..., max_length=64)
    completed: bool


class ShareToggle(BaseModel):
    enable: bool


# ─── Profile Evidence ────────────────────────────────────────────────────────

@router.get(
    "/profile-evidence",
    status_code=status.HTTP_200_OK,
    summary="Collect evidence across all connected CareerVerse sources",
)
def get_profile_evidence(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """
    Returns normalized, source-attributed evidence from Resume, GitHub, LeetCode,
    HackerRank, Mock Interviews, and Learning Roadmap.
    Missing sources are explicitly flagged as unavailable — no data is fabricated.
    """
    try:
        evidence = collect_profile_evidence(db, current_user)
        evidence.pop("skill_names_lower", None)
        return {"status": "ok", "evidence": evidence}
    except Exception as exc:
        logger.exception("profile-evidence failed for user %s", current_user.id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to collect profile evidence: {exc}",
        )


# ─── Report Generation ───────────────────────────────────────────────────────

@router.post(
    "/analyze",
    status_code=status.HTTP_201_CREATED,
    summary="Generate and persist a full evidence-backed Career Intelligence Report",
)
def analyze(
    body: GenerateReportRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """
    Collects real profile evidence, evaluates role readiness, scores skill gaps,
    generates evidence-backed recommendations, builds a 30/60/90-day plan,
    optionally enriches executive summary via Groq LLM, and persists the report.
    Never invents or fabricates student data.
    """
    try:
        row = generate_career_intelligence_report(
            db=db,
            user=current_user,
            target_role=(body.target_role or "").strip() or None,
            language=(body.language or "en").strip().lower(),
            analysis_focus=(body.analysis_focus or "comprehensive").strip().lower(),
        )
        return {"status": "created", "report": serialize_report_detail(row)}
    except Exception as exc:
        logger.exception("Career intelligence analyze failed for user %s", current_user.id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Report generation failed: {exc}",
        )


# ─── Overview ───────────────────────────────────────────────────────────────

@router.get(
    "/overview",
    status_code=status.HTTP_200_OK,
    summary="Return most recent report summary and profile sync status",
)
def get_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """
    Returns the most recent Career Intelligence report summary (if any) alongside
    the current profile sync status. Returns 200 with an empty state if no reports exist.
    """
    latest = (
        db.query(CareerIntelligenceReport)
        .filter(CareerIntelligenceReport.user_id == current_user.id)
        .order_by(CareerIntelligenceReport.created_at.desc())
        .first()
    )
    try:
        evidence = collect_profile_evidence(db, current_user)
        sync_status = {
            "available_sources": evidence.get("available_sources", []),
            "unavailable_sources": evidence.get("unavailable_sources", []),
            "profile_completeness_pct": evidence.get("profile_completeness_pct", 0),
            "evidence_coverage_pct": evidence.get("evidence_coverage_pct", 0),
            "last_synced_at": evidence.get("last_synced_at"),
        }
    except Exception:
        sync_status = {}

    return {
        "status": "ok",
        "has_reports": bool(latest),
        "latest_report": serialize_report_summary(latest) if latest else None,
        "profile_sync": sync_status,
        "supported_roles": SUPPORTED_ROLES,
        "supported_languages": SUPPORTED_LANGUAGES,
    }


# ─── Report History ──────────────────────────────────────────────────────────

@router.get(
    "/reports",
    status_code=status.HTTP_200_OK,
    summary="List all Career Intelligence reports for the authenticated user",
)
def list_reports(
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    rows = (
        db.query(CareerIntelligenceReport)
        .filter(CareerIntelligenceReport.user_id == current_user.id)
        .order_by(CareerIntelligenceReport.created_at.desc())
        .limit(limit)
        .all()
    )
    return {"status": "ok", "reports": [serialize_report_summary(r) for r in rows]}


@router.get(
    "/reports/{report_id}",
    status_code=status.HTTP_200_OK,
    summary="Get a specific Career Intelligence report (owner-only)",
)
def get_report(
    report_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    row = _get_owned_report(db, report_id, current_user.id)
    return {"status": "ok", "report": serialize_report_detail(row)}


@router.get(
    "/shared/{share_token}",
    status_code=status.HTTP_200_OK,
    summary="View a shared Career Intelligence report (no auth required)",
)
def get_shared_report(
    share_token: str,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    row = (
        db.query(CareerIntelligenceReport)
        .filter(
            CareerIntelligenceReport.share_token == share_token,
            CareerIntelligenceReport.is_shared == True,  # noqa: E712
        )
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Shared report not found or no longer public.")
    # Return summary-only to protect sensitive profile details
    data = serialize_report_summary(row)
    rj = row.report_json or {}
    data["executive_summary"] = rj.get("executive_summary") or {}
    data["conclusion"] = rj.get("conclusion") or ""
    data["target_role"] = row.target_role
    return {"status": "ok", "report": data}


# ─── PDF Download ────────────────────────────────────────────────────────────

@router.get(
    "/reports/{report_id}/download",
    status_code=status.HTTP_200_OK,
    summary="Download a Career Intelligence report as a branded multi-page PDF",
)
def download_report_pdf(
    report_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    row = _get_owned_report(db, report_id, current_user.id)
    try:
        pdf_bytes = render_career_report_pdf(serialize_report_detail(row))
    except Exception as exc:
        logger.exception("PDF generation failed for report %s", report_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"PDF generation failed: {exc}",
        )
    safe_role = "".join(c if c.isalnum() else "_" for c in (row.target_role or "career"))
    filename = f"careerverse_{safe_role}_{row.created_at.strftime('%Y%m%d')}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ─── JSON Export ─────────────────────────────────────────────────────────────

@router.get(
    "/reports/{report_id}/export",
    status_code=status.HTTP_200_OK,
    summary="Export a Career Intelligence report as structured JSON",
)
def export_report_json(
    report_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    row = _get_owned_report(db, report_id, current_user.id)
    return {"status": "ok", "report": serialize_report_detail(row)}


# ─── 30/60/90-Day Plan Progress ──────────────────────────────────────────────

@router.patch(
    "/reports/{report_id}/plan-task",
    status_code=status.HTTP_200_OK,
    summary="Mark or unmark a 30/60/90-day plan task as completed",
)
def update_plan_task(
    report_id: str,
    body: PlanTaskUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    row = update_plan_task_progress(db, current_user, report_id, body.task_id, body.completed)
    if not row:
        raise HTTPException(status_code=404, detail="Report not found.")
    return {"status": "ok", "plan_progress": row.plan_progress}


# ─── Report Sharing ──────────────────────────────────────────────────────────

@router.post(
    "/reports/{report_id}/share",
    status_code=status.HTTP_200_OK,
    summary="Enable or disable public sharing of a Career Intelligence report",
)
def share_report(
    report_id: str,
    body: ShareToggle,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    row = toggle_report_share(db, current_user, report_id, body.enable)
    if not row:
        raise HTTPException(status_code=404, detail="Report not found.")
    return {
        "status": "ok",
        "is_shared": row.is_shared,
        "share_token": row.share_token if row.is_shared else None,
    }


# ─── Helper ──────────────────────────────────────────────────────────────────

def _get_owned_report(
    db: Session, report_id: str, user_id: int
) -> CareerIntelligenceReport:
    row = (
        db.query(CareerIntelligenceReport)
        .filter(
            CareerIntelligenceReport.id == report_id,
            CareerIntelligenceReport.user_id == user_id,
        )
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Report not found.")
    return row
