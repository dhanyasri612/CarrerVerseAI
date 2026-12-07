/**
 * Centralized AI Interview Proctoring & Telemetry Controller
 *
 * Implements policy-aware monitoring for Practice, Standard, and Strict Assessment modes:
 * - Honest device/media monitoring (camera, microphone, permission changes)
 * - Transparent tab visibility, focus, and fullscreen transitions
 * - On-device local presence & multiple-face checks (never uploads raw images)
 * - Coding workbench activity telemetry (focus, paste, language, run, submit)
 * - Respectful warning lifecycle with acknowledgement & technical-issue reporting
 */

import * as careerService from "./careerService";
import { getEventMeta, getProctoringPolicy } from "./proctoringPolicy";

class ProctoringController {
  constructor() {
    this.sessionId = null;
    this.mode = "standard";
    this.policy = getProctoringPolicy("standard");
    this.isActive = false;
    this.isPaused = false;
    this.unproctored = false;
    this.consent = {};
    this.onWarning = null;
    this.onStatusChange = null;
    this.hiddenStartTime = null;
    this.faceMissingStartTime = null;
    this.multiFaceStartTime = null;
    this.screenStream = null;
    this.mediaStream = null;
    this.lastEventTimes = {};
    this.warningCount = 0;
    this.lastWarningEventId = null;
    this.warningDetails = null;
    this.escalationLevel = "none";
    this.faceCheckInterval = null;
    this.faceMissingCount = 0;
    this.multipleFacesCount = 0;
    this.videoElement = null;
    this.blurTimeout = null;
    this.recentEvents = [];
    this.cameraStatus = "off";
    this.micStatus = "off";
    this.presenceStatus = "off";
    this.codingActivity = {
      focusChanges: 0,
      pasteEvents: 0,
      languageChanges: 0,
      runs: 0,
      submissions: 0,
    };

    this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
    this.handleBlur = this.handleBlur.bind(this);
    this.handleFocus = this.handleFocus.bind(this);
    this.handleFullscreenChange = this.handleFullscreenChange.bind(this);
    this.handleOffline = this.handleOffline.bind(this);
    this.handleOnline = this.handleOnline.bind(this);
    this.handleDeviceChange = this.handleDeviceChange.bind(this);
  }

  _emitStatus(partial = {}) {
    if (typeof this.onStatusChange !== "function") return;
    this.onStatusChange({
      monitoringActive: this.isActive,
      paused: this.isPaused,
      mode: this.mode,
      unproctored: this.unproctored,
      fullscreen: typeof document !== "undefined" ? Boolean(document.fullscreenElement) : false,
      online: typeof navigator !== "undefined" ? navigator.onLine : true,
      screenSharing: Boolean(this.screenStream),
      warningCount: this.warningCount,
      escalationLevel: this.escalationLevel,
      warningDetails: this.warningDetails,
      cameraStatus: this.cameraStatus,
      micStatus: this.micStatus,
      presenceStatus: this.presenceStatus,
      recentEvents: [...this.recentEvents],
      codingActivity: { ...this.codingActivity },
      ...partial,
    });
  }

  _pushLocalEvent(eventType, metadata = {}, serverResp = null) {
    const metaInfo = getEventMeta(eventType);
    const entry = {
      id: serverResp?.event_id || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      event_type: eventType,
      label: metaInfo.label,
      rule_severity: serverResp?.rule_severity || metaInfo.ruleSeverity || "informational",
      severity: serverResp?.severity || "info",
      resolutionHint: serverResp?.resolution_hint || metaInfo.resolutionHint || null,
      acknowledged: Boolean(serverResp?.acknowledged),
      timestamp: serverResp?.created_at || new Date().toISOString(),
      metadata,
    };
    this.recentEvents = [entry, ...this.recentEvents].slice(0, 40);
    return entry;
  }

