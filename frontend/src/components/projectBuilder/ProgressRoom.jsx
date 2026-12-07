import React from "react";
import { CheckCircle2, Circle, Code2, ShieldAlert } from "lucide-react";
import ProjectProgressTab from "./ProjectProgressTab";

export default function ProgressRoom({ project, onProjectUpdated }) {
  const milestones = project?.milestones || [];
  const prog = project?.progress || {};
  const totalTasks = prog.total_tasks ?? 0;
  const doneTasks = prog.completed_tasks ?? 0;
  const pct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const techStack = project?.tech_stack || [];
  const completedTasks = milestones
    .flatMap((m) => m.tasks || [])
    .filter((t) => t.status === "done");

  return (
    <div className="cvpb-room-container" data-testid="pb-progress-room">
      <div className="cvpb-panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14 }}>
        <div>
          <span className="cvpb-badge violet">Room 5 · Telemetry &amp; Milestones</span>
          <h2 style={{ margin: "4px 0 0", fontSize: "1.1rem" }}>Persisted Engineering Progress</h2>
          <p style={{ margin: "3px 0 0", fontSize: "0.79rem", color: "var(--cv-text-muted)" }}>
            All counts reflect stored milestones, tasks, blockers, mentor turns, and GitHub reviews.
          </p>
        </div>

        {/* Visual SVG Completion Ring */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <svg width="56" height="56" viewBox="0 0 56 56" aria-label={`Overall completion ${pct}%`}>
            <circle cx="28" cy="28" r="23" fill="none" stroke="var(--cv-border)" strokeWidth="5" />
            <circle
              cx="28"
              cy="28"
              r="23"
              fill="none"
              stroke="var(--pb-accent)"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={`${Math.round((pct / 100) * 144.5)} 144.5`}
              transform="rotate(-90 28 28)"
            />
            <text
              x="28"
              y="32"
              textAnchor="middle"
              fill="var(--cv-text)"
              fontSize="12"
              fontWeight="700"
            >
              {pct}%
            </text>
          </svg>
          <div style={{ fontSize: "0.79rem" }}>
            <strong>{doneTasks}/{totalTasks} tasks</strong>
            <div style={{ color: "var(--cv-text-muted)" }}>
              {prog.completed_milestones ?? 0}/{prog.total_milestones ?? milestones.length} milestones
            </div>
          </div>
        </div>
      </div>

      {/* Skills Practiced Derived from Real Completed Tasks & Stack */}
      <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="cvpb-field-label" style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 0 }}>
          <Code2 size={12} color="var(--pb-accent)" /> Skills Practiced in Completed Work
        </div>
        {completedTasks.length === 0 ? (
          <div style={{ fontSize: "0.8rem", color: "var(--cv-text-muted)" }}>
            Complete tasks in Build Room to record practiced technologies and verified evidence notes.
          </div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {techStack.map((tech, idx) => (
              <span key={idx} className="cvpb-badge violet">
                {tech} ({completedTasks.length} completed task(s))
              </span>
            ))}
          </div>
        )}
      </div>

      <ProjectProgressTab project={project} onProjectUpdated={onProjectUpdated} />

      {/* Milestone History Grid */}
      {milestones.length > 0 && (
        <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="cvpb-field-label" style={{ marginBottom: 0 }}>Milestone History</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
            {milestones.map((ms, idx) => {
              const tasks = ms.tasks || [];
              const done = tasks.filter((t) => t.status === "done").length;
              return (
                <div
                  key={ms.id}
                  style={{
                    border: "1px solid var(--cv-border)",
                    borderRadius: 9,
                    padding: 11,
                    background: "var(--cv-bg-subtle)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 5,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className="cvpb-badge violet">{String(idx + 1).padStart(2, "0")}</span>
                    {ms.status === "completed" ? (
                      <CheckCircle2 size={14} color="var(--cv-success)" />
                    ) : ms.status === "blocked" ? (
                      <ShieldAlert size={14} color="var(--cv-danger)" />
                    ) : (
                      <Circle size={14} color="var(--cv-text-muted)" />
                    )}
                  </div>
                  <strong style={{ fontSize: "0.84rem" }}>{ms.title}</strong>
                  <span style={{ fontSize: "0.74rem", color: "var(--cv-text-muted)" }}>
                    {done}/{tasks.length} tasks · {ms.status}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
