import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Code2,
  Compass,
  FileText,
  GitBranch,
  Layers,
  Map,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { getApiError } from "../services/api";
import { getProfileSnapshot } from "../services/careerService";
import { discoverCareerRoles, getSkillIntelligence } from "../services/skillIntelligenceService";
import { useTheme } from "../context/ThemeContext";
import { ErrorState, LoadingState } from "../components/AsyncState";
import {
  getMatchCategoryColor,
  getSkillGapTokens,
  getStoredTargetRole,
  persistTargetRole,
} from "../utils/skillGapHelpers";

export default function CareerDiscoveryPage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const T = useMemo(() => getSkillGapTokens(isDark), [isDark]);
  const navigate = useNavigate();

  const [snapshot, setSnapshot] = useState(null);
  const [discovery, setDiscovery] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [activeRole, setActiveRole] = useState(() => getStoredTargetRole());
  const [selectedRoleKey, setSelectedRoleKey] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [domainFilter, setDomainFilter] = useState("ALL");
  const [matchFilter, setMatchFilter] = useState("ALL");

  const loadDiscovery = useCallback(async ({ refresh = false } = {}) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const [snapRes, discRes] = await Promise.allSettled([
        getProfileSnapshot({ force: refresh }),
        discoverCareerRoles().catch(async () => {
          const fallback = await getSkillIntelligence(null, { refresh });
          return fallback?.career_discovery || null;
        }),
      ]);

      if (snapRes.status === "fulfilled") setSnapshot(snapRes.value);
      if (discRes.status === "fulfilled" && discRes.value) {
        setDiscovery(discRes.value);
        const list = discRes.value.role_catalogue || discRes.value.recommended_roles || [];
        if (list.length > 0) {
          setSelectedRoleKey((prev) => prev || list[0].role_key);
          const titles = list.map((r) => r.title).filter(Boolean);
          if (titles.length && typeof window !== "undefined") {
            sessionStorage.setItem("careerverse_discovered_roles", JSON.stringify(titles));
          }
        }
      } else if (discRes.status === "rejected") {
        throw discRes.reason;
      }
    } catch (err) {
      setError(getApiError(err, "Career discovery could not be loaded."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDiscovery({ refresh: false });
  }, [loadDiscovery]);

  const unified = snapshot?.unified || {};
  const signals = discovery?.profile_signals || {};
  const lcSolved = signals.leetcode_solved ?? unified.leetcode?.total_solved ?? 0;
  const hrSolved = signals.hackerrank_solved ?? unified.hackerrank?.total_solved ?? 0;
  const ghCount = signals.github_repo_count ?? (unified.github_repositories || unified.github?.repositories || []).length;
  const certsCount = signals.cert_count ?? (unified.certifications || []).length;
  const projectsCount = signals.project_count ?? (unified.projects || []).length;

  const roleCatalogue = useMemo(
    () => (Array.isArray(discovery?.role_catalogue) ? discovery.role_catalogue : []),
    [discovery]
  );

  const domains = useMemo(
    () => ["ALL", ...Array.from(new Set(roleCatalogue.map((r) => r.category).filter(Boolean)))],
    [roleCatalogue]
  );

  const filteredRoles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roleCatalogue.filter((r) => {
      if (domainFilter !== "ALL" && r.category !== domainFilter) return false;
      const mCat = r.match_category || r.suitability_level || "";
      if (matchFilter !== "ALL" && mCat !== matchFilter) return false;
      if (q) {
        const hay = `${r.title} ${r.category} ${r.description} ${(r.demonstrated_skills || []).join(" ")} ${(r.required_skills || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [roleCatalogue, domainFilter, matchFilter, searchQuery]);

  const activeDetail = useMemo(
    () => filteredRoles.find((r) => r.role_key === selectedRoleKey) || filteredRoles[0] || null,
    [filteredRoles, selectedRoleKey]
  );

  if (loading && !discovery) {
    return <LoadingState label="Discovering career paths from your profile evidence…" />;
  }
  if (error && !discovery) {
    return <ErrorState message={error} onRetry={() => loadDiscovery({ refresh: false })} />;
  }

  return (
    <div
      data-testid="career-discovery-page"
      style={{
        width: "100%",
        maxWidth: "1400px",
        margin: "0 auto",
        padding: "28px 32px 64px",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: "24px",
        color: T.text,
      }}
    >
      {/* ── HEADER ─────────────────────────────────────────────────────────── */}
      <header
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "16px",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Compass size={22} color={T.accent} />
            <h1 style={{ margin: 0, fontSize: "1.85rem", fontWeight: 800, letterSpacing: "-0.02em" }}>
              Career <span style={{ color: T.accent }}>Discovery</span>
            </h1>
          </div>
          <p style={{ margin: "6px 0 0", fontSize: "0.94rem", color: T.textMuted, maxWidth: 720, lineHeight: 1.5 }}>
            Explore career paths ranked from your verified skills, projects, repositories, coding profiles, certifications, and interviews.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <Link
            to={`/skill-gap?role=${encodeURIComponent(activeRole)}`}
            style={{
              padding: "9px 14px",
              borderRadius: "10px",
              border: `1px solid ${T.borderStrong}`,
              color: T.textSoft,
              fontSize: "0.84rem",
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            Skill Gap Overview
          </Link>
          <button
            type="button"
            data-testid="discovery-refresh-btn"
            onClick={() => loadDiscovery({ refresh: true })}
            disabled={refreshing}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "9px 18px",
              borderRadius: "10px",
              border: "none",
              background: T.gradientBtn,
              color: "#ffffff",
              fontSize: "0.86rem",
              fontWeight: 700,
              cursor: refreshing ? "wait" : "pointer",
            }}
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing…" : "Refresh Matches"}
          </button>
        </div>
      </header>

      {/* ── CONNECTED EVIDENCE STRIP ───────────────────────────────────────── */}
      <section
        data-testid="discovery-evidence-strip"
        style={{
          padding: "16px 20px",
          borderRadius: "14px",
          border: `1px solid ${T.border}`,
          background: T.surface,
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
          gap: "12px",
        }}
      >
        {[
          { label: "GitHub Repos", value: ghCount, icon: GitBranch, color: T.accent },
          { label: "LeetCode Solved", value: lcSolved, icon: Code2, color: "#f59e0b" },
          { label: "HackerRank", value: hrSolved, icon: Target, color: "#10b981" },
          { label: "Projects", value: projectsCount, icon: FileText, color: "#38bdf8" },
          { label: "Certifications", value: certsCount, icon: Award, color: "#a855f7" },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              style={{
                padding: "10px 14px",
                borderRadius: "10px",
                background: T.surfaceSubtle,
                border: `1px solid ${T.border}`,
                display: "flex",
                alignItems: "center",
                gap: 10,
              }}
            >
              <Icon size={17} color={item.color} />
              <div>
                <div style={{ fontSize: "1.1rem", fontWeight: 900, lineHeight: 1 }}>{item.value}</div>
                <div style={{ fontSize: "0.76rem", color: T.textMuted, marginTop: 3 }}>{item.label}</div>
              </div>
            </div>
          );
        })}
      </section>

      {/* ── SEARCH & FILTERS ───────────────────────────────────────────────── */}
      <div
        style={{
          padding: "14px 18px",
          borderRadius: "14px",
          border: `1px solid ${T.border}`,
          background: T.surface,
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 12px",
            borderRadius: "10px",
            border: `1px solid ${T.borderStrong}`,
            background: T.surfaceSubtle,
            flex: "1 1 240px",
          }}
        >
          <Search size={15} color={T.textMuted} />
          <input
            type="text"
            data-testid="discovery-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search career roles, domains, or skills…"
            style={{ border: "none", outline: "none", background: "transparent", color: T.text, fontSize: "0.86rem", width: "100%" }}
          />
          {searchQuery && (
            <button type="button" onClick={() => setSearchQuery("")} style={{ border: "none", background: "transparent", color: T.textMuted, cursor: "pointer" }}>
              <X size={14} />
            </button>
          )}
        </div>

        <select
          data-testid="discovery-domain-filter"
          value={domainFilter}
          onChange={(e) => setDomainFilter(e.target.value)}
          style={{ padding: "9px 12px", borderRadius: "10px", border: `1px solid ${T.borderStrong}`, background: T.surfaceSubtle, color: T.text, fontSize: "0.84rem", fontWeight: 600 }}
        >
          {domains.map((d) => (
            <option key={d} value={d}>{d === "ALL" ? "All Career Domains" : d}</option>
          ))}
        </select>

        <select
          data-testid="discovery-match-filter"
          value={matchFilter}
          onChange={(e) => setMatchFilter(e.target.value)}
          style={{ padding: "9px 12px", borderRadius: "10px", border: `1px solid ${T.borderStrong}`, background: T.surfaceSubtle, color: T.text, fontSize: "0.84rem", fontWeight: 600 }}
        >
          <option value="ALL">All Match Levels</option>
          <option value="Strong Match">Strong Match</option>
          <option value="Potential Match">Potential Match</option>
          <option value="Explore Further">Explore Further</option>
        </select>
      </div>

      {/* ── MAIN 2-COLUMN DISCOVERY WORKSPACE ──────────────────────────────── */}
      <div
        className="cv-discovery-split-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(320px, 1fr) minmax(340px, 440px)",
          gap: "24px",
          alignItems: "start",
        }}
      >
        {/* Left: Career Role List */}
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {filteredRoles.length === 0 ? (
            <div style={{ padding: "28px", borderRadius: "14px", border: `1px dashed ${T.borderStrong}`, textAlign: "center", color: T.textMuted }}>
              No career roles matched your filters.
            </div>
          ) : (
            filteredRoles.map((role) => {
              const isSelected = activeDetail?.role_key === role.role_key;
              const isTarget = activeRole.toLowerCase() === role.title.toLowerCase();
              const matchLabel = role.match_category || role.suitability_level || "Potential Match";
              const matchColor = getMatchCategoryColor(matchLabel);

              return (
                <button
                  key={role.role_key}
                  type="button"
                  data-testid={`discovery-role-card-${role.role_key}`}
                  onClick={() => setSelectedRoleKey(role.role_key)}
                  style={{
                    width: "100%",
                    padding: "20px",
                    borderRadius: "14px",
                    border: isSelected ? `1.5px solid ${T.accent}` : `1px solid ${T.border}`,
                    background: isSelected ? T.accentBg : T.surface,
                    color: T.text,
                    textAlign: "left",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: "1.08rem", fontWeight: 800 }}>{role.title}</span>
                        {isTarget && (
                          <span style={{ padding: "2px 8px", borderRadius: 999, background: T.accentBg, color: T.accent, fontSize: "0.72rem", fontWeight: 700 }}>
                            Active Target
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: "0.8rem", color: T.textMuted, marginTop: 3 }}>{role.category}</div>
                    </div>

                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <div style={{ fontSize: "1.45rem", fontWeight: 900, lineHeight: 1, color: matchColor }}>
                        {role.compatibility_pct}%
                      </div>
                      <div style={{ fontSize: "0.72rem", fontWeight: 700, color: matchColor, marginTop: 3 }}>
                        {matchLabel}
                      </div>
                    </div>
                  </div>

                  <p style={{ margin: 0, fontSize: "0.85rem", color: T.textSoft, lineHeight: 1.5 }}>
                    {role.compatibility_explanation}
                  </p>

                  {role.demonstrated_skills?.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {role.demonstrated_skills.slice(0, 4).map((sk) => (
                        <span
                          key={sk}
                          style={{
                            padding: "3px 9px",
                            borderRadius: 6,
                            background: "rgba(16, 185, 129, 0.12)",
                            color: isDark ? "#6ee7b7" : "#047857",
                            fontSize: "0.76rem",
                            fontWeight: 600,
                          }}
                        >
                          {sk}
                        </span>
                      ))}
                      {role.demonstrated_skills.length > 4 && (
                        <span style={{ fontSize: "0.76rem", color: T.textMuted }}>
                          +{role.demonstrated_skills.length - 4} more
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Right: Sticky Role Deep-Dive Panel */}
        {activeDetail && (
          <aside
            data-testid="discovery-detail-panel"
            style={{
              position: "sticky",
              top: "20px",
              padding: "24px",
              borderRadius: "16px",
              border: `1px solid ${T.border}`,
              background: T.surface,
              display: "flex",
              flexDirection: "column",
              gap: "18px",
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
              <div>
                <div style={{ fontSize: "0.76rem", fontWeight: 700, color: T.accent, textTransform: "uppercase" }}>
                  {activeDetail.category}
                </div>
                <h2 style={{ margin: "4px 0 0", fontSize: "1.35rem", fontWeight: 800 }}>{activeDetail.title}</h2>
              </div>
              <span
                style={{
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: `${getMatchCategoryColor(activeDetail.match_category || activeDetail.suitability_level)}20`,
                  color: getMatchCategoryColor(activeDetail.match_category || activeDetail.suitability_level),
                  fontSize: "0.78rem",
                  fontWeight: 800,
                }}
              >
                {activeDetail.compatibility_pct}% Match
              </span>
            </div>

            <p style={{ margin: 0, fontSize: "0.88rem", color: T.textSoft, lineHeight: 1.55 }}>
              {activeDetail.description}
            </p>

            {/* Demonstrated Skills */}
            <div>
              <div style={{ fontSize: "0.8rem", fontWeight: 800, color: "#10b981", marginBottom: 8 }}>
                Verified Demonstrated Skills ({activeDetail.demonstrated_skills?.length || 0})
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {(activeDetail.demonstrated_skills || []).map((sk) => (
                  <span key={sk} style={{ padding: "4px 9px", borderRadius: 7, background: "rgba(16,185,129,0.12)", color: isDark ? "#6ee7b7" : "#047857", fontSize: "0.78rem", fontWeight: 600 }}>
                    {sk}
                  </span>
                ))}
              </div>
            </div>

            {/* Missing / Unverified */}
            {activeDetail.missing_skills?.length > 0 && (
              <div>
                <div style={{ fontSize: "0.8rem", fontWeight: 800, color: "#f87171", marginBottom: 8 }}>
                  Key Skill Gaps ({activeDetail.missing_skills.length})
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {activeDetail.missing_skills.map((sk) => (
                    <span key={sk} style={{ padding: "4px 9px", borderRadius: 7, background: "rgba(239,68,68,0.12)", color: isDark ? "#fca5a5" : "#b91c1c", fontSize: "0.78rem", fontWeight: 600 }}>
                      {sk}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Supporting Evidence */}
            {activeDetail.supporting_evidence?.length > 0 && (
              <div style={{ padding: "14px", borderRadius: "12px", background: T.surfaceSubtle, border: `1px solid ${T.border}` }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.8rem", fontWeight: 800, marginBottom: 8 }}>
                  <Sparkles size={14} color={T.accent} /> Supporting Evidence
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: "0.82rem", color: T.textMuted }}>
                  {activeDetail.supporting_evidence.map((ev, i) => (
                    <div key={i}>• {ev}</div>
                  ))}
                </div>
              </div>
            )}

            {/* Actions */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <button
                type="button"
                data-testid="discovery-explore-gaps-btn"
                onClick={() => {
                  persistTargetRole(activeDetail.title);
                  setActiveRole(activeDetail.title);
                  navigate(`/skill-gap/explorer?role=${encodeURIComponent(activeDetail.title)}`);
                }}
                style={{
                  width: "100%",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 7,
                  padding: "11px 16px",
                  borderRadius: "10px",
                  border: "none",
                  background: T.gradientBtn,
                  color: "#ffffff",
                  fontSize: "0.86rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                <Layers size={15} /> Explore Skill Gaps <ArrowRight size={14} />
              </button>

              <div style={{ display: "flex", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => {
                    persistTargetRole(activeDetail.title);
                    setActiveRole(activeDetail.title);
                  }}
                  style={{
                    flex: 1,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "9px 12px",
                    borderRadius: "10px",
                    border: `1px solid ${T.borderStrong}`,
                    background: "transparent",
                    color: T.textSoft,
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <CheckCircle2 size={14} color={activeRole.toLowerCase() === activeDetail.title.toLowerCase() ? "#10b981" : T.textMuted} />
                  {activeRole.toLowerCase() === activeDetail.title.toLowerCase() ? "Target Selected" : "Set Target Role"}
                </button>
                <Link
                  to={`/career-roadmap?role=${encodeURIComponent(activeDetail.title)}`}
                  style={{
                    flex: 1,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "9px 12px",
                    borderRadius: "10px",
                    border: `1px solid ${T.accent}`,
                    color: T.accent,
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  <Map size={14} /> Roadmap
                </Link>
              </div>
            </div>
          </aside>
        )}
      </div>

      <style>{`
        @media (max-width: 960px) {
          .cv-discovery-split-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
