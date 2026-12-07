import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Database,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { EmptyState, ErrorState } from "../AsyncState";
import {
  createMilestone,
  createTask,
  generateProjectPlan,
  getApiError,
  updateMilestone,
  updateTask,
} from "../../services/projectBuilderService";

const TASK_STATUS_OPTIONS = [
  { value: "todo", label: "Pending" },
  { value: "in_progress", label: "In Progress" },
  { value: "blocked", label: "Blocked" },
  { value: "done", label: "Done" },
];

const MILESTONE_STATUS_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
  { value: "blocked", label: "Blocked" },
];

export default function ProjectPlanTab({ project, onProjectUpdated }) {
  const [generating, setGenerating] = useState(false);
  const [showRegenBar, setShowRegenBar] = useState(false);
  const [constraints, setConstraints] = useState("");
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const [newMilestoneTitle, setNewMilestoneTitle] = useState("");
  const [newMilestoneDue, setNewMilestoneDue] = useState("");
  const [taskInputs, setTaskInputs] = useState({});
  const [blockerDrafts, setBlockerDrafts] = useState({});
  const [showFullSpecs, setShowFullSpecs] = useState(false);

  const plan = project?.latest_plan || null;
  const milestones = project?.milestones || [];

  const [expandedIds, setExpandedIds] = useState(() => {
    const firstActive = milestones.find((m) => m.status !== "completed") || milestones[0];
    return firstActive ? { [firstActive.id]: true } : {};
  });

  useEffect(() => {
    setExpandedIds((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const firstActive = milestones.find((m) => m.status !== "completed") || milestones[0];
      return firstActive ? { [firstActive.id]: true } : {};
    });
  }, [milestones]);

  const toggleMilestone = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleGeneratePlan = async (regenerate = false) => {
    if (generating) return;
    setGenerating(true);
    setError(null);
    try {
      const updated = await generateProjectPlan(project.id, {
        regenerate,
        additionalConstraints: constraints.trim() || null,
      });
      setShowRegenBar(false);
      onProjectUpdated(updated);
      const nextFirst = (updated.milestones || [])[0];
      if (nextFirst) setExpandedIds({ [nextFirst.id]: true });
    } catch (err) {
      setError(getApiError(err, "Unable to generate project plan right now."));
    } finally {
      setGenerating(false);
    }
  };

  const handleTaskChange = async (taskId, patch) => {
    setBusyId(taskId);
    setError(null);
    try {
      const updatedTask = await updateTask(project.id, taskId, patch);
      const nextMilestones = milestones.map((m) => ({
        ...m,
        tasks: (m.tasks || []).map((t) => (t.id === taskId ? updatedTask : t)),
      }));
      const allTasks = nextMilestones.flatMap((m) => m.tasks || []);
      onProjectUpdated({
        ...project,
        milestones: nextMilestones,
        progress: {
          ...project.progress,
          total_tasks: allTasks.length,
          completed_tasks: allTasks.filter((t) => t.status === "done").length,
          in_progress_tasks: allTasks.filter((t) => t.status === "in_progress").length,
          blocked_tasks: allTasks.filter((t) => t.status === "blocked").length,
          pending_tasks: allTasks.filter((t) => t.status === "todo").length,
        },
      });
    } catch (err) {
      setError(getApiError(err, "Could not update task status."));
    } finally {
      setBusyId(null);
    }
  };

  const handleMilestoneStatusChange = async (milestoneId, status) => {
    setBusyId(milestoneId);
    setError(null);
    try {
      const updatedMs = await updateMilestone(project.id, milestoneId, { status });
      const nextMilestones = milestones.map((m) => (m.id === milestoneId ? updatedMs : m));
      onProjectUpdated({
        ...project,
        milestones: nextMilestones,
        progress: {
          ...project.progress,
          total_milestones: nextMilestones.length,
          completed_milestones: nextMilestones.filter((m) => m.status === "completed").length,
        },
      });
    } catch (err) {
      setError(getApiError(err, "Could not update milestone status."));
    } finally {
      setBusyId(null);
    }
  };

  const handleAddMilestone = async (e) => {
    e.preventDefault();
    const title = newMilestoneTitle.trim();
    if (!title) return;
    setBusyId("add-ms");
    setError(null);
    try {
      const created = await createMilestone(project.id, {
        title,
        due_label: newMilestoneDue.trim() || null,
      });
      setNewMilestoneTitle("");
      setNewMilestoneDue("");
      const nextMilestones = [...milestones, created];
      setExpandedIds((prev) => ({ ...prev, [created.id]: true }));
      onProjectUpdated({
        ...project,
        milestones: nextMilestones,
        progress: {
          ...project.progress,
          total_milestones: nextMilestones.length,
        },
      });
    } catch (err) {
      setError(getApiError(err, "Could not add milestone."));
    } finally {
      setBusyId(null);
    }
  };

  const handleAddTask = async (e, milestoneId) => {
    e.preventDefault();
    const draft = (taskInputs[milestoneId] || "").trim();
    if (!draft) return;
    setBusyId(`add-task-${milestoneId}`);
    setError(null);
    try {
      const created = await createTask(project.id, milestoneId, { title: draft, priority: "medium" });
      setTaskInputs((prev) => ({ ...prev, [milestoneId]: "" }));
      const nextMilestones = milestones.map((m) =>
        m.id === milestoneId ? { ...m, tasks: [...(m.tasks || []), created] } : m
      );
      const allTasks = nextMilestones.flatMap((m) => m.tasks || []);
      onProjectUpdated({
        ...project,
        milestones: nextMilestones,
        progress: {
          ...project.progress,
          total_tasks: allTasks.length,
          pending_tasks: allTasks.filter((t) => t.status === "todo").length,
        },
      });
    } catch (err) {
      setError(getApiError(err, "Could not add task."));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }} data-testid="pb-plan-tab">
      {error && <ErrorState message={error} onRetry={() => setError(null)} />}

      {/* Compact Plan Action Bar */}
      <div
        className="cvpb-panel"
        style={{ display: "flex", flexDirection: "column", gap: 10, padding: "12px 14px" }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Layers size={16} color="var(--pb-accent)" />
            <strong style={{ fontSize: "0.92rem" }}>
              {plan ? `Engineering Blueprint (v${plan.version})` : "No Engineering Plan Saved Yet"}
            </strong>
            {plan && (
              <span className="cvpb-badge violet">
                {plan.validation_status === "validated_fallback" ? "Deterministic Blueprint" : "AI Validated Plan"}
              </span>
            )}
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {plan && (
              <button
                type="button"
                className="cvpb-btn-secondary"
                onClick={() => setShowRegenBar((v) => !v)}
                disabled={generating}
                data-testid="pb-toggle-regen-btn"
              >
                <RefreshCw size={13} /> Regenerate Plan
              </button>
            )}
            {!plan && (
              <button
                type="button"
                className="cvpb-btn-primary"
                disabled={generating}
                onClick={() => handleGeneratePlan(false)}
                data-testid="pb-generate-plan-btn"
              >
                {generating ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
                <span>{generating ? "Generating Plan..." : "Generate Project Plan"}</span>
              </button>
            )}
          </div>
        </div>

        {(showRegenBar || !plan) && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="text"
              className="cvpb-input"
              value={constraints}
              onChange={(e) => setConstraints(e.target.value)}
              placeholder="Optional constraints (e.g., PostgreSQL + Redis, REST only, Pytest coverage)..."
              aria-label="Optional plan generation constraints"
              style={{ flex: 1, minWidth: 220 }}
            />
            {showRegenBar && plan && (
              <button
                type="button"
                className="cvpb-btn-primary"
                disabled={generating}
                onClick={() => handleGeneratePlan(true)}
                data-testid="pb-generate-plan-btn"
              >
                {generating ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
                <span>{generating ? "Regenerating..." : "Confirm Regenerate"}</span>
              </button>
            )}
          </div>
        )}

        {generating && (
          <div className="cvpb-alert-info" role="status">
            Generating structured architecture, requirements, milestones, and tasks...
          </div>
        )}
      </div>

      {/* Expandable Milestone Timeline */}
      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "0.96rem" }}>Milestone Development Timeline</h3>
            <span style={{ fontSize: "0.76rem", color: "var(--cv-text-muted)" }}>
              Click any milestone to expand its tasks and persist status updates.
            </span>
          </div>
          <form onSubmit={handleAddMilestone} style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <input
              type="text"
              className="cvpb-input"
              value={newMilestoneTitle}
              onChange={(e) => setNewMilestoneTitle(e.target.value)}
              placeholder="Add milestone..."
              style={{ width: 175 }}
              data-testid="pb-add-milestone-input"
            />
            <input
              type="text"
              className="cvpb-input"
              value={newMilestoneDue}
              onChange={(e) => setNewMilestoneDue(e.target.value)}
              placeholder="Phase"
              style={{ width: 90 }}
            />
            <button type="submit" className="cvpb-btn-secondary" disabled={busyId === "add-ms" || !newMilestoneTitle.trim()}>
              <Plus size={13} /> Add Milestone
            </button>
          </form>
        </div>

        {milestones.length === 0 ? (
          <EmptyState title="No milestones yet">
            Generate the engineering blueprint above or add a milestone manually to track build tasks.
          </EmptyState>
        ) : (
          <div className="cvpb-timeline">
            {milestones.map((ms, idx) => {
              const isOpen = Boolean(expandedIds[ms.id]);
              const tasks = ms.tasks || [];
              const doneCount = tasks.filter((t) => t.status === "done").length;

              return (
                <div key={ms.id} className="cvpb-ms-item" data-testid={`pb-milestone-${ms.id}`}>
                  <div
                    className="cvpb-ms-header"
                    onClick={() => toggleMilestone(ms.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleMilestone(ms.id);
                      }
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                      {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                      <span className="cvpb-ms-num">{String(idx + 1).padStart(2, "0")}</span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: "0.88rem", display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                          <span>{ms.title}</span>
                          {ms.due_label && <span className="cvpb-badge">{ms.due_label}</span>}
                        </div>
                        {ms.description && isOpen && (
                          <div style={{ fontSize: "0.78rem", color: "var(--cv-text-muted)", marginTop: 2 }}>
                            {ms.description}
                          </div>
                        )}
                      </div>
                    </div>

                    <div
                      style={{ display: "flex", alignItems: "center", gap: 8 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="cvpb-badge">
                        {doneCount}/{tasks.length} tasks
                      </span>
                      <select
                        className="cvpb-select"
                        style={{ width: 126, padding: "4px 8px", fontSize: "0.76rem" }}
                        value={ms.status}
                        disabled={busyId === ms.id}
                        onChange={(e) => handleMilestoneStatusChange(ms.id, e.target.value)}
                        aria-label={`Status for milestone ${ms.title}`}
                      >
                        {MILESTONE_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {isOpen && (
                    <div>
                      {tasks.map((task) => (
                        <div key={task.id} className="cvpb-task-row" data-testid={`pb-task-${task.id}`}>
                          <div style={{ flex: 1, minWidth: 200 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 600, fontSize: "0.83rem" }}>
                              {task.status === "done" ? (
                                <CheckCircle2 size={14} color="var(--cv-success)" />
                              ) : task.status === "blocked" ? (
                                <ShieldAlert size={14} color="var(--cv-danger)" />
                              ) : (
                                <Circle size={14} color="var(--cv-text-muted)" />
                              )}
                              <span style={{ textDecoration: task.status === "done" ? "line-through" : "none" }}>
                                {task.title}
                              </span>
                              <span className={`cvpb-badge ${task.priority}`}>{task.priority}</span>
                            </div>

                            {task.blocker_note && (
                              <div style={{ fontSize: "0.75rem", color: "var(--cv-danger)", marginTop: 3 }}>
                                Blocker: {task.blocker_note}
                              </div>
                            )}

                            {task.status === "blocked" && (
                              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                                <input
                                  type="text"
                                  className="cvpb-input"
                                  placeholder="Explain blocker..."
                                  value={blockerDrafts[task.id] ?? task.blocker_note ?? ""}
                                  onChange={(e) =>
                                    setBlockerDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))
                                  }
                                  style={{ maxWidth: 260, padding: "4px 8px", fontSize: "0.76rem" }}
                                />
                                <button
                                  type="button"
                                  className="cvpb-btn-secondary"
                                  style={{ padding: "4px 9px", fontSize: "0.74rem" }}
                                  onClick={() =>
                                    handleTaskChange(task.id, { blocker_note: blockerDrafts[task.id] || "" })
                                  }
                                >
                                  Save Blocker
                                </button>
                              </div>
                            )}
                          </div>

                          <select
                            className="cvpb-select"
                            style={{ width: 128, padding: "4px 8px", fontSize: "0.76rem" }}
                            value={task.status}
                            disabled={busyId === task.id}
                            onChange={(e) => handleTaskChange(task.id, { status: e.target.value })}
                            data-testid={`pb-task-status-${task.id}`}
                            aria-label={`Task status for ${task.title}`}
                          >
                            {TASK_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}

                      <form
                        onSubmit={(e) => handleAddTask(e, ms.id)}
                        style={{ display: "flex", gap: 8, padding: "9px 14px", borderTop: "1px solid var(--cv-border)" }}
                      >
                        <input
                          type="text"
                          className="cvpb-input"
                          value={taskInputs[ms.id] || ""}
                          onChange={(e) => setTaskInputs((prev) => ({ ...prev, [ms.id]: e.target.value }))}
                          placeholder="Add task under this milestone..."
                          style={{ flex: 1, padding: "5px 9px", fontSize: "0.8rem" }}
                        />
                        <button
                          type="submit"
                          className="cvpb-btn-secondary"
                          disabled={busyId === `add-task-${ms.id}` || !(taskInputs[ms.id] || "").trim()}
                        >
                          <Plus size={13} /> Add Task
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Structured Engineering Architecture & Specs (Only shown from persisted plan data) */}
      {plan && (
        <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Architecture Overview & Component Layers */}
          <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: "0.95rem" }}>Architecture Overview</h3>
              <button
                type="button"
                className="cvpb-btn-secondary"
                style={{ padding: "4px 9px", fontSize: "0.74rem" }}
                onClick={() => setShowFullSpecs((v) => !v)}
              >
                {showFullSpecs ? "Compact Specs" : "Show DB / Testing / Deployment"}
              </button>
            </div>

            <p style={{ margin: 0, fontSize: "0.84rem", lineHeight: 1.55, color: "var(--cv-text-muted)" }}>
              {plan.architecture_summary}
            </p>

            {(plan.architecture_components || []).length > 0 && (
              <div className="cvpb-arch-flow">
                {plan.architecture_components.map((comp, idx) => (
                  <div key={idx} className="cvpb-arch-node">
                    <div style={{ fontWeight: 700, fontSize: "0.81rem" }}>
                      {comp.name || comp.component}
                    </div>
                    <div style={{ fontSize: "0.76rem", color: "var(--cv-text-muted)", marginTop: 3 }}>
                      {comp.responsibility || comp.description}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Requirements & Tech Stack Justification */}
            <div className="cvpb-spec-grid" style={{ paddingTop: 6, borderTop: "1px solid var(--cv-border)" }}>
              <div>
                <div className="cvpb-field-label">Functional Requirements</div>
                <ul style={{ margin: 0, paddingLeft: 16, fontSize: "0.8rem", lineHeight: 1.5 }}>
                  {(plan.functional_requirements || []).map((req, idx) => (
                    <li key={idx}>{req}</li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="cvpb-field-label">Non-Functional Requirements</div>
                <ul style={{ margin: 0, paddingLeft: 16, fontSize: "0.8rem", lineHeight: 1.5 }}>
                  {(plan.non_functional_requirements || []).map((req, idx) => (
                    <li key={idx}>{req}</li>
                  ))}
                </ul>
              </div>
            </div>

            {(plan.tech_stack_justification || []).length > 0 && (
              <div style={{ paddingTop: 6, borderTop: "1px solid var(--cv-border)" }}>
                <div className="cvpb-field-label">Technology Stack &amp; Rationale</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  {plan.tech_stack_justification.map((item, idx) => (
                    <div key={idx} style={{ fontSize: "0.8rem" }}>
                      <span className="cvpb-badge violet" style={{ marginRight: 6 }}>
                        {item.technology || item.name}
                      </span>
                      <span style={{ color: "var(--cv-text-muted)" }}>{item.reason || item.justification}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {showFullSpecs && (
              <div className="cvpb-spec-grid" style={{ paddingTop: 8, borderTop: "1px solid var(--cv-border)" }}>
                {(plan.database_design || []).length > 0 && (
                  <div>
                    <div className="cvpb-field-label" style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <Database size={12} /> Database Design
                    </div>
                    {plan.database_design.map((tbl, idx) => (
                      <div key={idx} style={{ fontSize: "0.78rem", marginBottom: 6 }}>
                        <code className="cvpb-mono">{tbl.table || tbl.entity}</code>:{" "}
                        <span style={{ color: "var(--cv-text-muted)" }}>
                          {Array.isArray(tbl.columns) ? tbl.columns.join(", ") : tbl.notes}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {(plan.api_module_breakdown || []).length > 0 && (
                  <div>
                    <div className="cvpb-field-label" style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <Server size={12} /> API / Module Breakdown
                    </div>
                    {plan.api_module_breakdown.map((mod, idx) => (
                      <div key={idx} style={{ fontSize: "0.78rem", marginBottom: 5 }}>
                        <code className="cvpb-mono">{mod.module || mod.endpoint || mod.name}</code> —{" "}
                        <span style={{ color: "var(--cv-text-muted)" }}>{mod.purpose || mod.description}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <div className="cvpb-field-label">Testing, Deployment &amp; Documentation</div>
                  <ul style={{ margin: 0, paddingLeft: 16, fontSize: "0.78rem", color: "var(--cv-text-muted)" }}>
                    {(plan.testing_requirements || []).map((t, i) => (
                      <li key={`t-${i}`}>
                        <strong>Test:</strong> {t}
                      </li>
                    ))}
                    {(plan.deployment_suggestions || []).map((d, i) => (
                      <li key={`d-${i}`}>
                        <strong>Deploy:</strong> {d}
                      </li>
                    ))}
                    {(plan.documentation_requirements || []).map((doc, i) => (
                      <li key={`doc-${i}`}>
                        <strong>Docs:</strong> {doc}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
