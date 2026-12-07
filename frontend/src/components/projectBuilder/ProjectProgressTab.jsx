import React, { useState } from "react";
import { CheckCircle2, Clock, GitBranch, MessageSquare, Plus, ShieldAlert, X } from "lucide-react";
import { getApiError, updateProjectStatus } from "../../services/projectBuilderService";
import { ErrorState } from "../AsyncState";

export default function ProjectProgressTab({ project, onProjectUpdated }) {
  const progress = project?.progress || {};
  const milestones = project?.milestones || [];
  const blockers = project?.blockers || [];
  const allTasks = milestones.flatMap((m) => m.tasks || []);

  const totalMilestones = progress.total_milestones ?? milestones.length;
  const completedMilestones = progress.completed_milestones ?? milestones.filter((m) => m.status === "completed").length;
  const totalTasks = progress.total_tasks ?? allTasks.length;
  const completedTasks = progress.completed_tasks ?? allTasks.filter((t) => t.status === "done").length;

  const taskPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : null;
  const milestonePct = totalMilestones > 0 ? Math.round((completedMilestones / totalMilestones) * 100) : null;

  const [newBlocker, setNewBlocker] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const handleAddBlocker = async (e) => {
    e.preventDefault();
    const cleaned = newBlocker.trim();
    if (!cleaned || saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await updateProjectStatus(project.id, {
        blockers: [...blockers, cleaned],
      });
      setNewBlocker("");
      onProjectUpdated(updated);
    } catch (err) {
      setError(getApiError(err, "Could not add blocker."));
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveBlocker = async (idxToRemove) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const next = blockers.filter((_, idx) => idx !== idxToRemove);
      const updated = await updateProjectStatus(project.id, { blockers: next });
      onProjectUpdated(updated);
    } catch (err) {
      setError(getApiError(err, "Could not remove blocker."));
    } finally {
      setSaving(false);
    }
  };

  const recentCompleted = allTasks
    .filter((t) => t.status === "done" && t.completed_at)
    .sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at))
    .slice(0, 6);

  const taskBlockers = (progress.active_blockers || []).filter((ab) => !blockers.includes(ab));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }} data-testid="pb-progress-tab">
      {error && <ErrorState message={error} onRetry={() => setError(null)} />}

      {/* Visual Progress Bars Derived Strictly from Backend Counts */}
      <div className="cvpb-spec-grid">
        <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="cvpb-field-label" style={{ marginBottom: 0 }}>Overall Task Progress</span>
            <strong style={{ fontSize: "0.86rem" }}>
              {completedTasks} / {totalTasks} {taskPct !== null ? `(${taskPct}%)` : ""}
            </strong>
          </div>
          <div className="cvpb-progress-track">
            <div className="cvpb-progress-fill" style={{ width: `${taskPct ?? 0}%` }} />
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: "0.74rem", color: "var(--cv-text-muted)" }}>
            <span className="cvpb-badge success">Done: {completedTasks}</span>
            <span className="cvpb-badge info">In Progress: {progress.in_progress_tasks ?? 0}</span>
            <span className="cvpb-badge danger">Blocked: {progress.blocked_tasks ?? 0}</span>
            <span className="cvpb-badge">Pending: {progress.pending_tasks ?? 0}</span>
          </div>
        </div>

        <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="cvpb-field-label" style={{ marginBottom: 0 }}>Milestone Completion</span>
            <strong style={{ fontSize: "0.86rem" }}>
              {completedMilestones} / {totalMilestones} {milestonePct !== null ? `(${milestonePct}%)` : ""}
            </strong>
          </div>
          <div className="cvpb-progress-track">
            <div className="cvpb-progress-fill" style={{ width: `${milestonePct ?? 0}%` }} />
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: "0.78rem", color: "var(--cv-text-muted)" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <MessageSquare size={14} color="var(--pb-accent)" /> {progress.mentor_interactions_count ?? 0} mentor turns
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <GitBranch size={14} color="var(--pb-accent)" /> {progress.github_reviews_count ?? 0} GitHub review(s)
            </span>
          </div>
        </div>
      </div>

      {/* Milestone Progress Timeline */}
      <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="cvpb-field-label" style={{ marginBottom: 0 }}>Milestone Sequence Status</div>
        {milestones.length === 0 ? (
          <div style={{ fontSize: "0.8rem", color: "var(--cv-text-muted)" }}>
            No milestones saved yet.
          </div>
        ) : (
          milestones.map((ms, idx) => {
            const msTasks = ms.tasks || [];
            const msDone = msTasks.filter((t) => t.status === "done").length;
            return (
              <div key={ms.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--cv-border)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <span className="cvpb-ms-num">{String(idx + 1).padStart(2, "0")}</span>
                  <span style={{ fontSize: "0.83rem", fontWeight: 600 }}>{ms.title}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span className="cvpb-badge">{msDone}/{msTasks.length} tasks</span>
                  <span className={`cvpb-badge ${ms.status === "completed" ? "success" : ms.status === "blocked" ? "danger" : "violet"}`}>
                    {ms.status.replace("_", " ")}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Blockers */}
      <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: "0.88rem" }}>
          <ShieldAlert size={15} color="var(--cv-danger)" /> Current Blockers
        </div>

        <form onSubmit={handleAddBlocker} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            type="text"
            className="cvpb-input"
            value={newBlocker}
            onChange={(e) => setNewBlocker(e.target.value)}
            placeholder="Record an active blocker (e.g., Need Docker Compose Redis port config)..."
            style={{ flex: 1, minWidth: 220 }}
            data-testid="pb-blocker-input"
          />
          <button type="submit" className="cvpb-btn-secondary" disabled={saving || !newBlocker.trim()}>
            <Plus size={13} /> Add Blocker
          </button>
        </form>

        {blockers.length === 0 && taskBlockers.length === 0 ? (
          <div style={{ fontSize: "0.8rem", color: "var(--cv-text-muted)" }}>No active blockers recorded.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {blockers.map((b, idx) => (
              <div key={idx} className="cvpb-task-row" style={{ borderRadius: 8, border: "1px solid var(--cv-border)" }}>
                <span style={{ fontSize: "0.82rem" }}>{b}</span>
                <button
                  type="button"
                  className="cvpb-btn-secondary"
                  style={{ padding: "3px 7px" }}
                  onClick={() => handleRemoveBlocker(idx)}
                  aria-label={`Resolve blocker: ${b}`}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
            {taskBlockers.map((tb, idx) => (
              <div key={`tb-${idx}`} className="cvpb-task-row" style={{ borderRadius: 8, border: "1px solid var(--cv-border)" }}>
                <span style={{ fontSize: "0.82rem" }}>Task Blocker: {tb}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Persisted Activity */}
      <div className="cvpb-panel">
        <div className="cvpb-field-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <Clock size={12} /> Recent Persisted Activity
        </div>
        {recentCompleted.length === 0 && !progress.latest_review_at && !(progress.mentor_interactions_count > 0) ? (
          <div style={{ fontSize: "0.8rem", color: "var(--cv-text-muted)" }}>
            Activity appears here as tasks are completed, mentor messages are saved, or GitHub reviews run.
          </div>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 16, fontSize: "0.8rem", color: "var(--cv-text-muted)", lineHeight: 1.6 }}>
            {recentCompleted.map((t) => (
              <li key={t.id}>
                <CheckCircle2 size={12} color="var(--cv-success)" style={{ display: "inline", marginRight: 5 }} />
                Completed <strong>{t.title}</strong> ({new Date(t.completed_at).toLocaleString()})
              </li>
            ))}
            {progress.mentor_interactions_count > 0 && (
              <li>Persisted {progress.mentor_interactions_count} project mentor message(s).</li>
            )}
            {progress.latest_review_at && (
              <li>Latest GitHub review completed on {new Date(progress.latest_review_at).toLocaleString()}.</li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
