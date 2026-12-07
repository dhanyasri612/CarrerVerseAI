import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Layers,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  X,
} from "lucide-react";

export const PLAN_SECTIONS = [
  { id: "problem_framing", num: "01", label: "Problem Framing", category: "Discovery & Scope", purpose: "Clarify who faces the problem, why it matters, and measurable goals." },
  { id: "functional_requirements", num: "02", label: "Functional Reqs", category: "Discovery & Scope", purpose: "Define concrete capabilities and user flows the system must perform." },
  { id: "non_functional_requirements", num: "03", label: "Non-Functional Reqs", category: "Discovery & Scope", purpose: "Establish latency, reliability, maintainability, and security targets." },
  { id: "constraints_assumptions", num: "04", label: "Constraints & Stories", category: "Discovery & Scope", purpose: "Capture prerequisites, effort bounds, blockers, and assumptions." },
  { id: "system_architecture", num: "05", label: "System Architecture", category: "Architecture & Logic", purpose: "Design clean component boundaries, data flow, and failure isolation." },
  { id: "algorithms_ds", num: "06", label: "Algorithms & DS", category: "Architecture & Logic", purpose: "Evaluate hot-path lookup structures, complexity, and edge cases." },
  { id: "tech_decisions", num: "07", label: "Tech Decisions", category: "Architecture & Logic", purpose: "Weigh selected frameworks against alternatives and future trade-offs." },
  { id: "database_design", num: "08", label: "Database Design", category: "Data & Contracts", purpose: "Model relational entities, foreign keys, ownership scope, and indexes." },
  { id: "api_design", num: "09", label: "API & Modules", category: "Data & Contracts", purpose: "Specify request/response contracts, validation rules, and error handling." },
  { id: "security_compliance", num: "10", label: "Security & Threats", category: "Quality & Shipping", purpose: "Prevent cross-user access bugs, injection, and secret leaks." },
  { id: "testing_strategy", num: "11", label: "Testing Strategy", category: "Quality & Shipping", purpose: "Plan unit, integration, and regression checks before shipping." },
  { id: "deployment_plan", num: "12", label: "Deployment Plan", category: "Quality & Shipping", purpose: "Prepare packaging, environment config, health checks, and rollout." },
  { id: "acceptance_criteria", num: "13", label: "Acceptance Criteria", category: "Quality & Shipping", purpose: "Confirm tangible deliverables and documentation standards." },
];

const CATEGORIES = [
  "Discovery & Scope",
  "Architecture & Logic",
  "Data & Contracts",
  "Quality & Shipping",
];

export function isSectionPopulated(sectionId, project, plan) {
  switch (sectionId) {
    case "problem_framing":
      return Boolean(project?.problem_statement || project?.description);
    case "functional_requirements":
      return (plan?.functional_requirements || []).length > 0;
    case "non_functional_requirements":
      return (plan?.non_functional_requirements || []).length > 0;
    case "constraints_assumptions":
      return (project?.required_skills || []).length > 0 || (project?.blockers || []).length > 0;
    case "system_architecture":
      return Boolean(plan?.architecture_summary) || (plan?.architecture_components || []).length > 0;
    case "algorithms_ds":
      return Boolean(plan?.architecture_summary);
    case "tech_decisions":
      return (plan?.tech_stack_justification || []).length > 0 || (project?.tech_stack || []).length > 0;
    case "database_design":
      return (plan?.database_design || []).length > 0;
    case "api_design":
      return (plan?.api_module_breakdown || []).length > 0;
    case "security_compliance":
      return (plan?.non_functional_requirements || []).length > 0 || (plan?.testing_requirements || []).length > 0;
    case "testing_strategy":
      return (plan?.testing_requirements || []).length > 0;
    case "deployment_plan":
      return (plan?.deployment_suggestions || []).length > 0;
    case "acceptance_criteria":
      return (project?.expected_deliverables || []).length > 0 || (plan?.documentation_requirements || []).length > 0;
    default:
      return false;
  }
}

