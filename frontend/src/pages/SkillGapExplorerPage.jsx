import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Layers,
  Map,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { getSkillIntelligence } from "../services/skillIntelligenceService";
import { getApiError } from "../services/api";
import { useTheme } from "../context/ThemeContext";
import { ErrorState, LoadingState } from "../components/AsyncState";
import {
  getDistinctSkillStatus,
  getSkillGapTokens,
  getStoredTargetRole,
  persistTargetRole,
} from "../utils/skillGapHelpers";

const PREDEFINED_DOMAINS = [
  "Programming Languages",
  "Frontend Development",
  "Backend Development",
  "Databases",
  "Data Structures and Algorithms",
  "AI and Machine Learning",
  "Generative AI",
  "Cloud and DevOps",
  "Software Engineering",
  "System Design",
  "Human Skills",
];

export default function SkillGapExplorerPage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const T = useMemo(() => getSkillGapTokens(isDark), [isDark]);
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeRole, setActiveRole] = useState(() => getStoredTargetRole(searchParams));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [expandedDomains, setExpandedDomains] = useState(() => new Set(["Programming Languages", "Backend Development", "Frontend Development"]));
  const [selectedSkill, setSelectedSkill] = useState(null);

  const loadExplorer = useCallback(async (role, { refresh = false } = {}) => {
    setError("");
    if (refresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await getSkillIntelligence(role, { refresh });
      setData(res);
    } catch (err) {
      setError(getApiError(err, "Unable to load Skill Gap Explorer."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    persistTargetRole(activeRole);
    loadExplorer(activeRole, { refresh: false });
  }, [activeRole, loadExplorer]);

  const handleRoleChange = (roleName) => {
    setActiveRole(roleName);
    persistTargetRole(roleName);
    setSearchParams({ role: roleName }, { replace: true });
    setSelectedSkill(null);
  };

  const availableRoles = useMemo(
    () =>
      Array.isArray(data?.available_roles) && data.available_roles.length > 0
        ? data.available_roles
        : ["Full Stack Developer", "Software Engineer", "Python Backend Developer", "AI/ML Engineer", "Generative AI Engineer"],
    [data]
  );

  const enrichedSkills = useMemo(() => {
    const raw = Array.isArray(data?.skills) ? data.skills : [];
    return raw.map((sk) => {
      const distinct = getDistinctSkillStatus(sk);
      const sourceNames = Array.from(
        new Set((sk.sources || []).map((s) => String(s.source_type || "")).filter(Boolean))
      );
      return { ...sk, distinct, sourceNames };
    });
  }, [data]);

  const filteredSkills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedSkills.filter((sk) => {
      if (statusFilter !== "ALL" && sk.distinct.key !== statusFilter) return false;
      if (priorityFilter !== "ALL" && (sk.requirement_tier || "Profile") !== priorityFilter) return false;
      if (q && !`${sk.name} ${sk.category} ${sk.distinct.key}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [enrichedSkills, statusFilter, priorityFilter, searchQuery]);

  // Group filtered skills into extensible predefined domains
  const domainGroups = useMemo(() => {
    const extraDomains = Array.from(new Set(filteredSkills.map((s) => s.category).filter(Boolean)))
      .filter((d) => !PREDEFINED_DOMAINS.includes(d));
    const ordered = [...PREDEFINED_DOMAINS, ...extraDomains];

    return ordered
      .map((domainName) => {
        const items = filteredSkills.filter((s) => s.category === domainName);
        items.sort((a, b) => {
          const reqA = a.is_role_required ? 0 : a.is_role_preferred ? 1 : 2;
          const reqB = b.is_role_required ? 0 : b.is_role_preferred ? 1 : 2;
          if (reqA !== reqB) return reqA - reqB;
          return (b.evidence_count || 0) - (a.evidence_count || 0);
        });
        return { domain: domainName, items };
      })
      .filter((g) => g.items.length > 0);
  }, [filteredSkills]);

  // Auto-expand first 2 matching domains when filtering
  useEffect(() => {
    if (domainGroups.length > 0 && !selectedSkill) {
      setSelectedSkill(domainGroups[0].items[0] || null);
    }
  }, [domainGroups, selectedSkill]);

  const toggleDomain = (domainName) => {
    setExpandedDomains((prev) => {
      const next = new Set(prev);
      if (next.has(domainName)) next.delete(domainName);
      else next.add(domainName);
      return next;
    });
  };

  if (loading && !data) {
    return <LoadingState label="Loading Detailed Skill Gap Explorer…" />;
  }
  if (error && !data) {
    return <ErrorState message={error} onRetry={() => loadExplorer(activeRole)} />;
  }

  const currentRoleLabel = data?.target_role || activeRole;
  const activeDetail = selectedSkill
    ? enrichedSkills.find((s) => s.name === selectedSkill.name) || selectedSkill
    : null;

  return (
    <div
      data-testid="skill-gap-explorer-page"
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
      {/* Breadcrumb & Navigation */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <Link
            to={`/skill-gap?role=${encodeURIComponent(currentRoleLabel)}`}
            data-testid="explorer-back-overview"
            style={{ display: "inline-flex", alignItems: "center", gap: 6, color: T.accent, fontSize: "0.86rem", fontWeight: 700, textDecoration: "none" }}
          >
            <ArrowLeft size={15} /> Back to Skill Gap Overview
          </Link>
          <Link
            to={`/skill-gap/career-matches?role=${encodeURIComponent(currentRoleLabel)}`}
            style={{ color: T.textSoft, fontSize: "0.84rem", fontWeight: 600, textDecoration: "none" }}
          >
            Career Matches
          </Link>
          <Link
            to={`/career-roadmap?role=${encodeURIComponent(currentRoleLabel)}`}
            style={{ display: "inline-flex", alignItems: "center", gap: 5, color: T.textSoft, fontSize: "0.84rem", fontWeight: 600, textDecoration: "none" }}
          >
            <Map size={14} /> Learning Roadmap
          </Link>
        </div>

        <div style={{ fontSize: "0.8rem", color: T.textMuted }}>
          Skill Gap Overview / <strong style={{ color: T.textSoft }}>Detailed Skill Gap Explorer</strong>
        </div>
      </div>

      {/* Header & Role Selector */}
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Layers size={21} color={T.accent} />
            <h1 style={{ margin: 0, fontSize: "1.75rem", fontWeight: 800, letterSpacing: "-0.02em" }}>
              Detailed Skill Gap <span style={{ color: T.accent }}>Explorer</span>
            </h1>
          </div>
          <p style={{ margin: "6px 0 0", fontSize: "0.9rem", color: T.textMuted }}>
            Inspect domain-by-domain competencies, verified evidence sources, and role requirements for {currentRoleLabel}.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Briefcase size={15} color={T.accent} />
            <select
              data-testid="explorer-role-select"
              value={currentRoleLabel}
              onChange={(e) => handleRoleChange(e.target.value)}
              style={{
                minWidth: 220,
                padding: "9px 12px",
                borderRadius: "10px",
                border: `1px solid ${T.borderStrong}`,
                background: T.surface,
                color: T.text,
                fontSize: "0.86rem",
                fontWeight: 700,
              }}
            >
              {availableRoles.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => loadExplorer(activeRole, { refresh: true })}
            disabled={refreshing}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "9px 16px",
              borderRadius: "10px",
              border: "none",
              background: T.gradientBtn,
              color: "#fff",
              fontSize: "0.84rem",
              fontWeight: 700,
              cursor: refreshing ? "wait" : "pointer",
            }}
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            {refreshing ? "Refreshing…" : "Reanalyse"}
          </button>
        </div>
      </header>

      {/* Search & Status Filters */}
      <div
        style={{
          padding: "14px 18px",
          borderRadius: "14px",
          border: `1px solid ${T.border}`,
          background: T.surface,
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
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
            flex: "1 1 220px",
          }}
        >
          <Search size={14} color={T.textMuted} />
          <input
            type="text"
            data-testid="explorer-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search skills or domains…"
            style={{ border: "none", outline: "none", background: "transparent", color: T.text, fontSize: "0.85rem", width: "100%" }}
          />
          {searchQuery && (
            <button type="button" onClick={() => setSearchQuery("")} style={{ border: "none", background: "transparent", color: T.textMuted, cursor: "pointer" }}>
              <X size={13} />
            </button>
          )}
        </div>

        <select
          data-testid="explorer-status-filter"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{ padding: "8px 12px", borderRadius: "10px", border: `1px solid ${T.borderStrong}`, background: T.surfaceSubtle, color: T.text, fontSize: "0.84rem", fontWeight: 600 }}
        >
          <option value="ALL">All Statuses</option>
          <option value="Demonstrated">Demonstrated</option>
          <option value="Partially Demonstrated">Partially Demonstrated</option>
          <option value="Not Assessed">Not Assessed</option>
          <option value="Not Demonstrated">Not Demonstrated</option>
        </select>

        <select
          data-testid="explorer-priority-filter"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          style={{ padding: "8px 12px", borderRadius: "10px", border: `1px solid ${T.borderStrong}`, background: T.surfaceSubtle, color: T.text, fontSize: "0.84rem", fontWeight: 600 }}
        >
          <option value="ALL">All Requirement Tiers</option>
          <option value="Required">Required for Role</option>
          <option value="Preferred">Preferred for Role</option>
          <option value="Profile">Additional Profile Skills</option>
        </select>
      </div>

      {/* Main Layout: Expandable Domain Accordions + Detailed Side Panel */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
          gap: "20px",
          alignItems: "start",
        }}
      >
        {/* Left: Expandable Domains */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {domainGroups.length === 0 ? (
            <div style={{ padding: "28px", borderRadius: "14px", border: `1px dashed ${T.borderStrong}`, textAlign: "center", color: T.textMuted }}>
              No skills matched your current filters.
            </div>
          ) : (
            domainGroups.map(({ domain, items }) => {
              const isOpen = expandedDomains.has(domain) || Boolean(searchQuery.trim());
              return (
                <div
                  key={domain}
                  data-testid={`domain-group-${domain.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                  style={{
                    borderRadius: "14px",
                    border: `1px solid ${T.border}`,
                    background: T.surface,
                    overflow: "hidden",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => toggleDomain(domain)}
                    style={{
                      width: "100%",
                      padding: "16px 18px",
                      border: "none",
                      background: "transparent",
                      color: T.text,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontWeight: 800, fontSize: "0.98rem" }}>{domain}</span>
                      <span style={{ padding: "2px 8px", borderRadius: 999, background: T.accentBg, color: T.accent, fontSize: "0.74rem", fontWeight: 700 }}>
                        {items.length}
                      </span>
                    </div>
                    {isOpen ? <ChevronUp size={17} color={T.textMuted} /> : <ChevronDown size={17} color={T.textMuted} />}
                  </button>

                  {isOpen && (
                    <div style={{ padding: "0 14px 14px", display: "flex", flexDirection: "column", gap: "8px" }}>
                      {items.map((sk) => {
                        const isSelected = activeDetail?.name === sk.name;
                        const currText = typeof sk.proficiency === "number" ? `${sk.proficiency}%` : "Not Assessed";
                        const reqText = `${sk.target_proficiency || 85}%`;
                        const gapText = typeof sk.gap_value === "number" ? `${sk.gap_value}% gap` : "Awaiting assessment";
                        return (
                          <button
                            key={sk.name}
                            type="button"
                            data-testid={`explorer-skill-item-${sk.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                            onClick={() => setSelectedSkill(sk)}
                            style={{
                              width: "100%",
                              padding: "12px 14px",
                              borderRadius: "11px",
                              border: isSelected ? `1.5px solid ${T.accent}` : `1px solid ${T.border}`,
                              background: isSelected ? T.accentBg : T.surfaceSubtle,
                              color: T.text,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 12,
                              cursor: "pointer",
                              textAlign: "left",
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 700, fontSize: "0.92rem", color: T.text }}>{sk.name}</div>
                              <div style={{ fontSize: "0.76rem", color: T.textMuted, marginTop: 3 }}>
                                Current: <strong style={{ color: T.textSoft }}>{currText}</strong> · Required: <strong>{reqText}</strong> · {gapText}
                              </div>
                            </div>

                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                              <span
                                style={{
                                  padding: "3px 9px",
                                  borderRadius: 999,
                                  background: sk.distinct.bg,
                                  color: sk.distinct.color,
                                  fontSize: "0.72rem",
                                  fontWeight: 700,
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {sk.distinct.key}
                              </span>
                              <ArrowRight size={14} color={T.textMuted} />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Right: Detailed Side Panel */}
        <aside
          data-testid="explorer-detail-panel"
          style={{
            padding: "22px",
            borderRadius: "16px",
            border: `1px solid ${T.border}`,
            background: T.surface,
            display: "flex",
            flexDirection: "column",
            gap: "16px",
            position: "sticky",
            top: "20px",
          }}
        >
          {!activeDetail ? (
            <div style={{ color: T.textMuted, fontSize: "0.9rem" }}>Select any skill from a domain to inspect evidence and learning actions.</div>
          ) : (
            <>
              {/* 1. Skill Overview */}
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
                <div>
                  <div style={{ fontSize: "0.74rem", fontWeight: 700, color: T.accent, textTransform: "uppercase" }}>
                    {activeDetail.category} · {activeDetail.requirement_tier || "Profile"}
                  </div>
                  <h2 style={{ margin: "4px 0 0", fontSize: "1.3rem", fontWeight: 800 }}>{activeDetail.name}</h2>
                </div>
                <span
                  style={{
                    padding: "4px 11px",
                    borderRadius: 999,
                    background: activeDetail.distinct.bg,
                    color: activeDetail.distinct.color,
                    fontSize: "0.76rem",
                    fontWeight: 700,
                  }}
                >
                  {activeDetail.distinct.key}
                </span>
              </div>

              {/* 4 & 5. Required Competency & Assessment Status */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div style={{ padding: "12px 14px", borderRadius: "10px", background: T.surfaceSubtle, border: `1px solid ${T.border}` }}>
                  <div style={{ fontSize: "0.74rem", color: T.textMuted }}>Assessment Status</div>
                  <div style={{ fontSize: "1rem", fontWeight: 800, marginTop: 4 }}>
                    {typeof activeDetail.proficiency === "number" ? `${activeDetail.proficiency}% (${activeDetail.proficiency_label})` : "Not Assessed"}
                  </div>
                </div>
                <div style={{ padding: "12px 14px", borderRadius: "10px", background: T.surfaceSubtle, border: `1px solid ${T.border}` }}>
                  <div style={{ fontSize: "0.74rem", color: T.textMuted }}>Required for {currentRoleLabel}</div>
                  <div style={{ fontSize: "1rem", fontWeight: 800, marginTop: 4 }}>{activeDetail.target_proficiency || 85}%</div>
                </div>
              </div>

              {/* 2 & 3. Current Candidate Evidence & Sources */}
              <div style={{ padding: "14px", borderRadius: "12px", background: T.surfaceSubtle, border: `1px solid ${T.border}` }}>
                <div style={{ fontSize: "0.8rem", fontWeight: 800, marginBottom: 6 }}>
                  Candidate Evidence ({activeDetail.evidence_count || 0} record{activeDetail.evidence_count === 1 ? "" : "s"})
                </div>
                <p style={{ margin: "0 0 10px", fontSize: "0.8rem", color: T.textMuted, lineHeight: 1.5 }}>
                  {activeDetail.confidence_explanation}
                </p>
                {activeDetail.sources?.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {activeDetail.sources.slice(0, 4).map((src, i) => (
                      <div key={i} style={{ padding: "8px 10px", borderRadius: "8px", background: T.surface, border: `1px solid ${T.border}`, fontSize: "0.78rem" }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                          <strong style={{ color: T.accent }}>{src.source_type}</strong>
                          {src.link && (
                            <Link to={src.link} style={{ color: T.textMuted, display: "inline-flex", alignItems: "center", gap: 3, fontSize: "0.72rem", textDecoration: "none" }}>
                              Open <ExternalLink size={11} />
                            </Link>
                          )}
                        </div>
                        <div style={{ fontWeight: 600, color: T.text, marginTop: 2 }}>{src.title}</div>
                        <div style={{ color: T.textMuted, marginTop: 2 }}>{src.excerpt}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: "0.8rem", color: T.textMuted }}>
                    No supporting evidence found yet in connected sources. Note: lack of evidence does not automatically imply zero knowledge.
                  </div>
                )}
              </div>

              {/* 6 & 7. What to Improve & Recommended Resources */}
              <div style={{ padding: "14px", borderRadius: "12px", background: T.surfaceSubtle, border: `1px solid ${T.border}` }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.8rem", fontWeight: 800, marginBottom: 6 }}>
                  <Sparkles size={14} color={T.accent} /> What to Improve & Next Steps
                </div>
                <p style={{ margin: 0, fontSize: "0.82rem", color: T.textSoft, lineHeight: 1.5 }}>
                  {activeDetail.recommended_action}
                </p>
                {activeDetail.unverified_concepts?.length > 0 && (
                  <div style={{ marginTop: 8, fontSize: "0.78rem", color: T.textMuted }}>
                    Focus areas: {activeDetail.unverified_concepts.join(" · ")}
                  </div>
                )}
              </div>

              {/* 8 & 9. Actions */}
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <Link
                  to={`/career-roadmap?role=${encodeURIComponent(currentRoleLabel)}&category=${encodeURIComponent(activeDetail.category || "Programming Languages")}&skill=${encodeURIComponent(activeDetail.name)}`}
                  data-testid="explorer-start-learning-btn"
                  style={{
                    flex: 1,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "10px 14px",
                    borderRadius: "10px",
                    background: T.gradientBtn,
                    color: "#fff",
                    fontSize: "0.84rem",
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  Start Learning <ArrowRight size={14} />
                </Link>
                <Link
                  to={`/ai/interview?role=${encodeURIComponent(currentRoleLabel)}`}
                  data-testid="explorer-practice-interview-btn"
                  style={{
                    flex: 1,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    padding: "10px 14px",
                    borderRadius: "10px",
                    border: `1px solid ${T.accent}`,
                    color: T.accent,
                    fontSize: "0.84rem",
                    fontWeight: 700,
                    textDecoration: "none",
                  }}
                >
                  Practice Interview
                </Link>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
