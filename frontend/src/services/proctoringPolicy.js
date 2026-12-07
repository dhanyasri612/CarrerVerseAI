/**
 * Centralized AI Interview Proctoring Policy & Configuration Service.
 * Single source of truth across Selection UI, Pre-Interview Verification, Live Studio, and Reports.
 */

export const PROCTORING_MODES = {
  practice: {
    id: "practice",
    label: "Practice Mode",
    shortLabel: "Practice",
    tagline: "Optional media • Pause & resume anytime • Zero integrity scoring",
    description:
      "Low-stress skill rehearsal. Camera, microphone, and fullscreen are optional, tab switching is unrestricted, and you can pause anytime.",
    cameraRequired: false,
    microphoneRequired: false,
    fullscreenRequired: false,
    tabMonitoringEnabled: false,
    presenceDetectionEnabled: false,
    multipleFaceDetectionEnabled: false,
    codingActivityTrackingEnabled: false,
    clipboardRestricted: false,
    allowPauseResume: true,
    punitiveScoring: false,
    retentionDays: 7,
    thresholds: {
      noFaceDurationMs: 0,
      tabSwitchReviewThreshold: 999,
    },
    highlights: ["Camera & Mic optional", "Pause / resume allowed", "No tab restrictions"],
  },
  standard: {
    id: "standard",
    label: "Standard Interview",
    shortLabel: "Standard",
    tagline: "Media check • Tab & fullscreen telemetry • Neutral post-session summary",
    description:
      "Balanced realistic interview simulation. Verifies camera & microphone when consented, logs tab visibility & fullscreen exits, and builds a neutral integrity summary.",
    cameraRequired: false,
    microphoneRequired: false,
    fullscreenRequired: false,
    tabMonitoringEnabled: true,
    presenceDetectionEnabled: true,
    multipleFaceDetectionEnabled: false,
    codingActivityTrackingEnabled: true,
    clipboardRestricted: false,
    allowPauseResume: false,
    punitiveScoring: false,
    retentionDays: 30,
    thresholds: {
      noFaceDurationMs: 8000,
      tabSwitchReviewThreshold: 3,
    },
    highlights: ["Cam & Mic verification", "Tab & fullscreen log", "Post-interview summary"],
  },
  strict: {
    id: "strict",
    label: "Strict Assessment",
    shortLabel: "Strict",
    tagline: "Policy-verified media • Presence & multi-face alerts • Coding audit",
    description:
      "Formal assessment readiness. Requests fullscreen and verified media by policy, enables local presence & optional multiple-face alerts, and logs coding editor activity.",
    cameraRequired: true,
    microphoneRequired: true,
    fullscreenRequired: true,
    tabMonitoringEnabled: true,
    presenceDetectionEnabled: true,
    multipleFaceDetectionEnabled: true,
    codingActivityTrackingEnabled: true,
    clipboardRestricted: true,
    allowPauseResume: false,
    punitiveScoring: false,
    retentionDays: 30,
    thresholds: {
      noFaceDurationMs: 5000,
      tabSwitchReviewThreshold: 2,
    },
    highlights: ["Cam, Mic & Fullscreen", "Presence & Multi-face", "Coding editor audit"],
  },
};

export const PRIVACY_DISCLOSURE = {
  whatIsMonitored: [
    "Camera & microphone readiness and connection interruptions (when enabled and consented).",
    "Browser tab visibility switches, window focus changes, and fullscreen exits (in Standard & Strict modes).",
    "On-device presence / face count via browser APIs if supported (never facial recognition or emotion inference).",
    "Coding workbench interactions (editor focus, language switch, run/submit timestamps, paste telemetry) during coding rounds.",
  ],
  whyMonitored:
    "Monitoring provides transparent session context, detects accidental hardware or network disconnects, and keeps technical scoring strictly independent.",
  processingDetails:
    "Video analysis happens locally inside your browser when supported. CareerVerse does NOT record continuous webcam video/audio or upload camera frames to servers.",
  whatIsStored:
    "Only structured event timestamps, selected mode policy, consent choices, device availability status, and technical issue notes are saved.",
  interruptionPolicy:
    "Temporary camera, mic, or internet drops trigger non-punitive recovery prompts. Automated signals are never proof of misconduct and always require human interpretation.",
};

