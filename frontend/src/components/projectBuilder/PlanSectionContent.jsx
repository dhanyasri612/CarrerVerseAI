import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  Hammer,
  Lightbulb,
  Menu,
  Sparkles,
} from "lucide-react";
import DecisionComparison from "./DecisionComparison";
import SectionVisualDiagram from "./SectionVisualDiagram";
import { PLAN_SECTIONS } from "./EngineeringPlanOutline";

function getReasoningGuide(sectionId, project, plan) {
  const stackStr = (project?.tech_stack || []).slice(0, 3).join(", ") || "your chosen stack";
  const compCount = (plan?.architecture_components || []).length;
  switch (sectionId) {
    case "system_architecture":
      return {
        problem: "Preventing tightly coupled spaghetti code where routing, business logic, and DB queries break together.",
        whyNeeded: `Separating layers across ${compCount || "explicit"} boundaries isolates changes and simplifies testing.`,
        alternatives: "Monolithic single-file scripts vs layered modular monolith vs distributed microservices.",
        recommendedWhy: "A modular layered design matches single-developer velocity without distributed network overhead.",
        tradeoffs: "Slight extra boilerplate (interfaces/schemas) in exchange for clean testability and swappable storage.",
        productionRisk: "Silent tight coupling between handlers and DB models, or unbounded external API timeouts.",
        seniorApproach: "Start with strict module boundaries and clear contracts; split processes only when profiling proves a bottleneck.",
        challenge: "Imagine your primary external service or database slows to 3 seconds per call. Which layer absorbs the timeout cleanly without crashing user sessions?",
      };
    case "database_design":
      return {
        problem: "Preventing orphaned records, slow full-table scans, and inconsistent state across concurrent writes.",
        whyNeeded: "Explicit schemas, foreign keys, and indexes enforce data integrity at the persistence layer.",
        alternatives: "Relational normalized tables vs schemaless document store vs hybrid JSON columns.",
        recommendedWhy: "Structured schemas with owner keys (`user_id`) enforce multi-tenant isolation reliably.",
        tradeoffs: "Schema migrations require discipline, whereas schemaless stores push validation burdens into application code.",
        productionRisk: "Missing indexes on `user_id` or `created_at` filters causing latency spikes as rows grow.",
        seniorApproach: "Design around top 5 read/write query patterns first, add foreign keys, then index filter/sort columns.",
        challenge: "Which query in this project runs most frequently per user request, and what exact index prevents a full table scan?",
      };
    case "tech_decisions":
      return {
        problem: "Avoiding hype-driven tool choices that add operational complexity without solving core constraints.",
        whyNeeded: `Every tool in (${stackStr}) should justify its operational cost, ecosystem fit, and failure behavior.`,
        alternatives: "Minimal standard library + relational DB vs managed services vs specialized engines.",
        recommendedWhy: "Familiar, strongly validated technologies minimize debugging blind spots while delivering core reliability.",
        tradeoffs: "Adding extra caches or queues improves throughput but introduces another failure & sync boundary.",
        productionRisk: "Over-engineering before product-market or core correctness is verified.",
        seniorApproach: "Pick boring, well-documented defaults first; adopt specialized tools only for measured bottlenecks.",
        challenge: "If you had to remove ONE technology from your stack to halve setup time, which could go and why?",
      };
    default:
      return {
        problem: `Ensuring "${PLAN_SECTIONS.find((s) => s.id === sectionId)?.label || "this step"}" is concrete enough to verify in code and tests.`,
        whyNeeded: "Clear engineering specifications prevent rework and ambiguous assumptions during implementation.",
        alternatives: "Ad-hoc coding without specs vs lightweight design doc + verifiable checklist.",
        recommendedWhy: "Lightweight structured specs catch edge cases before writing fragile code.",
        tradeoffs: "15 minutes of upfront reasoning saves hours of debugging mismatched contracts later.",
        productionRisk: "Edge cases (invalid inputs, unauthorized access, empty states) discovered only by end users.",
        seniorApproach: "Identify the highest-risk assumption or failure mode first and validate it with a minimal test.",
        challenge: `What is the single nastiest edge case in "${PLAN_SECTIONS.find((s) => s.id === sectionId)?.label || "this area"}" that could fail silently if untested?`,
      };
  }
}

