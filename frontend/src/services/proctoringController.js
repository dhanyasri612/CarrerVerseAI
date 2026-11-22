/**
 * Transparent Browser Integrity & Proctoring Controller
 * Phase 13: Amazon-inspired interview simulation with non-invasive, transparent telemetry.
 *
 * Distinctly decoupled from technical scoring. Events are treated as neutral signals
 * with documented ambiguity (e.g. window blur is not proof of cheating).
 */

import { recordProctoringEvent } from "./careerService";

class ProctoringController {
  constructor() {
    this.sessionId = null;
    this.isActive = false;
    this.onWarning = null;
    this.onStatusChange = null;
    this.hiddenStartTime = null;
    this.screenStream = null;
    this.lastEventTimes = {};
    this.unproctored = false;
    this.warningCount = 0;
    this.escalationLevel = "none";
    this.faceCheckInterval = null;
    this.faceMissingCount = 0;
    this.multipleFacesCount = 0;
    this.videoElement = null;
    this.blurTimeout = null;

    this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
    this.handleBlur = this.handleBlur.bind(this);
    this.handleFocus = this.handleFocus.bind(this);
    this.handleFullscreenChange = this.handleFullscreenChange.bind(this);
    this.handleOffline = this.handleOffline.bind(this);
    this.handleOnline = this.handleOnline.bind(this);
  }

  start({ sessionId, onWarning, onStatusChange, unproctored = false, videoElement = null }) {
    if (!sessionId || unproctored) {
      this.unproctored = Boolean(unproctored);
      return;
    }
    this.sessionId = sessionId;
    this.onWarning = onWarning || (() => {});
    this.onStatusChange = onStatusChange || (() => {});
    this.isActive = true;
    this.unproctored = false;
    this.warningCount = 0;
    this.escalationLevel = "none";
    this.videoElement = videoElement;

    document.addEventListener("visibilitychange", this.handleVisibilityChange);
    window.addEventListener("blur", this.handleBlur);
    window.addEventListener("focus", this.handleFocus);
    document.addEventListener("fullscreenchange", this.handleFullscreenChange);
    window.addEventListener("offline", this.handleOffline);
    window.addEventListener("online", this.handleOnline);

    this.onStatusChange({
      monitoringActive: true,
      fullscreen: Boolean(document.fullscreenElement),
      online: navigator.onLine,
      screenSharing: Boolean(this.screenStream),
      warningCount: this.warningCount,
      escalationLevel: this.escalationLevel,
    });

    if (videoElement) {
      this.startFaceMonitoring(videoElement);
    }
  }

  attachVideoElement(videoEl) {
    if (!videoEl) return;
    this.videoElement = videoEl;
    if (this.isActive && !this.unproctored) {
      this.startFaceMonitoring(videoEl);
    }
  }

  acknowledgeWarning() {
    if (typeof this.onWarning === "function") {
      this.onWarning(null);
    }
    if (typeof this.onStatusChange === "function") {
      this.onStatusChange({
        warning: null,
        warningCount: this.warningCount,
        escalationLevel: this.escalationLevel,
      });
    }
  }

  stop() {
    if (!this.isActive) return;
    this.isActive = false;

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

    this.stopScreenShare();
    this.stopFaceMonitoring();
    this.sessionId = null;
    this.warningCount = 0;
    this.escalationLevel = "none";
    this.videoElement = null;
  }

  async sendEvent(eventType, durationMs = null, metadata = {}) {
    if (!this.isActive || !this.sessionId || this.unproctored) return;

    // Client-side debounce to avoid duplicate flooding within 500ms
    const now = Date.now();
    const lastTime = this.lastEventTimes[eventType] || 0;
    if (now - lastTime < 500) {
      return;
    }
    this.lastEventTimes[eventType] = now;

    try {
      const res = await recordProctoringEvent(this.sessionId, eventType, durationMs, metadata);
      if (res) {
        if (typeof res.warning_count === "number") {
          this.warningCount = res.warning_count;
        }
        if (res.escalation_level) {
          this.escalationLevel = res.escalation_level;
        }
        if (typeof this.onStatusChange === "function") {
          this.onStatusChange({
            warningCount: this.warningCount,
            escalationLevel: this.escalationLevel,
          });
        }
      }
      return res;
    } catch (err) {
      console.warn(`[Proctoring] Failed to record event ${eventType}:`, err);
    }
  }

  notifyWarning(msg) {
    this.warningCount += 1;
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

    if (typeof this.onWarning === "function") {
      this.onWarning(escalationText);
    }
    if (typeof this.onStatusChange === "function") {
      this.onStatusChange({
        warning: escalationText,
        warningCount: this.warningCount,
        escalationLevel: this.escalationLevel,
      });
    }
  }

