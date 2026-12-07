import React, { useEffect, useState } from "react";
import { Activity, ChevronDown, ChevronUp, Clock, Layers } from "lucide-react";

function formatElapsed(sec) {
  const s = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

/**
 * Displays strictly genuine live session telemetry backed by active session state.
 * Never fabricates percentages or synthetic scores.
 */
export default function SessionIntelligencePanel({
  session = null,
  currentCoreIndex = 1,
  totalCoreQuestions = 5,
  isFollowUp = false,
  activeCategoryLabel = "Technical",
  answeredCount = 0,
  hasDraftAnswer = false,
  hasFeedback = false,
  loading = false,
  timeLeft = 0,
  isTimerPaused = false,
  isCodingDomain = false,
  codingLangLabel = "Python 3",
  spokenLanguageLabel = "English",
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    let startMs = Date.now();
    if (session?.created_at) {
      const raw = String(session.created_at);
      const utcRaw = /[Z]$|[+\-]\d{2}:?\d{2}$/.test(raw) ? raw : `${raw}Z`;
      const parsed = new Date(utcRaw).getTime();
      if (Number.isFinite(parsed) && parsed <= Date.now()) {
        startMs = parsed;
      }
    }
    const updateElapsed = () => {
      const diff = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
      setElapsedSeconds(Number.isFinite(diff) ? diff : 0);
    };
    updateElapsed();
    const id = setInterval(updateElapsed, 1000);
    return () => clearInterval(id);
  }, [session?.created_at, session?.session_id]);

  const answerStatusLabel = loading
    ? "Evaluating…"
    : hasFeedback
    ? "Evaluated"
    : hasDraftAnswer
    ? "Draft in progress"
    : "Awaiting response";

  return (
    <div className="iv-studio-panel iv-intel-card" data-testid="session-intelligence-panel">
      <div className="iv-intel-head">
        <span style={{ display: "inline-flex", alignItems: "center", gap: "7px", fontSize: "0.84rem", fontWeight: 800 }}>
          <Activity size={14} color="var(--ivs-accent)" />
          Session Intelligence
        </span>
        <button
          type="button"
          className="iv-studio-chip"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          data-testid="session-intel-toggle"
        >
          <span>{collapsed ? "Show" : "Hide"}</span>
          {collapsed ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
        </button>
      </div>

      {!collapsed && (
        <dl className="iv-intel-grid">
          <div className="iv-intel-item">
            <dt>Question Progress</dt>
            <dd>{currentCoreIndex} / {totalCoreQuestions}</dd>
          </div>

          <div className="iv-intel-item">
            <dt>Current Stage</dt>
            <dd>{isFollowUp ? `${activeCategoryLabel} · Follow-up` : activeCategoryLabel}</dd>
          </div>

          <div className="iv-intel-item">
            <dt><Clock size={11} /> Session Elapsed</dt>
            <dd>{formatElapsed(elapsedSeconds)}</dd>
          </div>

          <div className="iv-intel-item">
            <dt>Question Timer</dt>
            <dd>{formatElapsed(timeLeft)}{isTimerPaused ? " (Paused)" : ""}</dd>
          </div>

          <div className="iv-intel-item">
            <dt>Answer Status</dt>
            <dd>{answerStatusLabel}</dd>
          </div>

          <div className="iv-intel-item">
            <dt>Responses Logged</dt>
            <dd>{answeredCount} submitted</dd>
          </div>

          <div className="iv-intel-item">
            <dt><Layers size={11} /> Track Language</dt>
            <dd>{isCodingDomain ? codingLangLabel : spokenLanguageLabel}</dd>
          </div>

          <div className="iv-intel-item">
            <dt>Session Status</dt>
            <dd style={{ textTransform: "capitalize" }}>{session?.status || "active"}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}
