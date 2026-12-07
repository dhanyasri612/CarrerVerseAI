"""
Centralized AI Interview Proctoring Policy & Rule Engine.

Defines the three supported modes (`practice`, `standard`, `strict`), transparent privacy
and retention disclosures, event classification rules, and neutral human-review outcomes.
"""

from copy import deepcopy
from typing import Any, Dict, Tuple


VALID_PROCTORING_MODES = ("practice", "standard", "strict")


PRIVACY_DISCLOSURE: Dict[str, Any] = {
    "what_is_monitored": [
        "Browser tab visibility and window focus changes during active interview rounds (when enabled).",
        "Fullscreen entry/exit transitions (when enabled by mode policy).",
        "Camera and microphone connection availability and track interruption events (when consented).",
        "On-device candidate presence / face count signals via browser APIs when supported and consented.",
        "Coding workbench interactions (editor focus, language switches, run/submit events, and optional paste telemetry) during coding rounds.",
    ],
    "why_monitored": (
        "Proctoring signals provide transparent session context and detect technical interruptions "
        "(such as accidental disconnects or browser switches). Technical evaluation remains strictly independent."
    ),
    "processing_and_recording": (
        "Camera video is analyzed locally in your browser when supported. "
        "CareerVerse does NOT record continuous video or audio streams and never uploads raw webcam frames "
        "for routine presence detection, facial recognition, or emotion inference."
    ),
    "what_is_stored": (
        "Only structured telemetry timestamps, mode policy snapshots, consent choices, device availability "
        "states, warning acknowledgements, and candidate-reported technical notes are stored."
    ),
    "technical_interruption_policy": (
        "Temporary camera, microphone, or network interruptions prompt non-punitive recovery actions. "
        "Candidates are never automatically failed for hardware, lighting, accessibility software, or network issues."
    ),
}


DEFAULT_PROCTORING_POLICIES: Dict[str, Dict[str, Any]] = {
    "practice": {
        "mode": "practice",
        "label": "Practice Mode",
        "tagline": "Low-pressure skill building with full control",
        "description": "Camera and microphone are optional. Pause/resume freely with no punitive scoring or strict tab restrictions.",
        "camera_required": False,
        "microphone_required": False,
        "fullscreen_required": False,
        "tab_monitoring_enabled": False,
        "presence_detection_enabled": False,
        "multiple_face_detection_enabled": False,
        "coding_activity_tracking_enabled": False,
        "clipboard_restricted": False,
        "allow_pause_resume": True,
        "punitive_scoring": False,
        "retention_days": 7,
        "thresholds": {
            "no_face_duration_ms": 0,
            "tab_switch_review_threshold": 999,
            "repeated_warning_threshold": 999,
            "technical_interruption_review_threshold": 5,
            "rate_limit_per_minute": 60,
        },
        "event_severities": {
            "visibility_hidden": "informational",
            "window_blur": "informational",
            "fullscreen_exit": "informational",
            "editor_focus": "informational",
            "editor_blur": "informational",
            "editor_paste": "informational",
        },
    },
    "standard": {
        "mode": "standard",
        "label": "Standard Interview",
        "tagline": "Balanced verification with transparent event log",
        "description": "Verifies camera/mic when consented, monitors tab visibility and fullscreen exits, and produces a neutral post-interview summary.",
        "camera_required": False,
        "microphone_required": False,
        "fullscreen_required": False,
        "tab_monitoring_enabled": True,
        "presence_detection_enabled": True,
        "multiple_face_detection_enabled": False,
        "coding_activity_tracking_enabled": True,
        "clipboard_restricted": False,
        "allow_pause_resume": False,
        "punitive_scoring": False,
        "retention_days": 30,
        "thresholds": {
            "no_face_duration_ms": 8000,
            "tab_switch_review_threshold": 3,
            "repeated_warning_threshold": 2,
            "technical_interruption_review_threshold": 3,
            "rate_limit_per_minute": 60,
        },
        "event_severities": {
            "visibility_hidden": "low",
            "visibility_hidden_repeated": "medium",
            "window_blur": "low",
            "fullscreen_exit": "low",
            "camera_interrupted": "medium",
            "mic_interrupted": "medium",
            "connection_offline": "medium",
            "permission_revoked": "medium",
            "face_not_detected": "low",
            "multiple_faces_detected": "medium",
            "editor_focus": "informational",
            "editor_blur": "informational",
            "editor_paste": "informational",
            "editor_code_change": "informational",
            "editor_language_change": "informational",
            "editor_run": "informational",
            "editor_submit": "informational",
        },
    },
    "strict": {
        "mode": "strict",
        "label": "Strict Assessment",
        "tagline": "Full readiness checks, presence & coding activity audit",
        "description": "Requires camera, microphone, and fullscreen by policy (with accessibility accommodations), enables presence & multiple-face checks, and logs coding workbench events.",
        "camera_required": True,
        "microphone_required": True,
        "fullscreen_required": True,
        "tab_monitoring_enabled": True,
        "presence_detection_enabled": True,
        "multiple_face_detection_enabled": True,
        "coding_activity_tracking_enabled": True,
        "clipboard_restricted": True,
        "allow_pause_resume": False,
        "punitive_scoring": False,
        "retention_days": 30,
        "thresholds": {
            "no_face_duration_ms": 5000,
            "tab_switch_review_threshold": 2,
            "repeated_warning_threshold": 2,
            "technical_interruption_review_threshold": 3,
            "rate_limit_per_minute": 90,
        },
        "event_severities": {
            "visibility_hidden": "low",
            "visibility_hidden_repeated": "medium",
            "window_blur": "low",
            "fullscreen_exit": "medium",
            "camera_interrupted": "medium",
            "mic_interrupted": "medium",
            "connection_offline": "medium",
            "permission_revoked": "medium",
            "face_not_detected": "medium",
            "multiple_faces_detected": "medium",
            "editor_focus": "informational",
            "editor_blur": "informational",
            "editor_paste": "informational",
            "editor_code_change": "informational",
            "editor_language_change": "informational",
            "editor_run": "informational",
            "editor_submit": "informational",
        },
    },
}