export default function PlanSectionContent({
  project,
  plan,
  activeSection,
  onSelectSection,
  isCompleted,
  onToggleComplete,
  onAskMentor,
  onGeneratePlan,
  generating,
  onOpenMobileOutline,
  onEnterBuildRoom,
}) {
  const [subView, setSubView] = useState("guide"); // "guide" | "reasoning" | "practice"
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [showChallengeHint, setShowChallengeHint] = useState(false);

  const secIdx = PLAN_SECTIONS.findIndex((s) => s.id === activeSection);
  const currentSec = PLAN_SECTIONS[secIdx] || PLAN_SECTIONS[0];
  const prevSec = secIdx > 0 ? PLAN_SECTIONS[secIdx - 1] : null;
  const nextSec = secIdx >= 0 && secIdx < PLAN_SECTIONS.length - 1 ? PLAN_SECTIONS[secIdx + 1] : null;

  const reasoning = useMemo(
    () => getReasoningGuide(activeSection, project, plan),
    [activeSection, project, plan]
  );

  const missingPlanBanner = !plan && (
    <div className="cvpb-alert-info" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
      <span>
        <strong>No Blueprint Generated Yet:</strong> Generate the engineering plan to populate components, schemas, endpoints, and tests.
      </span>
      <button
        type="button"
        className="cvpb-btn-primary"
        disabled={generating}
        onClick={() => onGeneratePlan(false, "")}
      >
        <Sparkles size={13} /> Generate Plan
      </button>
    </div>
  );

  const renderSectionTechnicalBody = () => {
    switch (activeSection) {
      case "problem_framing":
        return (
          <>
            <div>
              <div className="cvpb-field-label">Core Problem &amp; Scope</div>
              <p style={{ margin: "4px 0 0", fontSize: "0.88rem", lineHeight: 1.65 }}>
                {project.problem_statement || project.description}
              </p>
              {project.description && project.problem_statement && (
                <p style={{ margin: "8px 0 0", fontSize: "0.83rem", color: "var(--cv-text-muted)", lineHeight: 1.6 }}>
                  {project.description}
                </p>
              )}
            </div>

            {project.why_relevant && (
              <div className="cvpb-sub-block">
                <div className="cvpb-field-label">Why This Matches Your Career Evidence</div>
                <p style={{ margin: 0, fontSize: "0.83rem", color: "var(--cv-text-muted)", lineHeight: 1.6 }}>
                  {project.why_relevant}
                </p>
              </div>
            )}

            {(project.learning_objectives || []).length > 0 && (
              <div className="cvpb-sub-block">
                <div className="cvpb-field-label">What This Project Teaches</div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.83rem", lineHeight: 1.65 }}>
                  {project.learning_objectives.map((o, i) => (
                    <li key={i}>{o}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        );

      case "functional_requirements":
        return (
          <>
            {missingPlanBanner}
            <div>
              <div className="cvpb-field-label">Required System Capabilities</div>
              {(plan?.functional_requirements || []).length === 0 ? (
                <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "var(--cv-text-muted)" }}>
                  Generate the project plan to derive functional requirements.
                </p>
              ) : (
                <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: "0.85rem", lineHeight: 1.7 }}>
                  {plan.functional_requirements.map((req, idx) => (
                    <li key={idx}>{req}</li>
                  ))}
                </ul>
              )}
            </div>
          </>
        );

      case "non_functional_requirements":
        return (
          <>
            {missingPlanBanner}
            <div>
              <div className="cvpb-field-label">Latency, Reliability &amp; Maintainability Targets</div>
              {(plan?.non_functional_requirements || []).length === 0 ? (
                <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "var(--cv-text-muted)" }}>
                  Generate the project plan to populate non-functional constraints.
                </p>
              ) : (
                <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: "0.85rem", lineHeight: 1.7 }}>
                  {plan.non_functional_requirements.map((req, idx) => (
                    <li key={idx}>{req}</li>
                  ))}
                </ul>
              )}
            </div>
          </>
        );

      case "constraints_assumptions":
        return (
          <div className="cvpb-spec-grid">
            <div>
              <div className="cvpb-field-label">Prerequisites &amp; Estimated Effort</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 6 }}>
                {(project.required_skills || []).length > 0 ? (
                  project.required_skills.map((s, i) => (
                    <span key={i} className="cvpb-badge">
                      {s}
                    </span>
                  ))
                ) : (
                  <span style={{ fontSize: "0.8rem", color: "var(--cv-text-muted)" }}>None recorded</span>
                )}
              </div>
              {project.estimated_effort && (
                <div style={{ marginTop: 10 }}>
                  <span className="cvpb-badge violet">{project.estimated_effort}</span>
                </div>
              )}
            </div>
            <div>
              <div className="cvpb-field-label">Assumptions, Stories &amp; Known Blockers</div>
              {(project.blockers || []).length > 0 ? (
                <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: "0.82rem", color: "var(--cv-warning)" }}>
                  {project.blockers.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              ) : (
                <p style={{ margin: "4px 0 0", fontSize: "0.81rem", color: "var(--cv-text-muted)", lineHeight: 1.6 }}>
                  The backend plan schema captures capabilities via Functional Requirements and Milestone Tasks rather than a separate User Stories list. Use Build Room tasks for story-level tracking.
                </p>
              )}
            </div>
          </div>
        );

      case "system_architecture":
        return (
          <>
            {missingPlanBanner}
            <div>
              <div className="cvpb-field-label">What This Architecture Teaches</div>
              <p style={{ margin: "4px 0 0", fontSize: "0.86rem", lineHeight: 1.65 }}>
                {plan?.architecture_summary || "Clean separation between client interface, domain logic, and persistence boundaries."}
              </p>
            </div>

            <SectionVisualDiagram
              sectionId="system_architecture"
              project={project}
              plan={plan}
              onAskMentor={onAskMentor}
            />

            {(plan?.architecture_components || []).length > 0 && (
              <div className="cvpb-sub-block">
                <button
                  type="button"
                  onClick={() => setShowMoreDetails((v) => !v)}
                  style={{
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    color: "var(--pb-accent)",
                    fontSize: "0.8rem",
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    alignSelf: "flex-start",
                  }}
                >
                  {showMoreDetails ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  {showMoreDetails
                    ? "Hide Detailed Component Responsibilities"
                    : `Inspect Component Breakdown (${plan.architecture_components.length})`}
                </button>

                {showMoreDetails && (
                  <div className="cvpb-spec-grid">
                    {plan.architecture_components.map((c, idx) => (
                      <div key={idx} className="cvpb-decision-card">
                        <strong style={{ fontSize: "0.83rem" }}>{c.name || c.component}</strong>
                        <span style={{ fontSize: "0.78rem", color: "var(--cv-text-muted)" }}>
                          {c.responsibility || c.description}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        );

      case "algorithms_ds":
        return (
          <>
            <SectionVisualDiagram sectionId="algorithms_ds" project={project} plan={plan} />
            <div className="cvpb-alert-info">
              The backend plan API does not output dedicated Big-O complexity fields; use the pipeline above and the AI Mentor drawer to evaluate time/space trade-offs for your hot paths.
            </div>
          </>
        );

      case "tech_decisions":
        return (
          <>
            {missingPlanBanner}
            <DecisionComparison
              items={plan?.tech_stack_justification || []}
              fallbackStack={project.tech_stack || []}
              onAskMentor={onAskMentor}
            />
          </>
        );

      case "database_design":
        return (
          <>
            {missingPlanBanner}
            <SectionVisualDiagram sectionId="database_design" project={project} plan={plan} />
          </>
        );

      case "api_design":
        return (
          <>
            {missingPlanBanner}
            <SectionVisualDiagram sectionId="api_design" project={project} plan={plan} />
            {(plan?.api_module_breakdown || []).length > 0 && (
              <div className="cvpb-compare-wrap">
                <table className="cvpb-compare-table">
                  <thead>
                    <tr>
                      <th>Endpoint / Module</th>
                      <th>Responsibility</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.api_module_breakdown.map((mod, idx) => (
                      <tr key={idx}>
                        <td>
                          <code className="cvpb-mono">
                            {mod.endpoint_or_module || mod.module || mod.endpoint || mod.name}
                          </code>
                        </td>
                        <td>{mod.responsibility || mod.purpose || mod.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        );

      case "security_compliance":
        return (
          <>
            <SectionVisualDiagram sectionId="security_compliance" project={project} plan={plan} />
            {(plan?.non_functional_requirements || []).length > 0 && (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.82rem", color: "var(--cv-text-muted)", lineHeight: 1.6 }}>
                {plan.non_functional_requirements.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            )}
          </>
        );

      case "testing_strategy":
        return (
          <>
            {missingPlanBanner}
            <SectionVisualDiagram sectionId="testing_strategy" project={project} plan={plan} />
          </>
        );

      case "deployment_plan":
        return (
          <>
            {missingPlanBanner}
            <SectionVisualDiagram sectionId="deployment_plan" project={project} plan={plan} />
          </>
        );

      case "acceptance_criteria":
      default:
        return (
          <div className="cvpb-spec-grid">
            <div>
              <div className="cvpb-field-label">Expected Deliverables</div>
              {(project.expected_deliverables || []).length === 0 ? (
                <p style={{ fontSize: "0.8rem", color: "var(--cv-text-muted)" }}>None recorded yet.</p>
              ) : (
                <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: "0.83rem", lineHeight: 1.65 }}>
                  {project.expected_deliverables.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <div className="cvpb-field-label">Documentation Standards</div>
              {(plan?.documentation_requirements || []).length === 0 ? (
                <p style={{ fontSize: "0.8rem", color: "var(--cv-text-muted)" }}>
                  Generate plan to populate documentation requirements.
                </p>
              ) : (
                <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: "0.83rem", lineHeight: 1.65 }}>
                  {plan.documentation_requirements.map((doc, i) => (
                    <li key={i}>{doc}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        );
    }
  };

  const firstMilestone = (project?.milestones || [])[0] || null;

  return (
    <section className="cvpb-plan-main" data-testid="pb-plan-tab">
      {/* Sticky/Clean Section Header */}
      <div className="cvpb-section-sticky-bar">
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {onOpenMobileOutline && (
              <button
                type="button"
                className="cvpb-btn-secondary cvpb-mobile-only"
                style={{ padding: "4px 8px" }}
                onClick={onOpenMobileOutline}
                aria-label="Open Section Navigator"
              >
                <Menu size={14} /> Sections
              </button>
            )}
            <span className="cvpb-badge violet">Section {currentSec.num}</span>
            <span className="cvpb-badge">{currentSec.category}</span>
            {isCompleted && <span className="cvpb-badge success">Understood ✓</span>}
          </div>

          <h2 style={{ margin: "6px 0 2px", fontSize: "1.26rem", fontWeight: 700 }}>{currentSec.label}</h2>
          <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--cv-text-muted)" }}>{currentSec.purpose}</p>
        </div>

        <div style={{ display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className="cvpb-btn-secondary"
            onClick={() => onToggleComplete(currentSec.id)}
            data-testid="pb-section-complete-toggle"
          >
            <CheckCircle2 size={14} color={isCompleted ? "var(--cv-success)" : "var(--cv-text-muted)"} />
            <span>{isCompleted ? "Completed" : "Mark Understood"}</span>
          </button>

          <button
            type="button"
            className="cvpb-btn-secondary"
            onClick={() =>
              onAskMentor(
                `Help me understand "${currentSec.label}" for "${project.title}". Start with why it matters and the key trade-offs.`,
                "guidance"
              )
            }
            data-testid="pb-ask-mentor-section-btn"
          >
            <Bot size={14} color="var(--pb-accent)" /> Ask AI Mentor
          </button>

          {onEnterBuildRoom && (
            <button
              type="button"
              className="cvpb-btn-primary"
              onClick={onEnterBuildRoom}
              data-testid="pb-enter-build-room-btn"
            >
              <Hammer size={13} /> Build Room
            </button>
          )}
        </div>
      </div>

      {/* Segmented Content Tabs (Eliminates vertical scroll overload) */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div className="cvpb-segmented" role="tablist" aria-label="Section Study Mode">
          <button
            type="button"
            className={`cvpb-seg-btn ${subView === "guide" ? "active" : ""}`}
            onClick={() => setSubView("guide")}
            data-testid="pb-subtab-guide"
          >
            <BookOpen size={13} /> Guide &amp; Visuals
          </button>
          <button
            type="button"
            className={`cvpb-seg-btn ${subView === "reasoning" ? "active" : ""}`}
            onClick={() => setSubView("reasoning")}
            data-testid="pb-subtab-reasoning"
          >
            <Compass size={13} /> Think Like an Engineer
          </button>
          <button
            type="button"
            className={`cvpb-seg-btn ${subView === "practice" ? "active" : ""}`}
            onClick={() => setSubView("practice")}
            data-testid="pb-subtab-practice"
          >
            <Hammer size={13} /> Practice &amp; Outcome
          </button>
        </div>
      </div>

      {/* Focused Learning Content */}
      <div className="cvpb-learning-body">
        {subView === "guide" && renderSectionTechnicalBody()}

        {subView === "reasoning" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }} data-testid="pb-think-engineer-view">
            <div className="cvpb-reasoning-grid">
              <div className="cvpb-reasoning-item">
                <span className="cvpb-field-label" style={{ marginBottom: 0 }}>What Problem Are We Solving?</span>
                <span style={{ fontSize: "0.81rem", lineHeight: 1.5 }}>{reasoning.problem}</span>
              </div>
              <div className="cvpb-reasoning-item">
                <span className="cvpb-field-label" style={{ marginBottom: 0 }}>Why Is This Design Needed?</span>
                <span style={{ fontSize: "0.81rem", lineHeight: 1.5 }}>{reasoning.whyNeeded}</span>
              </div>
              <div className="cvpb-reasoning-item">
                <span className="cvpb-field-label" style={{ marginBottom: 0 }}>Alternatives to Consider</span>
                <span style={{ fontSize: "0.81rem", lineHeight: 1.5 }}>{reasoning.alternatives}</span>
              </div>
              <div className="cvpb-reasoning-item">
                <span className="cvpb-field-label" style={{ marginBottom: 0 }}>Why Recommended Fits &amp; Trade-Offs</span>
                <span style={{ fontSize: "0.81rem", lineHeight: 1.5 }}>
                  {reasoning.recommendedWhy} Trade-off: {reasoning.tradeoffs}
                </span>
              </div>
              <div className="cvpb-reasoning-item">
                <span className="cvpb-field-label" style={{ marginBottom: 0 }}>What Could Go Wrong in Production?</span>
                <span style={{ fontSize: "0.81rem", lineHeight: 1.5 }}>{reasoning.productionRisk}</span>
              </div>
              <div className="cvpb-reasoning-item">
                <span className="cvpb-field-label" style={{ marginBottom: 0 }}>How an Experienced Engineer Approaches It</span>
                <span style={{ fontSize: "0.81rem", lineHeight: 1.5 }}>{reasoning.seniorApproach}</span>
              </div>
            </div>

            {/* Interactive Reasoning Exercise */}
            <div className="cvpb-glass-panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <Lightbulb size={15} color="var(--pb-accent)" />
                <strong style={{ fontSize: "0.9rem" }}>Reasoning Challenge</strong>
              </div>
              <p style={{ margin: 0, fontSize: "0.84rem", lineHeight: 1.55 }}>{reasoning.challenge}</p>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="cvpb-btn-secondary"
                  onClick={() => setShowChallengeHint((v) => !v)}
                >
                  {showChallengeHint ? "Hide Engineering Hint" : "Reveal Guided Approach"}
                </button>
                <button
                  type="button"
                  className="cvpb-btn-primary"
                  onClick={() =>
                    onAskMentor(
                      `For "${currentSec.label}", guide me through this scenario without giving away all code: ${reasoning.challenge}`,
                      "architecture"
                    )
                  }
                >
                  <Bot size={13} /> Reason Through with AI Mentor
                </button>
              </div>

              {showChallengeHint && (
                <div style={{ fontSize: "0.8rem", color: "var(--cv-text-muted)", borderTop: "1px solid var(--cv-border)", paddingTop: 8 }}>
                  <strong>Approach:</strong> {reasoning.seniorApproach} Verify both your happy path and failure boundary in tests before moving on.
                </div>
              )}
            </div>
          </div>
        )}

        {subView === "practice" && (
          <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="pb-practice-view">
            <div>
              <div className="cvpb-field-label">Implementation Step &amp; Expected Outcome</div>
              <p style={{ margin: "4px 0 0", fontSize: "0.84rem", lineHeight: 1.6 }}>
                Translate <strong>{currentSec.label}</strong> into verifiable code inside{" "}
                {firstMilestone ? `Milestone "${firstMilestone.title}"` : "Build Room"} and confirm at least one automated unit or integration check.
              </p>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {onEnterBuildRoom && (
                <button type="button" className="cvpb-btn-primary" onClick={onEnterBuildRoom}>
                  <Hammer size={13} /> Open Build Room Tasks
                </button>
              )}
              <button
                type="button"
                className="cvpb-btn-secondary"
                onClick={() =>
                  onAskMentor(
                    `Give me a concise step-by-step implementation checklist for applying "${currentSec.label}" in my project.`,
                    "guidance"
                  )
                }
              >
                <Bot size={13} /> Get Implementation Checklist
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Prev / Next Section Navigation */}
      <div
        style={{
          marginTop: "auto",
          paddingTop: 14,
          borderTop: "1px solid var(--cv-border)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          maxWidth: 960,
        }}
      >
        <button
          type="button"
          className="cvpb-btn-secondary"
          disabled={!prevSec}
          onClick={() => {
            if (!prevSec) return;
            onSelectSection(prevSec.id);
            setSubView("guide");
            setShowChallengeHint(false);
          }}
          data-testid="pb-plan-prev-section"
        >
          <ArrowLeft size={13} /> {prevSec ? `${prevSec.num} ${prevSec.label}` : "Start"}
        </button>

        <span style={{ fontSize: "0.75rem", color: "var(--cv-text-faint)" }}>
          Section {secIdx + 1} of {PLAN_SECTIONS.length}
        </span>

        <button
          type="button"
          className="cvpb-btn-secondary"
          disabled={!nextSec}
          onClick={() => {
            if (!nextSec) return;
            onSelectSection(nextSec.id);
            setSubView("guide");
            setShowChallengeHint(false);
          }}
          data-testid="pb-plan-next-section"
        >
          {nextSec ? `${nextSec.num} ${nextSec.label}` : "End"} <ArrowRight size={13} />
        </button>
      </div>
    </section>
  );
}
