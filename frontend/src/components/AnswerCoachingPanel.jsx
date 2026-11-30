import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  EyeOff,
  ListChecks,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { getInterviewAnswerCoaching } from "../services/careerService";

const EMPTY_TRANSLATIONS = {};

export default function AnswerCoachingPanel({
  sessionId,
  questionId,
  selectedLanguage = "en",
  t = EMPTY_TRANSLATIONS,
  autoLoad = false,
  disabled = false,
}) {
  const [expandedState, setExpandedState] = useState({ key: null, value: false });
  const [sampleState, setSampleState] = useState({ key: null, value: false });
  const [loadingState, setLoadingState] = useState({ key: null, value: false });
  const [errorState, setErrorState] = useState({ key: null, value: null });
  const [coachingState, setCoachingState] = useState({ key: null, value: null });

  const cacheKey = `${sessionId || "no-session"}:${questionId || "active"}:${selectedLanguage}`;
  const expanded = expandedState.key === cacheKey && expandedState.value;
  const showSample = sampleState.key === cacheKey && sampleState.value;
  const loading = loadingState.key === cacheKey && loadingState.value;
  const error = errorState.key === cacheKey ? errorState.value : null;
  const coaching = coachingState.key === cacheKey ? coachingState.value : null;
  const guidanceLoadError =
    t.guidanceLoadError || "Could not load answer guidance right now. Please retry.";

  const fetchCoaching = useCallback(async (isCurrent = () => true) => {
    if (!sessionId || String(sessionId).startsWith("preview-") || disabled) {
      if (isCurrent()) setLoadingState({ key: cacheKey, value: false });
      return;
    }

    setLoadingState({ key: cacheKey, value: true });
    setErrorState({ key: cacheKey, value: null });
    try {
      const data = await getInterviewAnswerCoaching(sessionId, {
        language: selectedLanguage,
        includeCodeSolution: false,
      });
      if (isCurrent()) {
        setCoachingState({ key: cacheKey, value: data });
      }
    } catch {
      if (isCurrent()) {
        setErrorState({
          key: cacheKey,
          value: guidanceLoadError,
        });
      }
    } finally {
      if (isCurrent()) {
        setLoadingState({ key: cacheKey, value: false });
      }
    }
  }, [cacheKey, disabled, guidanceLoadError, selectedLanguage, sessionId]);

  useEffect(() => {
    if (!autoLoad) return undefined;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void fetchCoaching(() => active);
    });
    return () => {
      active = false;
    };
  }, [autoLoad, fetchCoaching]);

  if (disabled) return null;

  const toggleExpanded = () => {
    const next = !(expandedState.key === cacheKey && expandedState.value);
    if (next && !autoLoad && !coaching && !loading && !error) {
      void fetchCoaching();
    }
    setExpandedState({
      key: cacheKey,
      value: next,
    });
  };
  const toggleSample = () => {
    setSampleState((previous) => ({
      key: cacheKey,
      value: previous.key === cacheKey ? !previous.value : true,
    }));
  };
  const previewOutline = Array.isArray(coaching?.answer_structure)
    ? coaching.answer_structure.slice(0, 2)
    : [];
  const previewConcepts = Array.isArray(coaching?.key_points)
    ? coaching.key_points.slice(0, 3)
    : [];

  return (
    <div
      data-testid="answer-coaching-panel"
      style={{
        background: "var(--iv-surface)",
        border: "1px solid var(--iv-border)",
        borderRadius: "var(--iv-radius-md)",
        overflow: "hidden",
      }}
    >
      {/* Progressive Disclosure Trigger Header */}
      <button
        type="button"
        data-testid="coaching-toggle-btn"
        onClick={toggleExpanded}
        aria-expanded={expanded}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "12px 18px",
          background: expanded ? "var(--iv-bg-subtle)" : "transparent",
          border: "none",
          borderBottom: expanded ? "1px solid var(--iv-border)" : "none",
          color: "var(--iv-text)",
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <Compass size={16} color="var(--iv-accent)" />
          <span style={{ fontSize: "0.88rem", fontWeight: 700 }}>
            {t.howShouldIAnswer || "How should I answer?"}
          </span>
          <span style={{ fontSize: "0.74rem", color: "var(--iv-text-muted)" }}>
            {t.coachingDoesNotAffectScore || "Coach guidance • Does not affect your score"}
          </span>
        </div>
        {expanded ? (
          <ChevronUp size={16} color="var(--iv-text-secondary)" />
        ) : (
          <ChevronDown size={16} color="var(--iv-text-secondary)" />
        )}
      </button>

      {!expanded && loading && (
        <div
          data-testid="coaching-loading"
          role="status"
          style={{ display: "flex", alignItems: "center", gap: "8px", padding: "14px 18px", fontSize: "0.85rem", color: "var(--iv-text-secondary)" }}
        >
          <Loader2 size={14} className="animate-spin" color="var(--iv-accent)" />
          <span>{t.preparingGuidance || "Preparing answer guidance…"}</span>
        </div>
      )}

      {!expanded && error && (
        <div
          data-testid="coaching-error"
          role="alert"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            padding: "12px 18px",
            color: "var(--iv-text)",
            fontSize: "0.85rem",
          }}
        >
          <span>{error}</span>
          <button type="button" onClick={() => fetchCoaching()} className="cv-btn-secondary">
            <RefreshCw size={12} /> {t.retry || "Retry"}
          </button>
        </div>
      )}

      {!expanded && !loading && !error && coaching && (
        <div
          data-testid="coaching-preview"
          style={{ padding: "4px 18px 18px", display: "grid", gap: "14px" }}
        >
          {coaching.interviewer_expects && (
            <div>
              <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--iv-text-muted)", marginBottom: "5px" }}>
                {t.interviewerExpects || "What the interviewer expects"}
              </div>
              <p style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.6, color: "var(--iv-text)" }}>
                {coaching.interviewer_expects}
              </p>
            </div>
          )}
          {previewOutline.length > 0 && (
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.74rem", fontWeight: 700, color: "var(--iv-text-muted)", marginBottom: "5px" }}>
                <ListChecks size={13} color="var(--iv-accent)" />
                {t.answerOutline || "Short answer outline"}
              </div>
              <ol style={{ margin: 0, paddingLeft: "19px", fontSize: "0.88rem", lineHeight: 1.6, color: "var(--iv-text)" }}>
                {previewOutline.map((step, index) => (
                  <li key={`${index}-${step}`}>{String(step).replace(/^\d+\.\s*/, "")}</li>
                ))}
              </ol>
            </div>
          )}
          {previewConcepts.length > 0 && (
            <div>
              <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--iv-text-muted)", marginBottom: "5px" }}>
                {t.importantConcepts || "Important concepts"}
              </div>
              <ul style={{ margin: 0, paddingLeft: "19px", fontSize: "0.88rem", lineHeight: 1.6, color: "var(--iv-text-secondary)" }}>
                {previewConcepts.map((point, index) => <li key={`${index}-${point}`}>{point}</li>)}
              </ul>
            </div>
          )}
          {coaching.candidate_evidence && (
            <p style={{ margin: 0, fontSize: "0.83rem", lineHeight: 1.55, color: "var(--iv-text-secondary)" }}>
              <ShieldCheck size={14} style={{ display: "inline", marginRight: "6px", verticalAlign: "text-bottom" }} />
              {coaching.candidate_evidence}
            </p>
          )}
        </div>
      )}

      {/* Expanded Coaching Body */}
      {expanded && (
        <div
          data-testid="coaching-body"
          style={{
            padding: "18px 20px",
            display: "flex",
            flexDirection: "column",
            gap: "16px",
          }}
        >
          {loading && (
            <div
              data-testid="coaching-loading"
              style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.85rem", color: "var(--iv-text-secondary)" }}
            >
              <Loader2 size={14} className="animate-spin" color="var(--iv-accent)" />
              <span>{t.preparingGuidance || "Preparing answer guidance…"}</span>
            </div>
          )}

          {!loading && error && (
            <div
              data-testid="coaching-error"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
                padding: "10px 12px",
                borderRadius: "var(--iv-radius-sm)",
                background: "var(--iv-danger-soft)",
                border: "1px solid rgba(239, 68, 68, 0.3)",
                color: "#fca5a5",
                fontSize: "0.82rem",
              }}
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => fetchCoaching()}
                className="cv-btn-secondary"
                style={{ padding: "4px 10px", fontSize: "0.76rem" }}
              >
                <RefreshCw size={12} /> {t.retry || "Retry"}
              </button>
            </div>
          )}

          {!loading && !error && coaching && (
            <>
              {/* 1. What the interviewer expects */}
              <div>
                <div style={{ fontSize: "0.74rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--iv-text-muted)", marginBottom: "5px" }}>
                  {t.interviewerExpects || "What the interviewer expects"}
                </div>
                <p style={{ margin: 0, fontSize: "0.88rem", lineHeight: 1.6, color: "var(--iv-text)" }}>
                  {coaching.interviewer_expects}
                </p>
              </div>

              {/* 2. Suggested answer structure */}
              {Array.isArray(coaching.answer_structure) && coaching.answer_structure.length > 0 && (
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.74rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--iv-text-muted)", marginBottom: "6px" }}>
                    <ListChecks size={13} color="var(--iv-accent)" /> {t.answerOutline || "Suggested answer structure"}
                  </div>
                  <ol style={{ margin: 0, paddingLeft: "18px", fontSize: "0.86rem", lineHeight: 1.6, color: "var(--iv-text)" }}>
                    {coaching.answer_structure.map((step, idx) => (
                      <li key={idx} style={{ marginBottom: "4px" }}>
                        {String(step).replace(/^\d+\.\s*/, "")}
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* 3. Important points to cover & 5. Common mistakes */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "14px" }}>
                {Array.isArray(coaching.key_points) && coaching.key_points.length > 0 && (
                  <div className="cv-panel-inset" style={{ padding: "12px 14px" }}>
                    <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--iv-accent)", marginBottom: "6px" }}>
                      {t.importantConcepts || "Important concepts"}
                    </div>
                    <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "0.82rem", lineHeight: 1.55, color: "var(--iv-text-secondary)" }}>
                      {coaching.key_points.map((pt, idx) => (
                        <li key={idx} style={{ marginBottom: "3px" }}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {Array.isArray(coaching.common_mistakes) && coaching.common_mistakes.length > 0 && (
                  <div className="cv-panel-inset" style={{ padding: "12px 14px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.76rem", fontWeight: 700, color: "var(--cv-warning, #d97706)", marginBottom: "6px" }}>
                      <AlertTriangle size={12} /> {t.commonMistakes || "Common mistakes to avoid"}
                    </div>
                    <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "0.82rem", lineHeight: 1.55, color: "var(--iv-text-secondary)" }}>
                      {coaching.common_mistakes.map((m, idx) => (
                        <li key={idx} style={{ marginBottom: "3px" }}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* 4. Relevant candidate evidence */}
              {coaching.candidate_evidence && (
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: "var(--iv-radius-sm)",
                    background: "var(--iv-bg-subtle)",
                    borderLeft: `3px solid ${coaching.has_grounded_evidence ? "var(--iv-accent)" : "var(--iv-border-strong)"}`,
                    fontSize: "0.83rem",
                    lineHeight: 1.55,
                    color: "var(--iv-text-secondary)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 700, color: "var(--iv-text)", marginBottom: "3px", fontSize: "0.76rem" }}>
                    <ShieldCheck size={13} color={coaching.has_grounded_evidence ? "var(--iv-accent)" : "var(--iv-text-muted)"} />
                    <span>
                      {coaching.has_grounded_evidence
                        ? (t.verifiedCandidateEvidence || "Relevant candidate evidence (verified)")
                        : (t.generalGuidance || "General conceptual guidance")}
                    </span>
                  </div>
                  <div>{coaching.candidate_evidence}</div>
                </div>
              )}

              {/* 6. Separate Optional Sample Answer Action */}
              {coaching.sample_answer && (
                <div style={{ borderTop: "1px solid var(--iv-border-subtle)", paddingTop: "12px" }}>
                  <button
                    type="button"
                    data-testid="show-sample-answer-btn"
                    onClick={toggleSample}
                    className="cv-btn-secondary"
                    style={{ fontSize: "0.8rem", padding: "6px 12px" }}
                  >
                    {showSample ? <EyeOff size={14} /> : <Eye size={14} />}
                    <span>{showSample ? (t.hideSampleAnswer || "Hide sample answer") : (t.showSampleAnswer || "Show sample answer")}</span>
                  </button>

                  {showSample && (
                    <div
                      data-testid="coaching-sample-answer"
                      style={{
                        marginTop: "10px",
                        padding: "12px 14px",
                        borderRadius: "var(--iv-radius-sm)",
                        background: "var(--iv-bg-subtle)",
                        border: "1px solid var(--iv-accent-border)",
                        fontSize: "0.86rem",
                        lineHeight: 1.65,
                        color: "var(--iv-text)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.73rem", fontWeight: 700, color: "#86efac", marginBottom: "6px" }}>
                        <BookOpen size={12} /> {t.sampleAnswerGuide || "Sample answer guide (write your own response below)"}
                      </div>
                      <div>{coaching.sample_answer}</div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
