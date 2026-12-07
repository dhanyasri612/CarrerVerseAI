import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "../AsyncState";
import EngineeringProfilePanel from "./EngineeringProfilePanel";
import ProjectRecommendationCard from "./ProjectRecommendationCard";

const QUICK_ROLE_CHIPS = [
  "Backend Engineer",
  "Full-Stack Engineer",
  "AI / ML Engineer",
  "Data Engineer",
  "Cybersecurity Engineer",
];

const PAGE_SIZE = 4;

export default function RecommendationRoom({
  profileData,
  loadingProfile = false,
  recRole,
  setRecRole,
  recDifficulty,
  setRecDifficulty,
  recDomain,
  setRecDomain,
  recFocusSkills,
  setRecFocusSkills,
  recLoading,
  loadingMore,
  recError,
  recMeta,
  allRecommendations,
  onGenerate,
  onEnterPlanRoom,
  startingRecKey,
}) {
  const [filterDiff, setFilterDiff] = useState("all");
  const [filterDomain, setFilterDomain] = useState("all");
  const [filterTechQuery, setFilterTechQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [showAll, setShowAll] = useState(false);

  const [inspectedRec, setInspectedRec] = useState(null);
  const [compareTitles, setCompareTitles] = useState([]);
  const [showCompareView, setShowCompareView] = useState(false);

  const toggleCompareTitle = (title) => {
    setCompareTitles((prev) => {
      if (prev.includes(title)) return prev.filter((t) => t !== title);
      if (prev.length >= 3) return [...prev.slice(1), title];
      return [...prev, title];
    });
  };

  const availableDomains = useMemo(() => {
    const set = new Set();
    allRecommendations.forEach((r) => {
      if (r.application_domain) set.add(r.application_domain);
    });
    return Array.from(set);
  }, [allRecommendations]);

  const filteredRecommendations = useMemo(() => {
    const q = filterTechQuery.trim().toLowerCase();
    return allRecommendations.filter((rec) => {
      if (filterDiff !== "all" && rec.expected_difficulty !== filterDiff) return false;
      if (filterDomain !== "all" && rec.application_domain !== filterDomain) return false;
      if (q) {
        const hay = [
          rec.title,
          rec.description,
          rec.application_domain,
          rec.architecture_pattern,
          ...(rec.recommended_tech_stack || []),
          ...(rec.skills_demonstrated || []),
          ...(rec.grounded_skill_gaps || []),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allRecommendations, filterDiff, filterDomain, filterTechQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredRecommendations.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const visibleRecs = useMemo(() => {
    if (showAll) return filteredRecommendations;
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRecommendations.slice(start, start + PAGE_SIZE);
  }, [filteredRecommendations, safePage, showAll]);

  const comparedItems = useMemo(
    () => allRecommendations.filter((r) => compareTitles.includes(r.title)),
    [allRecommendations, compareTitles]
  );

  const handleDiscoverSubmit = async (e) => {
    e.preventDefault();
    setFilterDiff("all");
    setFilterDomain("all");
    setFilterTechQuery("");
    setCurrentPage(1);
    setShowAll(false);
    setCompareTitles([]);
    setShowCompareView(false);
    await onGenerate({ append: false });
  };

  const handleGenerateMore = async () => {
    const prevCount = allRecommendations.length;
    await onGenerate({ append: true });
    if (!showAll) {
      setCurrentPage(Math.floor(prevCount / PAGE_SIZE) + 1);
    }
  };

  return (
    <div className="cvpb-room-container" data-testid="pb-recommendations-section">
      {/* Personalized Platform Profile Panel */}
      <EngineeringProfilePanel
        profileData={profileData}
        evidenceReferences={recMeta?.evidence_references || []}
        targetRoleOverride={recRole}
        loading={loadingProfile}
      />

      {/* Discovery Criteria & Filters */}
      <form onSubmit={handleDiscoverSubmit} className="cvpb-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div>
            <strong style={{ fontSize: "0.96rem" }}>Room 1 · Personalized Project Recommendation Studio</strong>
            <div style={{ fontSize: "0.79rem", color: "var(--cv-text-muted)" }}>
              Discover distinct, career-aligned software projects grounded in your real evidence and skill gaps.
            </div>
          </div>

          <button
            type="submit"
            className="cvpb-btn-primary"
            disabled={recLoading || loadingMore}
            data-testid="pb-generate-recs-btn"
          >
            {recLoading ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
            <span>{recLoading ? "Discovering Projects..." : "Discover Projects"}</span>
          </button>
        </div>

        <div className="cvpb-role-chips" aria-label="Quick Target Roles">
          {QUICK_ROLE_CHIPS.map((chipRole) => (
            <button
              key={chipRole}
              type="button"
              className={`cvpb-chip ${recRole === chipRole ? "active" : ""}`}
              onClick={() => setRecRole(chipRole)}
            >
              {chipRole}
            </button>
          ))}
        </div>

        <div className="cvpb-spec-grid">
          <div>
            <label className="cvpb-field-label">Target Role</label>
            <input
              type="text"
              className="cvpb-input"
              value={recRole}
              onChange={(e) => setRecRole(e.target.value)}
              placeholder="e.g., AI / ML Engineer, Backend Engineer"
              data-testid="pb-rec-role-input"
            />
          </div>
          <div>
            <label className="cvpb-field-label">Project Category / Domain</label>
            <input
              type="text"
              className="cvpb-input"
              value={recDomain === "all" ? "" : recDomain}
              onChange={(e) => setRecDomain(e.target.value || "all")}
              placeholder="FinTech, AI Ops, DevTools, Security..."
              data-testid="pb-rec-domain-input"
            />
          </div>
          <div>
            <label className="cvpb-field-label">Difficulty</label>
            <select
              className="cvpb-select"
              value={recDifficulty}
              onChange={(e) => setRecDifficulty(e.target.value)}
              data-testid="pb-rec-difficulty-select"
            >
              <option value="mixed">Mixed (All Levels)</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>
          <div>
            <label className="cvpb-field-label">Focus Skills &amp; Technologies</label>
            <input
              type="text"
              className="cvpb-input"
              value={recFocusSkills}
              onChange={(e) => setRecFocusSkills(e.target.value)}
              placeholder="Python, RAG, PostgreSQL, Docker"
              data-testid="pb-rec-focus-input"
            />
          </div>
        </div>
      </form>

      {recError && <ErrorState message={recError} onRetry={() => onGenerate({ append: false })} />}

      {recLoading ? (
        <LoadingState label="Synthesizing unique role-grounded engineering projects..." />
      ) : allRecommendations.length === 0 ? (
        <EmptyState title="Enter Room 1: Discover Your Next Engineering Project">
          Confirm your target role, category, or focus skills above and click <strong>Discover Projects</strong>.
        </EmptyState>
      ) : (
        <>
          {/* Honest Provider / Fallback Notice */}
          {recMeta?.fallback_used ? (
            <div className="cvpb-alert-warning" data-testid="pb-rec-fallback-notice">
              <strong>Deterministic Fallback Templates Active:</strong>{" "}
              {recMeta.provider_error || "AI model provider was unavailable."} These projects come from grounded fallback templates rather than live AI generation.
            </div>
          ) : (
            <div
              className="cvpb-alert-info"
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}
            >
              <span>
                <strong>AI-Generated Discovery ({allRecommendations.length} unique projects):</strong> Tailored for{" "}
                <strong>{recMeta?.target_role || recRole || "your profile"}</strong>.
                {(recMeta?.deduplicated_count || 0) > 0 &&
                  ` Filtered ${recMeta.deduplicated_count} previously shown or overlapping idea(s).`}
              </span>

              <button
                type="button"
                className="cvpb-btn-secondary"
                disabled={loadingMore}
                onClick={handleGenerateMore}
                data-testid="pb-generate-more-btn"
              >
                {loadingMore ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
                <span>{loadingMore ? "Loading More..." : "Generate More"}</span>
              </button>
            </div>
          )}

          {/* Client Filter Bar for Results */}
          <div
            className="cvpb-panel"
            style={{
              padding: "10px 14px",
              display: "flex",
              gap: 10,
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", flex: 1 }}>
              <div style={{ position: "relative", minWidth: 200, flex: "1 1 220px", maxWidth: 300 }}>
                <Search
                  size={13}
                  style={{ position: "absolute", left: 10, top: 10, color: "var(--cv-text-muted)" }}
                />
                <input
                  type="text"
                  className="cvpb-input"
                  style={{ paddingLeft: 29, fontSize: "0.78rem" }}
                  placeholder="Filter by technology, skill, or title..."
                  value={filterTechQuery}
                  onChange={(e) => {
                    setFilterTechQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  data-testid="pb-filter-search"
                />
              </div>

              <select
                className="cvpb-select"
                style={{ width: "auto", fontSize: "0.78rem", padding: "6px 10px" }}
                value={filterDiff}
                onChange={(e) => {
                  setFilterDiff(e.target.value);
                  setCurrentPage(1);
                }}
                data-testid="pb-filter-difficulty"
              >
                <option value="all">All Difficulties</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>

              {availableDomains.length > 1 && (
                <select
                  className="cvpb-select"
                  style={{ width: "auto", fontSize: "0.78rem", padding: "6px 10px" }}
                  value={filterDomain}
                  onChange={(e) => {
                    setFilterDomain(e.target.value);
                    setCurrentPage(1);
                  }}
                  data-testid="pb-filter-domain"
                >
                  <option value="all">All Categories ({availableDomains.length})</option>
                  {availableDomains.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              {compareTitles.length >= 2 && (
                <button
                  type="button"
                  className="cvpb-btn-secondary"
                  style={{ borderColor: "var(--pb-accent)", color: "var(--pb-accent)" }}
                  onClick={() => setShowCompareView((v) => !v)}
                  data-testid="pb-compare-open-btn"
                >
                  {showCompareView ? "Hide Comparison" : `Compare Selected (${compareTitles.length})`}
                </button>
              )}

              {recMeta?.fallback_used && (
                <button
                  type="button"
                  className="cvpb-btn-secondary"
                  disabled={loadingMore}
                  onClick={handleGenerateMore}
                  data-testid="pb-generate-more-btn"
                >
                  {loadingMore ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
                  <span>Generate More</span>
                </button>
              )}
            </div>
          </div>

          {/* Comparison Matrix */}
          {showCompareView && comparedItems.length >= 2 && (
            <div className="cvpb-compare-wrap" data-testid="pb-compare-table">
              <table className="cvpb-compare-table">
                <thead>
                  <tr>
                    <th>Dimension</th>
                    {comparedItems.map((item) => (
                      <th key={item.title}>{item.title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Category &amp; Pattern</td>
                    {comparedItems.map((item) => (
                      <td key={item.title}>
                        {item.application_domain || "Software"} · {item.architecture_pattern || "Modular"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td>Difficulty &amp; Effort</td>
                    {comparedItems.map((item) => (
                      <td key={item.title}>
                        <strong style={{ textTransform: "capitalize" }}>{item.expected_difficulty}</strong> (
                        {item.estimated_effort})
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td>Problem Solved</td>
                    {comparedItems.map((item) => (
                      <td key={item.title}>{item.problem_being_solved || item.problem_statement}</td>
                    ))}
                  </tr>
                  <tr>
                    <td>Technologies</td>
                    {comparedItems.map((item) => (
                      <td key={item.title}>{(item.recommended_tech_stack || []).join(", ")}</td>
                    ))}
                  </tr>
                  <tr>
                    <td>Key Deliverables</td>
                    {comparedItems.map((item) => (
                      <td key={item.title}>{(item.expected_deliverables || []).slice(0, 2).join(" · ")}</td>
                    ))}
                  </tr>
                  <tr>
                    <td>Action</td>
                    {comparedItems.map((item) => (
                      <td key={item.title}>
                        <button
                          type="button"
                          className="cvpb-btn-primary"
                          disabled={startingRecKey !== null}
                          onClick={() => onEnterPlanRoom(item)}
                        >
                          Enter Plan Room
                        </button>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* Recommendation Grid */}
          {visibleRecs.length === 0 ? (
            <EmptyState title="No recommendations match the current filter">
              Reset the keyword, difficulty, or category filter above to inspect all loaded projects.
            </EmptyState>
          ) : (
            <div className="cvpb-rec-grid" data-testid="pb-rec-list">
              {visibleRecs.map((rec, idx) => (
                <ProjectRecommendationCard
                  key={rec.title}
                  rec={rec}
                  index={idx}
                  featured={safePage === 1 && idx === 0}
                  isCompared={compareTitles.includes(rec.title)}
                  onToggleCompare={toggleCompareTitle}
                  onViewDetails={setInspectedRec}
                  onEnterPlanRoom={onEnterPlanRoom}
                  starting={startingRecKey === rec.title}
                />
              ))}
            </div>
          )}

          {/* Pagination & View All Footer */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <span style={{ fontSize: "0.78rem", color: "var(--cv-text-muted)" }}>
              Showing {visibleRecs.length} of {filteredRecommendations.length} projects
              {!showAll && totalPages > 1 ? ` · Page ${safePage} of ${totalPages}` : ""}
            </span>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              {filteredRecommendations.length > PAGE_SIZE && (
                <button
                  type="button"
                  className="cvpb-btn-secondary"
                  onClick={() => setShowAll((v) => !v)}
                  data-testid="pb-rec-toggle-all"
                >
                  {showAll ? `Paginate (${PAGE_SIZE}/page)` : `Show All (${filteredRecommendations.length})`}
                </button>
              )}
              {!showAll && totalPages > 1 && (
                <>
                  <button
                    type="button"
                    className="cvpb-btn-secondary"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    data-testid="pb-rec-prev-page"
                  >
                    <ArrowLeft size={13} /> Previous
                  </button>
                  <button
                    type="button"
                    className="cvpb-btn-secondary"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    data-testid="pb-rec-next-page"
                  >
                    Next <ArrowRight size={13} />
                  </button>
                </>
              )}
            </div>
          </div>
        </>
      )}

      {/* Detailed Blueprint Slide-Over Drawer */}
      {inspectedRec && (
        <div
          className="cvpb-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Details for ${inspectedRec.title}`}
          onClick={() => setInspectedRec(null)}
          data-testid="pb-rec-detail-drawer"
        >
          <div className="cvpb-drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                padding: "14px 20px",
                borderBottom: "1px solid var(--cv-border)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 12,
              }}
            >
              <div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 5 }}>
                  <span className="cvpb-badge violet">{inspectedRec.expected_difficulty}</span>
                  {inspectedRec.application_domain && (
                    <span className="cvpb-badge cyan">{inspectedRec.application_domain}</span>
                  )}
                  {inspectedRec.architecture_pattern && (
                    <span className="cvpb-badge">{inspectedRec.architecture_pattern}</span>
                  )}
                </div>
                <strong style={{ fontSize: "1.05rem" }}>{inspectedRec.title}</strong>
              </div>
              <button
                type="button"
                className="cvpb-btn-secondary"
                style={{ padding: "4px 8px" }}
                onClick={() => setInspectedRec(null)}
                aria-label="Close Details Drawer"
              >
                <X size={14} />
              </button>
            </div>

            <div className="cvpb-drawer-body">
              <div>
                <div className="cvpb-field-label">Problem Statement</div>
                <p style={{ margin: "4px 0 0", fontSize: "0.84rem", lineHeight: 1.55 }}>
                  {inspectedRec.problem_being_solved || inspectedRec.problem_statement}
                </p>
              </div>

              {inspectedRec.real_world_use_case && (
                <div>
                  <div className="cvpb-field-label">Real-World Relevance &amp; Target Users</div>
                  <p style={{ margin: "4px 0 0", fontSize: "0.83rem", lineHeight: 1.5 }}>
                    {inspectedRec.real_world_use_case}
                    {inspectedRec.target_users ? ` · Target users: ${inspectedRec.target_users}` : ""}
                  </p>
                </div>
              )}

              <div>
                <div className="cvpb-field-label">Why This Matches Your Evidence</div>
                <p style={{ margin: "4px 0 0", fontSize: "0.83rem", lineHeight: 1.5 }}>
                  {inspectedRec.why_valuable || inspectedRec.why_relevant}
                  {inspectedRec.role_and_level_fit ? ` (${inspectedRec.role_and_level_fit})` : ""}
                </p>
              </div>

              <div className="cvpb-spec-grid">
                <div>
                  <div className="cvpb-field-label">Prerequisites</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                    {(inspectedRec.required_prerequisites || inspectedRec.required_skills || []).map((x, i) => (
                      <span key={i} className="cvpb-badge">
                        {x}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="cvpb-field-label">Required Technologies</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                    {(inspectedRec.recommended_tech_stack || []).map((x, i) => (
                      <span key={i} className="cvpb-badge violet">
                        {x}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {(inspectedRec.expected_engineering_challenges || []).length > 0 && (
                <div>
                  <div className="cvpb-field-label">Engineering Challenges</div>
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: "0.82rem", lineHeight: 1.5 }}>
                    {inspectedRec.expected_engineering_challenges.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(inspectedRec.skills_demonstrated || []).length > 0 && (
                <div>
                  <div className="cvpb-field-label">Skills You Will Develop</div>
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: "0.82rem", lineHeight: 1.5 }}>
                    {inspectedRec.skills_demonstrated.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(inspectedRec.expected_deliverables || []).length > 0 && (
                <div>
                  <div className="cvpb-field-label">Expected Deliverables</div>
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: "0.82rem", lineHeight: 1.5 }}>
                    {inspectedRec.expected_deliverables.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(inspectedRec.suggested_advanced_extensions || []).length > 0 && (
                <div>
                  <div className="cvpb-field-label">Advanced Extensions</div>
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: "0.82rem", lineHeight: 1.5, color: "var(--cv-text-muted)" }}>
                    {inspectedRec.suggested_advanced_extensions.map((ext, i) => (
                      <li key={i}>{ext}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div
              style={{
                padding: "12px 20px",
                borderTop: "1px solid var(--cv-border)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
              }}
            >
              <span className="cvpb-badge">{inspectedRec.estimated_effort}</span>
              <button
                type="button"
                className="cvpb-btn-primary"
                disabled={startingRecKey !== null}
                onClick={() => {
                  const chosen = inspectedRec;
                  setInspectedRec(null);
                  onEnterPlanRoom(chosen);
                }}
                data-testid="pb-drawer-start-btn"
              >
                <CheckCircle2 size={14} />
                <span>{startingRecKey === inspectedRec.title ? "Entering Plan Room..." : "Enter Plan Room"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