  start({
    sessionId,
    onWarning,
    onStatusChange,
    unproctored = false,
    mode = null,
    consent = {},
    videoElement = null,
    mediaStream = null,
  }) {
    const resolvedMode = unproctored ? "practice" : mode || "standard";
    this.mode = resolvedMode;
    this.policy = getProctoringPolicy(resolvedMode);
    this.onWarning = onWarning || (() => {});
    this.onStatusChange = onStatusChange || (() => {});
    this.consent = consent || {};
    this.recentEvents = [];
    this.codingActivity = {
      focusChanges: 0,
      pasteEvents: 0,
      languageChanges: 0,
      runs: 0,
      submissions: 0,
    };
    this.warningCount = 0;
    this.lastWarningEventId = null;
    this.warningDetails = null;
    this.escalationLevel = "none";
    this.isPaused = false;
    this.videoElement = videoElement;
    this.mediaStream = mediaStream;

    if (!sessionId) return;

    this.sessionId = sessionId;
    this.unproctored = resolvedMode === "practice" || Boolean(unproctored);

    // Practice mode supports pause/resume & optional telemetry without strict enforcement.
    if (this.unproctored) {
      this.isActive = true;
      this.cameraStatus = mediaStream?.getVideoTracks?.().some((t) => t.readyState === "live") ? "active" : "optional";
      this.micStatus = mediaStream?.getAudioTracks?.().some((t) => t.readyState === "live") ? "active" : "optional";
      this.presenceStatus = "off";
      this._emitStatus({ warning: null });
      return;
    }

    this.isActive = true;
    const hasLiveCam = Boolean(
      (videoElement?.srcObject || mediaStream || (typeof window !== "undefined" ? window.__activeVideoStream : null))
        ?.getVideoTracks?.()
        ?.some((t) => t.readyState === "live")
    );
    const hasLiveMic = Boolean(
      (mediaStream || (typeof window !== "undefined" ? window.__activeVideoStream : null))
        ?.getAudioTracks?.()
        ?.some((t) => t.readyState === "live")
    );

    this.cameraStatus = this.consent.cameraConsent === false ? "disabled" : hasLiveCam ? "active" : "unavailable";
    this.micStatus = this.consent.micConsent === false ? "disabled" : hasLiveMic ? "active" : "unavailable";
    this.presenceStatus = !this.policy.presenceDetectionEnabled || this.consent.presenceDetectionConsent === false ? "off" : "checking";

    if (this.policy.tabMonitoringEnabled && this.consent.browserMonitoringConsent !== false) {
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
      window.addEventListener("blur", this.handleBlur);
      window.addEventListener("focus", this.handleFocus);
    }
    document.addEventListener("fullscreenchange", this.handleFullscreenChange);
    window.addEventListener("offline", this.handleOffline);
    window.addEventListener("online", this.handleOnline);
    navigator?.mediaDevices?.addEventListener?.("devicechange", this.handleDeviceChange);

    this._emitStatus();

    const activeStream = videoElement?.srcObject || mediaStream || (typeof window !== "undefined" ? window.__activeVideoStream : null);
    if (activeStream) {
      this.attachMediaStream(activeStream);
    }
    if (videoElement) {
      this.startFaceMonitoring(videoElement);
    }
  }

  attachMediaStream(stream) {
    if (!stream || !this.isActive) return;
    this.mediaStream = stream;
    const vTracks = stream.getVideoTracks ? stream.getVideoTracks() : [];
    const aTracks = stream.getAudioTracks ? stream.getAudioTracks() : [];

    if (vTracks[0]) {
      const vt = vTracks[0];
      this.cameraStatus = vt.readyState === "live" && !vt.muted ? "active" : "interrupted";
      vt.onmute = () => {
        this.cameraStatus = "interrupted";
        if (!this.unproctored) {
          this.sendEvent("camera_interrupted", null, { reason: "camera_track_muted" });
          this.notifyWarning("Your camera was paused or muted. Please check your camera.", "camera_interrupted");
        }
        this._emitStatus();
      };
      vt.onunmute = () => {
        this.cameraStatus = "active";
        if (!this.unproctored) {
          this.sendEvent("camera_restored", null, { reason: "camera_track_unmuted" });
        }
        this._emitStatus();
      };
      vt.onended = () => {
        this.cameraStatus = "interrupted";
        if (!this.unproctored) {
          this.sendEvent("camera_interrupted", null, { reason: "camera_disconnected" });
          this.notifyWarning("Your camera was disconnected. Please reconnect it.", "camera_interrupted");
        }
        this._emitStatus();
      };
    }

    if (aTracks[0]) {
      const at = aTracks[0];
      this.micStatus = at.readyState === "live" && !at.muted ? "active" : "interrupted";
      at.onmute = () => {
        this.micStatus = "interrupted";
        if (!this.unproctored) {
          this.sendEvent("mic_interrupted", null, { reason: "mic_track_muted" });
          this.notifyWarning("Your microphone is unavailable.", "mic_interrupted");
        }
        this._emitStatus();
      };
      at.onunmute = () => {
        this.micStatus = "active";
        if (!this.unproctored) {
          this.sendEvent("mic_restored", null, { reason: "mic_track_unmuted" });
        }
        this._emitStatus();
      };
      at.onended = () => {
        this.micStatus = "interrupted";
        if (!this.unproctored) {
          this.sendEvent("mic_interrupted", null, { reason: "mic_disconnected" });
          this.notifyWarning("Your microphone is unavailable.", "mic_interrupted");
        }
        this._emitStatus();
      };
    }
    this._emitStatus();
  }

