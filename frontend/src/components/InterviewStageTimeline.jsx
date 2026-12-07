import React from "react";
import { Check, Sparkles } from "lucide-react";

/**
 * Displays real backend interview stage progression based on core question index,
 * total core questions, recorded transcript answers, and follow-up state.
 */
export default function InterviewStageTimeline({
  currentCoreIndex = 1,
  totalCoreQuestions = 5,
  isFollowUp = false,
  answeredCount = 0,
  stageLabel = "Technical Assessment",
}) {
  const total = Math.max(1, Math.min(25, Number(totalCoreQuestions) || 5));
  const current = Math.max(1, Math.min(total, Number(currentCoreIndex) || 1));
  const completedSteps = Math.max(0, Math.min(total, Math.max(Number(answeredCount) || 0, current - 1)));
  const pct = Math.min(100, Math.round(((completedSteps + (isFollowUp ? 0.5 : 0)) / total) * 100));

  const visibleSteps = total <= 10 ? Array.from({ length: total }, (_, i) => i + 1) : null;

  return (
    <div className="iv-studio-stage-timeline" data-testid="interview-stage-timeline">
      <div className="iv-stage-timeline-head">
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span className="iv-stage-kicker">
            <Sparkles size={12} color="var(--ivs-accent)" />
            Stage Progress
          </span>
          <span className="iv-stage-label">{stageLabel}</span>
          {isFollowUp && <span className="iv-studio-status-chip accent">Follow-up Probe</span>}
        </div>
        <span className="iv-stage-counter">
          Question <strong>{current}</strong> of <strong>{total}</strong> · {completedSteps} answered
        </span>
      </div>

      {visibleSteps ? (
        <div className="iv-stage-steps-row" role="list" aria-label="Interview stage progression">
          {visibleSteps.map((stepNum) => {
            const isDone = stepNum < current || (stepNum === current && completedSteps >= current);
            const isCurrent = stepNum === current;
            return (
              <div
                key={stepNum}
                role="listitem"
                aria-current={isCurrent ? "step" : undefined}
                className={`iv-stage-step ${isCurrent ? "current" : isDone ? "done" : "upcoming"}`}
                title={`Question ${stepNum}${isCurrent ? " (Active)" : isDone ? " (Completed)" : ""}`}
              >
                <span className="iv-stage-dot">
                  {isDone && !isCurrent ? <Check size={10} /> : stepNum}
                </span>
                {stepNum < total && <span className={`iv-stage-connector ${isDone ? "done" : ""}`} />}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="iv-stage-progress-track" role="progressbar" aria-valuenow={current} aria-valuemin={1} aria-valuemax={total}>
          <div className="iv-stage-progress-fill" style={{ width: `${Math.max(6, pct)}%` }} />
        </div>
      )}
    </div>
  );
}
