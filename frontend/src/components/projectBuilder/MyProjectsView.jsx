import React, { useMemo, useState } from "react";
import { ArrowRight, Plus, Search, Sparkles } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "../AsyncState";

export default function MyProjectsView({
  projects,
  loading,
  error,
  onRetry,
  onContinueProject,
  onOpenDiscover,
  onOpenCreate,
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [diffFilter, setDiffFilter] = useState("all");
  const [sortBy, setSortBy] = useState("recent"); // "recent" | "progress" | "title"

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (projects || []).filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (diffFilter !== "all" && p.difficulty !== diffFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.description} ${p.target_role || ""} ${(p.tech_stack || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "title") return (a.title || "").localeCompare(b.title || "");
      if (sortBy === "progress") {
        const pa = a.progress?.total_tasks ? a.progress.completed_tasks / a.progress.total_tasks : 0;
        const pb = b.progress?.total_tasks ? b.progress.completed_tasks / b.progress.total_tasks : 0;
        return pb - pa;
      }
      return new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime();
    });
  }, [projects, query, statusFilter, diffFilter, sortBy]);

  return (
    <div className="cvpb-room-container" data-testid="pb-my-projects-view">
      <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div>
            <strong style={{ fontSize: "0.98rem" }}>My Engineering Workspaces</strong>
            <div style={{ fontSize: "0.79rem", color: "var(--cv-text-muted)" }}>
              Resume planning, implementation, GitHub review, progress tracking, or portfolio showcase.
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="cvpb-btn-secondary" onClick={onOpenDiscover}>
              <Sparkles size={13} /> Recommendation Room
            </button>
            <button type="button" className="cvpb-btn-primary" onClick={onOpenCreate}>
              <Plus size={13} /> New Project
            </button>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ position: "relative", flex: "1 1 220px", maxWidth: 320 }}>
            <Search size={13} style={{ position: "absolute", left: 10, top: 10, color: "var(--cv-text-muted)" }} />
            <input
              type="text"
              className="cvpb-input"
              style={{ paddingLeft: 29, fontSize: "0.79rem" }}
              placeholder="Search title, role, or stack..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              data-testid="pb-gallery-search"
            />
          </div>

          <select
            className="cvpb-select"
            style={{ width: "auto", fontSize: "0.78rem", padding: "6px 10px" }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by Status"
          >
            <option value="all">All Statuses</option>
            <option value="planned">Planned</option>
            <option value="in_progress">In Progress</option>
            <option value="review_ready">Review Ready</option>
            <option value="completed">Completed</option>
            <option value="paused">Paused</option>
          </select>

          <select
            className="cvpb-select"
            style={{ width: "auto", fontSize: "0.78rem", padding: "6px 10px" }}
            value={diffFilter}
            onChange={(e) => setDiffFilter(e.target.value)}
            aria-label="Filter by Difficulty"
          >
            <option value="all">All Difficulties</option>
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>

          <select
            className="cvpb-select"
            style={{ width: "auto", fontSize: "0.78rem", padding: "6px 10px" }}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort Projects"
          >
            <option value="recent">Sort: Last Updated</option>
            <option value="progress">Sort: Progress</option>
            <option value="title">Sort: Title</option>
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading project gallery..." />
      ) : error ? (
        <ErrorState message={error} onRetry={onRetry} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={projects.length === 0 ? "No project workspaces yet" : "No projects match your filters"}
          action={
            <button type="button" className="cvpb-btn-primary" onClick={onOpenDiscover}>
              <Sparkles size={14} /> Explore Recommendations
            </button>
          }
        >
          Discover personalized projects in the Recommendation Room or create a custom workspace.
        </EmptyState>
      ) : (
        <div className="cvpb-gallery-grid" data-testid="pb-projects-list">
          {filtered.map((proj) => {
            const prog = proj.progress || {};
            const totalMs = prog.total_milestones ?? 0;
            const doneMs = prog.completed_milestones ?? 0;
            const totalTasks = prog.total_tasks ?? 0;
            const doneTasks = prog.completed_tasks ?? 0;
            const pct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

            return (
              <article
                key={proj.id}
                className="cvpb-panel"
                style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}
                data-testid={`pb-project-card-${proj.id}`}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <span className="cvpb-badge violet">{proj.difficulty}</span>
                    <span className="cvpb-badge">{(proj.status || "planned").replace("_", " ")}</span>
                    {proj.target_role && <span className="cvpb-badge cyan">{proj.target_role}</span>}
                  </div>

                  <div>
                    <strong style={{ fontSize: "0.98rem" }}>{proj.title}</strong>
                    <p
                      style={{
                        margin: "4px 0 0",
                        fontSize: "0.8rem",
                        color: "var(--cv-text-muted)",
                        lineHeight: 1.45,
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {proj.description}
                    </p>
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginBottom: 4 }}>
                      <span>
                        Milestones: {doneMs}/{totalMs} · Tasks: {doneTasks}/{totalTasks}
                      </span>
                      <span style={{ color: "var(--cv-text-faint)" }}>
                        {proj.updated_at ? new Date(proj.updated_at).toLocaleDateString() : ""}
                      </span>
                    </div>
                    <div className="cvpb-progress-track">
                      <div className="cvpb-progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>

                  <button
                    type="button"
                    className="cvpb-btn-primary"
                    style={{ width: "100%" }}
                    onClick={() => onContinueProject(proj.id)}
                    data-testid={`pb-open-project-${proj.id}`}
                  >
                    <span>Continue Project</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
