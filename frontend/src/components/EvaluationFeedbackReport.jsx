import React from "react";
import { ArrowRight, Award, BookOpen, CheckCircle2, AlertTriangle, Lightbulb } from "lucide-react";

const DIMENSION_LABELS = [
  { key: "technical_accuracy", altKeys: ["technical_correctness", "accuracy"], label: "Technical Accuracy" },
  { key: "problem_solving", altKeys: ["system_architecture", "complexity_tradeoffs"], label: "Problem-Solving" },
  { key: "depth_of_understanding", altKeys: ["depth", "edge_case_handling"], label: "Depth of Understanding" },
  { key: "communication", altKeys: ["communication_clarity"], label: "Communication" },
  { key: "practical_reasoning", altKeys: ["reasoning"], label: "Practical Reasoning" },
];

function getPerformanceLevel(score, isEmpty) {
  if (isEmpty || score === null || score === undefined) return "Not Evaluated";
  if (score >= 8.5) return "Strong";
  if (score >= 7.0) return "Proficient";
  if (score >= 5.0) return "Developing";
  return "Needs Focus";
}

export default function EvaluationFeedbackReport({
  feedback,
  categoryLabel = "Technical Interview",
  questionNumber = 1,
  totalQuestions = 5,
  onNextQuestion,
  t = {},
}) {
  if (!feedback) return null;

  const isEmpty = Boolean(feedback.is_empty_answer);
  const hasScore = !isEmpty && typeof feedback.score === "number";
  const level = getPerformanceLevel(feedback.score, isEmpty);
  const statusLabel = isEmpty ? "Not Evaluated (Empty Answer)" : "Evaluated";

  // Extract genuinely evaluated dimensions only (never invent scores)
  const rubric = feedback.rubric || feedback.dimension_scores || feedback.dimensions || {};
  const evaluatedDimensions = DIMENSION_LABELS.map((dim) => {
    const keys = [dim.key, ...dim.altKeys];
    for (const k of keys) {
      const val = rubric?.[k];
      const num = typeof val === "number" ? val : typeof val?.score === "number" ? val.score : null;
      if (num !== null) {
        return { label: dim.label, score: Math.round(num * 10) / 10 };
      }
    }
    return null;
  }).filter(Boolean);

  const strengths = Array.isArray(feedback.strengths) ? feedback.strengths : [];
  const improvements = Array.isArray(feedback.improvements) ? feedback.improvements : [];
  const suggestedImprovement = feedback.suggested_improvement || feedback.improvement_suggestion || "";
  const learningTopics = Array.isArray(feedback.learning_recommendations)
    ? feedback.learning_recommendations
    : Array.isArray(feedback.recommended_topics)
    ? feedback.recommended_topics
    : [];

  return (
    <div
      data-testid="evaluation-feedback-report"
      style={{
        background: "var(--iv-surface)",
        border: "1px solid var(--iv-border)",
        borderRadius: "var(--iv-radius-md)",
        overflow: "hidden",
      }}
    >
      {/* Evaluation Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "12px",
          padding: "16px 20px",
          background: "var(--iv-bg-subtle)",
          borderBottom: "1px solid var(--iv-border)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <Award size={18} color="var(--iv-accent)" />
          <div>
            <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--iv-text)" }}>
              {t.evaluation || "Evaluation Report"} — {categoryLabel}
            </div>
            <div style={{ fontSize: "0.76rem", color: "var(--iv-text-secondary)", marginTop: "2px" }}>
              {t.questionLabel || "Question"} {questionNumber} {t.of || "of"} {totalQuestions} • {statusLabel} • {level}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          {hasScore && (
            <div
              style={{
                padding: "4px 12px",
                borderRadius: "var(--iv-radius-sm)",
                background: "var(--iv-accent-soft)",
                border: "1px solid var(--iv-accent-border)",
                color: "#86efac",
                fontWeight: 700,
                fontSize: "0.85rem",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {feedback.score} / 10
            </div>
          )}
          {onNextQuestion && (
            <button type="button" onClick={onNextQuestion} className="cv-btn-primary">
              <span>Next Question</span>
              <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Report Body */}
      <div style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "18px" }}>
        {/* Overall Assessment */}
        {feedback.summary && (
          <div>
            <div style={{ fontSize: "0.76rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--iv-text-muted)", marginBottom: "6px" }}>
              Overall Assessment
            </div>
            <p style={{ margin: 0, fontSize: "0.9rem", lineHeight: 1.65, color: "var(--iv-text)" }}>
              {feedback.summary}
            </p>
          </div>
        )}

        {/* Score Breakdown (only genuinely evaluated dimensions) */}
        {evaluatedDimensions.length > 0 && (
          <div
            style={{
              padding: "14px 16px",
              borderRadius: "var(--iv-radius-sm)",
              background: "var(--iv-bg-subtle)",
              border: "1px solid var(--iv-border-subtle)",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "12px",
            }}
          >
            {evaluatedDimensions.map((dim) => (
              <div key={dim.label}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", marginBottom: "5px" }}>
                  <span style={{ color: "var(--iv-text-secondary)" }}>{dim.label}</span>
                  <span style={{ color: "var(--iv-text)", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{dim.score}/10</span>
                </div>
                <div style={{ height: "4px", borderRadius: "2px", background: "var(--iv-surface-raised)", overflow: "hidden" }}>
                  <div style={{ width: `${Math.min(100, (dim.score / 10) * 100)}%`, height: "100%", background: "var(--iv-accent)" }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Strengths & Areas for Improvement */}
        {(strengths.length > 0 || improvements.length > 0) && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "16px" }}>
            {strengths.length > 0 && (
              <div style={{ padding: "14px 16px", borderRadius: "var(--iv-radius-sm)", background: "var(--iv-bg-subtle)", border: "1px solid var(--iv-border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", fontWeight: 700, color: "#86efac", marginBottom: "8px" }}>
                  <CheckCircle2 size={14} /> {t.strengths || "Strengths"}
                </div>
                <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.84rem", lineHeight: 1.55, color: "var(--iv-text)" }}>
                  {strengths.map((s, idx) => (
                    <li key={idx} style={{ marginBottom: "4px" }}>{s}</li>
                  ))}
                </ul>
              </div>
            )}

            {improvements.length > 0 && (
              <div style={{ padding: "14px 16px", borderRadius: "var(--iv-radius-sm)", background: "var(--iv-bg-subtle)", border: "1px solid var(--iv-border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", fontWeight: 700, color: "#fde047", marginBottom: "8px" }}>
                  <AlertTriangle size={14} /> {t.improvements || "Areas for Improvement"}
                </div>
                <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.84rem", lineHeight: 1.55, color: "var(--iv-text)" }}>
                  {improvements.map((im, idx) => (
                    <li key={idx} style={{ marginBottom: "4px" }}>{im}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Suggested Improvement */}
        {suggestedImprovement && (
          <div style={{ paddingLeft: "12px", borderLeft: "2px solid var(--iv-accent)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", fontWeight: 700, color: "var(--iv-text-secondary)", marginBottom: "4px" }}>
              <Lightbulb size={14} color="var(--iv-accent)" /> Suggested Improvement
            </div>
            <div style={{ fontSize: "0.86rem", lineHeight: 1.6, color: "var(--iv-text)" }}>
              {suggestedImprovement}
            </div>
          </div>
        )}

        {/* Learning Recommendations */}
        {learningTopics.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontSize: "0.76rem", fontWeight: 700, color: "var(--iv-text-muted)" }}>
              <BookOpen size={13} /> Study Next:
            </span>
            {learningTopics.map((topic, idx) => (
              <span key={idx} className="cv-tag cv-tag-accent">
                {topic}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
