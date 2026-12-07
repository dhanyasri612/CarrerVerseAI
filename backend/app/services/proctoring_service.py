import logging
from datetime import datetime, timedelta
import uuid
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session
from fastapi import HTTPException, status

from app.models.user import User
from app.models.interview_session import InterviewSession
from app.models.proctoring_event import ProctoringEvent, ProctoringSession
from app.schemas.proctoring import (
    ProctoringAcknowledgeRequest,
    ProctoringConsentRequest,
    ProctoringEventCreateRequest,
    ProctoringEventResponse,
    ProctoringSessionResponse,
    ProctoringSummaryResponse,
    TechnicalProblemReportRequest,
    VALID_PROCTORING_EVENT_TYPES,
)
from app.services.proctoring_policy import (
    VALID_PROCTORING_MODES,
    evaluate_proctoring_event_rule,
    get_proctoring_policy,
)

logger = logging.getLogger(__name__)
_TABLES_ENSURED = False


def _ensure_tables_once() -> None:
    global _TABLES_ENSURED
    if _TABLES_ENSURED:
        return
    try:
        from app.database.database import ensure_proctoring_table

        ensure_proctoring_table()
        _TABLES_ENSURED = True
    except Exception:
        pass


def _event_to_response(record: ProctoringEvent) -> ProctoringEventResponse:
    meta = dict(record.metadata_json or {})
    resp = ProctoringEventResponse.model_validate(record)
    resp.rule_severity = meta.get("rule_severity")
    resp.duration_ms = meta.get("duration_ms")
    resp.acknowledged = bool(meta.get("acknowledged", False))
    ack_ts = meta.get("acknowledged_at")
    if isinstance(ack_ts, str):
        try:
            resp.acknowledged_at = datetime.fromisoformat(ack_ts.replace("Z", "+00:00"))
        except ValueError:
            resp.acknowledged_at = None
    return resp


def _get_owned_session(db: Session, user: User, session_id: str) -> InterviewSession:
    sess = (
        db.query(InterviewSession)
        .filter(
            InterviewSession.session_id == session_id,
            InterviewSession.candidate_id == user.id,
        )
        .first()
    )
    if not sess:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Interview session not found or unauthorized access",
        )
    return sess


