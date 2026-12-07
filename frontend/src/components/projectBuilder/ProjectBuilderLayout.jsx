import React from "react";
import { Cpu, FolderGit2, Plus, Sparkles } from "lucide-react";
import ProjectJourneyNavigation from "./ProjectJourneyNavigation";

const PROJECT_STATUS_OPTIONS = [
  { value: "planned", label: "Planned" },
  { value: "in_progress", label: "In Progress" },
  { value: "review_ready", label: "Review Ready" },
  { value: "completed", label: "Completed" },
  { value: "paused", label: "Paused" },
];

export default function ProjectBuilderLayout({
  activeRoom,
  onSelectRoom,
  selectedProject,
  projectsCount,
  onOpenMyProjects,
  onOpenDiscover,
  onToggleCreateForm,
  onStatusChange,
  children,
}) {
  return (
    <div className="cvpb-workspace" data-testid="project-builder-page">
      <header className="cvpb-shell-header">
        <div className="cvpb-shell-top">
          <div className="cvpb-brand-row">
            <span className="cvpb-brand-mark" aria-hidden="true">
              <Cpu size={16} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h1 style={{ margin: 0, fontSize: "1.06rem", fontWeight: 700 }}>
                  AI Project Builder &amp; Engineering Mentor
                </h1>
                {selectedProject && (
                  <>
                    <span style={{ color: "var(--cv-text-faint)" }}>/</span>
                    <strong style={{ fontSize: "0.94rem", color: "var(--pb-accent)" }}>
                      {selectedProject.title}
                    </strong>
                    <span className="cvpb-badge violet">{selectedProject.difficulty}</span>
                    {selectedProject.target_role && (
                      <span className="cvpb-badge cyan">{selectedProject.target_role}</span>
                    )}
                  </>
                )}
              </div>
              <p style={{ margin: "2px 0 0", fontSize: "0.76rem", color: "var(--cv-text-muted)" }}>
                Personalized project discovery, structured engineering reasoning, mentored execution, and verified showcase readiness.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {selectedProject && onStatusChange && (
              <select
                className="cvpb-select"
                style={{ width: 130, padding: "5px 8px", fontSize: "0.77rem" }}
                value={selectedProject.status}
                onChange={(e) => onStatusChange(e.target.value)}
                aria-label="Project Status"
                data-testid="pb-project-status-select"
              >
                {PROJECT_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              className={`cvpb-btn-secondary`}
              style={
                activeRoom === "my-projects"
                  ? { borderColor: "var(--pb-accent)", color: "var(--pb-accent)", background: "var(--pb-accent-soft)" }
                  : undefined
              }
              onClick={onOpenMyProjects}
              data-testid="pb-home-tab-dashboard"
            >
              <FolderGit2 size={14} /> My Projects ({projectsCount})
            </button>

            <button
              type="button"
              className="cvpb-btn-secondary"
              style={
                activeRoom === "recommendation"
                  ? { borderColor: "var(--pb-accent)", color: "var(--pb-accent)", background: "var(--pb-accent-soft)" }
                  : undefined
              }
              onClick={onOpenDiscover}
              data-testid="pb-explore-recs-btn"
            >
              <Sparkles size={14} /> Discover Projects
            </button>

            <button
              type="button"
              className="cvpb-btn-primary"
              onClick={onToggleCreateForm}
              data-testid="pb-open-create-btn"
            >
              <Plus size={14} /> New Project
            </button>
          </div>
        </div>

        <ProjectJourneyNavigation
          activeRoom={activeRoom}
          onSelectRoom={onSelectRoom}
          selectedProject={selectedProject}
        />
      </header>

      <main style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
        {children}
      </main>
    </div>
  );
}
