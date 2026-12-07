import React from "react";
import { ArrowRight, Bot, Cpu } from "lucide-react";

export default function ArchitectureDiagram({ components = [], summary = "", onAskMentor }) {
  return (
    <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="pb-architecture-diagram">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <Cpu size={15} color="var(--pb-accent)" />
          <strong style={{ fontSize: "0.9rem" }}>System Component &amp; Data Flow</strong>
        </div>
        {onAskMentor && (
          <button
            type="button"
            className="cvpb-btn-secondary"
            style={{ fontSize: "0.74rem", padding: "4px 9px" }}
            onClick={() =>
              onAskMentor(
                "Challenge my system architecture: what are the main bottlenecks, failure modes, and trade-offs between these components?"
              )
            }
          >
            <Bot size={13} /> Discuss Trade-Offs with Mentor
          </button>
        )}
      </div>

      {summary && (
        <p style={{ margin: 0, fontSize: "0.83rem", lineHeight: 1.55, color: "var(--cv-text-muted)" }}>
          {summary}
        </p>
      )}

      {components.length === 0 ? (
        <div style={{ fontSize: "0.79rem", color: "var(--cv-text-faint)", padding: "8px 0" }}>
          No separate architecture component nodes returned yet. Generate or regenerate the project plan to populate layers.
        </div>
      ) : (
        <div className="cvpb-arch-flow">
          {components.map((comp, idx) => (
            <div key={idx} className="cvpb-arch-node">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <span className="cvpb-badge violet" style={{ fontSize: "0.66rem" }}>
                  Layer {String(idx + 1).padStart(2, "0")}
                </span>
                {idx < components.length - 1 && (
                  <ArrowRight size={13} color="var(--pb-cyan)" aria-hidden="true" />
                )}
              </div>
              <div style={{ fontWeight: 700, fontSize: "0.84rem", marginTop: 6 }}>
                {comp.name || comp.component || `Component ${idx + 1}`}
              </div>
              <div style={{ fontSize: "0.77rem", color: "var(--cv-text-muted)", marginTop: 4, lineHeight: 1.45 }}>
                {comp.responsibility || comp.description || "Core layer responsibility"}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