  attachVideoElement(videoEl) {
    if (!videoEl) return;
    this.videoElement = videoEl;
    if (videoEl.srcObject) {
      this.attachMediaStream(videoEl.srcObject);
    }
    if (this.isActive && !this.unproctored) {
      this.startFaceMonitoring(videoEl);
    }
  }

  pauseMonitoring(reason = "candidate_paused") {
    if (!this.isActive || this.isPaused) return;
    this.isPaused = true;
    this.sendEvent("session_paused", null, { reason });
    this._emitStatus();
  }

  resumeMonitoring() {
    if (!this.isActive || !this.isPaused) return;
    this.isPaused = false;
    this.sendEvent("session_resumed", null, { reason: "candidate_resumed" });
    this._emitStatus();
  }

  acknowledgeWarning(note = null) {
    const eventId = this.lastWarningEventId;
    this.warningDetails = null;
    this.recentEvents = this.recentEvents.map((evt, idx) =>
      (eventId ? evt.id === eventId : idx === 0) ? { ...evt, acknowledged: true } : evt
    );

    if (typeof this.onWarning === "function") {
      this.onWarning(null);
    }
    this._emitStatus({ warning: null, warningDetails: null });

    if (this.sessionId && !this.unproctored) {
      try {
        if (Object.prototype.hasOwnProperty.call(careerService, "acknowledgeProctoringWarning")) {
          careerService.acknowledgeProctoringWarning(this.sessionId, eventId, note).catch(() => {});
        }
      } catch (_e) {
        // Optional acknowledgement endpoint unavailable in mocked tests
      }
    }
  }

  stop() {
    if (!this.isActive) return;
    this.isActive = false;
    this.isPaused = false;

    if (this.blurTimeout) {
      clearTimeout(this.blurTimeout);
      this.blurTimeout = null;
    }

    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    window.removeEventListener("blur", this.handleBlur);
    window.removeEventListener("focus", this.handleFocus);
    document.removeEventListener("fullscreenchange", this.handleFullscreenChange);
    window.removeEventListener("offline", this.handleOffline);
    window.removeEventListener("online", this.handleOnline);
    navigator?.mediaDevices?.removeEventListener?.("devicechange", this.handleDeviceChange);

    this.stopScreenShare();
    this.stopFaceMonitoring();
    this.sessionId = null;
    this.warningCount = 0;
    this.lastWarningEventId = null;
    this.warningDetails = null;
    this.escalationLevel = "none";
    this.videoElement = null;
    this.mediaStream = null;
    this.cameraStatus = "off";
    this.micStatus = "off";
    this.presenceStatus = "off";
  }

