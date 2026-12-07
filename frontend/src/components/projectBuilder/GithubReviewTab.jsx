import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  FileCode2,
  GitBranch,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "../AsyncState";
import {
  getApiError,
  getGithubRepositories,
  listGithubProjectReviews,
  runGithubProjectReview,
} from "../../services/projectBuilderService";

const CATEGORY_LABELS = {
  architecture: "Architecture Findings",
  error_handling: "Error Handling & Reliability",
  security: "Security Observations",
  testing: "Testing Gaps",
  documentation: "Documentation Gaps",
  maintainability: "Code Quality & Maintainability",
};

const SEVERITY_COLORS = {
  critical: "#dc2626",
  high: "#ea580c",
  medium: "#d97706",
  low: "#0284c7",
  info: "#64748b",
};

export default function GithubReviewTab({ project, onReviewComplete, onAskMentorAboutReview }) {
  const [repos, setRepos] = useState([]);
  const [selectedRepoId, setSelectedRepoId] = useState(
    project.github_repository_id ? String(project.github_repository_id) : ""
  );
  const [syncIfMissing, setSyncIfMissing] = useState(true);
  const [reviews, setReviews] = useState([]);
  const [activeReviewId, setActiveReviewId] = useState(null);
  const [severityFilter, setSeverityFilter] = useState("all");
  const [expandedFindings, setExpandedFindings] = useState({});

  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [repoList, reviewList] = await Promise.all([
        getGithubRepositories(),
        listGithubProjectReviews(project.id),
      ]);
      const safeRepos = Array.isArray(repoList) ? repoList : [];
      const safeReviews = Array.isArray(reviewList) ? reviewList : [];
      setRepos(safeRepos);
      setReviews(safeReviews);
      if (safeReviews.length > 0) {
        setActiveReviewId((prev) => prev || safeReviews[0].id);
      }
      setSelectedRepoId((prev) => {
        if (prev) return prev;
        if (project.github_repository_id) return String(project.github_repository_id);
        if (safeRepos.length > 0) return String(safeRepos[0].id);
        return "";
      });
    } catch (err) {
      setError(getApiError(err, "Unable to load authorized repositories or review history."));
    } finally {
      setLoading(false);
    }
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRunReview = async () => {
    if (!selectedRepoId || running) return;
    setRunning(true);
    setError(null);
    try {
      const result = await runGithubProjectReview(project.id, {
        repository_id: Number(selectedRepoId),
        sync_if_missing: syncIfMissing,
      });
      setReviews((prev) => [result, ...prev]);
      setActiveReviewId(result.id);
      if (onReviewComplete) onReviewComplete(result);
    } catch (err) {
      setError(getApiError(err, "GitHub repository review failed."));
    } finally {
      setRunning(false);
    }
  };

  const activeReview = reviews.find((r) => r.id === activeReviewId) || reviews[0] || null;

  const groupedFindings = useMemo(() => {
    const groups = {};
    for (const f of activeReview?.findings || []) {
      const cat = String(f.category || "maintainability").toLowerCase();
      const key = CATEGORY_LABELS[cat] ? cat : "maintainability";
      if (!groups[key]) groups[key] = [];
      groups[key].push(f);
    }
    return groups;
  }, [activeReview]);

  const severityCounts = useMemo(() => {
    const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    for (const f of activeReview?.findings || []) {
      const sev = String(f.severity || "info").toLowerCase();
      if (counts[sev] !== undefined) counts[sev] += 1;
      else counts.info += 1;
    }
    return counts;
  }, [activeReview]);

  if (loading) return <LoadingState label="Loading authorized GitHub repositories..." />;

  const totalFindings = (activeReview?.findings || []).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }} data-testid="pb-github-review-tab">
      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Read-Only Inspection Controls */}
      <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <GitBranch size={16} color="var(--pb-accent)" />
            <strong style={{ fontSize: "0.94rem" }}>Read-Only Code &amp; Architecture Review</strong>
            <span className="cvpb-badge">Read-Only</span>
          </div>

          <button
            type="button"
            className="cvpb-btn-primary"
            disabled={running || !selectedRepoId}
            onClick={handleRunReview}
            data-testid="pb-run-github-review-btn"
          >
            {running ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
            <span>{running ? "Analyzing Repository..." : "Run GitHub Review"}</span>
          </button>
        </div>

        {repos.length === 0 ? (
          <div className="cvpb-alert-warning">
            No synced GitHub repositories found on your account yet. Connect/sync your GitHub profile first to run a review.
          </div>
        ) : (
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <label className="cvpb-field-label">Authorized Repository</label>
              <select
                className="cvpb-select"
                value={selectedRepoId}
                onChange={(e) => setSelectedRepoId(e.target.value)}
                data-testid="pb-github-repo-select"
              >
                {repos.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.full_name || r.name} ({r.language || "Mixed"})
                  </option>
                ))}
              </select>
            </div>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.8rem", marginTop: 16 }}>
              <input
                type="checkbox"
                checked={syncIfMissing}
                onChange={(e) => setSyncIfMissing(e.target.checked)}
              />
              Sync tree &amp; README if uncached
            </label>
          </div>
        )}
      </div>

      {running && (
        <div className="cvpb-alert-info" role="status">
          Inspecting repository structure, testing, documentation, and security patterns. Review completes only after backend persistence.
        </div>
      )}

      {!activeReview ? (
        <EmptyState title="No repository reviews recorded yet">
          Select an authorized repository above to inspect architecture, code quality, security hygiene, testing, and documentation gaps.
        </EmptyState>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }} data-testid="pb-review-result">
          {reviews.length > 1 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <span className="cvpb-field-label" style={{ marginBottom: 0 }}>History:</span>
              {reviews.map((rev, idx) => (
                <button
                  key={rev.id}
                  type="button"
                  className="cvpb-btn-secondary"
                  style={{
                    padding: "4px 9px",
                    fontSize: "0.74rem",
                    borderColor: rev.id === activeReview.id ? "var(--pb-accent)" : undefined,
                  }}
                  onClick={() => setActiveReviewId(rev.id)}
                >
                  #{reviews.length - idx} · {rev.repo_full_name}
                </button>
              ))}
            </div>
          )}

          {/* Review Summary + Severity Bar */}
          <div className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <div>
                <strong style={{ fontSize: "0.95rem" }}>{activeReview.repo_full_name}</strong>
                <div style={{ fontSize: "0.76rem", color: "var(--cv-text-muted)" }}>
                  Inspected {activeReview.files_inspected_count} file(s) · Branch:{" "}
                  {activeReview.verified_repo_facts?.default_branch || "N/A"} · Language:{" "}
                  {activeReview.verified_repo_facts?.primary_language || "N/A"}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <span className="cvpb-badge success">
                  <ShieldCheck size={12} /> Review Persisted
                </span>
                <span className="cvpb-badge warning">
                  {activeReview.execution_verified ? "Execution Verified" : "Static Inspection Only (Not Executed)"}
                </span>
              </div>
            </div>

            <p style={{ margin: 0, fontSize: "0.84rem", lineHeight: 1.5 }}>{activeReview.review_summary}</p>

            {totalFindings > 0 && (
              <div>
                <div className="cvpb-severity-bar" aria-label="Findings severity breakdown">
                  {Object.entries(severityCounts).map(([sev, cnt]) =>
                    cnt > 0 ? (
                      <div
                        key={sev}
                        style={{
                          flex: cnt,
                          background: SEVERITY_COLORS[sev],
                        }}
                        title={`${sev}: ${cnt}`}
                      />
                    ) : null
                  )}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8, alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={`cvpb-seg-btn ${severityFilter === "all" ? "active" : ""}`}
                      style={{ fontSize: "0.72rem", padding: "3px 8px" }}
                      onClick={() => setSeverityFilter("all")}
                    >
                      All ({totalFindings})
                    </button>
                    {Object.entries(severityCounts).map(([sev, cnt]) =>
                      cnt > 0 ? (
                        <button
                          key={sev}
                          type="button"
                          className={`cvpb-seg-btn ${severityFilter === sev ? "active" : ""}`}
                          style={{ fontSize: "0.72rem", padding: "3px 8px" }}
                          onClick={() => setSeverityFilter(sev)}
                        >
                          {sev}: {cnt}
                        </button>
                      ) : null
                    )}
                  </div>
                  {onAskMentorAboutReview && (
                    <button
                      type="button"
                      className="cvpb-btn-secondary"
                      style={{ fontSize: "0.75rem", padding: "4px 10px" }}
                      onClick={() =>
                        onAskMentorAboutReview(
                          `Help me fix the top findings from my latest GitHub review of ${activeReview.repo_full_name}: ${activeReview.findings
                            .slice(0, 3)
                            .map((x) => `[${x.severity}] ${x.title}`)
                            .join("; ")}`
                        )
                      }
                    >
                      Discuss Findings with AI Mentor
                    </button>
                  )}
                </div>
              </div>
            )}

            {(activeReview.automated_observations || []).length > 0 && (
              <div style={{ paddingTop: 8, borderTop: "1px solid var(--cv-border)" }}>
                <div className="cvpb-field-label">Automated Repository Observations</div>
                <ul style={{ margin: 0, paddingLeft: 16, fontSize: "0.79rem", color: "var(--cv-text-muted)" }}>
                  {activeReview.automated_observations.map((obs, idx) => (
                    <li key={idx}>{obs}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Categorized Expandable Findings vs Recommendations */}
          {Object.entries(groupedFindings).map(([catKey, items]) => {
            const visibleItems =
              severityFilter === "all" ? items : items.filter((f) => f.severity === severityFilter);
            if (visibleItems.length === 0) return null;
            return (
              <div key={catKey} className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: "0.88rem" }}>{CATEGORY_LABELS[catKey] || catKey}</strong>
                  <span className="cvpb-badge">{visibleItems.length}</span>
                </div>

                {visibleItems.map((f, idx) => {
                  const key = `${catKey}-${idx}`;
                  const isOpen = expandedFindings[key] !== false;
                  return (
                    <div
                      key={key}
                      style={{
                        border: "1px solid var(--cv-border)",
                        borderRadius: 9,
                        padding: 11,
                        background: "var(--cv-bg-subtle)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedFindings((prev) => ({ ...prev, [key]: !isOpen }))}
                        style={{
                          background: "transparent",
                          border: "none",
                          padding: 0,
                          color: "inherit",
                          cursor: "pointer",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                          textAlign: "left",
                        }}
                      >
                        <strong style={{ fontSize: "0.84rem" }}>{f.title}</strong>
                        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                          <span className={`cvpb-badge ${f.severity}`}>{f.severity}</span>
                          <span className={`cvpb-badge ${f.observation_type === "verified_static_check" ? "success" : "info"}`}>
                            {f.observation_type === "verified_static_check" ? "Verified Static Check" : "AI Code Observation"}
                          </span>
                        </div>
                      </button>

                      {f.evidence_file && (
                        <div className="cvpb-mono" style={{ color: "var(--pb-accent)", display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <FileCode2 size={12} /> {f.evidence_file}
                        </div>
                      )}

                      {isOpen && (
                        <>
                          <div style={{ fontSize: "0.81rem" }}>
                            <strong>Finding:</strong> {f.explanation}
                          </div>
                          <div style={{ fontSize: "0.8rem", color: "var(--cv-text-muted)", borderTop: "1px solid var(--cv-border)", paddingTop: 5 }}>
                            <strong>Recommended Improvement:</strong> {f.suggested_improvement}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}

          {(activeReview.limitations || []).length > 0 && (
            <div className="cvpb-alert-warning" style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Review Scope &amp; Limitations:</strong> {activeReview.limitations.join(" · ")}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
