import pytest
import uuid
from datetime import datetime, timedelta
from fastapi import HTTPException

from app.database.session import SessionLocal
from app.models.user import User
from app.models.interview_session import InterviewSession
from app.models.proctoring_event import ProctoringEvent
from app.schemas.proctoring import (
    ProctoringEventCreateRequest,
    VALID_PROCTORING_EVENT_TYPES,
)
from app.services.proctoring_service import (
    record_proctoring_event,
    get_session_proctoring_summary,
)
from app.services.conversational_interview_service import end_interview_session


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.rollback()
        session.close()


@pytest.fixture
def candidate(db):
    user = db.query(User).first()
    if not user:
        user = User(
            email=f"candidate_{uuid.uuid4().hex[:8]}@example.com",
            name="Candidate One",
            hashed_password="hash",
            role_id=1,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    return user


@pytest.fixture
def other_candidate(db, candidate):
    user = (
        db.query(User)
        .filter(User.id != candidate.id)
        .first()
    )
    if not user:
        user = User(
            email=f"other_{uuid.uuid4().hex[:8]}@example.com",
            name="Candidate Two",
            hashed_password="hash",
            role_id=candidate.role_id or 1,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    return user


@pytest.fixture
def active_session(db, candidate):
    sess = InterviewSession(
        session_id=str(uuid.uuid4()),
        candidate_id=candidate.id,
        target_role="Full Stack Engineer",
        interview_mode="github",
        status="active",
        created_at=datetime.utcnow(),
    )
    db.add(sess)
    db.commit()
    db.refresh(sess)
    return sess


def test_record_proctoring_event_success(db, candidate, active_session):
    req = ProctoringEventCreateRequest(
        event_type="visibility_hidden",
        duration_ms=1200,
        metadata={"cause": "user switched browser tab"},
    )
    res = record_proctoring_event(db, candidate, active_session.session_id, req)
    assert res.session_id == active_session.session_id
    assert res.candidate_id == candidate.id
    assert res.event_type == "visibility_hidden"
    assert res.severity == "warning"
    assert res.action_taken == "warning_issued"
    assert res.metadata_json.get("duration_ms") == 1200


def test_record_proctoring_event_candidate_isolation(db, other_candidate, active_session):
    req = ProctoringEventCreateRequest(
        event_type="window_blur",
    )
    with pytest.raises(HTTPException) as exc:
        record_proctoring_event(db, other_candidate, active_session.session_id, req)
    assert exc.value.status_code == 404


def test_record_proctoring_event_invalid_type(db, candidate, active_session):
    req = ProctoringEventCreateRequest(
        event_type="suspicious_ai_detected",
    )
    with pytest.raises(HTTPException) as exc:
        record_proctoring_event(db, candidate, active_session.session_id, req)
    assert exc.value.status_code == 400
    assert "Invalid proctoring event type" in exc.value.detail


def test_record_proctoring_event_flood_debouncing(db, candidate, active_session):
    req = ProctoringEventCreateRequest(
        event_type="fullscreen_exit",
    )
    # First record
    res1 = record_proctoring_event(db, candidate, active_session.session_id, req)
    # Immediate duplicate within 500ms
    res2 = record_proctoring_event(db, candidate, active_session.session_id, req)
    assert res1.event_id == res2.event_id

    # Verify only 1 record exists in DB
    events = (
        db.query(ProctoringEvent)
        .filter(ProctoringEvent.session_id == active_session.session_id)
        .all()
    )
    assert len(events) == 1


def test_get_session_proctoring_summary_decoupled_from_technical_scores(db, candidate, active_session):
    # Add a normal event and a warning event
    e1 = ProctoringEventCreateRequest(event_type="fullscreen_enter")
    record_proctoring_event(db, candidate, active_session.session_id, e1)

    e2 = ProctoringEventCreateRequest(event_type="window_blur")
    record_proctoring_event(db, candidate, active_session.session_id, e2)

    summary = get_session_proctoring_summary(db, candidate, active_session.session_id)
    assert summary.session_id == active_session.session_id
    assert summary.total_events == 2
    assert summary.warning_count == 1
    assert "Ambiguous Interruptions" in summary.policy_outcome or "Verified Normal" in summary.policy_outcome
    assert "Technical evaluation is kept strictly independent" in summary.disclaimer


def test_end_interview_session_lifecycle(db, candidate, active_session):
    # Session is active initially
    assert active_session.status == "active"
    assert active_session.completed_at is None

    # Explicitly end session early
    res = end_interview_session(db, candidate, active_session.session_id)
    assert res.status == "ended_early"
    assert res.completed_at is not None

    # Refresh from db
    db.refresh(active_session)
    assert active_session.status == "ended_early"
    assert active_session.completed_at is not None


def test_api_proctoring_endpoints(candidate, active_session):
    from fastapi.testclient import TestClient
    from app.main import app
    from app.core.dependencies import get_current_user

    app.dependency_overrides[get_current_user] = lambda: candidate
    client = TestClient(app)
    try:
        # POST proctoring event
        post_resp = client.post(
            f"/ai/career/interview/session/{active_session.session_id}/proctoring/events",
            json={"event_type": "visibility_hidden", "duration_ms": 500, "metadata": {"tab": "switched"}},
        )
        assert post_resp.status_code == 200
        event_data = post_resp.json()
        assert event_data["event_type"] == "visibility_hidden"
        assert event_data["severity"] == "warning"

        # GET proctoring summary
        summary_resp = client.get(
            f"/ai/career/interview/session/{active_session.session_id}/proctoring/summary"
        )
        assert summary_resp.status_code == 200
        summary_data = summary_resp.json()
        assert summary_data["session_id"] == active_session.session_id
        assert summary_data["warning_count"] >= 1
        assert "Ambiguous Interruptions" in summary_data["policy_outcome"] or "Verified Normal" in summary_data["policy_outcome"]

        # POST end session early
        end_resp = client.post(
            f"/ai/career/interview/session/{active_session.session_id}/end"
        )
        assert end_resp.status_code == 200
        assert end_resp.json()["status"] == "ended_early"
    finally:
        app.dependency_overrides.clear()


def test_proctoring_three_modes_consent_sanitization_rate_limit_and_reports(db, candidate, other_candidate):
    from fastapi.testclient import TestClient
    from app.main import app
    from app.core.dependencies import get_current_user
    from app.schemas.proctoring import ProctoringConsentRequest

    def _new_session():
        s = InterviewSession(
            session_id=str(uuid.uuid4()),
            candidate_id=candidate.id,
            target_role="Backend Engineer",
            interview_mode="dsa",
            status="active",
            created_at=datetime.utcnow(),
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        return s

    app.dependency_overrides[get_current_user] = lambda: candidate
    client = TestClient(app)
    try:
        # 1. Policies endpoint returns practice, standard, strict
        pol_res = client.get("/ai/career/interview/proctoring/policies")
        assert pol_res.status_code == 200
        modes = pol_res.json()["modes"]
        assert set(modes.keys()) == {"practice", "standard", "strict"}
        assert modes["practice"]["camera_required"] is False
        assert modes["practice"]["allow_pause_resume"] is True
        assert modes["strict"]["camera_required"] is True
        assert modes["strict"]["multiple_face_detection_enabled"] is True

        # 2. Practice Mode -> pause/resume, tab switch stays informational, Incomplete/Unproctored status
        s_practice = _new_session()
        init_p = client.post(
            f"/ai/career/interview/session/{s_practice.session_id}/proctoring/session",
            json=ProctoringConsentRequest(mode="practice", unproctored_mode=True).model_dump(),
        )
        assert init_p.status_code == 200
        assert init_p.json()["mode"] == "practice"
        assert client.post(
            f"/ai/career/interview/session/{s_practice.session_id}/proctoring/events",
            json={"event_type": "session_paused"},
        ).status_code == 200
        ev_tab = client.post(
            f"/ai/career/interview/session/{s_practice.session_id}/proctoring/events",
            json={"event_type": "visibility_hidden"},
        )
        assert ev_tab.status_code == 200
        assert ev_tab.json()["severity"] == "info"
        assert ev_tab.json()["action_taken"] == "logged"
        sum_p = client.get(f"/ai/career/interview/session/{s_practice.session_id}/proctoring/summary").json()
        assert sum_p["unproctored"] is True
        assert sum_p["report_status"] == "Incomplete monitoring data"

        # 3. Standard Mode clean -> No notable events detected
        s_std = _new_session()
        client.post(
            f"/ai/career/interview/session/{s_std.session_id}/proctoring/session",
            json=ProctoringConsentRequest(
                mode="standard",
                camera_consent=True,
                mic_consent=True,
                browser_monitoring_consent=True,
                device_status={"camera_active": True, "mic_active": True},
            ).model_dump(),
        )
        sum_std = client.get(f"/ai/career/interview/session/{s_std.session_id}/proctoring/summary").json()
        assert sum_std["report_status"] == "No notable events detected"

        # 4. Strict Mode -> coding events, repeated tab switches, multiple faces, sanitize raw frames, ack, tech issue
        s_strict = _new_session()
        client.post(
            f"/ai/career/interview/session/{s_strict.session_id}/proctoring/session",
            json=ProctoringConsentRequest(
                mode="strict",
                camera_consent=True,
                mic_consent=True,
                browser_monitoring_consent=True,
                presence_detection_consent=True,
                multiple_face_consent=True,
                coding_activity_consent=True,
                device_status={"camera_active": True, "mic_active": True},
                policy_overrides={"thresholds": {"rate_limit_per_minute": 10}},
            ).model_dump(),
        )
        # Verify raw frame / secret stripping
        paste_ev = client.post(
            f"/ai/career/interview/session/{s_strict.session_id}/proctoring/events",
            json={
                "event_type": "editor_paste",
                "metadata": {
                    "chars": 42,
                    "raw_frame": "should_be_stripped",
                    "thumb": "data:image/png;base64,ABC",
                },
            },
        )
        assert paste_ev.status_code == 200
        assert paste_ev.json()["rule_severity"] == "informational"
        assert "raw_frame" not in paste_ev.json()["metadata_json"]
        assert "thumb" not in paste_ev.json()["metadata_json"]

        # Multi-face + tab switch + ack + tech issue
        mf_ev = client.post(
            f"/ai/career/interview/session/{s_strict.session_id}/proctoring/events",
            json={"event_type": "multiple_faces_detected", "duration_ms": 2000},
        )
        assert mf_ev.status_code == 200
        mf_id = mf_ev.json()["event_id"]

        ack_res = client.post(
            f"/ai/career/interview/session/{s_strict.session_id}/proctoring/acknowledge",
            json={"event_id": mf_id, "note": "Background family member walked by"},
        )
        assert ack_res.status_code == 200
        assert ack_res.json()["acknowledged_event_id"] == mf_id

        issue_res = client.post(
            f"/ai/career/interview/session/{s_strict.session_id}/proctoring/technical-issue",
            json={"category": "accessibility", "description": "Using screen reader focus shortcuts"},
        )
        assert issue_res.status_code == 200

        sum_strict = client.get(f"/ai/career/interview/session/{s_strict.session_id}/proctoring/summary").json()
        assert sum_strict["report_status"] == "Review recommended"
        assert sum_strict["coding_activity_events"] >= 1
        assert sum_strict["multiple_face_events"] == 1
        assert sum_strict["warning_acknowledgements"] >= 1
        assert len(sum_strict["technical_issues_reported"]) == 1

        # Rate limit enforcement (> 10 events/min configured in policy_overrides above)
        for etype in [
            "editor_focus",
            "editor_blur",
            "editor_run",
            "editor_submit",
            "editor_language_change",
            "fullscreen_enter",
            "fullscreen_exit",
            "window_focus",
        ]:
            client.post(
                f"/ai/career/interview/session/{s_strict.session_id}/proctoring/events",
                json={"event_type": etype},
            )
        rl_res = client.post(
            f"/ai/career/interview/session/{s_strict.session_id}/proctoring/events",
            json={"event_type": "editor_code_change"},
        )
        assert rl_res.status_code == 429

        # Ownership check & Candidate deletion
        app.dependency_overrides[get_current_user] = lambda: other_candidate
        assert client.get(f"/ai/career/interview/session/{s_strict.session_id}/proctoring/summary").status_code == 404
        assert client.delete(f"/ai/career/interview/session/{s_strict.session_id}/proctoring").status_code == 404

        app.dependency_overrides[get_current_user] = lambda: candidate
        del_res = client.delete(f"/ai/career/interview/session/{s_strict.session_id}/proctoring")
        assert del_res.status_code == 200
        assert del_res.json()["deleted_events"] >= 1
    finally:
        app.dependency_overrides.clear()


