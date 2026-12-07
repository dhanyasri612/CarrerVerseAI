import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  Info,
  Maximize2,
  Mic,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Volume2,
  X,
  XCircle,
} from "lucide-react";
import {
  PROCTORING_MODES,
  PRIVACY_DISCLOSURE,
  checkBrowserCapabilities,
  getProctoringPolicy,
} from "../services/proctoringPolicy";
import "../styles/interviewStudioRedesign.css";

export default function ProctoringReadinessModal({
  isOpen,
  onClose,
  onProceed,
  role = "Software Engineer",
  interviewMode = "dsa",
  initialProctoringMode = "standard",
}) {
  const [selectedMode, setSelectedMode] = useState(initialProctoringMode || "standard");
  const [cameraStatus, setCameraStatus] = useState("idle"); // idle | checking | ready | denied | disconnected
  const [micStatus, setMicStatus] = useState("idle"); // idle | checking | ready | denied | disconnected
  const [micDeviceLabel, setMicDeviceLabel] = useState("");
  const [audioLevel, setAudioLevel] = useState(0);
  const [audioTesting, setAudioTesting] = useState(false);
  const [micTesting, setMicTesting] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [showFullPolicy, setShowFullPolicy] = useState(false);

  // Explicit granular consents
  const [browserMonitoringConsent, setBrowserMonitoringConsent] = useState(true);
  const [cameraConsent, setCameraConsent] = useState(true);
  const [micConsent, setMicConsent] = useState(true);
  const [presenceConsent, setPresenceConsent] = useState(true);
  const [multipleFaceConsent, setMultipleFaceConsent] = useState(true);
  const [codingConsent, setCodingConsent] = useState(true);
  const [techAckConsent, setTechAckConsent] = useState(true);
  const [accommodationRequested, setAccommodationRequested] = useState(false);
  const [accommodationNote, setAccommodationNote] = useState("");

  const videoRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const hasHandedOffStreamRef = useRef(false);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);

  const policy = useMemo(() => getProctoringPolicy(selectedMode), [selectedMode]);
  const browserCaps = useMemo(() => checkBrowserCapabilities(), []);

  useEffect(() => {
    if (isOpen) {
      setSelectedMode(initialProctoringMode || "standard");
      setIsFullscreen(Boolean(typeof document !== "undefined" && document.fullscreenElement));
      setErrorMsg("");
    }
  }, [isOpen, initialProctoringMode]);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {}
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const stopPreviewStream = useCallback(() => {
    stopAudioMeter();
    if (mediaStreamRef.current && !hasHandedOffStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, [stopAudioMeter]);

  const startAudioLevelMeter = useCallback(
    (stream) => {
      stopAudioMeter();
      if (!stream || !stream.getAudioTracks?.().length) return;
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      try {
        const ctx = new AudioContextCtor();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          if (!audioCtxRef.current) return;
          analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i += 1) {
            const norm = (data[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / data.length);
          setAudioLevel(Math.min(100, Math.round(rms * 320)));
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch (_e) {
        setAudioLevel(0);
      }
    },
    [stopAudioMeter]
  );

  const checkDevices = useCallback(
    async ({ wantVideo = true, wantAudio = true } = {}) => {
      if (!navigator?.mediaDevices?.getUserMedia) {
        setCameraStatus("denied");
        setMicStatus("denied");
        setErrorMsg("Media devices API is unavailable in this browser. You can use Practice Mode or a supported browser.");
        return;
      }

      setErrorMsg("");
      if (wantVideo) setCameraStatus("checking");
      if (wantAudio) setMicStatus("checking");

      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: wantVideo,
          audio: wantAudio,
        });
        mediaStreamRef.current = stream;

        const vTracks = stream.getVideoTracks();
        const aTracks = stream.getAudioTracks();

        if (vTracks[0]) {
          setCameraStatus("ready");
          vTracks[0].onended = () => setCameraStatus("disconnected");
        } else {
          setCameraStatus("idle");
        }

        if (aTracks[0]) {
          setMicStatus("ready");
          setMicDeviceLabel(aTracks[0].label || "Default Microphone");
          aTracks[0].onended = () => {
            setMicStatus("disconnected");
            stopAudioMeter();
          };
          startAudioLevelMeter(stream);
        } else {
          setMicStatus("idle");
        }

        if (videoRef.current && vTracks[0]) {
          videoRef.current.srcObject = stream;
        }
      } catch (err) {
        setCameraStatus(wantVideo ? "denied" : "idle");
        setMicStatus(wantAudio ? "denied" : "idle");
        setErrorMsg(
          err?.name === "NotAllowedError"
            ? "Browser permission for camera/microphone was declined. Allow access or choose an optional fallback mode below."
            : "Camera or microphone was not detected. Connect your device and retry, or continue in Practice / fallback mode."
        );
      }
    },
    [startAudioLevelMeter, stopAudioMeter]
  );

  // Respect privacy: NEVER silently activate camera/mic in Practice Mode
  useEffect(() => {
    if (!isOpen) {
      stopPreviewStream();
      hasHandedOffStreamRef.current = false;
      return;
    }

    hasHandedOffStreamRef.current = false;
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);

    if (selectedMode === "practice") {
      stopPreviewStream();
      setCameraStatus("idle");
      setMicStatus("idle");
    }

    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      if (!hasHandedOffStreamRef.current) {
        stopPreviewStream();
      }
    };
  }, [isOpen, selectedMode, stopPreviewStream]);

  // Ensure live preview attaches when videoRef mounts after ready state
  useEffect(() => {
    if (videoRef.current && mediaStreamRef.current && cameraStatus === "ready") {
      if (videoRef.current.srcObject !== mediaStreamRef.current) {
        videoRef.current.srcObject = mediaStreamRef.current;
      }
    }
  }, [cameraStatus]);

  if (!isOpen) return null;

  const handleTestAudioTone = () => {
    setAudioTesting(true);
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(440, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      setTimeout(() => {
        osc.stop();
        audioCtx.close();
        setAudioTesting(false);
      }, 600);
    } catch (_e) {
      setAudioTesting(false);
    }
  };

  const handleMicLoopTest = () => {
    if (micStatus !== "ready") {
      checkDevices({ wantVideo: cameraConsent, wantAudio: true });
      return;
    }
    setMicTesting(true);
    setTimeout(() => setMicTesting(false), 1800);
  };

  const handleRequestFullscreen = async () => {
    try {
      if (!document.fullscreenElement && document.documentElement?.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      }
    } catch (_e) {
      setErrorMsg("Fullscreen request was blocked by browser policy. You can still toggle fullscreen inside the studio.");
    }
  };

  const camReady = cameraStatus === "ready";
  const micReady = micStatus === "ready";

  // Policy satisfaction check
  const strictNeedsUnmet =
    selectedMode === "strict" &&
    !accommodationRequested &&
    ((policy.cameraRequired && (!camReady || !cameraConsent)) ||
      (policy.microphoneRequired && (!micReady || !micConsent)));

  const handleConfirmStart = (forcedMode = null) => {
    const finalMode = forcedMode || selectedMode;
    const isPractice = finalMode === "practice";

    if (isPractice && !cameraConsent && !micConsent) {
      stopPreviewStream();
    } else {
      hasHandedOffStreamRef.current = true;
      stopAudioMeter();
    }

    onProceed({
      mode: finalMode,
      unproctored: isPractice,
      cameraConsent: isPractice ? camReady && cameraConsent : Boolean(cameraConsent && camReady),
      micConsent: isPractice ? micReady && micConsent : Boolean(micConsent && micReady),
      browserMonitoringConsent: isPractice ? false : Boolean(browserMonitoringConsent),
      presenceDetectionConsent: isPractice ? false : Boolean(presenceConsent && cameraConsent && camReady),
      multipleFaceConsent: finalMode === "strict" ? Boolean(multipleFaceConsent && presenceConsent && camReady) : false,
      codingActivityConsent: !isPractice && Boolean(codingConsent),
      technicalInterruptionAck: Boolean(techAckConsent),
      screenShareConsent: false,
      accommodationRequested: Boolean(accommodationRequested),
      accommodationNote: accommodationNote.trim() || null,
      deviceStatus: {
        camera_active: camReady,
        mic_active: micReady,
        fullscreen_active: isFullscreen,
        face_detection_available: browserCaps.faceDetectorSupported,
        browser_summary: browserCaps.browserSummary,
      },
      stream: isPractice && !camReady && !micReady ? null : mediaStreamRef.current,
    });
  };

  return (
    <div
      className="iv-studio-shell iv-proctor-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proctor-readiness-title"
      data-testid="proctoring-verification-modal"
    >
      <div className="iv-proctor-modal">
        {/* Header */}
        <div className="iv-proctor-modal-head">
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div className="iv-proctor-hero-badge">
              <ShieldCheck size={22} />
            </div>
            <div>
              <h2 id="proctor-readiness-title" style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800 }}>
                Pre-Interview Proctoring &amp; Device Verification
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "var(--ivs-text-faint)" }}>
                {role} · {String(interviewMode || "interview").toUpperCase()} Track
              </p>
            </div>
          </div>

          <button type="button" onClick={onClose} className="iv-studio-btn" aria-label="Close verification dialog">
            <X size={16} />
          </button>
        </div>

        {/* 1. Mode Switcher (3 Policies) */}
        <div>
          <span className="iv-proctor-section-label">1. Proctoring Mode</span>
          <div className="iv-proctor-mode-grid" role="radiogroup" aria-label="Select Proctoring Mode">
            {Object.values(PROCTORING_MODES).map((m) => {
              const active = selectedMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setSelectedMode(m.id)}
                  className={`iv-proctor-mode-card ${active ? "active" : ""}`}
                >
                  <div className="iv-proctor-mode-title">{m.label}</div>
                  <div className="iv-proctor-mode-desc">{m.tagline}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Camera, Microphone, & Browser Checks */}
        <div className="iv-proctor-checks-grid">
          {/* Camera Preview */}
          <div className="iv-proctor-check-card">
            <div className="iv-proctor-check-head">
              <span><Camera size={14} /> Camera Verification</span>
              <span className={`iv-studio-status-chip ${camReady ? "success" : cameraStatus === "denied" || cameraStatus === "disconnected" ? "danger" : ""}`}>
                {camReady ? "Active" : cameraStatus === "checking" ? "Requesting…" : cameraStatus === "disconnected" ? "Disconnected" : cameraStatus === "denied" ? "Unavailable" : "Not Started"}
              </span>
            </div>

            <div className="iv-proctor-video-box">
              {camReady ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  aria-label="Live camera verification preview"
                />
              ) : (
                <div className="iv-proctor-video-placeholder">
                  <Camera size={24} />
                  <span>{selectedMode === "practice" ? "Optional in Practice Mode" : "Click Verify Camera & Mic to preview"}</span>
                </div>
              )}
            </div>

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="iv-studio-btn primary"
                onClick={() => checkDevices({ wantVideo: true, wantAudio: micConsent })}
              >
                <RefreshCw size={13} />
                <span>{camReady ? "Re-check Camera" : "Request Camera & Mic"}</span>
              </button>
            </div>
          </div>

          {/* Microphone & Browser Readiness */}
          <div className="iv-proctor-check-card">
            <div className="iv-proctor-check-head">
              <span><Mic size={14} /> Microphone &amp; Environment</span>
              <span className={`iv-studio-status-chip ${micReady ? "success" : micStatus === "denied" || micStatus === "disconnected" ? "danger" : ""}`}>
                {micReady ? "Active" : micStatus === "disconnected" ? "Disconnected" : micStatus === "denied" ? "Unavailable" : "Not Checked"}
              </span>
            </div>

            <div className="iv-proctor-meter-block">
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginBottom: "6px" }}>
                <span>{micDeviceLabel || "Microphone input level"}</span>
                <strong>{micReady ? `${audioLevel}%` : "Inactive"}</strong>
              </div>
              <div className="iv-proctor-meter-track" aria-label="Microphone audio input level">
                <div className="iv-proctor-meter-fill" style={{ width: `${micReady ? audioLevel : 0}%` }} />
              </div>
            </div>

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button type="button" className="iv-studio-btn" onClick={handleMicLoopTest}>
                <Mic size={13} />
                <span>{micTesting ? "Speak now… live meter active" : "Test Microphone"}</span>
              </button>
              <button type="button" className="iv-studio-btn" onClick={handleTestAudioTone} disabled={audioTesting}>
                <Volume2 size={13} />
                <span>{audioTesting ? "Playing Tone…" : "Speaker Tone"}</span>
              </button>
            </div>

            {/* Browser Capabilities */}
            <div className="iv-proctor-browser-list">
              <div>
                <span><Monitor size={13} /> Tab Visibility Tracking</span>
                <strong>{browserCaps.visibilitySupported ? (policy.tabMonitoringEnabled ? "Supported & Active" : "Off in Practice") : "Unsupported"}</strong>
              </div>
              <div>
                <span><Eye size={13} /> Local Face Presence</span>
                <strong>
                  {browserCaps.faceDetectorSupported
                    ? policy.presenceDetectionEnabled
                      ? "Available (On-Device)"
                      : "Off in Practice"
                    : "Unavailable (API unsupported)"}
                </strong>
              </div>
              <div>
                <span><Maximize2 size={13} /> Fullscreen</span>
                {isFullscreen ? (
                  <strong style={{ color: "var(--ivs-success)" }}>Active</strong>
                ) : (
                  <button type="button" className="iv-studio-chip primary" onClick={handleRequestFullscreen}>
                    {policy.fullscreenRequired ? "Enter Fullscreen (Recommended)" : "Enter Fullscreen"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="iv-studio-alert-bar warn" role="alert" style={{ margin: 0 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
              <AlertTriangle size={15} />
              <span>{errorMsg}</span>
            </span>
          </div>
        )}

        {/* 3. Explicit Disclosure & Candidate Consent */}
        <div className="iv-proctor-disclosure">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "6px" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontWeight: 700, color: "var(--ivs-accent)" }}>
              <Info size={14} /> Transparent Monitoring &amp; Privacy Disclosure
            </span>
            <button type="button" className="iv-studio-chip" onClick={() => setShowFullPolicy((v) => !v)}>
              {showFullPolicy ? "Hide Details" : "Read Retention & Processing Policy"}
            </button>
          </div>
          <p style={{ margin: "0 0 8px", fontSize: "0.78rem", color: "var(--ivs-text-soft)", lineHeight: 1.5 }}>
            {PRIVACY_DISCLOSURE.processingDetails} Telemetry retention for <strong>{policy.label}</strong>:{" "}
            <strong>{policy.retentionDays} days</strong>.
          </p>

          {showFullPolicy && (
            <ul className="iv-proctor-policy-details">
              <li><strong>What is monitored:</strong> {PRIVACY_DISCLOSURE.whatIsMonitored.join(" ")}</li>
              <li><strong>Why:</strong> {PRIVACY_DISCLOSURE.whyMonitored}</li>
              <li><strong>Stored data:</strong> {PRIVACY_DISCLOSURE.whatIsStored}</li>
              <li><strong>Technical interruptions:</strong> {PRIVACY_DISCLOSURE.interruptionPolicy}</li>
            </ul>
          )}

          {selectedMode !== "practice" && (
            <div className="iv-proctor-consent-list">
              <label>
                <input
                  type="checkbox"
                  checked={browserMonitoringConsent}
                  onChange={(e) => setBrowserMonitoringConsent(e.target.checked)}
                />
                <span>I consent to transparent tab visibility, focus, and fullscreen telemetry logging.</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={cameraConsent}
                  onChange={(e) => setCameraConsent(e.target.checked)}
                />
                <span>Allow camera readiness check{policy.presenceDetectionEnabled ? " and local on-device presence check" : ""}.</span>
              </label>
              {policy.presenceDetectionEnabled && cameraConsent && (
                <label style={{ paddingLeft: "22px" }}>
                  <input
                    type="checkbox"
                    checked={presenceConsent}
                    onChange={(e) => setPresenceConsent(e.target.checked)}
                  />
                  <span>Enable lightweight on-device face count detection (no video recording or identity matching).</span>
                </label>
              )}
              {selectedMode === "strict" && presenceConsent && (
                <label style={{ paddingLeft: "22px" }}>
                  <input
                    type="checkbox"
                    checked={multipleFaceConsent}
                    onChange={(e) => setMultipleFaceConsent(e.target.checked)}
                  />
                  <span>Alert neutrally if multiple faces are detected in frame during strict assessment.</span>
                </label>
              )}
              {policy.codingActivityTrackingEnabled && (
                <label>
                  <input
                    type="checkbox"
                    checked={codingConsent}
                    onChange={(e) => setCodingConsent(e.target.checked)}
                  />
                  <span>Track coding workbench events (focus, language switch, run/submit timestamps) as neutral telemetry.</span>
                </label>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={techAckConsent}
                  onChange={(e) => setTechAckConsent(e.target.checked)}
                />
                <span>I understand temporary disconnects are handled non-punitively and require human review.</span>
              </label>
            </div>
          )}

          {/* Accessibility / Technical Accommodation */}
          <div style={{ marginTop: "8px", paddingTop: "8px", borderTop: "1px dashed var(--ivs-border)" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.78rem", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={accommodationRequested}
                onChange={(e) => setAccommodationRequested(e.target.checked)}
              />
              <span>Request accessibility accommodation or document hardware limitation (screen reader, lighting, webcam unavailable).</span>
            </label>
            {accommodationRequested && (
              <input
                type="text"
                value={accommodationNote}
                onChange={(e) => setAccommodationNote(e.target.value)}
                placeholder="Optional note (e.g., screen reader enabled, external webcam unavailable)…"
                className="iv-studio-chat-input"
                style={{ width: "100%", marginTop: "6px" }}
              />
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="iv-proctor-modal-foot">
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => handleConfirmStart("practice")}
              className="iv-studio-btn"
              data-testid="proctor-fallback-practice-btn"
            >
              Start in Practice Mode
            </button>
            {strictNeedsUnmet && (
              <button
                type="button"
                onClick={() => handleConfirmStart("standard")}
                className="iv-studio-btn"
                data-testid="proctor-fallback-standard-btn"
              >
                Use Standard Fallback
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleConfirmStart()}
            disabled={selectedMode !== "practice" && (!techAckConsent || strictNeedsUnmet)}
            className="iv-studio-btn primary"
            data-testid="proctor-proceed-btn"
          >
            {strictNeedsUnmet ? (
              <>
                <XCircle size={15} />
                <span>Verify Camera &amp; Mic or Select Fallback</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={15} />
                <span>
                  {selectedMode === "practice"
                    ? "Enter Practice Studio"
                    : `I Consent & Enter ${policy.label}`}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
