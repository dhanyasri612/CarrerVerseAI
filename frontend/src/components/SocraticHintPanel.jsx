import React, { useState } from "react";
import { ChevronDown, ChevronUp, Lightbulb, Loader2, RefreshCw, X } from "lucide-react";

/**
 * Parses raw Socratic hint text into:
 * - primaryHint: one concise conceptual hint
 * - additionalClue: optional second distinct clue
 * - detailedExplanation: remaining explanation for expandable view
 * Strips accidental multilingual duplication or internal prompt/metadata prefixes.
 */
export function parseSocraticHint(rawText = "") {
  const cleaned = String(rawText || "")
    .replace(/\[(?:Socratic|Metadata|Internal|Prompt|Hint)[^\]]*\]\s*/gi, "")
    .replace(/^(?:Hint|Socratic Hint|Clue)\s*:\s*/i, "")
    .trim();

  if (!cleaned) {
    return { primaryHint: "", additionalClue: "", detailedExplanation: "" };
  }

  // Split into non-empty paragraphs or sentences, deduplicating repeated blocks
  const rawParagraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const uniqueParagraphs = [];
  const seen = new Set();
  for (const p of rawParagraphs) {
    const norm = p.toLowerCase().replace(/\s+/g, " ");
    if (!seen.has(norm)) {
      seen.add(norm);
      uniqueParagraphs.push(p);
    }
  }

  if (uniqueParagraphs.length >= 3) {
    return {
      primaryHint: uniqueParagraphs[0],
      additionalClue: uniqueParagraphs[1],
      detailedExplanation: uniqueParagraphs.slice(2).join("\n\n"),
    };
  }

  if (uniqueParagraphs.length === 2) {
    return {
      primaryHint: uniqueParagraphs[0],
      additionalClue: "",
      detailedExplanation: uniqueParagraphs[1],
    };
  }

  // Single paragraph: split cleanly by sentence boundaries
  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length <= 1) {
    return { primaryHint: cleaned, additionalClue: "", detailedExplanation: "" };
  }
  if (sentences.length === 2) {
    return {
      primaryHint: sentences[0],
      additionalClue: sentences[1],
      detailedExplanation: "",
    };
  }
  return {
    primaryHint: sentences[0],
    additionalClue: sentences[1],
    detailedExplanation: sentences.slice(2).join(" "),
  };
}

export default function SocraticHintPanel({
  hints = [],
  loading = false,
  error = null,
  onRetry = null,
  onClose = null,
  title = "Socratic Hint",
}) {
  const [expanded, setExpanded] = useState(false);

  if (!loading && !error && (!hints || hints.length === 0)) {
    return null;
  }

  const latestHint = hints.length > 0 ? hints[hints.length - 1] : null;
  const parsed = parseSocraticHint(latestHint?.text || "");

  return (
    <div
      data-testid="socratic-hint-panel"
      style={{
        background: "var(--iv-surface)",
        border: "1px solid var(--iv-accent-border)",
        borderRadius: "var(--iv-radius-md)",
        padding: "16px 20px",
        display: "flex",
        flexDirection: "column",
        gap: "10px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <Lightbulb size={15} color="var(--iv-accent)" />
          <span style={{ fontSize: "0.86rem", fontWeight: 700, color: "var(--iv-text)" }}>
            {title}
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close hint"
            style={{
              background: "transparent",
              border: "none",
              color: "var(--iv-text-muted)",
              cursor: "pointer",
              padding: "2px",
              display: "inline-flex",
            }}
          >
            <X size={15} />
          </button>
        )}
      </div>

      {loading && (
        <div
          data-testid="socratic-hint-loading"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            fontSize: "0.85rem",
            color: "var(--iv-text-secondary)",
          }}
        >
          <Loader2 size={14} className="animate-spin" color="var(--iv-accent)" />
          <span>Generating concise hint…</span>
        </div>
      )}

      {!loading && error && (
        <div
          data-testid="socratic-hint-error"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            padding: "10px 12px",
            borderRadius: "var(--iv-radius-sm)",
            background: "var(--iv-danger-soft)",
            border: "1px solid rgba(239, 68, 68, 0.3)",
            color: "#fca5a5",
            fontSize: "0.83rem",
          }}
        >
          <span>{error}</span>
          {onRetry && (
            <button type="button" onClick={onRetry} className="cv-btn-secondary" style={{ padding: "5px 10px", fontSize: "0.78rem" }}>
              <RefreshCw size={12} /> Retry
            </button>
          )}
        </div>
      )}

      {!loading && !error && parsed.primaryHint && (
        <>
          <div style={{ fontSize: "0.92rem", lineHeight: 1.6, color: "var(--iv-text)" }}>
            {parsed.primaryHint}
          </div>

          {parsed.additionalClue && (
            <div
              style={{
                fontSize: "0.85rem",
                lineHeight: 1.55,
                color: "var(--iv-text-secondary)",
                paddingLeft: "12px",
                borderLeft: "2px solid var(--iv-accent-border)",
              }}
            >
              {parsed.additionalClue}
            </div>
          )}

          {parsed.detailedExplanation && (
            <div>
              <button
                type="button"
                data-testid="socratic-hint-toggle"
                onClick={() => setExpanded((prev) => !prev)}
                style={{
                  background: "transparent",
                  border: "none",
                  padding: "4px 0",
                  color: "var(--iv-accent)",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                <span>{expanded ? "Hide detailed explanation" : "Show detailed explanation"}</span>
              </button>

              {expanded && (
                <div
                  data-testid="socratic-hint-details"
                  style={{
                    marginTop: "8px",
                    padding: "10px 12px",
                    borderRadius: "var(--iv-radius-sm)",
                    background: "var(--iv-bg-subtle)",
                    border: "1px solid var(--iv-border)",
                    fontSize: "0.84rem",
                    lineHeight: 1.6,
                    color: "var(--iv-text-secondary)",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {parsed.detailedExplanation}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