  async sendEvent(eventType, durationMs = null, metadata = {}, force = false) {
    if (!this.isActive || !this.sessionId) return;
    if (this.unproctored && !force && !["session_paused", "session_resumed", "technical_problem_reported"].includes(eventType)) {
      return;
    }

    // Client-side debounce to avoid duplicate flooding within 500ms
    const now = Date.now();
    const lastTime = this.lastEventTimes[eventType] || 0;
    const minInterval = eventType === "editor_code_change" ? 8000 : 500;
    if (now - lastTime < minInterval) {
      return;
    }
    this.lastEventTimes[eventType] = now;

    this._pushLocalEvent(eventType, metadata);
    this._emitStatus();

    try {
      const res = await careerService.recordProctoringEvent(this.sessionId, eventType, durationMs, metadata);
      if (res) {
        if (typeof res.warning_count === "number") {
          this.warningCount = res.warning_count;
        }
        if (res.escalation_level) {
          this.escalationLevel = res.escalation_level;
        }
        if (res.severity === "warning" && res.event_id) {
          this.lastWarningEventId = res.event_id;
        }
        this.recentEvents = this.recentEvents.map((evt, idx) =>
          idx === 0 && evt.event_type === eventType
            ? {
                ...evt,
                id: res.event_id || evt.id,
                rule_severity: res.rule_severity || evt.rule_severity,
                severity: res.severity || evt.severity,
                resolutionHint: res.resolution_hint || evt.resolutionHint,
              }
            : evt
        );
        this._emitStatus();
      }
      return res;
    } catch (err) {
      console.warn(`[Proctoring] Failed to record event ${eventType}:`, err);
    }
  }

  notifyWarning(msg, eventType = "visibility_hidden") {
    this.warningCount += 1;
    const meta = getEventMeta(eventType);
    const resolutionHint = meta.resolutionHint || "Continue when ready, or report a technical issue if needed.";
    let escalationText = msg;
    if (this.warningCount === 1) {
      this.escalationLevel = "notice";
      escalationText = `[Notice] ${msg}`;
    } else if (this.warningCount <= 3) {
      this.escalationLevel = "repeated_warning";
      escalationText = `[Warning ${this.warningCount}/3] ${msg} Repeated events will be flagged for review.`;
    } else {
      this.escalationLevel = "session_flagged";
      escalationText = `[Escalation Alert] Persistent interruptions recorded. Session flagged for integrity audit.`;
    }

    this.warningDetails = {
      message: escalationText,
      resolutionHint,
      eventType,
      severity: meta.ruleSeverity || "medium",
    };

    if (typeof this.onWarning === "function") {
      this.onWarning(escalationText);
    }
    this._emitStatus({
      warning: escalationText,
      warningDetails: this.warningDetails,
    });
  }

  handleDeviceChange() {
    if (!this.isActive || this.unproctored) return;
    if (this.mediaStream) {
      const hasCam = this.mediaStream.getVideoTracks?.().some((t) => t.readyState === "live");
      const hasMic = this.mediaStream.getAudioTracks?.().some((t) => t.readyState === "live");
      if (!hasCam && this.cameraStatus === "active") {
        this.cameraStatus = "interrupted";
        this.sendEvent("camera_interrupted", null, { reason: "device_changed" });
        this.notifyWarning("Your camera was disconnected. Please reconnect it.", "camera_interrupted");
      }
      if (!hasMic && this.micStatus === "active") {
        this.micStatus = "interrupted";
        this.sendEvent("mic_interrupted", null, { reason: "device_changed" });
        this.notifyWarning("Your microphone is unavailable.", "mic_interrupted");
      }
      this._emitStatus();
    }
  }

  handleVisibilityChange() {
    if (this.isPaused || this.unproctored) return;
    if (this.blurTimeout) {
      clearTimeout(this.blurTimeout);
      this.blurTimeout = null;
    }
    if (document.hidden) {
      this.hiddenStartTime = Date.now();
      this.sendEvent("visibility_hidden", null, { reason: "tab_hidden" });
      this.notifyWarning(
        "Interview window lost visibility. Please keep the interview tab in focus.",
        "visibility_hidden"
      );
    } else {
      const durationMs = this.hiddenStartTime ? Date.now() - this.hiddenStartTime : null;
      this.hiddenStartTime = null;
      this.sendEvent("visibility_visible", durationMs, { reason: "tab_restored" });
    }
  }

  handleBlur() {
    if (this.isPaused || this.unproctored) return;
    if (this.blurTimeout) {
      clearTimeout(this.blurTimeout);
    }
    // Debounce blur by 200ms: if tab switch occurs, visibilitychange cancels this blur event
    this.blurTimeout = setTimeout(() => {
      this.blurTimeout = null;
      if (!document.hidden) {
        this.sendEvent("window_blur", null, { note: "Window lost focus (ambiguous signal)" });
        this.notifyWarning("Window lost focus. Please click back into the interview studio.", "window_blur");
      }
    }, 200);
  }

