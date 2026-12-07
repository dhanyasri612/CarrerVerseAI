import React from "react";
import { AlertTriangle, CheckCircle2, Database, X } from "lucide-react";

export default function CopilotContextPanel({
  open,
  onClose,
  copy,
  latestAssistantMeta,
}) {
  if (!open) return null;

  const relevantSources = latestAssistantMeta?.relevant_sources || [];
  const contextUsed = latestAssistantMeta?.context_used || {};
  const queried = contextUsed.sources_queried || [];
  const skipped = contextUsed.sources_skipped || [];
  const provenance = contextUsed.provenance_counts || {};
  const limitations = latestAssistantMeta?.limitations || [];
  const evidenceRefs = latestAssistantMeta?.evidence_references || [];

  const moduleLabel = (key) => copy.moduleNames?.[key] || key;

  return (
    <aside
      className="cvc-context-panel"
      aria-label={copy.contextTitle}
      data-testid="copilot-context-panel"
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: "0.86rem" }}>
          <Database size={15} color="var(--cv-accent)" />
          <span>{copy.contextTitle}</span>
        </div>
        <button
          type="button"
          className="cvc-icon-btn"
          onClick={onClose}
          aria-label={copy.hideContext}
          data-testid="copilot-context-close"
          style={{ padding: "4px 6px" }}
        >
          <X size={13} />
        </button>
      </div>

      {!latestAssistantMeta ? (
        <div className="cvc-panel-section" style={{ fontSize: "0.8rem", color: "var(--cv-text-muted)" }}>
          {copy.noContextYet}
        </div>
      ) : (
        <>
          <div className="cvc-panel-section">
            <div className="cvc-panel-heading">{copy.modulesUsed}</div>
            {relevantSources.length > 0 ? (
              <div className="cvc-chip-wrap">
                {relevantSources.map((src) => (
                  <span key={src} className="cvc-module-pill">
                    {moduleLabel(src)}
                  </span>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: "0.78rem", color: "var(--cv-text-muted)" }}>
                {queried.length > 0 ? queried.map(moduleLabel).join(", ") : "None"}
              </div>
            )}

            {skipped.length > 0 && (
              <div style={{ marginTop: 8, fontSize: "0.72rem", color: "var(--cv-text-muted)" }}>
                <strong>{copy.modulesSkipped}:</strong> {skipped.slice(0, 5).map(moduleLabel).join(", ")}
                {skipped.length > 5 ? ` +${skipped.length - 5}` : ""}
              </div>
            )}
          </div>

          <div className="cvc-panel-section">
            <div className="cvc-panel-heading">{copy.evidenceSources}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.78rem" }}>
              {Object.entries(copy.tierLabels).map(([tierKey, label]) => (
                <div
                  key={tierKey}
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
                >
                  <span className={`cvc-tier-badge ${tierKey}`}>{label}</span>
                  <span style={{ fontWeight: 700 }}>{provenance[tierKey] ?? 0}</span>
                </div>
              ))}
            </div>
            {evidenceRefs.length > 0 && (
              <div style={{ marginTop: 8, fontSize: "0.72rem", color: "var(--cv-text-muted)" }}>
                {evidenceRefs.length} evidence item(s) cited in last reply.
              </div>
            )}
          </div>

          <div className="cvc-panel-section">
            <div className="cvc-panel-heading">{copy.dataFreshness}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.78rem" }}>
              <CheckCircle2 size={14} color="var(--cv-success)" />
              <span>
                {contextUsed.llm_fallback_used
                  ? "Deterministic evidence summary mode"
                  : "Live CareerVerse database query"}
              </span>
            </div>
            {latestAssistantMeta.intent && (
              <div style={{ marginTop: 6, fontSize: "0.72rem", color: "var(--cv-text-muted)" }}>
                Intent: <code>{latestAssistantMeta.intent}</code>
              </div>
            )}
          </div>

          {limitations.length > 0 && (
            <div className="cvc-panel-section">
              <div className="cvc-panel-heading" style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <AlertTriangle size={12} color="var(--cv-warning)" />
                <span>{copy.missingWarnings}</span>
              </div>
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: "0.75rem", color: "var(--cv-text-muted)" }}>
                {limitations.map((lim, idx) => (
                  <li key={idx} style={{ marginBottom: 4 }}>
                    {lim}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
