import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clock,
  Compass,
  Flame,
  Layers,
  Map,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { addSkillToIntelligence, getSkillIntelligence } from "../services/skillIntelligenceService";
import { clearProfileSnapshot, getPersonalizedRoadmap } from "../services/careerService";
import { getApiError } from "../services/api";
import { useTheme } from "../context/ThemeContext";
import { ErrorState, LoadingState } from "../components/AsyncState";
import {
  formatTimestamp,
  getDistinctSkillStatus,
  getMatchCategoryColor,
  getSkillGapTokens,
  getStoredTargetRole,
  getTechIcon,
  persistTargetRole,
} from "../utils/skillGapHelpers";

export default function SkillGapPage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const T = useMemo(() => getSkillGapTokens(isDark), [isDark]);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeRole, setActiveRole] = useState(() => getStoredTargetRole(searchParams));
  const [data, setData] = useState(null);
  const [roadmapItems, setRoadmapItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [addingTech, setAddingTech] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  // Overview progressive controls
  const [showAllTrending, setShowAllTrending] = useState(false);
  const [roleSearch, setRoleSearch] = useState("");
  const [roleDomainFilter, setRoleDomainFilter] = useState("ALL");
  const [expandedRoleChips, setExpandedRoleChips] = useState({});

  const loadOverview = useCallback(async (role, { refresh = false } = {}) => {
    setError("");
    if (refresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [intelRes, roadmapRes] = await Promise.allSettled([
        getSkillIntelligence(role, { refresh }),
        getPersonalizedRoadmap(role, false),
      ]);

      if (intelRes.status === "fulfilled" && intelRes.value) {
        setData(intelRes.value);
      } else if (intelRes.status === "rejected") {
        throw intelRes.reason;
      }

      if (roadmapRes.status === "fulfilled" && roadmapRes.value) {
        const rm = roadmapRes.value;
        const milestones = Array.isArray(rm?.milestones)
          ? rm.milestones
          : Array.isArray(rm?.stages)
          ? rm.stages
          : Array.isArray(rm?.roadmap)
          ? rm.roadmap
          : [];
        setRoadmapItems(milestones);
      } else {
        setRoadmapItems([]);
      }
    } catch (err) {
      setError(getApiError(err, "Unable to load Skill Gap Overview."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    persistTargetRole(activeRole);
    loadOverview(activeRole, { refresh: false });
  }, [activeRole, loadOverview]);

  const handleSelectRole = (roleName) => {
    setActiveRole(roleName);
    persistTargetRole(roleName);
    setSearchParams({ role: roleName }, { replace: true });
  };

  const handleAddTechToProfile = async (techName) => {
    setAddingTech(techName);
    setNotice("");
    try {
      const updated = await addSkillToIntelligence(techName, activeRole);
      if (updated) {
        setData(updated);
        clearProfileSnapshot();
        setNotice(`Added "${techName}" to your profile and refreshed your Skill Gap Overview.`);
      }
    } catch (err) {
      setNotice(getApiError(err, `Failed to add "${techName}" to profile.`));
    } finally {
      setAddingTech(null);
    }
  };

  const skills = Array.isArray(data?.skills) ? data.skills : [];
  const trendingList = Array.isArray(data?.trending_technologies) ? data.trending_technologies : [];
  const visibleTrending = showAllTrending ? trendingList : trendingList.slice(0, 4);

  const careerDiscovery = data?.career_discovery || {};
  const roleCatalogue = Array.isArray(careerDiscovery.role_catalogue) ? careerDiscovery.role_catalogue : [];
  const recommendedRoles = Array.isArray(careerDiscovery.recommended_roles) ? careerDiscovery.recommended_roles : [];
  const roleDomains = useMemo(
    () => ["ALL", ...Array.from(new Set(roleCatalogue.map((r) => r.category).filter(Boolean)))],
    [roleCatalogue]
  );

  const visibleRecommendedRoles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    const pool = q || roleDomainFilter !== "ALL" ? roleCatalogue : recommendedRoles;
    return pool
      .filter((r) => {
        if (roleDomainFilter !== "ALL" && r.category !== roleDomainFilter) return false;
        if (q) {
          const hay = `${r.title} ${r.category} ${r.description} ${(r.demonstrated_skills || []).join(" ")}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice(0, 3);
  }, [roleCatalogue, recommendedRoles, roleSearch, roleDomainFilter]);

  const roleReadiness = useMemo(() => {
    if (data?.role_readiness) return data.role_readiness;
    const matched = data?.matched_skills?.length || 0;
    const partial = data?.partial_skills?.length || 0;
    const missing = data?.missing_skills?.length || 0;
    const total = Math.max(1, matched + partial + missing);
    return {
      readiness_pct: Math.round(((matched + 0.55 * partial) / total) * 100),
      matched_count: matched,
      partial_count: partial,
      missing_count: missing,
      unassessed_count: skills.filter((s) => s.proficiency === null && s.evidence_count > 0).length,
      total_required: total,
      formula_explanation: "Calculated from demonstrated, partially demonstrated, and missing role requirements.",
    };
  }, [data, skills]);

  // Top 3 Skill Priorities for the selected role
  const topThreePriorities = useMemo(() => {
    const gapCandidates = skills
      .filter((sk) => sk.is_role_required || sk.is_role_preferred || sk.status === "verified_gap")
      .map((sk) => ({ ...sk, distinctStatus: getDistinctSkillStatus(sk) }))
      .filter((sk) => sk.distinctStatus.key !== "Demonstrated");

    gapCandidates.sort((a, b) => {
      const missA = a.distinctStatus.key === "Not Demonstrated" ? 0 : 1;
      const missB = b.distinctStatus.key === "Not Demonstrated" ? 0 : 1;
      if (missA !== missB) return missA - missB;
      const reqA = a.is_role_required ? 0 : 1;
      const reqB = b.is_role_required ? 0 : 1;
      if (reqA !== reqB) return reqA - reqB;
      return (b.gap_value || 0) - (a.gap_value || 0);
    });
    return gapCandidates.slice(0, 3);
  }, [skills]);

  // Next 3 Learning Milestones preview
  const nextThreeMilestones = useMemo(() => {
    if (roadmapItems.length > 0) return roadmapItems.slice(0, 3);
    return topThreePriorities.map((sk, idx) => ({
      id: `gap-${idx}`,
      title: sk.name,
      estimated_duration: sk.distinctStatus.key === "Not Demonstrated" ? "2 weeks" : "1 week",
      status: "pending",
      completed: false,
    }));
  }, [roadmapItems, topThreePriorities]);

  const insights = data?.insights || {};
  const matchedList = Array.isArray(data?.matched_skills) ? data.matched_skills : [];
  const missingList = Array.isArray(data?.missing_skills) ? data.missing_skills : [];

  if (loading && !data) {
    return <LoadingState label="Analyzing your profile & career opportunities…" />;
  }
  if (error && !data) {
    return <ErrorState message={error} onRetry={() => loadOverview(activeRole)} />;
  }

  const pct = Math.max(0, Math.min(100, roleReadiness.readiness_pct || 0));
  const ringR = 46;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC - (pct / 100) * ringC;
  const currentRoleLabel = data?.target_role || activeRole;

  return (
    <div
      data-testid="skill-gap-page"
      style={{
        width: "100%",
        maxWidth: "1360px",
        margin: "0 auto",
        padding: "28px 32px 64px",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: "36px",
        color: T.text,
      }}
    >
      {/* ── SECTION A: PAGE HEADER ─────────────────────────────────────────── */}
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
          <h1 style={{ margin: 0, fontSize: "1.85rem", fontWeight: 800, letterSpacing: "-0.02em" }}>
            Skill <span style={{ color: T.accent }}>Gap</span> Analysis
          </h1>
          <p style={{ margin: "6px 0 0", fontSize: "0.94rem", color: T.textMuted, maxWidth: 640, lineHeight: 1.5 }}>
            Understand your verified strengths, discover compatible career paths, and prioritize what to learn next.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 14px",
              borderRadius: "10px",
              border: `1px solid ${T.borderStrong}`,
              background: T.surface,
              fontSize: "0.84rem",
              fontWeight: 700,
            }}
          >
            <Briefcase size={15} color={T.accent} />
            <span>Target: {currentRoleLabel}</span>
          </div>

          <button
            type="button"
            data-testid="reanalyse-btn"
            onClick={() => loadOverview(activeRole, { refresh: true })}
            disabled={refreshing}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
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
            {refreshing ? "Reanalysing…" : "Reanalyse"}
          </button>

          <span style={{ fontSize: "0.82rem", color: T.textMuted }}>
            Last analysed: <strong style={{ color: T.textSoft }}>{formatTimestamp(data?.updated_at)}</strong>
          </span>
        </div>
      </header>

      {notice && (
        <div
          role="status"
          style={{
            padding: "12px 16px",
            borderRadius: "12px",
            border: "1px solid rgba(16, 185, 129, 0.35)",
            background: "rgba(16, 185, 129, 0.1)",
            color: isDark ? "#6ee7b7" : "#047857",
            fontSize: "0.86rem",
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} style={{ border: "none", background: "transparent", color: "inherit", cursor: "pointer" }}>
            <X size={15} />
          </button>
        </div>
      )}

      {/* ── SECTION B: TRENDING TECHNOLOGIES TO LEARN ──────────────────────── */}
      <section data-testid="trending-tech-section" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Flame size={19} color="#f59e0b" />
            <h2 style={{ margin: 0, fontSize: "1.12rem", fontWeight: 800 }}>Trending Technologies to Learn</h2>
            <span style={{ padding: "3px 10px", borderRadius: 999, background: T.accentBg, color: T.accent, fontSize: "0.75rem", fontWeight: 700 }}>
              Personalized for {currentRoleLabel}
            </span>
          </div>

          {trendingList.length > 4 && (
            <button
              type="button"
              data-testid="trending-view-all-btn"
              onClick={() => setShowAllTrending((v) => !v)}
              style={{ border: "none", background: "transparent", color: T.accent, fontSize: "0.85rem", fontWeight: 700, cursor: "pointer" }}
            >
              {showAllTrending ? "Show Top 4" : `View All Technologies (${trendingList.length}) →`}
            </button>
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: "16px" }}>
          {visibleTrending.map((tech) => {
            const IconComp = getTechIcon(tech.name, tech.category);
            const isAdded = Boolean(tech.already_in_profile);
            const badgeLabel = isAdded
              ? "In Profile"
              : tech.priority === "HIGH Priority"
              ? "In Demand"
              : "Recommended";
            return (
              <div
                key={tech.name}
                style={{
                  padding: "20px",
                  borderRadius: "14px",
                  border: `1px solid ${T.border}`,
                  background: T.surface,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "14px",
                }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", gap: "14px" }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: "12px",
                      background: T.accentBg,
                      color: T.accent,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <IconComp size={21} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: "1rem", color: T.text }}>{tech.name}</div>
                    <p style={{ margin: "6px 0 0", fontSize: "0.82rem", color: T.textMuted, lineHeight: 1.5 }}>
                      {tech.why_recommended}
                    </p>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span
                    style={{
                      padding: "4px 10px",
                      borderRadius: 999,
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      background: isAdded
                        ? "rgba(16, 185, 129, 0.14)"
                        : tech.priority === "HIGH Priority"
                        ? "rgba(239, 68, 68, 0.14)"
                        : "rgba(56, 189, 248, 0.14)",
                      color: isAdded ? "#10b981" : tech.priority === "HIGH Priority" ? "#f87171" : "#38bdf8",
                    }}
                  >
                    {badgeLabel}
                  </span>

                  <button
                    type="button"
                    data-testid={`add-tech-${tech.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                    disabled={isAdded || addingTech === tech.name}
                    onClick={() => handleAddTechToProfile(tech.name)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "7px 12px",
                      borderRadius: "9px",
                      border: isAdded ? `1px solid ${T.border}` : `1px solid ${T.accent}`,
                      background: "transparent",
                      color: isAdded ? T.textMuted : T.accent,
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      cursor: isAdded ? "default" : "pointer",
                    }}
                  >
                    {isAdded ? (
                      <>
                        <CheckCircle2 size={13} /> Added
                      </>
                    ) : addingTech === tech.name ? (
                      "Adding…"
                    ) : (
                      <>
                        <Plus size={13} /> Add to Profile
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── SECTION C: RECOMMENDED CAREER ROLES ────────────────────────────── */}
      <section data-testid="recommended-roles-section" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Compass size={19} color={T.accent} />
              <h2 style={{ margin: 0, fontSize: "1.12rem", fontWeight: 800 }}>Recommended Career Roles</h2>
            </div>
            <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: T.textMuted }}>
              Top roles matched from your resume, projects, GitHub, coding profiles, certifications, and interviews.
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                padding: "7px 12px",
                borderRadius: "10px",
                border: `1px solid ${T.borderStrong}`,
                background: T.surface,
              }}
            >
              <Search size={14} color={T.textMuted} />
              <input
                type="text"
                data-testid="overview-role-search"
                value={roleSearch}
                onChange={(e) => setRoleSearch(e.target.value)}
                placeholder="Search roles…"
                style={{ border: "none", outline: "none", background: "transparent", color: T.text, fontSize: "0.83rem", width: 150 }}
              />
            </div>

            <select
              data-testid="overview-role-domain-filter"
              value={roleDomainFilter}
              onChange={(e) => setRoleDomainFilter(e.target.value)}
              style={{
                padding: "8px 12px",
                borderRadius: "10px",
                border: `1px solid ${T.borderStrong}`,
                background: T.surface,
                color: T.text,
                fontSize: "0.83rem",
                fontWeight: 600,
              }}
            >
              {roleDomains.map((d) => (
                <option key={d} value={d}>
                  {d === "ALL" ? "All Career Domains" : d}
                </option>
              ))}
            </select>

            <Link
              to={`/skill-gap/career-matches?role=${encodeURIComponent(currentRoleLabel)}`}
              data-testid="browse-all-roles-link"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 14px",
                borderRadius: "10px",
                border: `1px solid ${T.accent}`,
                color: T.accent,
                textDecoration: "none",
                fontSize: "0.83rem",
                fontWeight: 700,
              }}
            >
              Browse All Roles ({roleCatalogue.length}) <ArrowRight size={14} />
            </Link>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(330px, 1fr))", gap: "20px" }}>
          {visibleRecommendedRoles.map((role) => {
            const isSelected = currentRoleLabel.toLowerCase() === role.title.toLowerCase();
            const matchLabel = role.match_category || role.suitability_level || "Potential Match";
            const matchColor = getMatchCategoryColor(matchLabel);
            const showMoreChips = Boolean(expandedRoleChips[role.role_key]);
            const demoList = role.demonstrated_skills || [];
            const visibleChips = showMoreChips ? demoList : demoList.slice(0, 3);
            const hiddenCount = Math.max(0, demoList.length - 3);

            return (
              <div
                key={role.role_key}
                data-testid={`overview-role-card-${role.role_key}`}
                style={{
                  padding: "24px",
                  borderRadius: "16px",
                  border: isSelected ? `1.5px solid ${T.accent}` : `1px solid ${T.border}`,
                  background: T.surface,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "18px",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                    <div>
                      <div style={{ fontSize: "1.14rem", fontWeight: 800, color: T.text }}>{role.title}</div>
                      <div style={{ fontSize: "0.84rem", color: T.textMuted, marginTop: 3 }}>{role.category}</div>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <div style={{ fontSize: "1.65rem", fontWeight: 900, lineHeight: 1, color: matchColor }}>
                        {role.compatibility_pct}%
                      </div>
                      <div style={{ fontSize: "0.74rem", fontWeight: 700, color: matchColor, marginTop: 4 }}>
                        {matchLabel}
                      </div>
                    </div>
                  </div>

                  <p style={{ margin: 0, fontSize: "0.86rem", color: T.textSoft, lineHeight: 1.5 }}>
                    {role.compatibility_explanation}
                  </p>

                  {demoList.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 7 }}>
                      {visibleChips.map((sk) => (
                        <span
                          key={sk}
                          style={{
                            padding: "4px 10px",
                            borderRadius: 7,
                            background: "rgba(16, 185, 129, 0.12)",
                            color: isDark ? "#6ee7b7" : "#047857",
                            fontSize: "0.8rem",
                            fontWeight: 600,
                          }}
                        >
                          {sk}
                        </span>
                      ))}
                      {hiddenCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRoleChips((prev) => ({ ...prev, [role.role_key]: !prev[role.role_key] }))
                          }
                          style={{
                            padding: "4px 9px",
                            borderRadius: 7,
                            border: `1px solid ${T.borderStrong}`,
                            background: "transparent",
                            color: T.textMuted,
                            fontSize: "0.78rem",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          {showMoreChips ? "Show less" : `+${hiddenCount} more`}
                        </button>
                      )}
                    </div>
                  )}

                  {role.missing_skills?.length > 0 && (
                    <div style={{ fontSize: "0.84rem", color: T.textMuted }}>
                      <strong style={{ color: "#f87171" }}>Top gaps:</strong> {role.missing_skills.slice(0, 3).join(", ")}
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <button
                    type="button"
                    data-testid={`select-overview-role-${role.role_key}`}
                    onClick={() => handleSelectRole(role.title)}
                    style={{
                      flex: 1,
                      padding: "10px 12px",
                      borderRadius: "10px",
                      border: `1px solid ${isSelected ? T.accent : T.borderStrong}`,
                      background: isSelected ? T.accentBg : "transparent",
                      color: isSelected ? T.accent : T.textSoft,
                      fontSize: "0.84rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {isSelected ? "Selected Role" : "Select Role"}
                  </button>
                  <button
                    type="button"
                    data-testid={`explore-gaps-btn-${role.role_key}`}
                    onClick={() => {
                      persistTargetRole(role.title);
                      navigate(`/skill-gap/explorer?role=${encodeURIComponent(role.title)}`);
                    }}
                    style={{
                      flex: 1.25,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      padding: "10px 14px",
                      borderRadius: "10px",
                      border: "none",
                      background: T.gradientBtn,
                      color: "#ffffff",
                      fontSize: "0.84rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Explore Skill Gaps <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── SECTION D: CAREER READINESS SUMMARY (UNIFIED VISUAL) ───────────── */}
      <section
        data-testid="career-readiness-summary"
        style={{
          padding: "26px 28px",
          borderRadius: "18px",
          border: `1px solid ${T.border}`,
          background: T.surface,
          display: "flex",
          flexDirection: "column",
          gap: "20px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "24px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "24px", flexWrap: "wrap", flex: 1 }}>
            <div style={{ position: "relative", width: 120, height: 120, flexShrink: 0 }}>
              <svg width="120" height="120" viewBox="0 0 116 116">
                <defs>
                  <linearGradient id="sg-overview-ring" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#6366f1" />
                    <stop offset="100%" stopColor="#a855f7" />
                  </linearGradient>
                </defs>
                <circle cx="58" cy="58" r={ringR} fill="none" stroke={T.borderStrong} strokeWidth="11" />
                <circle
                  cx="58"
                  cy="58"
                  r={ringR}
                  fill="none"
                  stroke="url(#sg-overview-ring)"
                  strokeWidth="11"
                  strokeLinecap="round"
                  strokeDasharray={ringC}
                  strokeDashoffset={ringOffset}
                  transform="rotate(-90 58 58)"
                />
              </svg>
              <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                <strong data-testid="readiness-pct-value" style={{ fontSize: "1.75rem", fontWeight: 900, lineHeight: 1 }}>{pct}%</strong>
                <span style={{ fontSize: "0.74rem", color: T.textMuted, fontWeight: 600, marginTop: 3 }}>Readiness</span>
              </div>
            </div>

            <div style={{ minWidth: 240, flex: 1 }}>
              <div style={{ fontSize: "0.78rem", fontWeight: 700, color: T.accent, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Career Readiness Summary
              </div>
              <h2 style={{ margin: "4px 0 6px", fontSize: "1.35rem", fontWeight: 800 }}>{currentRoleLabel}</h2>
              <p style={{ margin: 0, fontSize: "0.88rem", color: T.textMuted, lineHeight: 1.55, maxWidth: 640 }}>
                {roleReadiness.formula_explanation}
              </p>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(90px, 1fr))",
              borderRadius: "14px",
              border: `1px solid ${T.border}`,
              background: T.surfaceSubtle,
              overflow: "hidden",
              minWidth: 360,
            }}
          >
            {[
              { label: "Demonstrated", count: roleReadiness.matched_count, color: "#10b981", icon: CheckCircle2 },
              { label: "Partial", count: roleReadiness.partial_count, color: "#38bdf8", icon: Clock },
              { label: "Missing", count: roleReadiness.missing_count, color: "#ef4444", icon: Target },
              { label: "Unassessed", count: roleReadiness.unassessed_count || 0, color: "#94a3b8", icon: Layers },
            ].map((stat, idx) => {
              const SIcon = stat.icon;
              return (
                <div
                  key={stat.label}
                  style={{
                    padding: "14px 16px",
                    borderLeft: idx > 0 ? `1px solid ${T.border}` : "none",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <SIcon size={15} color={stat.color} />
                    <span style={{ fontSize: "1.3rem", fontWeight: 900, lineHeight: 1 }}>{stat.count}</span>
                  </div>
                  <div style={{ fontSize: "0.78rem", color: T.textMuted, fontWeight: 600 }}>{stat.label}</div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── SECTION E & F: TOP SKILL PRIORITIES + LEARNING ROADMAP PREVIEW ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "20px" }}>
        {/* Section E: Top 3 Skill Priorities */}
        <section
          data-testid="top-skill-priorities"
          style={{
            padding: "20px",
            borderRadius: "16px",
            border: `1px solid ${T.border}`,
            background: T.surface,
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <Target size={18} color="#f59e0b" />
              <h2 style={{ margin: 0, fontSize: "1.06rem", fontWeight: 800 }}>Top Skill Priorities</h2>
            </div>
            <Link
              to={`/skill-gap/explorer?role=${encodeURIComponent(currentRoleLabel)}`}
              data-testid="view-all-skill-gaps-link"
              style={{ color: T.accent, fontSize: "0.82rem", fontWeight: 700, textDecoration: "none" }}
            >
              View All Skill Gaps →
            </Link>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {topThreePriorities.length === 0 ? (
              <div style={{ padding: "18px", borderRadius: "12px", background: T.surfaceSubtle, fontSize: "0.86rem", color: T.textMuted }}>
                All core requirements for {currentRoleLabel} are currently demonstrated.
              </div>
            ) : (
              topThreePriorities.map((sk) => {
                const isMissing = sk.distinctStatus.key === "Not Demonstrated";
                const hasAssessed = typeof sk.proficiency === "number" && sk.proficiency > 0;
                const currentPct = hasAssessed ? sk.proficiency : 0;
                const reqPct = sk.target_proficiency || 85;
                const statusText = isMissing
                  ? "No evidence"
                  : hasAssessed
                  ? `${currentPct}%`
                  : "Not assessed";

                return (
                  <div
                    key={sk.name}
                    style={{
                      padding: "16px 18px",
                      borderRadius: "12px",
                      border: `1px solid ${T.border}`,
                      background: T.surfaceSubtle,
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span style={{ fontWeight: 800, fontSize: "1rem", color: T.text }}>{sk.name}</span>
                        <span
                          style={{
                            padding: "3px 9px",
                            borderRadius: 999,
                            fontSize: "0.74rem",
                            fontWeight: 700,
                            background: sk.is_role_required ? "rgba(239, 68, 68, 0.14)" : "rgba(245, 158, 11, 0.14)",
                            color: sk.is_role_required ? "#f87171" : "#fbbf24",
                          }}
                        >
                          {sk.is_role_required ? "High Priority" : "Medium"}
                        </span>
                      </div>

                      <Link
                        to={
                          isMissing
                            ? `/career-roadmap?role=${encodeURIComponent(currentRoleLabel)}&category=${encodeURIComponent(sk.category || "Programming Languages")}&skill=${encodeURIComponent(sk.name)}`
                            : `/ai/interview?role=${encodeURIComponent(currentRoleLabel)}&topic=${encodeURIComponent(sk.name)}`
                        }
                        data-testid={`priority-action-${sk.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                        style={{
                          padding: "7px 14px",
                          borderRadius: "9px",
                          background: T.gradientBtn,
                          color: "#fff",
                          fontSize: "0.8rem",
                          fontWeight: 700,
                          textDecoration: "none",
                          flexShrink: 0,
                        }}
                      >
                        {isMissing ? "Learn" : "Practice"}
                      </Link>
                    </div>

                    {/* Visual Progress Comparison */}
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div
                        style={{
                          flex: 1,
                          height: 8,
                          borderRadius: 999,
                          background: isDark ? "rgba(148, 163, 184, 0.14)" : "#e2e8f0",
                          position: "relative",
                          overflow: "hidden",
                        }}
                      >
                        {/* Required level marker */}
                        <div
                          style={{
                            position: "absolute",
                            left: 0,
                            top: 0,
                            bottom: 0,
                            width: `${reqPct}%`,
                            background: isDark ? "rgba(129, 140, 248, 0.22)" : "rgba(79, 70, 229, 0.16)",
                            borderRadius: 999,
                          }}
                        />
                        {/* Current demonstrated level */}
                        <div
                          style={{
                            position: "relative",
                            height: "100%",
                            width: `${currentPct}%`,
                            background: "linear-gradient(90deg, #6366f1 0%, #a855f7 100%)",
                            borderRadius: 999,
                          }}
                        />
                      </div>
                      <span style={{ fontSize: "0.8rem", color: T.textMuted, fontWeight: 600, whiteSpace: "nowrap" }}>
                        <strong style={{ color: T.textSoft }}>{statusText}</strong> / {reqPct}% req
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Section F: Learning Roadmap Preview (Next 3 Milestones) */}
        <section
          data-testid="learning-roadmap-preview"
          style={{
            padding: "20px",
            borderRadius: "16px",
            border: `1px solid ${T.border}`,
            background: T.surface,
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <Map size={18} color={T.accent} />
              <h2 style={{ margin: 0, fontSize: "1.06rem", fontWeight: 800 }}>Learning Roadmap Preview</h2>
            </div>
            <Link
              to={`/career-roadmap?role=${encodeURIComponent(currentRoleLabel)}`}
              data-testid="view-full-roadmap-link"
              style={{ color: T.accent, fontSize: "0.82rem", fontWeight: 700, textDecoration: "none" }}
            >
              View Full Roadmap →
            </Link>
          </div>

          <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: "14px" }}>
            {nextThreeMilestones.length > 1 && (
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  left: 31,
                  top: 30,
                  bottom: 30,
                  width: 2,
                  background: isDark ? "rgba(129, 140, 248, 0.28)" : "rgba(79, 70, 229, 0.22)",
                }}
              />
            )}
            {nextThreeMilestones.map((m, idx) => {
              const isDone = m.completed || m.status === "completed";
              return (
                <div
                  key={m.id || m.title || idx}
                  style={{
                    position: "relative",
                    padding: "16px 18px",
                    borderRadius: "12px",
                    border: `1px solid ${T.border}`,
                    background: T.surfaceSubtle,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 14,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        background: isDone ? "#10b981" : "#6366f1",
                        color: "#ffffff",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "0.82rem",
                        fontWeight: 800,
                        flexShrink: 0,
                        zIndex: 1,
                      }}
                    >
                      {isDone ? "✓" : idx + 1}
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "0.96rem", color: T.text }}>
                        {m.title || m.skill_name}
                      </div>
                      <div style={{ fontSize: "0.8rem", color: T.textMuted, marginTop: 3 }}>
                        {m.estimated_duration || m.duration || "1–2 weeks"} · {isDone ? "Completed" : "Sequential Step"}
                      </div>
                    </div>
                  </div>

                  <Link
                    to={`/career-roadmap?role=${encodeURIComponent(currentRoleLabel)}&skill=${encodeURIComponent(m.skill_name || m.title || "Java")}${m.category ? `&category=${encodeURIComponent(m.category)}` : ""}`}
                    style={{
                      padding: "7px 14px",
                      borderRadius: "9px",
                      border: `1px solid ${T.accent}`,
                      color: T.accent,
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      textDecoration: "none",
                      flexShrink: 0,
                    }}
                  >
                    Start Learning
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* ── SECTION G: PERSONALIZED AI INSIGHTS ────────────────────────────── */}
      <section
        data-testid="ai-insights-section"
        style={{
          padding: "20px",
          borderRadius: "16px",
          border: `1px solid ${T.border}`,
          background: T.surface,
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <Sparkles size={18} color={T.accent} />
          <h2 style={{ margin: 0, fontSize: "1.06rem", fontWeight: 800 }}>Personalized AI Insights</h2>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "14px" }}>
          <div style={{ padding: "16px", borderRadius: "12px", border: "1px solid rgba(16, 185, 129, 0.25)", background: "rgba(16, 185, 129, 0.06)" }}>
            <div style={{ fontSize: "0.82rem", fontWeight: 800, color: "#10b981", marginBottom: 6 }}>Strengths</div>
            <div style={{ fontSize: "0.88rem", fontWeight: 700, color: T.text }}>
              {matchedList.length > 0 ? matchedList.slice(0, 4).map((m) => m.name).join(", ") : "Core profile foundation"}
            </div>
            <p style={{ margin: "6px 0 0", fontSize: "0.8rem", color: T.textMuted, lineHeight: 1.45 }}>
              Supported by verified multi-source evidence across your connected repositories, assessments, and credentials.
            </p>
          </div>

          <div style={{ padding: "16px", borderRadius: "12px", border: "1px solid rgba(239, 68, 68, 0.25)", background: "rgba(239, 68, 68, 0.06)" }}>
            <div style={{ fontSize: "0.82rem", fontWeight: 800, color: "#f87171", marginBottom: 6 }}>Key Gaps</div>
            <div style={{ fontSize: "0.88rem", fontWeight: 700, color: T.text }}>
              {missingList.length > 0 ? missingList.slice(0, 4).map((m) => m.name).join(", ") : "Assess partial skills"}
            </div>
            <p style={{ margin: "6px 0 0", fontSize: "0.8rem", color: T.textMuted, lineHeight: 1.45 }}>
              Highest-impact missing competencies for {currentRoleLabel} readiness.
            </p>
          </div>

          <div style={{ padding: "16px", borderRadius: "12px", border: `1px solid ${T.borderStrong}`, background: T.accentBg }}>
            <div style={{ fontSize: "0.82rem", fontWeight: 800, color: T.accent, marginBottom: 6 }}>Next Focus</div>
            <div style={{ fontSize: "0.88rem", fontWeight: 700, color: T.text }}>
              {missingList[0]?.name || topThreePriorities[0]?.name || "Mock Interview Verification"}
            </div>
            <p style={{ margin: "6px 0 0", fontSize: "0.8rem", color: T.textMuted, lineHeight: 1.45 }}>
              {insights.priority_next_steps?.[0] || `Focus on your top gap to raise ${currentRoleLabel} readiness.`}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