  handleVisibilityChange() {
    if (this.blurTimeout) {
      clearTimeout(this.blurTimeout);
      this.blurTimeout = null;
    }
    if (document.hidden) {
      this.hiddenStartTime = Date.now();
      this.sendEvent("visibility_hidden", null, { reason: "tab_hidden" });
      this.notifyWarning("Interview window lost visibility. Please keep the interview tab in focus.");
    } else {
      const durationMs = this.hiddenStartTime ? Date.now() - this.hiddenStartTime : null;
      this.hiddenStartTime = null;
      this.sendEvent("visibility_visible", durationMs, { reason: "tab_restored" });
    }
  }

  handleBlur() {
    if (this.blurTimeout) {
      clearTimeout(this.blurTimeout);
    }
    // Debounce blur by 200ms: if tab switch occurs, visibilitychange cancels this blur event
    this.blurTimeout = setTimeout(() => {
      this.blurTimeout = null;
      if (!document.hidden) {
        this.sendEvent("window_blur", null, { note: "Window lost focus (ambiguous signal)" });
        this.notifyWarning("Window lost focus. Please click back into the interview studio.");
      }
    }, 200);
  }

  handleFocus() {
    if (this.blurTimeout) {
      clearTimeout(this.blurTimeout);
      this.blurTimeout = null;
    }
    this.sendEvent("window_focus", null, { note: "Window regained focus" });
  }

  handleFullscreenChange() {
    const isFs = Boolean(document.fullscreenElement);
    if (isFs) {
      this.sendEvent("fullscreen_enter", null, {});
    } else {
      this.sendEvent("fullscreen_exit", null, {});
      this.notifyWarning("Exited full screen mode. You can re-enable full screen anytime.");
    }
    if (typeof this.onStatusChange === "function") {
      this.onStatusChange({ fullscreen: isFs });
    }
  }

  handleOffline() {
    this.sendEvent("connection_offline", null, { status: "offline" });
    this.notifyWarning("Network connection lost. Reconnecting in background...");
    if (typeof this.onStatusChange === "function") {
      this.onStatusChange({ online: false });
    }
  }

  handleOnline() {
    this.sendEvent("connection_online", null, { status: "online" });
    if (typeof this.onStatusChange === "function") {
      this.onStatusChange({ online: true });
    }
  }

  startFaceMonitoring(videoEl) {
    this.stopFaceMonitoring();
    if (!videoEl || typeof window === "undefined") return;

    // Monitor track ended or muted
    const stream = videoEl.srcObject || window.__activeVideoStream;
    if (stream && stream.getVideoTracks) {
      const vTrack = stream.getVideoTracks()[0];
      if (vTrack) {
        vTrack.onmute = () => {
          this.sendEvent("face_not_detected", null, { reason: "camera_track_muted" });
          this.notifyWarning("Camera feed was paused or muted.");
        };
        vTrack.onended = () => {
          this.sendEvent("face_not_detected", null, { reason: "camera_disconnected" });
          this.notifyWarning("Camera feed disconnected.");
        };
      }
    }

    // On-device FaceDetector support
    if ("FaceDetector" in window) {
      try {
        const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 5 });
        this.faceCheckInterval = setInterval(async () => {
          if (!this.isActive || !videoEl || videoEl.readyState < 2) return;
          try {
            const faces = await detector.detect(videoEl);
            if (faces.length === 0) {
              this.faceMissingCount += 1;
              if (this.faceMissingCount === 2) {
                this.sendEvent("face_not_detected", null, { reason: "no_face_in_frame" });
                this.notifyWarning("No face detected in camera view. Please remain in front of the camera.");
              }
            } else {
              if (this.faceMissingCount >= 2) {
                this.sendEvent("face_restored", null, { reason: "face_reappeared" });
              }
              this.faceMissingCount = 0;

              if (faces.length > 1) {
                this.multipleFacesCount += 1;
                if (this.multipleFacesCount === 2) {
                  this.sendEvent("multiple_faces_detected", null, { faces_count: faces.length });
                  this.notifyWarning("Multiple faces detected in the camera frame.");
                }
              } else {
                this.multipleFacesCount = 0;
              }
            }
          } catch (_e) {
            // Video element temporarily busy
          }
        }, 3500);
      } catch (_err) {
        // FaceDetector failed to initialize
      }
    }
  }

  stopFaceMonitoring() {
    if (this.faceCheckInterval) {
      clearInterval(this.faceCheckInterval);
      this.faceCheckInterval = null;
    }
    this.faceMissingCount = 0;
    this.multipleFacesCount = 0;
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
      if (typeof this.onStatusChange === "function") {
        this.onStatusChange({ screenSharing: true });
      }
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
      if (typeof this.onStatusChange === "function") {
        this.onStatusChange({ screenSharing: false });
      }
    }
  }
}

export const proctoringController = new ProctoringController();
export default proctoringController;