export default function EngineeringPlanOutline({
  project,
  plan,
  activeSection,
  onSelectSection,
  completedSections = {},
  collapsed = false,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
  generating,
  onGeneratePlan,
}) {
  const [collapsedCats, setCollapsedCats] = useState({});
  const [showConstraints, setShowConstraints] = useState(false);
  const [constraints, setConstraints] = useState("");

  const understoodCount = PLAN_SECTIONS.filter((s) => Boolean(completedSections[s.id])).length;
  const pct = Math.round((understoodCount / PLAN_SECTIONS.length) * 100);

  if (collapsed) {
    return (
      <aside className="cvpb-plan-sidebar" aria-label="Collapsed Plan Navigator" data-testid="pb-plan-outline">
        <button
          type="button"
          className="cvpb-btn-secondary"
          style={{ padding: 6 }}
          onClick={onToggleCollapse}
          title="Expand Section Navigator"
          aria-label="Expand Section Navigator"
          data-testid="pb-outline-toggle"
        >
          <PanelLeftOpen size={15} />
        </button>
        <span className="cvpb-badge violet" style={{ fontSize: "0.66rem" }} title="Sections marked understood">
          {understoodCount}/{PLAN_SECTIONS.length}
        </span>
      </aside>
    );
  }

  return (
    <aside
      className={`cvpb-plan-sidebar ${mobileOpen ? "" : "mobile-closed"}`}
      aria-label="Engineering Plan Navigator"
      data-testid="pb-plan-outline"
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Layers size={14} color="var(--pb-accent)" />
          <strong style={{ fontSize: "0.84rem" }}>Plan Outline</strong>
          {plan && <span className="cvpb-badge violet">v{plan.version}</span>}
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          {onToggleCollapse && (
            <button
              type="button"
              className="cvpb-btn-secondary"
              style={{ padding: "4px 6px" }}
              onClick={onToggleCollapse}
              title="Collapse Section Navigator"
              aria-label="Collapse Section Navigator"
              data-testid="pb-outline-toggle"
            >
              <PanelLeftClose size={14} />
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              className="cvpb-btn-secondary cvpb-mobile-only"
              style={{ padding: "4px 6px" }}
              onClick={onCloseMobile}
              aria-label="Close Navigator"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Compact Study Progress Bar */}
      <div style={{ padding: "6px 2px 8px", borderBottom: "1px solid var(--cv-border)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.71rem", color: "var(--cv-text-muted)", marginBottom: 4 }}>
          <span>Study Completion</span>
          <strong>
            {understoodCount}/{PLAN_SECTIONS.length} ({pct}%)
          </strong>
        </div>
        <div className="cvpb-progress-track">
          <div className="cvpb-progress-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* Categorized Sections */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {CATEGORIES.map((cat) => {
          const items = PLAN_SECTIONS.filter((s) => s.category === cat);
          const isCatOpen = !collapsedCats[cat];
          return (
            <div key={cat} className="cvpb-cat-group">
              <button
                type="button"
                className="cvpb-cat-header"
                onClick={() => setCollapsedCats((p) => ({ ...p, [cat]: !p[cat] }))}
              >
                <span>{cat}</span>
                {isCatOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </button>

              {isCatOpen &&
                items.map((sec) => {
                  const isActive = activeSection === sec.id;
                  const isDone = Boolean(completedSections[sec.id]);
                  const hasData = isSectionPopulated(sec.id, project, plan);

                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => {
                        onSelectSection(sec.id);
                        if (onCloseMobile) onCloseMobile();
                      }}
                      className={`cvpb-outline-btn ${isActive ? "active" : ""}`}
                      data-testid={`pb-outline-${sec.id}`}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        <span className="cvpb-mono" style={{ fontSize: "0.7rem", opacity: 0.75 }}>
                          {sec.num}
                        </span>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {sec.label}
                        </span>
                      </span>
                      {isDone ? (
                        <CheckCircle2 size={13} color="var(--cv-success)" style={{ flexShrink: 0 }} />
                      ) : (
                        <Circle
                          size={10}
                          color={hasData ? "var(--pb-accent)" : "var(--cv-text-faint)"}
                          style={{ flexShrink: 0 }}
                        />
                      )}
                    </button>
                  );
                })}
            </div>
          );
        })}
      </div>

      {/* Plan Generation / Regeneration Control */}
      <div style={{ marginTop: "auto", paddingTop: 10, borderTop: "1px solid var(--cv-border)", display: "flex", flexDirection: "column", gap: 7 }}>
        {showConstraints && (
          <input
            type="text"
            className="cvpb-input"
            style={{ fontSize: "0.74rem", padding: "5px 8px" }}
            placeholder="Optional constraints..."
            value={constraints}
            onChange={(e) => setConstraints(e.target.value)}
            aria-label="Plan constraints"
          />
        )}

        <button
          type="button"
          className={plan ? "cvpb-btn-secondary" : "cvpb-btn-primary"}
          style={{ width: "100%", fontSize: "0.75rem" }}
          disabled={generating}
          onClick={() => {
            if (plan && !showConstraints) {
              setShowConstraints(true);
            } else {
              onGeneratePlan(Boolean(plan), constraints);
              setShowConstraints(false);
            }
          }}
          data-testid="pb-generate-plan-btn"
        >
          {generating ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />}
          <span>
            {generating
              ? "Generating..."
              : plan
              ? showConstraints
                ? "Confirm Regenerate"
                : "Regenerate Plan"
              : "Generate Project Plan"}
          </span>
        </button>
      </div>
    </aside>
  );
}
