import React from "react";
import { Bot, Scale } from "lucide-react";

export default function DecisionComparison({ items = [], fallbackStack = [], onAskMentor }) {
  if (items.length === 0 && fallbackStack.length === 0) {
    return (
      <div className="cvpb-panel" style={{ fontSize: "0.8rem", color: "var(--cv-text-muted)" }}>
        No technology justifications were provided in the saved plan yet.
      </div>
    );
  }

  const normalized =
    items.length > 0
      ? items.map((item) => ({
          decision: item.technology || item.name || "Selected Technology",
          reasoning: item.reason || item.why || item.justification || "Persisted without additional rationale text.",
          alternatives: item.alternatives || null,
          tradeoffs: item.tradeoffs || item.disadvantages || null,
        }))
      : fallbackStack.map((tech) => ({
          decision: tech,
          reasoning: "Selected in project stack; generate an engineering plan for explicit architectural justification.",
          alternatives: null,
          tradeoffs: null,
        }));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }} data-testid="pb-decision-comparison">
      {normalized.map((entry, idx) => (
        <div key={idx} className="cvpb-decision-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Scale size={14} color="var(--pb-accent)" />
              <strong style={{ fontSize: "0.88rem" }}>Decision: {entry.decision}</strong>
            </div>
            {onAskMentor && (
              <button
                type="button"
                className="cvpb-btn-secondary"
                style={{ fontSize: "0.72rem", padding: "3px 8px" }}
                onClick={() =>
                  onAskMentor(
                    `Let's evaluate choosing ${entry.decision}: what alternatives exist, what are the pros/cons and trade-offs, and when would I reconsider this choice?`,
                    "technology"
                  )
                }
              >
                <Bot size={12} /> Compare Alternatives
              </button>
            )}
          </div>

          <div style={{ fontSize: "0.81rem", lineHeight: 1.5 }}>
            <strong>Reasoning:</strong> {entry.reasoning}
          </div>

          <div className="cvpb-spec-grid" style={{ fontSize: "0.76rem", color: "var(--cv-text-muted)" }}>
            <div>
              <strong>Alternatives &amp; Trade-Offs:</strong>{" "}
              {entry.alternatives || entry.tradeoffs
                ? `${entry.alternatives || ""} ${entry.tradeoffs || ""}`
                : "Not separately returned in plan JSON — click Compare Alternatives to reason through alternatives & trade-offs with the AI Mentor."}
            </div>
            <div>
              <strong>When to Reconsider:</strong> When scaling constraints, team operational experience, or latency/consistency SLA shifts beyond the current scope.
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
