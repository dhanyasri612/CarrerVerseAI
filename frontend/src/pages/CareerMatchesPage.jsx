import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { discoverCareerRoles, getSkillIntelligence } from "../services/skillIntelligenceService";
import { getApiError } from "../services/api";
import { useTheme } from "../context/ThemeContext";
import { ErrorState, LoadingState } from "../components/AsyncState";
import {
  getMatchCategoryColor,
  getSkillGapTokens,
  getStoredTargetRole,
  persistTargetRole,
} from "../utils/skillGapHelpers";

const PAGE_SIZE = 6;

export default function CareerMatchesPage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const T = useMemo(() => getSkillGapTokens(isDark), [isDark]);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const activeRole = getStoredTargetRole(searchParams);
  const [discovery, setDiscovery] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [domainFilter, setDomainFilter] = useState("ALL");
  const [experienceFilter, setExperienceFilter] = useState("ALL");
  const [matchFilter, setMatchFilter] = useState("ALL");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const loadMatches = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await discoverCareerRoles().catch(async () => {
        const fallback = await getSkillIntelligence(activeRole);
        return fallback?.career_discovery || null;
      });
      setDiscovery(res);
    } catch (err) {
      setError(getApiError(err, "Unable to load career matches."));
    } finally {
      setLoading(false);
    }
  }, [activeRole]);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

  const roleCatalogue = useMemo(
    () => (Array.isArray(discovery?.role_catalogue) ? discovery.role_catalogue : []),
    [discovery]
  );

  const domains = useMemo(
    () => ["ALL", ...Array.from(new Set(roleCatalogue.map((r) => r.category).filter(Boolean)))],
    [roleCatalogue]
  );
  const experienceLevels = useMemo(
    () => ["ALL", ...Array.from(new Set(roleCatalogue.map((r) => r.experience_level).filter(Boolean)))],
    [roleCatalogue]
  );

  const filteredRoles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roleCatalogue.filter((r) => {
      if (domainFilter !== "ALL" && r.category !== domainFilter) return false;
      if (experienceFilter !== "ALL" && r.experience_level !== experienceFilter) return false;
      const mCat = r.match_category || r.suitability_level || "";
      if (matchFilter !== "ALL" && mCat !== matchFilter) return false;
      if (q) {
        const hay = `${r.title} ${r.category} ${r.description} ${(r.required_skills || []).join(" ")} ${(r.demonstrated_skills || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [roleCatalogue, domainFilter, experienceFilter, matchFilter, searchQuery]);

  const visibleRoles = filteredRoles.slice(0, visibleCount);

  if (loading && !discovery) {
    return <LoadingState label="Ranking career matches against your verified profile…" />;
  }
  if (error && !discovery) {
    return <ErrorState message={error} onRetry={loadMatches} />;
  }

  return (
    <div
      data-testid="career-matches-page"
      style={{
        width: "100%",
        maxWidth: "1360px",
        margin: "0 auto",
        padding: "28px 32px 64px",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: "24px",
        color: T.text,
      }}
    >
      {/* Breadcrumb & Back */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <Link
          to={`/skill-gap?role=${encodeURIComponent(activeRole)}`}
          data-testid="back-to-overview-link"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            color: T.accent,
            fontSize: "0.86rem",
            fontWeight: 700,
            textDecoration: "none",
          }}
        >
          <ArrowLeft size={15} /> Back to Skill Gap Overview
        </Link>

        <div style={{ fontSize: "0.8rem", color: T.textMuted }}>
          Skill Gap Overview / <strong style={{ color: T.textSoft }}>Career Matches</strong>
        </div>
      </div>

      {/* Header */}
      <header style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Compass size={22} color={T.accent} />
          <h1 style={{ margin: 0, fontSize: "1.8rem", fontWeight: 800, letterSpacing: "-0.02em" }}>
            Career <span style={{ color: T.accent }}>Matches</span>
          </h1>
        </div>
        <p style={{ margin: 0, fontSize: "0.92rem", color: T.textMuted, maxWidth: 780, lineHeight: 1.5 }}>
          Compare your demonstrated profile evidence against our extensible career-role catalogue. Compatibility measures profile alignment and is distinct from verified role proficiency.
        </p>
      </header>

      {/* Filters Bar */}
      <div
        style={{
          padding: "16px 20px",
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
            data-testid="matches-search-input"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            placeholder="Search roles, skills, or domains…"
            style={{ border: "none", outline: "none", background: "transparent", color: T.text, fontSize: "0.86rem", width: "100%" }}
          />
          {searchQuery && (
            <button type="button" onClick={() => setSearchQuery("")} style={{ border: "none", background: "transparent", color: T.textMuted, cursor: "pointer" }}>
              <X size={14} />
            </button>
          )}
        </div>

        <select
          data-testid="matches-domain-filter"
          value={domainFilter}
          onChange={(e) => {
            setDomainFilter(e.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          style={{ padding: "9px 12px", borderRadius: "10px", border: `1px solid ${T.borderStrong}`, background: T.surfaceSubtle, color: T.text, fontSize: "0.84rem", fontWeight: 600 }}
        >
          {domains.map((d) => (
            <option key={d} value={d}>{d === "ALL" ? "All Domains" : d}</option>
          ))}
        </select>

        <select
          data-testid="matches-experience-filter"
          value={experienceFilter}
          onChange={(e) => {
            setExperienceFilter(e.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          style={{ padding: "9px 12px", borderRadius: "10px", border: `1px solid ${T.borderStrong}`, background: T.surfaceSubtle, color: T.text, fontSize: "0.84rem", fontWeight: 600 }}
        >
          {experienceLevels.map((lv) => (
            <option key={lv} value={lv}>{lv === "ALL" ? "All Experience Levels" : lv}</option>
          ))}
        </select>

        <select
          data-testid="matches-category-filter"
          value={matchFilter}
          onChange={(e) => {
            setMatchFilter(e.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          style={{ padding: "9px 12px", borderRadius: "10px", border: `1px solid ${T.borderStrong}`, background: T.surfaceSubtle, color: T.text, fontSize: "0.84rem", fontWeight: 600 }}
        >
          <option value="ALL">All Match Levels</option>
          <option value="Strong Match">Strong Match</option>
          <option value="Potential Match">Potential Match</option>
          <option value="Explore Further">Explore Further</option>
        </select>
      </div>

      {/* Role Cards Grid */}
      {visibleRoles.length === 0 ? (
        <div style={{ padding: "32px", borderRadius: "16px", border: `1px dashed ${T.borderStrong}`, textAlign: "center", color: T.textMuted }}>
          No career roles matched your filters. Clear filters to view all {roleCatalogue.length} roles.
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: "18px" }}>
          {visibleRoles.map((role) => {
            const matchLabel = role.match_category || role.suitability_level || "Potential Match";
            const matchColor = getMatchCategoryColor(matchLabel);
            const partialList = role.partial_skills || role.inferred_skills || [];
            const isSelected = activeRole.toLowerCase() === role.title.toLowerCase();

            return (
              <div
                key={role.role_key}
                data-testid={`match-role-card-${role.role_key}`}
                style={{
                  padding: "20px",
                  borderRadius: "16px",
                  border: isSelected ? `1.5px solid ${T.accent}` : `1px solid ${T.border}`,
                  background: T.surface,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "14px",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                    <div>
                      <div style={{ fontSize: "1.1rem", fontWeight: 800, color: T.text }}>{role.title}</div>
                      <div style={{ fontSize: "0.78rem", color: T.textMuted, marginTop: 2 }}>
                        {role.category} · {role.experience_level || "Entry to Mid"}
                      </div>
                    </div>
                    <span
                      style={{
                        padding: "4px 10px",
                        borderRadius: 999,
                        background: `${matchColor}20`,
                        color: matchColor,
                        fontSize: "0.74rem",
                        fontWeight: 700,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {matchLabel} · {role.compatibility_pct}%
                    </span>
                  </div>

                  {/* Compatibility Bar */}
                  <div style={{ height: 6, borderRadius: 999, background: isDark ? "rgba(148,163,184,0.16)" : "#e2e8f0", overflow: "hidden" }}>
                    <div style={{ width: `${Math.max(4, Math.min(100, role.compatibility_pct))}%`, height: "100%", background: T.gradientBtn }} />
                  </div>

                  <p style={{ margin: 0, fontSize: "0.84rem", color: T.textSoft, lineHeight: 1.5 }}>
                    {role.compatibility_explanation}
                  </p>

                  {role.demonstrated_skills?.length > 0 && (
                    <div>
                      <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#10b981", marginBottom: 5 }}>
                        Demonstrated ({role.demonstrated_skills.length})
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {role.demonstrated_skills.slice(0, 6).map((sk) => (
                          <span key={sk} style={{ padding: "3px 8px", borderRadius: 6, background: "rgba(16,185,129,0.12)", color: isDark ? "#6ee7b7" : "#047857", fontSize: "0.74rem", fontWeight: 600 }}>
                            {sk}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {partialList.length > 0 && (
                    <div style={{ fontSize: "0.78rem", color: T.textMuted }}>
                      <strong style={{ color: "#38bdf8" }}>Partially demonstrated / unverified:</strong> {partialList.slice(0, 4).join(", ")}
                    </div>
                  )}

                  {role.missing_skills?.length > 0 && (
                    <div style={{ fontSize: "0.78rem", color: T.textMuted }}>
                      <strong style={{ color: "#f87171" }}>Missing / not demonstrated:</strong> {role.missing_skills.slice(0, 4).join(", ")}
                    </div>
                  )}

                  {role.supporting_evidence?.length > 0 && (
                    <div style={{ padding: "10px 12px", borderRadius: "10px", background: T.surfaceSubtle, border: `1px solid ${T.border}`, fontSize: "0.76rem", color: T.textMuted, lineHeight: 1.5 }}>
                      <div style={{ fontWeight: 700, color: T.textSoft, marginBottom: 3 }}>Supporting Evidence</div>
                      {role.supporting_evidence.slice(0, 3).map((ev, i) => (
                        <div key={i}>• {ev}</div>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => {
                      persistTargetRole(role.title);
                      navigate(`/skill-gap?role=${encodeURIComponent(role.title)}`);
                    }}
                    style={{
                      flex: 1,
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
                    {isSelected ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: T.accent }}>
                        <CheckCircle2 size={13} /> Active Role
                      </span>
                    ) : (
                      "Set Target Role"
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid={`matches-explore-${role.role_key}`}
                    onClick={() => {
                      persistTargetRole(role.title);
                      navigate(`/skill-gap/explorer?role=${encodeURIComponent(role.title)}`);
                    }}
                    style={{
                      flex: 1.3,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      padding: "9px 14px",
                      borderRadius: "10px",
                      border: "none",
                      background: T.gradientBtn,
                      color: "#ffffff",
                      fontSize: "0.82rem",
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
      )}

      {/* Progressive Loading */}
      {visibleCount < filteredRoles.length && (
        <div style={{ display: "flex", justifyContent: "center" }}>
          <button
            type="button"
            data-testid="load-more-roles-btn"
            onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 22px",
              borderRadius: "10px",
              border: `1px solid ${T.accent}`,
              background: T.accentBg,
              color: T.accent,
              fontSize: "0.86rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <Sparkles size={14} /> Show More Roles ({filteredRoles.length - visibleCount} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