  handleFocus() {
    if (this.isPaused || this.unproctored) return;
    if (this.blurTimeout) {
      clearTimeout(this.blurTimeout);
      this.blurTimeout = null;
    }
    this.sendEvent("window_focus", null, { note: "Window regained focus" });
  }

  handleFullscreenChange() {
    if (this.isPaused || this.unproctored) return;
    const isFs = Boolean(document.fullscreenElement);
    if (isFs) {
      this.sendEvent("fullscreen_enter", null, {});
    } else {
      this.sendEvent("fullscreen_exit", null, {});
      this.notifyWarning("Exited full screen mode. You can re-enable full screen anytime.", "fullscreen_exit");
    }
    this._emitStatus({ fullscreen: isFs });
  }

  handleOffline() {
    this.sendEvent("connection_offline", null, { status: "offline" });
    this.notifyWarning("Network connection lost. Reconnecting in background...", "connection_offline");
    this._emitStatus({ online: false });
  }

  handleOnline() {
    this.sendEvent("connection_online", null, { status: "online" });
    this._emitStatus({ online: true });
  }

  // Coding Workbench Activity Tracking (Privacy-safe metadata only; never logs secret keys or blocks typing)
  trackEditorFocus(focused) {
    if (!this.isActive || this.unproctored || !this.policy.codingActivityTrackingEnabled) return;
    this.codingActivity.focusChanges += 1;
    this.sendEvent(focused ? "editor_focus" : "editor_blur", null, { focused: Boolean(focused) });
  }

  trackEditorPaste({ chars = 0, lines = 1 } = {}) {
    if (!this.isActive || this.unproctored || !this.policy.codingActivityTrackingEnabled) return;
    this.codingActivity.pasteEvents += 1;
    this.sendEvent("editor_paste", null, {
      char_count: Number(chars) || 0,
      line_count: Number(lines) || 1,
      policy_note: "Paste telemetry is informational and not classified as misconduct",
    });
  }

  trackEditorLanguageChange(fromLang, toLang) {
    if (!this.isActive || this.unproctored || !this.policy.codingActivityTrackingEnabled) return;
    this.codingActivity.languageChanges += 1;
    this.sendEvent("editor_language_change", null, { from_lang: fromLang, to_lang: toLang });
  }

  trackEditorCodeChange() {
    if (!this.isActive || this.unproctored || !this.policy.codingActivityTrackingEnabled) return;
    this.sendEvent("editor_code_change", null, {});
  }

  trackEditorRun(status = "executed") {
    if (!this.isActive || this.unproctored || !this.policy.codingActivityTrackingEnabled) return;
    this.codingActivity.runs += 1;
    this.sendEvent("editor_run", null, { status: String(status || "executed") });
  }

  trackEditorSubmit(status = "submitted") {
    if (!this.isActive || this.unproctored || !this.policy.codingActivityTrackingEnabled) return;
    this.codingActivity.submissions += 1;
    this.sendEvent("editor_submit", null, { status: String(status || "submitted") });
  }

  startFaceMonitoring(videoEl) {
    this.stopFaceMonitoring();
    if (!videoEl || typeof window === "undefined") return;

    const stream = videoEl.srcObject || this.mediaStream || window.__activeVideoStream;
    if (stream && stream.getVideoTracks) {
      const vTrack = stream.getVideoTracks()[0];
      if (vTrack) {
        vTrack.onmute = () => {
          this.cameraStatus = "interrupted";
          this.sendEvent("camera_interrupted", null, { reason: "camera_track_muted" });
          this.notifyWarning("Camera feed was paused or muted.", "camera_interrupted");
        };
        vTrack.onended = () => {
          this.cameraStatus = "interrupted";
          this.sendEvent("camera_interrupted", null, { reason: "camera_disconnected" });
          this.notifyWarning("Camera feed disconnected.", "camera_interrupted");
        };
      }
    }

    if (!this.policy.presenceDetectionEnabled || this.consent.presenceDetectionConsent === false) {
      this.presenceStatus = "off";
      this._emitStatus();
      return;
    }

    // Honest local FaceDetector API check (never fakes detection when browser API is missing)
    if (!("FaceDetector" in window)) {
      this.presenceStatus = "unavailable";
      this.sendEvent("face_detection_unavailable", null, {
        reason: "FaceDetector browser API not supported in this browser",
      });
      this._emitStatus();
      return;
    }

    try {
      const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 5 });
      const intervalMs = 3500;
      const missingThresholdMs = this.policy?.thresholds?.noFaceDurationMs || 7000;
      const requiredTicks = Math.max(2, Math.round(missingThresholdMs / intervalMs));

