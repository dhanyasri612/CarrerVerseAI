import React, { useMemo, useState } from "react";
import { Award, Check, Copy, GitBranch, Lock, MessageSquare } from "lucide-react";

export default function ShowcaseRoom({
  project,
  repos = [],
  onAskMentorShowcase,
}) {
  const [copied, setCopied] = useState(false);

  const plan = project?.latest_plan || null;
  const prog = project?.progress || {};
  const milestones = project?.milestones || [];
  const linkedRepo = useMemo(
    () => repos.find((r) => r.id === project?.github_repository_id) || null,
    [repos, project?.github_repository_id]
  );

  const interviewQuestions = useMemo(() => {
    const stack = (project?.tech_stack || []).slice(0, 3).join(", ") || "your selected stack";
    return [
      `Why did you choose ${stack} for "${project?.title}" and what alternative did you rule out?`,
      plan?.architecture_summary
        ? `Walk through the request & data flow across your components (${(plan.architecture_components || [])
            .slice(0, 3)
            .map((c) => c.name || c.component)
            .filter(Boolean)
            .join(" -> ") || "core layers"}).`
        : `How would you structure clean boundaries and failure recovery in "${project?.title}"?`,
      `What were your biggest engineering blockers (${(project?.blockers || [])[0] || "concurrency, validation, or testing"}) and how did you verify correctness?`,
    ];
  }, [project, plan]);

  const markdownPortfolioSummary = useMemo(() => {
    const lines = [
      `# ${project?.title || "Engineering Project"}`,
      "",
      `**Role Fit:** ${project?.target_role || "Software Engineer"} · **Difficulty:** ${project?.difficulty || "intermediate"} · **Status:** ${project?.status || "in_progress"}`,
      "",
      `## Problem Solved`,
      `${project?.problem_statement || project?.description || ""}`,
      "",
      `## Architecture`,
      `${plan?.architecture_summary || "Pending architecture plan generation."}`,
      "",
      `## Technology Stack`,
      `${(project?.tech_stack || []).map((t) => `- ${t}`).join("\n") || "- Not specified"}`,
      "",
      `## Verified Workspace Progress`,
      `- Milestones Completed: ${prog.completed_milestones ?? 0}/${prog.total_milestones ?? milestones.length}`,
      `- Tasks Completed: ${prog.completed_tasks ?? 0}/${prog.total_tasks ?? 0}`,
      `- Read-Only GitHub Reviews Recorded: ${prog.github_reviews_count ?? 0}`,
    ];
    if (linkedRepo?.html_url || linkedRepo?.full_name) {
      lines.push(`- Repository: ${linkedRepo.html_url || linkedRepo.full_name}`);
    }
    return lines.join("\n");
  }, [project, plan, prog, milestones.length, linkedRepo]);

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(markdownPortfolioSummary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
  };

  return (
    <div className="cvpb-room-container" data-testid="pb-showcase-room">
      <div className="cvpb-panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <span className="cvpb-badge violet">Room 6 · Portfolio Presentation</span>
          <h2 style={{ margin: "4px 0 0", fontSize: "1.1rem" }}>Project Showcase &amp; Interview Readiness</h2>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="cvpb-btn-secondary" onClick={handleCopyMarkdown} data-testid="pb-showcase-copy">
            {copied ? <Check size={13} color="var(--cv-success)" /> : <Copy size={13} />}
            <span>{copied ? "Copied Portfolio Markdown" : "Copy Portfolio Markdown"}</span>
          </button>
          <button
            type="button"
            className="cvpb-btn-primary"
            onClick={() =>
              onAskMentorShowcase(
                `Help me rehearse explaining "${project.title}" in a technical interview: architecture decisions, trade-offs, and key engineering results.`
              )
            }
          >
            <MessageSquare size={13} /> Practice Pitch with Mentor
          </button>
        </div>
      </div>

      {/* Portfolio Narrative Card */}
      <div className="cvpb-glass-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Award size={18} color="var(--pb-accent)" />
          <h3 style={{ margin: 0, fontSize: "1.08rem" }}>{project.title}</h3>
          <span className="cvpb-badge violet">{project.difficulty}</span>
          <span className="cvpb-badge cyan">{(project.status || "planned").replace("_", " ")}</span>
        </div>

        <p style={{ margin: 0, fontSize: "0.85rem", lineHeight: 1.6 }}>
          {project.description}
        </p>

        <div className="cvpb-spec-grid">
          <div>
            <div className="cvpb-field-label">Problem Solved</div>
            <div style={{ fontSize: "0.81rem", color: "var(--cv-text-muted)", lineHeight: 1.5 }}>
              {project.problem_statement || project.description}
            </div>
          </div>
          <div>
            <div className="cvpb-field-label">Architecture Summary</div>
            <div style={{ fontSize: "0.81rem", color: "var(--cv-text-muted)", lineHeight: 1.5 }}>
              {plan?.architecture_summary || "Generate an engineering plan in Room 2 to capture system architecture."}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {(project.tech_stack || []).map((t, i) => (
            <span key={i} className="cvpb-badge">
              {t}
            </span>
          ))}
        </div>
      </div>

      {/* Development Journey & Repository Info */}
      <div className="cvpb-spec-grid">
        <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="cvpb-field-label">Verified Workspace Journey</div>
          <div style={{ fontSize: "0.82rem", lineHeight: 1.7 }}>
            <div>
              <strong>Milestones Completed:</strong> {prog.completed_milestones ?? 0} / {prog.total_milestones ?? milestones.length}
            </div>
            <div>
              <strong>Tasks Completed:</strong> {prog.completed_tasks ?? 0} / {prog.total_tasks ?? 0}
            </div>
            <div>
              <strong>Mentor Interactions:</strong> {prog.mentor_interactions_count ?? 0}
            </div>
            <div>
              <strong>GitHub Reviews Recorded:</strong> {prog.github_reviews_count ?? 0}
            </div>
          </div>
        </div>

        <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="cvpb-field-label">Linked Repository &amp; Deliverables</div>
          {linkedRepo ? (
            <div style={{ fontSize: "0.82rem", display: "flex", flexDirection: "column", gap: 5 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <GitBranch size={14} color="var(--pb-cyan)" />
                <strong>{linkedRepo.full_name || linkedRepo.name}</strong>
              </span>
              <span style={{ color: "var(--cv-text-muted)" }}>
                Primary Language: {linkedRepo.language || "Mixed"}
              </span>
            </div>
          ) : (
            <span style={{ fontSize: "0.8rem", color: "var(--cv-text-muted)" }}>
              No GitHub repository linked yet (link one in Room 4 or Create Project).
            </span>
          )}

          {(project.expected_deliverables || []).length > 0 && (
            <ul style={{ margin: "4px 0 0", paddingLeft: 16, fontSize: "0.79rem", color: "var(--cv-text-muted)" }}>
              {project.expected_deliverables.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Interview Prep Questions Grounded in Project */}
      <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="cvpb-field-label">Technical Interview Discussion Prompts</div>
        <ol style={{ margin: 0, paddingLeft: 18, fontSize: "0.82rem", lineHeight: 1.65 }}>
          {interviewQuestions.map((q, idx) => (
            <li key={idx}>{q}</li>
          ))}
        </ol>
      </div>

      {/* Honest Backend Capability Boundaries */}
      <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="cvpb-field-label">Publication &amp; Export Capability Status</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="cvpb-btn-secondary"
            disabled
            title="Backend export/publish endpoint not implemented"
          >
            <Lock size={12} /> Publish to Live Hosting (Unavailable — No Backend Deploy API)
          </button>
          <button
            type="button"
            className="cvpb-btn-secondary"
            disabled
            title="Backend PDF generation endpoint not implemented"
          >
            <Lock size={12} /> Server PDF Export (Unavailable — Use Copy Markdown Above)
          </button>
        </div>
      </div>
    </div>
  );
}
