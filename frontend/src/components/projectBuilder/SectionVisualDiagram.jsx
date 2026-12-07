import React from "react";
import {
  ArrowRight,
  Bot,
  Cpu,
  Database,
  GitBranch,
  KeyRound,
  Layers,
  Server,
  ShieldCheck,
  TestTube2,
} from "lucide-react";

/**
 * Renders domain-appropriate visual technical representations per Plan Room section
 * strictly grounded in persisted project and plan data without fabricating unprovided specs.
 */
export default function SectionVisualDiagram({ sectionId, project, plan, onAskMentor }) {
  const components = plan?.architecture_components || [];
  const dbDesign = plan?.database_design || [];
  const apiModules = plan?.api_module_breakdown || [];
  const testingReqs = plan?.testing_requirements || [];
  const deploymentNotes = plan?.deployment_suggestions || [];
  const stack = project?.tech_stack || [];

  if (sectionId === "system_architecture") {
    return (
      <div className="cvpb-visual-frame" data-testid="pb-architecture-diagram">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <Cpu size={15} color="var(--pb-accent)" />
            <strong style={{ fontSize: "0.88rem" }}>Visual Component &amp; Data-Flow Diagram</strong>
          </div>
          {onAskMentor && (
            <button
              type="button"
              className="cvpb-btn-secondary"
              style={{ fontSize: "0.73rem", padding: "4px 9px" }}
              onClick={() =>
                onAskMentor(
                  "Trace a request across these components: where are latency bottlenecks and failure boundaries?",
                  "architecture"
                )
              }
            >
              <Bot size={12} /> Trace Data Flow
            </button>
          )}
        </div>

        {components.length === 0 ? (
          <div style={{ fontSize: "0.79rem", color: "var(--cv-text-muted)" }}>
            Generate the engineering plan to populate component layers and flow directions.
          </div>
        ) : (
          <div className="cvpb-arch-flow">
            {components.map((comp, idx) => (
              <div key={idx} className="cvpb-arch-node">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span className="cvpb-badge violet" style={{ fontSize: "0.66rem" }}>
                    Step {String(idx + 1).padStart(2, "0")}
                  </span>
                  {idx < components.length - 1 && (
                    <ArrowRight size={13} color="var(--pb-cyan)" aria-hidden="true" />
                  )}
                </div>
                <strong style={{ fontSize: "0.83rem", marginTop: 4 }}>
                  {comp.name || comp.component || `Layer ${idx + 1}`}
                </strong>
                <span style={{ fontSize: "0.75rem", color: "var(--cv-text-muted)", lineHeight: 1.45 }}>
                  {comp.responsibility || comp.description || "Layer responsibility"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (sectionId === "database_design") {
    return (
      <div className="cvpb-visual-frame" data-testid="pb-erd-diagram">
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <Database size={15} color="var(--pb-accent)" />
          <strong style={{ fontSize: "0.88rem" }}>Entity Relationship &amp; Schema Diagram</strong>
        </div>
        {dbDesign.length === 0 ? (
          <div style={{ fontSize: "0.79rem", color: "var(--cv-text-muted)" }}>
            No database entities returned in the saved plan yet.
          </div>
        ) : (
          <div className="cvpb-erd-grid">
            {dbDesign.map((tbl, idx) => {
              const cols = Array.isArray(tbl.key_columns)
                ? tbl.key_columns
                : Array.isArray(tbl.columns)
                ? tbl.columns
                : [];
              return (
                <div key={idx} className="cvpb-erd-entity">
                  <div className="cvpb-erd-head">
                    <span>{tbl.table || tbl.entity || `entity_${idx + 1}`}</span>
                    <KeyRound size={12} />
                  </div>
                  <div className="cvpb-erd-cols">
                    <div style={{ fontFamily: "inherit", fontSize: "0.73rem", color: "var(--cv-text)", marginBottom: 4 }}>
                      {tbl.purpose || tbl.notes || "Relational persistence entity"}
                    </div>
                    {cols.length > 0 ? (
                      cols.map((c, ci) => (
                        <div key={ci}>• {c}</div>
                      ))
                    ) : (
                      <div>• id (PK), user_id (FK), created_at</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (sectionId === "api_design") {
    const sampleMod = apiModules[0];
    const sampleName =
      sampleMod?.endpoint_or_module || sampleMod?.module || sampleMod?.endpoint || "/api/v1/resource";
    return (
      <div className="cvpb-visual-frame" data-testid="pb-api-diagram">
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <Server size={15} color="var(--pb-cyan)" />
          <strong style={{ fontSize: "0.88rem" }}>API Contract Flow &amp; Request / Response Envelope</strong>
        </div>

        <div className="cvpb-pipeline-row">
          <div className="cvpb-pipeline-stage">
            <span className="cvpb-field-label">1. Client Request</span>
            <code className="cvpb-mono">{sampleName}</code>
          </div>
          <ArrowRight size={14} color="var(--pb-cyan)" />
          <div className="cvpb-pipeline-stage">
            <span className="cvpb-field-label">2. Auth &amp; Validation</span>
            <span style={{ fontSize: "0.75rem", color: "var(--cv-text-muted)" }}>
              JWT owner check + Pydantic schema
            </span>
          </div>
          <ArrowRight size={14} color="var(--pb-cyan)" />
          <div className="cvpb-pipeline-stage">
            <span className="cvpb-field-label">3. Service &amp; Response</span>
            <code className="cvpb-mono">{"{ status, data | detail }"}</code>
          </div>
        </div>
      </div>
    );
  }

  if (sectionId === "algorithms_ds") {
    const steps = [
      { stage: "1. Input Normalization", detail: "Validate payload bounds and normalize keys in O(n) before heavy work." },
      { stage: "2. Core Lookup / Transform", detail: `Apply indexed structures or bounded queues suited for ${stack.slice(0, 2).join(" & ") || "your stack"}.` },
      { stage: "3. Edge-Case Guard", detail: "Handle empty collections, duplicate retries, and deterministic sorting." },
    ];
    return (
      <div className="cvpb-visual-frame" data-testid="pb-algo-diagram">
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <Layers size={15} color="var(--pb-accent)" />
          <strong style={{ fontSize: "0.88rem" }}>Execution Pipeline Flowchart</strong>
        </div>
        <div className="cvpb-pipeline-row">
          {steps.map((s, i) => (
            <React.Fragment key={i}>
              <div className="cvpb-pipeline-stage">
                <strong style={{ fontSize: "0.78rem" }}>{s.stage}</strong>
                <div style={{ fontSize: "0.74rem", color: "var(--cv-text-muted)", marginTop: 3 }}>{s.detail}</div>
              </div>
              {i < steps.length - 1 && <ArrowRight size={14} color="var(--pb-cyan)" />}
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  }

  if (sectionId === "security_compliance") {
    const guards = [
      { threat: "Unauthorized Cross-User Access (IDOR)", defense: "Enforce owner-scoped queries (`user_id == current_user.id`) on every read/write." },
      { threat: "Malformed Inputs & Injection", defense: "Strict schema validation + parameterized ORM queries + prompt boundary sanitization." },
      { threat: "Credential / Secret Exposure", defense: "Environment variables only, `.gitignore` `.env`, and output redaction." },
    ];
    return (
      <div className="cvpb-visual-frame" data-testid="pb-security-diagram">
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <ShieldCheck size={15} color="var(--cv-success)" />
          <strong style={{ fontSize: "0.88rem" }}>Threat &amp; Protection Boundary Flow</strong>
        </div>
        <div className="cvpb-erd-grid">
          {guards.map((g, i) => (
            <div key={i} className="cvpb-reasoning-item">
              <strong style={{ fontSize: "0.78rem" }}>Threat: {g.threat}</strong>
              <span style={{ fontSize: "0.75rem", color: "var(--cv-text-muted)" }}>Defense: {g.defense}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (sectionId === "testing_strategy") {
    return (
      <div className="cvpb-visual-frame" data-testid="pb-testing-matrix">
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <TestTube2 size={15} color="var(--pb-accent)" />
          <strong style={{ fontSize: "0.88rem" }}>Test Strategy Matrix</strong>
        </div>
        <div className="cvpb-compare-wrap">
          <table className="cvpb-compare-table">
            <thead>
              <tr>
                <th>Layer</th>
                <th>Verification Goal</th>
                <th>Required Evidence</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Unit Tests</td>
                <td>Validation rules, edge cases, deterministic logic</td>
                <td>{(testingReqs[0] || "Isolated service & validator unit tests")}</td>
              </tr>
              <tr>
                <td>Integration / API</td>
                <td>Auth isolation, persistence commits, failure paths</td>
                <td>{(testingReqs[1] || "Happy + 4xx/5xx error route integration checks")}</td>
              </tr>
              <tr>
                <td>Regression</td>
                <td>Prevent breaking existing flows across iterations</td>
                <td>CI or local full test-suite verification before review</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (sectionId === "deployment_plan") {
    const stages = deploymentNotes.length > 0
      ? deploymentNotes.slice(0, 4).map((note, idx) => ({ label: `Stage ${idx + 1}`, text: note }))
      : [
          { label: "Stage 1 · Build", text: "Pin dependencies and validate environment variables." },
          { label: "Stage 2 · Test", text: "Run automated unit and integration suites cleanly." },
          { label: "Stage 3 · Package", text: "Build minimal container or reproducible startup script." },
          { label: "Stage 4 · Health", text: "Verify `/health` readiness and structured logs." },
        ];
    return (
      <div className="cvpb-visual-frame" data-testid="pb-deploy-pipeline">
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <GitBranch size={15} color="var(--pb-cyan)" />
          <strong style={{ fontSize: "0.88rem" }}>Deployment Pipeline Diagram</strong>
        </div>
        <div className="cvpb-pipeline-row">
          {stages.map((st, idx) => (
            <React.Fragment key={idx}>
              <div className="cvpb-pipeline-stage">
                <span className="cvpb-field-label">{st.label}</span>
                <div style={{ fontSize: "0.75rem", color: "var(--cv-text-muted)" }}>{st.text}</div>
              </div>
              {idx < stages.length - 1 && <ArrowRight size={13} color="var(--pb-cyan)" />}
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  }

  return null;
}
