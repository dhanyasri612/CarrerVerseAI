import React from "react";
import { ArrowRight, Clock, Layers, Loader2, Sparkles } from "lucide-react";

export default function ProjectRecommendationCard({
  rec,
  index,
  featured = false,
  isCompared = false,
  onToggleCompare,
  onViewDetails,
  onEnterPlanRoom,
  starting = false,
}) {
  const objectives = rec.learning_objectives || [];
  const gaps = rec.grounded_skill_gaps || [];
  const skillsDeveloped = rec.skills_demonstrated || [];

  return (
    <article
      className={`cvpb-rec-card ${featured ? "featured" : ""}`}
      data-testid={`pb-rec-card-${index}`}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {/* Concise Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {featured && (
              <span className="cvpb-badge violet">
                <Sparkles size={11} /> Top Fit
              </span>
            )}
            <span className="cvpb-badge violet">{rec.expected_difficulty}</span>
            {rec.application_domain && (
              <span className="cvpb-badge cyan">{rec.application_domain}</span>
            )}
          </div>

          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: "0.73rem",
              color: "var(--cv-text-muted)",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={isCompared}
              onChange={() => onToggleCompare(rec.title)}
              aria-label={`Compare ${rec.title}`}
              data-testid={`pb-rec-compare-${index}`}
            />
            Compare
          </label>
        </div>

        {/* Title & Concise Overview */}
        <div>
          <h3 style={{ margin: 0, fontSize: "1.03rem", fontWeight: 700, lineHeight: 1.32 }}>
            {rec.title}
          </h3>
          <p style={{ margin: "6px 0 0", fontSize: "0.82rem", color: "var(--cv-text-muted)", lineHeight: 1.52 }}>
            {rec.problem_being_solved || rec.problem_statement || rec.description}
          </p>
        </div>

        {/* Profile Fit Highlight */}
        <div
          style={{
            padding: "8px 11px",
            borderRadius: 8,
            background: "var(--cv-bg-subtle)",
            fontSize: "0.78rem",
            color: "var(--cv-text-muted)",
            lineHeight: 1.48,
          }}
        >
          <strong style={{ color: "var(--cv-text)" }}>Why this fits:</strong> {rec.why_valuable || rec.why_relevant}
        </div>

        {/* Essential Stack, Gaps & Key Learning Outcome */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
          {(rec.recommended_tech_stack || []).slice(0, 4).map((tech, tIdx) => (
            <span key={tIdx} className="cvpb-badge">
              {tech}
            </span>
          ))}
          {gaps.slice(0, 2).map((g, gIdx) => (
            <span key={`gap-${gIdx}`} className="cvpb-badge warning" title="Addresses Skill Gap">
              Gap: {g}
            </span>
          ))}
        </div>

        {(objectives.length > 0 || skillsDeveloped.length > 0) && (
          <div style={{ fontSize: "0.77rem", color: "var(--cv-text-muted)" }}>
            <strong>Learning Focus:</strong>{" "}
            {objectives[0] || skillsDeveloped.slice(0, 2).join(" · ")}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          paddingTop: 10,
          borderTop: "1px solid var(--cv-border)",
          flexWrap: "wrap",
        }}
      >
        <span className="cvpb-badge" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <Clock size={11} /> {rec.estimated_effort}
        </span>

        <div style={{ display: "flex", gap: 7, alignItems: "center" }}>
          <button
            type="button"
            className="cvpb-btn-secondary"
            onClick={() => onViewDetails(rec)}
            data-testid={`pb-rec-details-${index}`}
          >
            <Layers size={13} /> Details
          </button>
          <button
            type="button"
            className="cvpb-btn-primary"
            disabled={starting}
            onClick={() => onEnterPlanRoom(rec)}
            data-testid={`pb-rec-start-${index}`}
          >
            {starting ? <Loader2 size={14} className="spin" /> : <ArrowRight size={14} />}
            <span>{starting ? "Entering Plan Room..." : "Enter Plan Room"}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