export const EVENT_CATALOG = {
  visibility_hidden: {
    label: "Tab switched away",
    ruleSeverity: "low",
    warning: "You switched away from the interview tab. Keep the interview open when possible.",
    resolutionHint: "Remain on the interview tab or report a technical interruption if needed.",
  },
  visibility_visible: {
    label: "Returned to interview tab",
    ruleSeverity: "informational",
  },
  window_blur: {
    label: "Window lost focus",
    ruleSeverity: "low",
    warning: "The interview window lost focus briefly.",
    resolutionHint: "Click back inside the Interview Studio window.",
  },
  window_focus: {
    label: "Window regained focus",
    ruleSeverity: "informational",
  },
  fullscreen_enter: {
    label: "Entered fullscreen",
    ruleSeverity: "informational",
  },
  fullscreen_exit: {
    label: "Exited fullscreen mode",
    ruleSeverity: "medium",
    warning: "You exited fullscreen mode. Return to the interview to continue.",
    resolutionHint: "Use the Re-enter Fullscreen button in the studio top bar or monitor.",
  },
  camera_interrupted: {
    label: "Camera disconnected",
    ruleSeverity: "medium",
    warning: "Your camera was disconnected. Please reconnect it.",
    resolutionHint: "Check your webcam cable/permissions and click Reconnect Camera.",
  },
  camera_restored: {
    label: "Camera reconnected",
    ruleSeverity: "informational",
  },
  camera_permission_denied: {
    label: "Camera permission unavailable",
    ruleSeverity: "medium",
    warning: "Camera permission was denied or revoked.",
    resolutionHint: "Allow camera access in your browser site settings or report a hardware issue.",
  },
  mic_interrupted: {
    label: "Microphone unavailable",
    ruleSeverity: "medium",
    warning: "Your microphone is unavailable.",
    resolutionHint: "Check your audio input device or use text responses while reconnecting.",
  },
  mic_restored: {
    label: "Microphone reconnected",
    ruleSeverity: "informational",
  },
  mic_permission_denied: {
    label: "Microphone permission unavailable",
    ruleSeverity: "medium",
    warning: "Microphone permission was denied or revoked.",
    resolutionHint: "Allow microphone access in site settings or switch to text responses.",
  },
  permission_revoked: {
    label: "Browser permission revoked",
    ruleSeverity: "medium",
    warning: "Browser media permissions changed during the session.",
    resolutionHint: "Re-enable permissions in your browser address bar and reconnect devices.",
  },
  face_not_detected: {
    label: "Presence not detected",
    ruleSeverity: "low",
    warning: "We could not detect your presence for a short period. Please check your camera.",
    resolutionHint: "Ensure your camera view is unobstructed and well-lit.",
  },
  multiple_faces_detected: {
    label: "Multiple faces detected",
    ruleSeverity: "medium",
    warning: "Multiple faces were detected. Please ensure you are completing the assessment alone.",
    resolutionHint: "Ensure no one else is visible in frame; background passersby are reviewed neutrally.",
  },
  face_restored: {
    label: "Presence restored",
    ruleSeverity: "informational",
  },
  face_detection_unavailable: {
    label: "Presence detection unsupported by browser",
    ruleSeverity: "informational",
  },
  connection_offline: {
    label: "Connection lost",
    ruleSeverity: "medium",
    warning: "Internet connection interrupted. Your session state is preserved locally.",
    resolutionHint: "Wait for network restoration; progress will sync automatically.",
  },
  connection_online: {
    label: "Connection restored",
    ruleSeverity: "informational",
  },
  session_paused: {
    label: "Practice session paused",
    ruleSeverity: "informational",
  },
  session_resumed: {
    label: "Practice session resumed",
    ruleSeverity: "informational",
  },
  editor_focus: {
    label: "Code editor focused",
    ruleSeverity: "informational",
  },
  editor_blur: {
    label: "Code editor unfocused",
    ruleSeverity: "informational",
  },
  editor_paste: {
    label: "Code paste detected",
    ruleSeverity: "informational",
  },
  editor_language_change: {
    label: "Editor language changed",
    ruleSeverity: "informational",
  },
  editor_code_change: {
    label: "Code edited",
    ruleSeverity: "informational",
  },
  editor_run: {
    label: "Executed test cases",
    ruleSeverity: "informational",
  },
  editor_submit: {
    label: "Submitted solution",
    ruleSeverity: "informational",
  },
  technical_problem_reported: {
    label: "Technical / accessibility note logged",
    ruleSeverity: "informational",
  },
  warning_acknowledged: {
    label: "Warning acknowledged",
    ruleSeverity: "informational",
  },
};

export function getProctoringPolicy(mode = "standard") {
  const key = String(mode || "standard").toLowerCase().trim();
  return PROCTORING_MODES[key] || PROCTORING_MODES.standard;
}

export function getEventMeta(eventType) {
  return EVENT_CATALOG[eventType] || { label: eventType.replace(/_/g, " "), ruleSeverity: "informational" };
}

export function checkBrowserCapabilities() {
  if (typeof window === "undefined") {
    return {
      mediaDevicesSupported: false,
      visibilitySupported: false,
      fullscreenSupported: false,
      faceDetectorSupported: false,
      audioLevelMeterSupported: false,
      browserSummary: "Non-browser environment",
    };
  }
  const mediaDevicesSupported = Boolean(navigator?.mediaDevices?.getUserMedia);
  const visibilitySupported = typeof document !== "undefined" && "hidden" in document;
  const fullscreenSupported = Boolean(
    typeof document !== "undefined" && (document.fullscreenEnabled || document.documentElement?.requestFullscreen)
  );
  const faceDetectorSupported = "FaceDetector" in window;
  const audioLevelMeterSupported = Boolean(window.AudioContext || window.webkitAudioContext);

  return {
    mediaDevicesSupported,
    visibilitySupported,
    fullscreenSupported,
    faceDetectorSupported,
    audioLevelMeterSupported,
    browserSummary: navigator?.userAgent?.includes("Chrome")
      ? "Chromium-compatible browser"
      : navigator?.userAgent?.includes("Firefox")
      ? "Firefox browser"
      : navigator?.userAgent?.includes("Safari")
      ? "Safari browser"
      : "Modern web browser",
  };
}