WARNING_GUIDANCE: Dict[str, Tuple[str, str]] = {
    "visibility_hidden": (
        "You switched away from the interview tab.",
        "Keep this interview tab open until you finish or pause (if allowed).",
    ),
    "window_blur": (
        "The interview window lost focus briefly.",
        "Click inside the Interview Studio window to continue.",
    ),
    "fullscreen_exit": (
        "You exited fullscreen mode. Return to the interview to continue.",
        "Click Re-enter Fullscreen in the top bar or Proctoring Monitor.",
    ),
    "camera_interrupted": (
        "Your camera was disconnected. Please reconnect it.",
        "Check your webcam connection or click Reconnect Camera in the Proctoring Monitor.",
    ),
    "mic_interrupted": (
        "Your microphone is unavailable.",
        "Check microphone permissions/input device or switch to text responses while reconnecting.",
    ),
    "permission_revoked": (
        "A media permission was changed or revoked by the browser.",
        "Re-enable camera/microphone permission in your browser site settings and retry.",
    ),
    "face_not_detected": (
        "We could not detect your presence for a short period. Please check your camera.",
        "Ensure your face is visible and adequately lit, or report a camera issue if hardware is limited.",
    ),
    "multiple_faces_detected": (
        "Multiple faces were detected. Please ensure you are completing the assessment alone.",
        "Confirm you are in a private space; accidental background movement is reviewed neutrally.",
    ),
    "connection_offline": (
        "Your internet connection was interrupted.",
        "Your progress is preserved locally; stay on this page while reconnecting.",
    ),
}


def get_proctoring_policy(mode: str | None = "standard", overrides: Dict[str, Any] | None = None) -> Dict[str, Any]:
    """Return a clean deep copy of the policy configuration for the requested mode."""
    normalized = (mode or "standard").strip().lower()
    if normalized not in DEFAULT_PROCTORING_POLICIES:
        normalized = "standard"
    policy = deepcopy(DEFAULT_PROCTORING_POLICIES[normalized])
    if overrides and isinstance(overrides, dict):
        for key in (
            "camera_required",
            "microphone_required",
            "fullscreen_required",
            "tab_monitoring_enabled",
            "presence_detection_enabled",
            "multiple_face_detection_enabled",
            "coding_activity_tracking_enabled",
            "clipboard_restricted",
            "allow_pause_resume",
            "retention_days",
        ):
            if key in overrides and overrides[key] is not None:
                policy[key] = overrides[key]
        if isinstance(overrides.get("thresholds"), dict):
            policy["thresholds"].update(overrides["thresholds"])
    policy["privacy_disclosure"] = {
        **PRIVACY_DISCLOSURE,
        "retention_summary": f"Telemetry records are retained for {policy['retention_days']} days and can be deleted early upon request.",
    }
    return policy


