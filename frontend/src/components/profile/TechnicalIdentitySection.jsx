import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Brain,
  ChevronDown,
  ChevronRight,
  Cloud,
  Code2,
  Database,
  GitBranch,
  Layout,
  Server,
  Sparkles,
  Users,
  Wrench,
} from "lucide-react";
import { SKILL_DOMAINS, buildUnifiedSkillRecords } from "../../utils/skillTaxonomy";

const ICON_MAP = {
  Code2,
  Layout,
  Server,
  Database,
  Brain,
  Sparkles,
  Cloud,
  GitBranch,
  Wrench,
  Users,
};

export default function TechnicalIdentitySection({
  graphData = null,
  skills = [],
  connectedSourcesCount = 0,
  selectedSkillName = null,
  onSelectSkill,
}) {
  const [showEmptyDomains, setShowEmptyDomains] = useState(true);
  const [collapsedDomains, setCollapsedDomains] = useState({});

  const unifiedSkills = useMemo(
    () => buildUnifiedSkillRecords(graphData, skills),
    [graphData, skills]
  );

  const metrics = useMemo(() => {
    const total = unifiedSkills.length;
    const withEvidence = unifiedSkills.filter(
      (s) => !["Inferred", "Unverified"].includes(s.evidence_status)
    ).length;
    const interviewAssessed = unifiedSkills.filter((s) => s.assessed_in_interview).length;
    const requiringVerification = unifiedSkills.filter((s) =>
      ["Inferred", "Unverified"].includes(s.evidence_status)
    ).length;
    return {
      total,
      withEvidence,
      interviewAssessed,
      requiringVerification,
      connectedSourcesCount,
    };
  }, [unifiedSkills, connectedSourcesCount]);

  const domainGroups = useMemo(() => {
    return SKILL_DOMAINS.map((dom) => {
      const items = unifiedSkills.filter((s) => s.domain === dom.name);
      const evidenced = items.filter(
        (s) => !["Inferred", "Unverified"].includes(s.evidence_status)
      ).length;
      const assessed = items.filter((s) => s.assessed_in_interview).length;
      const unverified = items.length - evidenced;
      return {
        ...dom,
        items,
        evidenced,
        assessed,
        unverified,
      };
    }).filter((d) => showEmptyDomains || d.items.length > 0);
  }, [unifiedSkills, showEmptyDomains]);

  return (
    <section className="cvd-card" data-testid="technical-identity-section">
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
          marginBottom: "14px",
        }}
      >
        <div>
          <h3 style={{ margin: 0, fontSize: "1.06rem", fontWeight: 800 }}>Your Technical Identity</h3>
          <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "var(--cvd-text-muted)" }}>
            Domain-organized skills synchronized with your Knowledge Graph. Click any skill to inspect its evidence.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setShowEmptyDomains((v) => !v)}
            style={{
              padding: "5px 10px",
              borderRadius: "8px",
              border: "1px solid var(--cvd-border-strong)",
              background: "var(--cvd-surface-subtle)",
              color: "var(--cvd-text)",
              fontSize: "0.76rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {showEmptyDomains ? "Hide Empty Domains" : "Show All 10 Domains"}
          </button>
          <Link to="/skill-gap" style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--cvd-blue)", textDecoration: "none" }}>
            Open Full Skill Explorer →
          </Link>
        </div>
      </div>

      {/* Summary Metrics Strip */}
      <div
        data-testid="technical-identity-metrics"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: "10px",
          marginBottom: "16px",
        }}
      >
        {[
          { label: "Total Unique Skills", value: metrics.total, accent: "var(--cvd-text)" },
          { label: "With Source Evidence", value: metrics.withEvidence, accent: "#10b981" },
          { label: "Interview Assessed", value: metrics.interviewAssessed, accent: "var(--cvd-violet)" },
          { label: "Needs Verification", value: metrics.requiringVerification, accent: "#f59e0b" },
          { label: "Sources Connected", value: metrics.connectedSourcesCount, accent: "var(--cvd-blue)" },
        ].map((m) => (
          <div
            key={m.label}
            style={{
              padding: "10px 12px",
              borderRadius: "10px",
              background: "var(--cvd-surface-subtle)",
              border: "1px solid var(--cvd-border)",
            }}
          >
            <div style={{ fontSize: "0.72rem", color: "var(--cvd-text-muted)", fontWeight: 600 }}>
              {m.label}
            </div>
            <div style={{ fontSize: "1.18rem", fontWeight: 800, color: m.accent, marginTop: 2 }}>
              {m.value}
            </div>
          </div>
        ))}
      </div>

      {/* Responsive 10-Domain Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: "12px",
        }}
      >
        {domainGroups.map((dom) => {
          const Icon = ICON_MAP[dom.icon] || Code2;
          const isCollapsed = Boolean(collapsedDomains[dom.name]);

          return (
            <div
              key={dom.name}
              data-testid={`domain-card-${dom.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
              style={{
                padding: "13px 14px",
                borderRadius: "12px",
                background: "var(--cvd-surface-subtle)",
                border: "1px solid var(--cvd-border)",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <button
                type="button"
                onClick={() =>
                  setCollapsedDomains((prev) => ({ ...prev, [dom.name]: !isCollapsed }))
                }
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  color: "var(--cvd-text)",
                  textAlign: "left",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: "0.84rem", fontWeight: 800 }}>
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: "8px",
                      background: dom.soft,
                      color: dom.color,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Icon size={15} />
                  </span>
                  <span>{dom.name}</span>
                </span>

                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.74rem", fontWeight: 700, color: "var(--cvd-text-muted)" }}>
                  <span>{dom.items.length}</span>
                  {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                </span>
              </button>

              {/* Evidence-backed, Assessed & Unverified summary */}
              <div style={{ display: "flex", gap: "8px", fontSize: "0.72rem", fontWeight: 600, flexWrap: "wrap" }}>
                <span style={{ color: "#10b981" }}>{dom.evidenced} evidenced</span>
                <span style={{ color: "var(--cvd-text-muted)" }}>•</span>
                <span style={{ color: "var(--cvd-violet)" }}>{dom.assessed} assessed</span>
                <span style={{ color: "var(--cvd-text-muted)" }}>•</span>
                <span style={{ color: dom.unverified > 0 ? "#f59e0b" : "var(--cvd-text-muted)" }}>
                  {dom.unverified} unverified
                </span>
              </div>

              {!isCollapsed && (
                dom.items.length === 0 ? (
                  <div style={{ fontSize: "0.76rem", color: "var(--cvd-text-muted)", fontStyle: "italic" }}>
                    No evidence yet
                  </div>
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {dom.items.map((sk) => {
                      const isSelected =
                        selectedSkillName &&
                        selectedSkillName.toLowerCase() === sk.name.toLowerCase();
                      const isEvidenced = !["Inferred", "Unverified"].includes(sk.evidence_status);
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          data-testid={`ti-skill-${sk.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                          onClick={() => onSelectSkill && onSelectSkill(sk.name)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "5px 9px",
                            borderRadius: "8px",
                            border: isSelected
                              ? `1.5px solid ${dom.color}`
                              : "1px solid var(--cvd-border)",
                            background: isSelected ? dom.soft : "var(--cvd-surface)",
                            color: "var(--cvd-text)",
                            fontSize: "0.77rem",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          <span
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: "50%",
                              background: isEvidenced ? "#10b981" : "#f59e0b",
                            }}
                          />
                          <span>{sk.name}</span>
                          {typeof sk.proficiency === "number" && (
                            <span style={{ fontSize: "0.7rem", color: "var(--cvd-blue)", fontWeight: 700 }}>
                              {sk.proficiency}%
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
