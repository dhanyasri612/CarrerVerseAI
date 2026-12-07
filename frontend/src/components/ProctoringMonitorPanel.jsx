import React, { useState } from "react";
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  Flag,
  List,
  Maximize2,
  Mic,
  Monitor,
  Pause,
  Play,
  ShieldCheck,
  Wifi,
  X,
} from "lucide-react";
import { getProctoringPolicy } from "../services/proctoringPolicy";
import { reportProctoringTechnicalIssue } from "../services/careerService";

function getToneDot(tone) {
  return (
    <span
      aria-hidden="true"
      className={`iv-proctor-status-dot ${tone}`}
    />
  );
}

export default function ProctoringMonitorPanel({
  sessionId = null,
  proctoringStatus = {},
  cameraActive = false,
  isFullscreen = false,
  onStartCamera = () => {},
  onToggleFullscreen = () => {},
  onPausePractice = () => {},
  onResumePractice = () => {},
  isCodingLayout = false,
}) {
  const [expanded, setExpanded] = useState(false);
  const [showAllModal, setShowAllModal] = useState(false);
  const [showIssueForm, setShowIssueForm] = useState(false);
  const [issueCategory, setIssueCategory] = useState("hardware");
  const [issueDesc, setIssueDesc] = useState("");
  const [issueSaved, setIssueSaved] = useState("");
  const [submittingIssue, setSubmittingIssue] = useState(false);

  const mode = proctoringStatus?.unproctored ? "practice" : proctoringStatus?.mode || "standard";
  const policy = getProctoringPolicy(mode);
  const isPaused = Boolean(proctoringStatus?.paused);
  const camState = cameraActive ? "active" : proctoringStatus?.cameraStatus || "off";
  const micState = proctoringStatus?.micStatus || "off";
  const presenceState = proctoringStatus?.presenceStatus || "off";
  const tabActive = !proctoringStatus?.unproctored && !isPaused && policy.tabMonitoringEnabled;
  const warningCount = proctoringStatus?.warningCount || 0;
  const recentEvents = Array.isArray(proctoringStatus?.recentEvents) ? proctoringStatus.recentEvents : [];
  const codingActivity = proctoringStatus?.codingActivity || {};

  const camTone = camState === "active" ? "green" : camState === "interrupted" || camState === "denied" ? "red" : "amber";
  const micTone = micState === "active" ? "green" : micState === "interrupted" || micState === "denied" ? "red" : "amber";
  const fsTone = isFullscreen ? "green" : mode === "strict" ? "amber" : "green";
  const presenceTone =
    presenceState === "detected"
      ? "green"
      : presenceState === "absent" || presenceState === "multiple_faces"
      ? "amber"
      : presenceState === "off"
      ? "muted"
      : "amber";
  const tabTone = tabActive ? "green" : isPaused ? "amber" : "muted";

  const handleReportIssue = async (e) => {
    e.preventDefault();
    if (!issueDesc.trim() || !sessionId) return;
    setSubmittingIssue(true);
    try {
      await reportProctoringTechnicalIssue(sessionId, issueCategory, issueDesc.trim());
      setIssueDesc("");
      setShowIssueForm(false);
      setIssueSaved("Technical note recorded neutrally for review.");
      setTimeout(() => setIssueSaved(""), 4000);
    } catch (_err) {
      setIssueSaved("Could not submit note right now.");
    } finally {
      setSubmittingIssue(false);
    }
  };

  return (
    <div className="iv-studio-panel iv-proctor-monitor" data-testid="proctoring-monitor-panel">
      <div className="iv-proctor-mon-head">
        <div style={{ display: "flex", alignItems: "center", gap: "7px", minWidth: 0 }}>
          <ShieldCheck size={15} color="var(--ivs-accent)" />
          <div>
            <div style={{ fontSize: "0.84rem", fontWeight: 800, color: "var(--ivs-text)" }}>
              Live Proctoring · {policy.shortLabel}
            </div>
            <div style={{ fontSize: "0.68rem", color: "var(--ivs-text-faint)" }}>
              {isPaused
                ? "Monitoring paused"
                : mode === "practice"
                ? "Optional unproctored mode"
                : proctoringStatus?.monitoringActive
                ? "Local & browser telemetry active"
                : "Standby"}
            </div>
          </div>
        </div>

        <button
          type="button"
          className="iv-studio-chip"
          onClick={() => setExpanded((v) => !v)}
          data-testid="proctoring-details-toggle"
          aria-expanded={expanded}
        >
          <span>{expanded ? "Compact" : "Details"}</span>
          {warningCount > 0 && <span className="iv-proctor-warn-pill">{warningCount}</span>}
          {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      </div>

      {/* Live Status Grid with Green / Amber / Red Indicators */}
      <div className="iv-proctor-chip-grid">
        <span className={`iv-studio-status-chip ${camState === "active" ? "success" : camState === "interrupted" ? "danger" : ""}`}>
          {getToneDot(camTone)}
          <Camera size={11} />
          Cam: {camState === "active" ? "Live" : camState === "interrupted" ? "Lost" : camState === "optional" ? "Opt" : "Off"}
        </span>

        <span className={`iv-studio-status-chip ${micState === "active" ? "success" : micState === "interrupted" ? "danger" : ""}`}>
          {getToneDot(micTone)}
          <Mic size={11} />
          Mic: {micState === "active" ? "Live" : micState === "interrupted" ? "Lost" : micState === "optional" ? "Opt" : "Off"}
        </span>

        <span className={`iv-studio-status-chip ${isFullscreen ? "success" : mode === "strict" ? "warn" : ""}`}>
          {getToneDot(fsTone)}
          <Maximize2 size={11} />
          {isFullscreen ? "Fullscreen" : "Windowed"}
        </span>

        <span className={`iv-studio-status-chip ${presenceState === "detected" ? "success" : presenceState === "absent" || presenceState === "multiple_faces" ? "warn" : ""}`}>
          {getToneDot(presenceTone)}
          <Eye size={11} />
          {presenceState === "detected"
            ? "Present"
            : presenceState === "absent"
            ? "Away"
            : presenceState === "multiple_faces"
            ? "Multi-Face"
            : presenceState === "unavailable"
            ? "Unavail."
            : "Off"}
        </span>

        <span className={`iv-studio-status-chip ${tabActive ? "success" : ""}`} style={{ gridColumn: "1 / -1" }}>
          {getToneDot(tabTone)}
          <Monitor size={11} />
          Tab Monitor: {tabActive ? "Active" : isPaused ? "Paused" : "Off in Practice"}
        </span>
      </div>

      {/* Quick recovery & actions */}
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "4px" }}>
        {camState !== "active" && mode !== "practice" && (
          <button type="button" className="iv-studio-chip primary" onClick={onStartCamera}>
            <Camera size={11} /> Enable Cam
          </button>
        )}
        {!isFullscreen && mode !== "practice" && (
          <button type="button" className="iv-studio-chip" onClick={onToggleFullscreen}>
            <Maximize2 size={11} /> Fullscreen
          </button>
        )}
        {policy.allowPauseResume && (
          <button
            type="button"
            className="iv-studio-chip primary"
            onClick={isPaused ? onResumePractice : onPausePractice}
            data-testid="practice-pause-btn"
          >
            {isPaused ? <Play size={11} /> : <Pause size={11} />}
            <span>{isPaused ? "Resume" : "Pause"}</span>
          </button>
        )}
        <button
          type="button"
          className="iv-studio-chip"
          onClick={() => setShowAllModal(true)}
          data-testid="proctoring-view-all-events"
        >
          <List size={11} /> View all events ({recentEvents.length})
        </button>
        <button
          type="button"
          className="iv-studio-chip"
          onClick={() => {
            setExpanded(true);
            setShowIssueForm((v) => !v);
          }}
        >
          <Flag size={11} /> Report Issue
        </button>
      </div>

      {issueSaved && (
        <div style={{ marginTop: "4px", fontSize: "0.7rem", color: "var(--ivs-success)" }}>{issueSaved}</div>
      )}

      {/* Expandable Details Drawer */}
      {expanded && (
        <div className="iv-proctor-drawer" data-testid="proctoring-details-drawer">
          <div className="iv-proctor-drawer-row">
            <span><Wifi size={11} /> Network</span>
            <strong>{proctoringStatus?.online !== false ? "Connected" : "Offline"}</strong>
          </div>

          {isCodingLayout && policy.codingActivityTrackingEnabled && (
            <div className="iv-proctor-drawer-row">
              <span>Coding Telemetry</span>
              <strong>
                {codingActivity.runs || 0} runs · {codingActivity.pasteEvents || 0} pastes
              </strong>
            </div>
          )}

          <div style={{ marginTop: "4px" }}>
            <div style={{ fontSize: "0.69rem", fontWeight: 700, color: "var(--ivs-text-faint)", marginBottom: "4px" }}>
              Recent Events ({recentEvents.length})
            </div>
            {recentEvents.length === 0 ? (
              <div style={{ fontSize: "0.7rem", color: "var(--ivs-text-faint)", fontStyle: "italic" }}>
                No events recorded yet.
              </div>
            ) : (
              <ul className="iv-proctor-event-list">
                {recentEvents.slice(0, 5).map((ev) => (
                  <li key={ev.id}>
                    <span className={`iv-proctor-sev-dot ${ev.rule_severity || "informational"}`} />
                    <span style={{ flex: 1, minWidth: 0 }}>{ev.label || ev.event_type}</span>
                    {ev.acknowledged && <span title="Warning acknowledged">✓</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {showIssueForm && (
            <form onSubmit={handleReportIssue} className="iv-proctor-issue-form">
              <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--ivs-text)" }}>
                <AlertTriangle size={12} /> Report Technical / Accessibility Issue
              </div>
              <select
                value={issueCategory}
                onChange={(e) => setIssueCategory(e.target.value)}
                className="iv-sel-select"
                style={{ height: "30px", fontSize: "0.74rem" }}
              >
                <option value="camera">Camera / Webcam Issue</option>
                <option value="microphone">Microphone / Audio Issue</option>
                <option value="network">Internet / Slow Connection</option>
                <option value="accessibility">Accessibility / Assistive Software</option>
                <option value="browser">Browser / Fullscreen Limitation</option>
              </select>
              <textarea
                rows={2}
                value={issueDesc}
                onChange={(e) => setIssueDesc(e.target.value)}
                placeholder="Describe what happened cleanly for reviewers…"
                className="iv-studio-textarea"
                style={{ minHeight: "54px", fontSize: "0.74rem", padding: "6px 8px" }}
              />
              <button type="submit" className="iv-studio-btn primary" disabled={submittingIssue || !issueDesc.trim()}>
                {submittingIssue ? "Saving…" : "Log Issue"}
              </button>
            </form>
          )}
        </div>
      )}

      {/* View All Events Modal */}
      {showAllModal && (
        <div
          className="iv-proctor-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="All Proctoring Events"
          onClick={() => setShowAllModal(false)}
        >
          <div className="iv-studio-panel" style={{ width: "100%", maxWidth: "560px", maxHeight: "80vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
              <strong style={{ fontSize: "0.95rem" }}>All Recorded Session Events ({recentEvents.length})</strong>
              <button type="button" className="iv-studio-btn" onClick={() => setShowAllModal(false)}>
                <X size={14} /> Close
              </button>
            </div>
            {recentEvents.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--ivs-text-faint)" }}>
                No proctoring events have been logged yet for this session.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {recentEvents.map((ev) => (
                  <div key={ev.id} className="iv-proctor-timeline-row">
                    <span className={`iv-proctor-sev-dot ${ev.rule_severity || "informational"}`} />
                    <span style={{ fontWeight: 600 }}>{ev.label || ev.event_type}</span>
                    <span style={{ fontSize: "0.72rem", color: "var(--ivs-text-faint)", marginLeft: "auto" }}>
                      {ev.acknowledged ? "Acknowledged · " : ""}
                      {ev.timestamp ? new Date(ev.timestamp).toLocaleTimeString() : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