def evaluate_proctoring_event_rule(
    policy: Dict[str, Any],
    event_type: str,
    prior_warning_count: int,
    prior_same_type_count: int,
    prior_interruption_count: int,
) -> Dict[str, Any]:
    """
    Evaluate an incoming telemetry event against centralized rules.

    Returns both:
      - `severity`: legacy compatible ("info" | "warning") so existing callers & tests remain intact
      - `rule_severity`: fine-grained neutral classification ("informational" | "low" | "medium" | "review_recommended")
      - `action_taken`: ("logged" | "warning_issued" | "reconnect_prompt" | "paused" | "restored")
      - `escalation_level`: ("normal" | "notice" | "repeated_warning" | "session_flagged" | "technical_interruption" | "paused")
      - `warning_message`, `resolution_hint`
    """
    mode = policy.get("mode", "standard")
    thresholds = policy.get("thresholds", {})
    event_map = policy.get("event_severities", {})

    warning_events = {"visibility_hidden", "window_blur", "fullscreen_exit", "face_not_detected", "multiple_faces_detected"}
    interruption_events = {"camera_interrupted", "mic_interrupted", "connection_offline", "permission_revoked", "camera_permission_denied", "mic_permission_denied"}
    restoration_events = {"face_restored", "camera_restored", "mic_restored", "connection_online", "visibility_visible", "window_focus", "fullscreen_enter", "session_resumed"}
    informational_events = {
        "timing_anomaly",
        "face_detection_unavailable",
        "editor_focus",
        "editor_blur",
        "editor_paste",
        "editor_code_change",
        "editor_language_change",
        "editor_run",
        "editor_submit",
        "warning_acknowledged",
        "technical_problem_reported",
        "screenshare_started",
        "screenshare_stopped",
    }

    severity = "info"
    rule_severity = event_map.get(event_type, "informational")
    action_taken = "logged"
    escalation_level = "normal"

    # Practice mode never applies punitive warnings/escalations.
    if mode == "practice":
        if event_type == "session_paused":
            action_taken = "paused"
            escalation_level = "paused"
        elif event_type in restoration_events:
            action_taken = "restored"
        elif event_type in interruption_events:
            action_taken = "reconnect_prompt"
            escalation_level = "technical_interruption"
            rule_severity = "low"
        msg, hint = WARNING_GUIDANCE.get(event_type, ("", ""))
        return {
            "severity": severity,
            "rule_severity": rule_severity,
            "action_taken": action_taken,
            "escalation_level": escalation_level,
            "warning_message": msg if event_type in interruption_events else None,
            "resolution_hint": hint if event_type in interruption_events else None,
        }

    if event_type in warning_events:
        severity = "warning"
        action_taken = "warning_issued"
        curr_warning_num = prior_warning_count + 1
        if event_type == "visibility_hidden" and prior_same_type_count >= 1:
            rule_severity = event_map.get("visibility_hidden_repeated", "medium")

        if curr_warning_num == 1:
            escalation_level = "notice"
        elif curr_warning_num <= 3:
            escalation_level = "repeated_warning"
            if rule_severity == "low":
                rule_severity = "medium"
        else:
            escalation_level = "session_flagged"
            rule_severity = "review_recommended"
    elif event_type in interruption_events:
        severity = "warning"
        action_taken = "reconnect_prompt"
        escalation_level = "technical_interruption"
        tech_thresh = int(thresholds.get("technical_interruption_review_threshold", 3))
        if prior_interruption_count + 1 >= tech_thresh:
            rule_severity = "review_recommended"
        else:
            rule_severity = event_map.get(event_type, "medium")
    elif event_type == "session_paused":
        severity = "warning"
        action_taken = "paused"
        escalation_level = "paused"
        rule_severity = "low"
    elif event_type in restoration_events:
        severity = "info"
        action_taken = "restored"
        escalation_level = "normal"
        rule_severity = "informational"
    elif event_type in informational_events:
        severity = "info"
        action_taken = "logged"
        escalation_level = "normal"
        rule_severity = event_map.get(event_type, "informational")

    msg, hint = WARNING_GUIDANCE.get(event_type, ("", ""))
    return {
        "severity": severity,
        "rule_severity": rule_severity,
        "action_taken": action_taken,
        "escalation_level": escalation_level,
        "warning_message": msg or None,
        "resolution_hint": hint or None,
    }