      this.presenceStatus = "detected";
      this._emitStatus();

      this.faceCheckInterval = setInterval(async () => {
        if (!this.isActive || this.isPaused || !videoEl || videoEl.readyState < 2) return;
        try {
          const faces = await detector.detect(videoEl);
          if (faces.length === 0) {
            if (!this.faceMissingStartTime) this.faceMissingStartTime = Date.now();
            this.faceMissingCount += 1;
            if (this.faceMissingCount === requiredTicks) {
              this.presenceStatus = "absent";
              const dur = Date.now() - this.faceMissingStartTime;
              this.sendEvent("face_not_detected", dur, { reason: "no_face_in_frame" });
              this.notifyWarning(
                "We could not detect your presence for a short period. Please check your camera.",
                "face_not_detected"
              );
            }
          } else {
            if (this.faceMissingCount >= requiredTicks) {
              const dur = this.faceMissingStartTime ? Date.now() - this.faceMissingStartTime : null;
              this.sendEvent("face_restored", dur, { reason: "face_reappeared" });
            }
            this.faceMissingCount = 0;
            this.faceMissingStartTime = null;
            this.presenceStatus = "detected";

            const checkMultiple = this.policy.multipleFaceDetectionEnabled && this.consent.multipleFaceConsent !== false;
            if (checkMultiple && faces.length > 1) {
              if (!this.multiFaceStartTime) this.multiFaceStartTime = Date.now();
              this.multipleFacesCount += 1;
              if (this.multipleFacesCount === 2) {
                this.presenceStatus = "multiple_faces";
                const dur = Date.now() - this.multiFaceStartTime;
                this.sendEvent("multiple_faces_detected", dur, { faces_count: faces.length });
                this.notifyWarning(
                  "Multiple faces were detected. Please ensure you are completing the assessment alone.",
                  "multiple_faces_detected"
                );
              }
            } else {
              this.multipleFacesCount = 0;
              this.multiFaceStartTime = null;
            }
          }
          this._emitStatus();
        } catch (_e) {
          // Video frame temporarily busy
        }
      }, intervalMs);
    } catch (_err) {
      this.presenceStatus = "unavailable";
      this.sendEvent("face_detection_unavailable", null, { reason: "FaceDetector initialization failed" });
      this._emitStatus();
    }
  }

  stopFaceMonitoring() {
    if (this.faceCheckInterval) {
      clearInterval(this.faceCheckInterval);
      this.faceCheckInterval = null;
    }
    this.faceMissingCount = 0;
    this.multipleFacesCount = 0;
    this.faceMissingStartTime = null;
    this.multiFaceStartTime = null;
  }

  async startScreenShare(onEnded) {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error("Screen sharing is not supported by your browser");
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: "always" },
        audio: false,
      });
      this.screenStream = stream;
      this.sendEvent("screenshare_started", null, {});

      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          this.stopScreenShare();
          this.sendEvent("screenshare_stopped", null, { reason: "user_stopped" });
          if (typeof onEnded === "function") onEnded();
        };
      }
      this._emitStatus({ screenSharing: true });
      return stream;
    } catch (err) {
      console.warn("[Proctoring] Screen share request cancelled or denied:", err);
      throw err;
    }
  }

  stopScreenShare() {
    if (this.screenStream) {
      this.screenStream.getTracks().forEach((track) => track.stop());
      this.screenStream = null;
      this._emitStatus({ screenSharing: false });
    }
  }
}

export const proctoringController = new ProctoringController();
export default proctoringController;
