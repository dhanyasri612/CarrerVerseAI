import React, { useMemo, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Circle,
  FolderTree,
  GitBranch,
  Hammer,
  Info,
  Plus,
  ShieldAlert,
  TestTube2,
} from "lucide-react";
import { EmptyState, ErrorState } from "../AsyncState";
import {
  createMilestone,
  createTask,
  getApiError,
  updateMilestone,
  updateTask,
} from "../../services/projectBuilderService";
import EngineeringMentorPanel from "./EngineeringMentorPanel";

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

export default function BuildRoom({
  project,
  onProjectUpdated,
  mentorOpen,
  onOpenMentor,
  onCloseMentor,
  mentorSeedPrompt,
  onConsumeMentorSeed,
  onTriggerMentorPrompt,
  onEnterReviewRoom,
}) {
  const milestones = project?.milestones || [];
  const [selectedMsId, setSelectedMsId] = useState(
    () =>
      (milestones.find((m) => m.status === "in_progress") ||
        milestones.find((m) => m.status !== "completed") ||
        milestones[0])?.id || null
  );
  const [newMilestoneTitle, setNewMilestoneTitle] = useState("");
  const [newMilestoneDue, setNewMilestoneDue] = useState("");
  const [taskInputs, setTaskInputs] = useState({});
  const [blockerDrafts, setBlockerDrafts] = useState({});
  const [evidenceDrafts, setEvidenceDrafts] = useState({});
  const [showBlueprintTree, setShowBlueprintTree] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);

  const activeMilestone = useMemo(
    () => milestones.find((m) => m.id === selectedMsId) || milestones[0] || null,
    [milestones, selectedMsId]
  );

  const activeTasks = activeMilestone?.tasks || [];
  const currentFocusTask =
    activeTasks.find((t) => t.status === "in_progress") ||
    activeTasks.find((t) => t.status === "todo") ||
    activeTasks[0] ||
    null;

  const plan = project?.latest_plan || null;
  const testingReqs = plan?.testing_requirements || [];

  const blueprintTreeLines = useMemo(() => {
    const slug = (project?.title || "project")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "project";
    const apiNames = (plan?.api_module_breakdown || [])
      .slice(0, 4)
      .map((m) => (m.endpoint_or_module || m.module || m.name || "core").toString().replace(/[^a-zA-Z0-9_-]/g, "_"));
    const lines = [
      `${slug}/`,
      `├── README.md`,
      `├── .env.example`,
      `├── src/`,
      `│   ├── models/        (${(plan?.database_design || []).length || 1} schema entities)`,
      `│   ├── services/      (${apiNames.join(", ") || "domain_logic"})`,
      `│   └── routes/        (API / controller handlers)`,
      `└── tests/             (${testingReqs.length || 1} planned verification targets)`,
    ];
    return lines;
  }, [project?.title, plan, testingReqs.length]);

  const handleAddMilestone = async (e) => {
    e.preventDefault();
    const title = newMilestoneTitle.trim();
    if (!title || busyId) return;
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
      setSelectedMsId(created.id);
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

  const handleMilestoneStatus = async (milestoneId, status) => {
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

  const handleAddTask = async (e, milestoneId) => {
    e.preventDefault();
    const title = (taskInputs[milestoneId] || "").trim();
    if (!title || busyId) return;
    setBusyId(`add-task-${milestoneId}`);
    setError(null);
    try {
      const created = await createTask(project.id, milestoneId, { title, priority: "medium" });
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
      setError(getApiError(err, "Could not update task."));
    } finally {
      setBusyId(null);
    }
  };

  const askBuildMentor = (promptText) => {
    onTriggerMentorPrompt(promptText);
    onOpenMentor();
  };

  return (
    <div className="cvpb-room-container" data-testid="pb-build-room">
      <div className="cvpb-panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <span className="cvpb-badge violet">Room 3 · Implementation Workspace</span>
          <h2 style={{ margin: "4px 0 0", fontSize: "1.1rem" }}>Milestone Execution &amp; Verification Guide</h2>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="cvpb-btn-secondary"
            onClick={() => setShowBlueprintTree((v) => !v)}
          >
            <FolderTree size={13} /> {showBlueprintTree ? "Hide File Blueprint" : "Project File Blueprint"}
          </button>
          <button
            type="button"
            className="cvpb-btn-secondary"
            onClick={() =>
              askBuildMentor(
                currentFocusTask
                  ? `Guide me through implementing "${currentFocusTask.title}" (Milestone: "${activeMilestone?.title}"). What edge cases and tests matter first?`
                  : `What should I implement next for ${project.title}?`
              )
            }
          >
            <Bot size={13} color="var(--pb-accent)" /> Ask Build Mentor
          </button>
          <button type="button" className="cvpb-btn-primary" onClick={onEnterReviewRoom}>
            <GitBranch size={13} /> GitHub Review Room
          </button>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={() => setError(null)} />}

      {showBlueprintTree && (
        <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="cvpb-field-label" style={{ marginBottom: 0 }}>
            Recommended File Structure (Derived from Saved Plan Blueprint)
          </div>
          <pre className="cvpb-file-tree" style={{ margin: 0 }}>
            {blueprintTreeLines.join("\n")}
          </pre>
        </div>
      )}

      <div className="cvpb-alert-info" style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Info size={15} style={{ flexShrink: 0 }} />
        <span>
          Build modules in your local editor/IDE and record verified task evidence here. No remote code-execution sandbox is attached; push commits to GitHub for static inspection in Room 4.
        </span>
      </div>

      <div className="cvpb-build-grid">
        {/* Left: Milestone Navigator Rail */}
        <aside className="cvpb-milestone-rail" aria-label="Milestones">
          <div className="cvpb-field-label">Milestones ({milestones.length})</div>

          {milestones.map((ms, idx) => {
            const tasks = ms.tasks || [];
            const done = tasks.filter((t) => t.status === "done").length;
            const isSelected = activeMilestone?.id === ms.id;

            return (
              <button
                key={ms.id}
                type="button"
                onClick={() => setSelectedMsId(ms.id)}
                className={`cvpb-ms-pill ${isSelected ? "active" : ""}`}
                data-testid={`pb-milestone-${ms.id}`}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                  <span className="cvpb-badge violet">{String(idx + 1).padStart(2, "0")}</span>
                  <span className="cvpb-badge">{(ms.status || "pending").replace("_", " ")}</span>
                </div>
                <strong style={{ fontSize: "0.84rem" }}>{ms.title}</strong>
                <span style={{ fontSize: "0.73rem", color: "var(--cv-text-muted)" }}>
                  {done}/{tasks.length} tasks {ms.due_label ? `· ${ms.due_label}` : ""}
                </span>
              </button>
            );
          })}

          <form onSubmit={handleAddMilestone} className="cvpb-panel" style={{ padding: 11, display: "flex", flexDirection: "column", gap: 7 }}>
            <span className="cvpb-field-label" style={{ marginBottom: 0 }}>Add Milestone</span>
            <input
              type="text"
              className="cvpb-input"
              style={{ fontSize: "0.77rem", padding: "6px 8px" }}
              placeholder="Milestone title..."
              value={newMilestoneTitle}
              onChange={(e) => setNewMilestoneTitle(e.target.value)}
              data-testid="pb-add-milestone-input"
            />
            <input
              type="text"
              className="cvpb-input"
              style={{ fontSize: "0.77rem", padding: "6px 8px" }}
              placeholder="Phase / week (optional)"
              value={newMilestoneDue}
              onChange={(e) => setNewMilestoneDue(e.target.value)}
            />
            <button
              type="submit"
              className="cvpb-btn-secondary"
              disabled={busyId === "add-ms" || !newMilestoneTitle.trim()}
            >
              <Plus size={13} /> Add Milestone
            </button>
          </form>
        </aside>

        {/* Right: Focused Task Execution & Testing Guidance */}
        <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {!activeMilestone ? (
            <EmptyState title="No milestones created yet">
              Generate an engineering blueprint in Room 2 (Plan Room) or create a milestone on the left.
            </EmptyState>
          ) : (
            <>
              <div className="cvpb-panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <Hammer size={15} color="var(--pb-accent)" />
                    <strong style={{ fontSize: "1rem" }}>{activeMilestone.title}</strong>
                    {activeMilestone.due_label && <span className="cvpb-badge">{activeMilestone.due_label}</span>}
                  </div>
                  {activeMilestone.description && (
                    <p style={{ margin: "6px 0 0", fontSize: "0.82rem", color: "var(--cv-text-muted)", lineHeight: 1.5 }}>
                      {activeMilestone.description}
                    </p>
                  )}
                </div>

                <select
                  className="cvpb-select"
                  style={{ width: 148, padding: "6px 8px", fontSize: "0.78rem" }}
                  value={activeMilestone.status}
                  disabled={busyId === activeMilestone.id}
                  onChange={(e) => handleMilestoneStatus(activeMilestone.id, e.target.value)}
                  aria-label="Milestone status"
                >
                  {MILESTONE_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {currentFocusTask && (
                <div className="cvpb-glass-panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <span className="cvpb-field-label" style={{ color: "var(--pb-accent)" }}>
                      Current Implementation Focus
                    </span>
                    <strong style={{ fontSize: "0.94rem" }}>{currentFocusTask.title}</strong>
                    {currentFocusTask.description && (
                      <div style={{ fontSize: "0.79rem", color: "var(--cv-text-muted)", marginTop: 2 }}>
                        {currentFocusTask.description}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="cvpb-btn-secondary"
                    onClick={() =>
                      askBuildMentor(
                        `Show a concise implementation & verification approach for task "${currentFocusTask.title}".`
                      )
                    }
                  >
                    <Bot size={13} /> Mentor on Task
                  </button>
                </div>
              )}

              {/* Tasks under Selected Milestone */}
              <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                {activeTasks.map((task) => {
                  const isFocus = currentFocusTask?.id === task.id;
                  return (
                    <div
                      key={task.id}
                      className={`cvpb-task-row ${isFocus ? "active-focus" : ""}`}
                      data-testid={`pb-task-${task.id}`}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          {task.status === "done" ? (
                            <CheckCircle2 size={15} color="var(--cv-success)" />
                          ) : task.status === "blocked" ? (
                            <ShieldAlert size={15} color="var(--cv-danger)" />
                          ) : (
                            <Circle size={15} color="var(--cv-text-muted)" />
                          )}
                          <strong
                            style={{
                              fontSize: "0.87rem",
                              textDecoration: task.status === "done" ? "line-through" : "none",
                            }}
                          >
                            {task.title}
                          </strong>
                          <span className={`cvpb-badge ${task.priority}`}>{task.priority}</span>
                        </div>

                        {task.description && (
                          <div style={{ fontSize: "0.78rem", color: "var(--cv-text-muted)", marginTop: 4 }}>
                            {task.description}
                          </div>
                        )}

                        {task.evidence_note && (
                          <div style={{ fontSize: "0.75rem", color: "var(--cv-success)", marginTop: 4 }}>
                            Evidence: {task.evidence_note}
                          </div>
                        )}

                        {task.blocker_note && (
                          <div style={{ fontSize: "0.75rem", color: "var(--cv-danger)", marginTop: 4 }}>
                            Blocker: {task.blocker_note}
                          </div>
                        )}

                        {task.status === "blocked" && (
                          <div style={{ display: "flex", gap: 6, marginTop: 7, flexWrap: "wrap" }}>
                            <input
                              type="text"
                              className="cvpb-input"
                              style={{ maxWidth: 260, padding: "4px 8px", fontSize: "0.76rem" }}
                              placeholder="Describe blocker..."
                              value={blockerDrafts[task.id] ?? task.blocker_note ?? ""}
                              onChange={(e) =>
                                setBlockerDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))
                              }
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

                        {task.status === "done" && (
                          <div style={{ display: "flex", gap: 6, marginTop: 7, flexWrap: "wrap" }}>
                            <input
                              type="text"
                              className="cvpb-input"
                              style={{ maxWidth: 260, padding: "4px 8px", fontSize: "0.76rem" }}
                              placeholder="Commit / test verification note..."
                              value={evidenceDrafts[task.id] ?? task.evidence_note ?? ""}
                              onChange={(e) =>
                                setEvidenceDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))
                              }
                            />
                            <button
                              type="button"
                              className="cvpb-btn-secondary"
                              style={{ padding: "4px 9px", fontSize: "0.74rem" }}
                              onClick={() =>
                                handleTaskChange(task.id, { evidence_note: evidenceDrafts[task.id] || "" })
                              }
                            >
                              Save Evidence Note
                            </button>
                          </div>
                        )}
                      </div>

                      <select
                        className="cvpb-select"
                        style={{ width: 132, padding: "5px 8px", fontSize: "0.77rem" }}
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
                  );
                })}
              </div>

              <form onSubmit={(e) => handleAddTask(e, activeMilestone.id)} style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  className="cvpb-input"
                  value={taskInputs[activeMilestone.id] || ""}
                  onChange={(e) =>
                    setTaskInputs((prev) => ({ ...prev, [activeMilestone.id]: e.target.value }))
                  }
                  placeholder={`Add task under ${activeMilestone.title}...`}
                />
                <button
                  type="submit"
                  className="cvpb-btn-secondary"
                  disabled={
                    busyId === `add-task-${activeMilestone.id}` ||
                    !(taskInputs[activeMilestone.id] || "").trim()
                  }
                >
                  <Plus size={13} /> Add Task
                </button>
              </form>

              {testingReqs.length > 0 && (
                <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div className="cvpb-field-label" style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 0 }}>
                    <TestTube2 size={12} color="var(--pb-accent)" /> Verification &amp; Testing Checklist
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.79rem", color: "var(--cv-text-muted)", lineHeight: 1.55 }}>
                    {testingReqs.map((req, i) => (
                      <li key={i}>{req}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Persistent Right-Side AI Mentor Drawer inside Build Room */}
      <EngineeringMentorPanel
        project={project}
        activeSectionLabel={activeMilestone ? `Build: ${activeMilestone.title}` : "Build Room"}
        open={mentorOpen}
        onOpen={onOpenMentor}
        onClose={onCloseMentor}
        initialPrompt={mentorSeedPrompt}
        onInitialPromptConsumed={onConsumeMentorSeed}
        onMentorInteraction={() => onProjectUpdated(project, { refreshSilent: true })}
      />
    </div>
  );
}