def _sanitize_metadata(raw_meta: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Strip unsafe keys (raw image blobs, tokens, passwords) and truncate long strings."""
    if not isinstance(raw_meta, dict):
        return {}
    blocked_keys = {"image", "frame", "screenshot", "raw_frame", "password", "token", "secret", "audio_blob"}
    clean: Dict[str, Any] = {}
    for k, v in list(raw_meta.items())[:20]:
        key_str = str(k)[:64]
        if key_str.lower() in blocked_keys:
            continue
        if isinstance(v, str):
            if v.startswith("data:image/") or v.startswith("data:audio/") or v.startswith("data:video/"):
                continue
            clean[key_str] = v[:300]
        elif isinstance(v, (int, float, bool)) or v is None:
            clean[key_str] = v
        elif isinstance(v, list):
            clean[key_str] = [str(item)[:120] for item in v[:10]]
    return clean


def _get_or_default_policy(db: Session, session_id: str) -> Tuple[Optional[ProctoringSession], Dict[str, Any]]:
    _ensure_tables_once()
    psess = (
        db.query(ProctoringSession)
        .filter(ProctoringSession.session_id == session_id)
        .first()
    )
    if psess and isinstance(psess.policy_snapshot, dict) and psess.policy_snapshot:
        return psess, psess.policy_snapshot
    return psess, get_proctoring_policy(psess.mode if psess else "standard")


def get_all_proctoring_policies() -> Dict[str, Any]:
    """Return centralized policies for all three proctoring modes."""
    return {
        "modes": {mode: get_proctoring_policy(mode) for mode in VALID_PROCTORING_MODES},
    }


def upsert_proctoring_session(
    db: Session,
    current_user: User,
    session_id: str,
    req: ProctoringConsentRequest,
) -> ProctoringSessionResponse:
    """Initialize or update proctoring mode, consent snapshot, device readiness, and retention policy."""
    _ensure_tables_once()
    _get_owned_session(db, current_user, session_id)

    mode = "practice" if req.unproctored_mode else (req.mode or "standard").strip().lower()
    if mode not in VALID_PROCTORING_MODES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported proctoring mode: {mode}",
        )

    policy = get_proctoring_policy(mode, overrides=req.policy_overrides)
    now = datetime.utcnow()
    retention_days = int(policy.get("retention_days", 30))
    device_status = _sanitize_metadata(req.device_status or {})

    # Determine initial monitoring status transparently.
    if mode == "practice":
        monitoring_status = "unproctored"
    else:
        cam_ok = bool(device_status.get("camera_active"))
        mic_ok = bool(device_status.get("mic_active"))
        if (policy.get("camera_required") and not cam_ok) or (policy.get("microphone_required") and not mic_ok):
            monitoring_status = "degraded"
        elif not req.browser_monitoring_consent and not req.camera_consent and not req.mic_consent:
            monitoring_status = "degraded"
        else:
            monitoring_status = "active"

    consent_payload = {
        "mode": mode,
        "camera_consent": bool(req.camera_consent),
        "mic_consent": bool(req.mic_consent),
        "screen_share_consent": bool(req.screen_share_consent),
        "browser_monitoring_consent": bool(req.browser_monitoring_consent),
        "presence_detection_consent": bool(req.presence_detection_consent),
        "multiple_face_consent": bool(req.multiple_face_consent),
        "coding_activity_consent": bool(req.coding_activity_consent),
        "technical_interruption_ack": bool(req.technical_interruption_ack),
        "accommodation_requested": bool(req.accommodation_requested),
        "accommodation_note": (req.accommodation_note or "")[:500] if req.accommodation_note else None,
        "consented_at": now.isoformat() + "Z",
        "consent_version": "2.0",
    }

    existing = (
        db.query(ProctoringSession)
        .filter(ProctoringSession.session_id == session_id)
        .first()
    )
    if existing:
        existing.mode = mode
        existing.policy_snapshot = policy
        existing.consent_json = consent_payload
        existing.monitoring_status = monitoring_status
        existing.device_status_json = device_status
        existing.retention_days = retention_days
        existing.retention_expires_at = now + timedelta(days=retention_days)
        existing.updated_at = now
        psess = existing
    else:
        psess = ProctoringSession(
            session_id=session_id,
            candidate_id=current_user.id,
            mode=mode,
            policy_snapshot=policy,
            consent_json=consent_payload,
            monitoring_status=monitoring_status,
            device_status_json=device_status,
            unavailable_periods_json=[],
            technical_problems_json=[],
            monitoring_started_at=now,
            retention_days=retention_days,
            retention_expires_at=now + timedelta(days=retention_days),
        )
        db.add(psess)

    db.commit()
    db.refresh(psess)
    return ProctoringSessionResponse.model_validate(psess)


def record_proctoring_event(
    db: Session,
    current_user: User,
    session_id: str,
    req: ProctoringEventCreateRequest,
) -> ProctoringEventResponse:
    """
    Records a browser, peripheral, presence, or coding activity telemetry event
    with server-authoritative timestamps, rate limiting, and duplicate debouncing.
    """
    session = _get_owned_session(db, current_user, session_id)

    event_type = req.event_type.strip().lower()
    if event_type not in VALID_PROCTORING_EVENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid proctoring event type: {event_type}",
        )

    psess, policy = _get_or_default_policy(db, session_id)
    now = datetime.utcnow()

    # Flood prevention: return existing duplicate within 500ms for identical event type
    recent_dup = (
        db.query(ProctoringEvent)
        .filter(
            ProctoringEvent.session_id == session_id,
            ProctoringEvent.event_type == event_type,
            ProctoringEvent.created_at >= now - timedelta(milliseconds=500),
        )
        .first()
    )
    if recent_dup:
        return _event_to_response(recent_dup)

    # Sliding-window rate limit per session (60s)
    rate_limit = int((policy.get("thresholds") or {}).get("rate_limit_per_minute", 60))
    events_last_min = (
        db.query(ProctoringEvent)
        .filter(
            ProctoringEvent.session_id == session_id,
            ProctoringEvent.created_at >= now - timedelta(seconds=60),
        )
        .count()
    )
    if events_last_min >= rate_limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Proctoring telemetry rate limit exceeded; please slow down event frequency.",
        )

    prior_warnings = (
        db.query(ProctoringEvent)
        .filter(
            ProctoringEvent.session_id == session_id,
            ProctoringEvent.severity == "warning",
        )
        .count()
    )
    prior_same_type = (
        db.query(ProctoringEvent)
        .filter(
            ProctoringEvent.session_id == session_id,
            ProctoringEvent.event_type == event_type,
        )
        .count()
    )
    prior_interruptions = (
        db.query(ProctoringEvent)
        .filter(
            ProctoringEvent.session_id == session_id,
            ProctoringEvent.event_type.in_(["camera_interrupted", "mic_interrupted", "connection_offline", "permission_revoked"]),
        )
        .count()
    )

    clean_meta = _sanitize_metadata(req.metadata)
    rule_eval = evaluate_proctoring_event_rule(
        policy=policy,
        event_type=event_type,
        prior_warning_count=prior_warnings,
        prior_same_type_count=prior_same_type,
        prior_interruption_count=prior_interruptions,
    )

    severity = rule_eval["severity"]
    rule_severity = rule_eval["rule_severity"]
    action = rule_eval["action_taken"]
    escalation_level = rule_eval["escalation_level"]

    if req.duration_ms is not None:
        clean_meta["duration_ms"] = req.duration_ms
    clean_meta["escalation_level"] = escalation_level
    clean_meta["rule_severity"] = rule_severity
    clean_meta["mode"] = policy.get("mode", "standard")
    clean_meta["warning_number"] = prior_warnings + (1 if severity == "warning" else 0)

    # Update ProctoringSession live device status & unavailable intervals if initialized
    if psess:
        dev = dict(psess.device_status_json or {})
        periods = list(psess.unavailable_periods_json or [])
        if event_type in {"camera_interrupted", "camera_permission_denied"}:
            dev["camera_active"] = False
            periods.append({"type": "camera", "started_at": now.isoformat() + "Z", "ended_at": None, "reason": clean_meta.get("reason", event_type)})
            if psess.mode != "practice":
                psess.monitoring_status = "degraded"
        elif event_type == "camera_restored":
            dev["camera_active"] = True
            for p in reversed(periods):
                if p.get("type") == "camera" and p.get("ended_at") is None:
                    p["ended_at"] = now.isoformat() + "Z"
                    break
            if psess.mode != "practice":
                psess.monitoring_status = "active"
        elif event_type in {"mic_interrupted", "mic_permission_denied"}:
            dev["mic_active"] = False
            periods.append({"type": "microphone", "started_at": now.isoformat() + "Z", "ended_at": None, "reason": clean_meta.get("reason", event_type)})
        elif event_type == "mic_restored":
            dev["mic_active"] = True
            for p in reversed(periods):
                if p.get("type") == "microphone" and p.get("ended_at") is None:
                    p["ended_at"] = now.isoformat() + "Z"
                    break
        elif event_type == "face_detection_unavailable":
            dev["face_detection_available"] = False
            periods.append({"type": "face_detection", "started_at": now.isoformat() + "Z", "ended_at": None, "reason": clean_meta.get("reason", "browser_unsupported")})
        elif event_type == "session_paused":
            psess.monitoring_status = "paused"
            periods.append({"type": "paused", "started_at": now.isoformat() + "Z", "ended_at": None, "reason": "candidate_paused"})
        elif event_type == "session_resumed":
            psess.monitoring_status = "unproctored" if psess.mode == "practice" else "active"
            for p in reversed(periods):
                if p.get("type") == "paused" and p.get("ended_at") is None:
                    p["ended_at"] = now.isoformat() + "Z"
                    break
        elif event_type == "connection_offline":
            periods.append({"type": "network", "started_at": now.isoformat() + "Z", "ended_at": None, "reason": "connection_offline"})
        elif event_type == "connection_online":
            for p in reversed(periods):
                if p.get("type") == "network" and p.get("ended_at") is None:
                    p["ended_at"] = now.isoformat() + "Z"
                    break

        psess.device_status_json = dev
        psess.unavailable_periods_json = periods[-50:]
        psess.updated_at = now

    event_record = ProctoringEvent(
        event_id=str(uuid.uuid4()),
        session_id=session.session_id,
        candidate_id=current_user.id,
        event_type=event_type,
        severity=severity,
        action_taken=action,
        metadata_json=clean_meta,
        created_at=now,
        reviewed=False,
    )

    db.add(event_record)
    db.commit()
    db.refresh(event_record)

    resp = _event_to_response(event_record)
    resp.rule_severity = rule_severity
    resp.warning_count = prior_warnings + (1 if severity == "warning" else 0)
    resp.escalation_level = escalation_level
    resp.warning_message = rule_eval.get("warning_message")
    resp.resolution_hint = rule_eval.get("resolution_hint")
    return resp


def acknowledge_proctoring_warning(
    db: Session,
    current_user: User,
    session_id: str,
    req: ProctoringAcknowledgeRequest,
) -> Dict[str, Any]:
    """Marks a specific warning event (or the latest unacknowledged warning) as acknowledged."""
    _ensure_tables_once()
    _get_owned_session(db, current_user, session_id)
    query = db.query(ProctoringEvent).filter(
        ProctoringEvent.session_id == session_id,
        ProctoringEvent.candidate_id == current_user.id,
    )
    if req.event_id:
        target = query.filter(ProctoringEvent.event_id == req.event_id).first()
    else:
        candidates = (
            query.filter(ProctoringEvent.severity == "warning")
            .order_by(ProctoringEvent.created_at.desc())
            .all()
        )
        target = next((c for c in candidates if not (c.metadata_json or {}).get("acknowledged")), None)

    now = datetime.utcnow()
    if target:
        meta = dict(target.metadata_json or {})
        meta["acknowledged"] = True
        meta["acknowledged_at"] = now.isoformat() + "Z"
        if req.note:
            meta["ack_note"] = req.note[:300]
        target.metadata_json = meta
        db.commit()

    return {
        "session_id": session_id,
        "acknowledged_event_id": target.event_id if target else None,
        "acknowledged_at": now.isoformat() + "Z",
    }


def report_proctoring_technical_issue(
    db: Session,
    current_user: User,
    session_id: str,
    req: TechnicalProblemReportRequest,
) -> Dict[str, Any]:
    """Records a neutral candidate-reported technical or accessibility issue."""
    _ensure_tables_once()
    _ensure_tables_once()
    _get_owned_session(db, current_user, session_id)
    now = datetime.utcnow()
    psess = (
        db.query(ProctoringSession)
        .filter(ProctoringSession.session_id == session_id)
        .first()
    )
    issue_entry = {
        "issue_id": str(uuid.uuid4()),
        "category": req.category.strip().lower()[:60],
        "description": req.description.strip()[:800],
        "reported_at": now.isoformat() + "Z",
    }
    if psess:
        problems = list(psess.technical_problems_json or [])
        problems.append(issue_entry)
        psess.technical_problems_json = problems[-25:]
        psess.updated_at = now

    evt = ProctoringEvent(
        event_id=str(uuid.uuid4()),
        session_id=session_id,
        candidate_id=current_user.id,
        event_type="technical_problem_reported",
        severity="info",
        action_taken="logged",
        metadata_json={
            "category": issue_entry["category"],
            "description": issue_entry["description"],
            "acknowledged": True,
            "acknowledged_at": now.isoformat() + "Z",
        },
        created_at=now,
    )
    db.add(evt)
    db.commit()
    return issue_entry


def delete_proctoring_session_data(
    db: Session,
    current_user: User,
    session_id: str,
) -> Dict[str, Any]:
    """Deletes proctoring telemetry for an owned interview session on candidate request."""
    _ensure_tables_once()
    _ensure_tables_once()
    _get_owned_session(db, current_user, session_id)
    deleted_events = (
        db.query(ProctoringEvent)
        .filter(
            ProctoringEvent.session_id == session_id,
            ProctoringEvent.candidate_id == current_user.id,
        )
        .delete(synchronize_session=False)
    )
    deleted_sessions = (
        db.query(ProctoringSession)
        .filter(
            ProctoringSession.session_id == session_id,
            ProctoringSession.candidate_id == current_user.id,
        )
        .delete(synchronize_session=False)
    )
    db.commit()
    return {
        "session_id": session_id,
        "deleted_events": deleted_events,
        "deleted_sessions": deleted_sessions,
    }


def _availability_label(events: List[ProctoringEvent], consent_flag: Optional[bool], interrupt_type: str, restore_type: str, deny_type: str, device_flag: Optional[bool]) -> str:
    has_denied = any(e.event_type == deny_type for e in events)
    if has_denied:
        return "Permission Denied"
    interrupts = sum(1 for e in events if e.event_type == interrupt_type)
    restores = sum(1 for e in events if e.event_type == restore_type)
    if consent_flag is False and device_flag is False:
        return "Disabled / Optional"
    if interrupts > 0:
        return f"Interrupted ({interrupts}x, {restores}x restored)"
    if device_flag is True:
        return "Available"
    return "Unavailable / Not Enabled" if consent_flag is False else "Not Detected"


def get_session_proctoring_summary(
    db: Session,
    current_user: User,
    session_id: str,
) -> ProctoringSummaryResponse:
    """
    Computes a structured, transparent post-interview proctoring report.
    Strictly decoupled from technical evaluation scores with zero numeric cheating scores.
    """
    session = _get_owned_session(db, current_user, session_id)
    psess, policy = _get_or_default_policy(db, session_id)

    events = (
        db.query(ProctoringEvent)
        .filter(ProctoringEvent.session_id == session_id)
        .order_by(ProctoringEvent.created_at.asc())
        .all()
    )

    timeline = [_event_to_response(e) for e in events]

    mode = (psess.mode if psess else "standard") or "standard"
    is_unproctored = mode == "practice"

    warning_count = sum(1 for e in events if e.severity == "warning")
    interruption_count = sum(
        1 for e in events if e.event_type in {"camera_interrupted", "mic_interrupted", "connection_offline", "screenshare_stopped"}
    )
    fullscreen_interruptions = sum(1 for e in events if e.event_type == "fullscreen_exit")
    tab_switch_events = sum(1 for e in events if e.event_type in {"visibility_hidden", "window_blur"})
    presence_events = sum(1 for e in events if e.event_type == "face_not_detected")
    multiple_face_events = sum(1 for e in events if e.event_type == "multiple_faces_detected")
    coding_activity_events = sum(
        1 for e in events if e.event_type.startswith("editor_")
    )
    technical_interruptions = sum(
        1 for e in events if e.event_type in {"camera_interrupted", "mic_interrupted", "connection_offline", "permission_revoked", "technical_problem_reported"}
    )
    warning_acknowledgements = sum(1 for e in events if bool((e.metadata_json or {}).get("acknowledged")))

    start_time = (psess.monitoring_started_at if psess else None) or session.created_at
    end_time = (psess.monitoring_ended_at if psess else None) or session.completed_at or datetime.utcnow()
    duration_seconds = max(0, int((end_time - start_time).total_seconds())) if start_time and end_time else 0

    unavailable_periods = list(psess.unavailable_periods_json or []) if psess else []
    dev_status = dict(psess.device_status_json or {}) if psess else {}
    consent = dict(psess.consent_json or {}) if psess else {}

    cam_avail = _availability_label(events, consent.get("camera_consent"), "camera_interrupted", "camera_restored", "camera_permission_denied", dev_status.get("camera_active"))
    mic_avail = _availability_label(events, consent.get("mic_consent"), "mic_interrupted", "mic_restored", "mic_permission_denied", dev_status.get("mic_active"))

    # Compute monitoring coverage estimate cleanly based on unavailable intervals / degraded state
    unavailable_ms = sum(int((e.metadata_json or {}).get("duration_ms") or 0) for e in events if e.event_type in {"camera_interrupted", "mic_interrupted", "connection_offline", "visibility_hidden"})
    if is_unproctored:
        coverage_pct = 0.0
    elif duration_seconds > 0:
        coverage_pct = round(max(0.0, min(100.0, 100.0 - ((unavailable_ms / 1000.0) / max(1, duration_seconds)) * 100.0)), 1)
    else:
        coverage_pct = 100.0 if (not psess or psess.monitoring_status == "active") else 60.0

    thresholds = policy.get("thresholds", {})
    tab_thresh = int(thresholds.get("tab_switch_review_threshold", 3))
    tech_thresh = int(thresholds.get("technical_interruption_review_threshold", 3))

    has_incomplete_data = bool(
        is_unproctored
        or (psess and psess.monitoring_status == "degraded")
        or any(e.event_type in {"face_detection_unavailable", "camera_permission_denied", "mic_permission_denied"} for e in events)
        or (policy.get("camera_required") and not dev_status.get("camera_active"))
    )

    if warning_count == 0 and not has_incomplete_data:
        report_status = "No notable events detected"
        outcome = "Verified Normal"
    elif (tab_switch_events >= tab_thresh or multiple_face_events >= 1 or warning_count >= 4 or technical_interruptions >= tech_thresh) and not is_unproctored:
        report_status = "Review recommended"
        outcome = "Multiple Browser Events Recorded (Review Recommended)"
    elif has_incomplete_data:
        report_status = "Incomplete monitoring data"
        outcome = "Practice Mode (Unproctored)" if is_unproctored else "Incomplete Monitoring Data"
    elif warning_count > 0:
        report_status = "Minor interruptions"
        outcome = "Minor Ambiguous Interruptions Noted"
    else:
        report_status = "No notable events detected"
        outcome = "Verified Normal"

    retention_policy = {
        "retention_days": psess.retention_days if psess else int(policy.get("retention_days", 30)),
        "retention_expires_at": (psess.retention_expires_at.isoformat() + "Z") if psess and psess.retention_expires_at else None,
        "local_frame_processing_only": True,
        "continuous_recording": False,
    }

    return ProctoringSummaryResponse(
        session_id=session.session_id,
        candidate_id=current_user.id,
        proctoring_mode=mode,
        unproctored=is_unproctored,
        monitoring_status=(psess.monitoring_status if psess else ("completed" if session.completed_at else "active")),
        interview_start_time=start_time,
        interview_end_time=end_time,
        monitoring_duration_seconds=duration_seconds,
        monitoring_coverage_pct=coverage_pct,
        total_events=len(events),
        warning_count=warning_count,
        interruption_count=interruption_count,
        fullscreen_interruptions=fullscreen_interruptions,
        tab_switch_events=tab_switch_events,
        presence_events=presence_events,
        multiple_face_events=multiple_face_events,
        coding_activity_events=coding_activity_events,
        technical_interruptions=technical_interruptions,
        warning_acknowledgements=warning_acknowledgements,
        camera_availability=cam_avail,
        mic_availability=mic_avail,
        unavailable_periods=unavailable_periods,
        technical_issues_reported=list(psess.technical_problems_json or []) if psess else [],
        consent_summary=consent,
        retention_policy=retention_policy,
        timeline=timeline,
        report_status=report_status,
        policy_outcome=outcome,
        review_status="Automated Check Complete",
    )
