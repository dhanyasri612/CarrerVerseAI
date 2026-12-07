import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Database,
  Download,
  FileText,
  FolderGit2,
  GitBranch,
  GitCompareArrows,
  Globe,
  GraduationCap,
  Home,
  Info,
  Layers,
  Map,
  Mic,
  MoreVertical,
  RefreshCw,
  Server,
  Share2,
  Sparkles,
  Target,
  Terminal,
  TrendingUp,
  UserRound,
  Users,
  Zap,
} from "lucide-react";
import { getApiError } from "../services/api";
import {
  downloadCareerIntelligenceReportPdf,
  generateCareerIntelligenceReport,
  getCareerIntelligenceOverview,
  getCareerIntelligenceProfileEvidence,
  getCareerIntelligenceReport,
  listCareerIntelligenceReports,
  toggleCareerIntelligenceReportShare,
  updateCareerIntelligencePlanTask,
} from "../services/careerService";
import { useAIActivity } from "../context/AIActivityContext";
import {
  CompareReportsModal,
  REPORT_SECTIONS,
  SectionContent,
  badgeTone,
  normalizeAssessmentLabel,
} from "../components/career/CareerIntelligenceSections";
import "../careerIntelligence.css";

const DEFAULT_ROLES = [
  "Backend Developer",
  "Full-Stack Developer",
  "Software Engineer",
  "Frontend Developer",
  "Data Engineer",
  "AI/ML Engineer",
  "DevOps Engineer",
];

const ANALYSIS_FOCUS_OPTIONS = [
  { value: "comprehensive", label: "Comprehensive (15 Sections)" },
  { value: "technical_dsa", label: "Technical & DSA Deep-Dive" },
  { value: "role_skill_gaps", label: "Role & Skill Gap Audit" },
  { value: "interview_roadmap", label: "Interview & Roadmap Focus" },
];

const LANGUAGE_OPTIONS = [
  { value: "en", label: "English (Global)" },
  { value: "ta", label: "தமிழ் (Tamil)" },
  { value: "hi", label: "हिन्दी (Hindi)" },
  { value: "te", label: "తెలుగు (Telugu)" },
  { value: "mr", label: "मराठी (Marathi)" },
  { value: "kn", label: "ಕನ್ನಡ (Kannada)" },
];

const TOP_TABS = [
  { key: "overview", label: "Overview", icon: Home, sectionId: null },
  { key: "skills", label: "Skills", icon: GraduationCap, sectionId: 3 },
  { key: "dsa", label: "DSA", icon: Code2, sectionId: 4 },
  { key: "projects", label: "Projects", icon: FolderGit2, sectionId: 5 },
  { key: "interviews", label: "Interviews", icon: Mic, sectionId: 6 },
  { key: "roles", label: "Roles", icon: Users, sectionId: 8 },
  { key: "gaps", label: "Gaps", icon: AlertTriangle, sectionId: 9 },
  { key: "roadmap", label: "Roadmap", icon: Map, sectionId: 11 },
];

const MORE_SECTIONS = REPORT_SECTIONS.filter((s) => s.tab === "more");

function formatShortDate(iso) {
  if (!iso) return "Not generated yet";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function getInitials(name) {
  const parts = String(name || "CV").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function roleIcon(roleName) {
  const r = String(roleName || "").toLowerCase();
  if (r.includes("backend")) return Code2;
  if (r.includes("full")) return Layers;
  if (r.includes("data")) return Database;
  if (r.includes("ai") || r.includes("ml")) return Sparkles;
  if (r.includes("devops")) return Server;
  return Terminal;
}

function sourceIcon(key) {
  switch (key) {
    case "resume":
      return FileText;
    case "github":
      return GitBranch;
    case "leetcode":
      return Code2;
    case "hackerrank":
      return Award;
    case "mock_interviews":
      return Mic;
    default:
      return Map;
  }
}

export default function CareerIntelligencePage() {
  const [searchParams] = useSearchParams();
  const { startActivity, endActivity } = useAIActivity();

  const [overview, setOverview] = useState(null);
  const [evidence, setEvidence] = useState(null);
  const [reports, setReports] = useState([]);
  const [activeReport, setActiveReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [error, setError] = useState("");
  const [taskBusyId, setTaskBusyId] = useState(null);

  const [targetRole, setTargetRole] = useState(searchParams.get("role") || "Backend Developer");
  const [analysisFocus, setAnalysisFocus] = useState("comprehensive");
  const [language, setLanguage] = useState("en");

  const [activeTab, setActiveTab] = useState("overview");
  const [activeSectionId, setActiveSectionId] = useState(1);
  const [fullReportMode, setFullReportMode] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [compareIds, setCompareIds] = useState([]);
  const [compareReports, setCompareReports] = useState(null);
  const [selectedRoleCard, setSelectedRoleCard] = useState(null);

  const sectionPanelRef = useRef(null);
  const moreMenuRef = useRef(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [ovRes, evRes, listRes] = await Promise.all([
        getCareerIntelligenceOverview(),
        getCareerIntelligenceProfileEvidence(),
        listCareerIntelligenceReports(25),
      ]);
      setOverview(ovRes || null);
      setEvidence(evRes?.evidence || null);
      const reportList = Array.isArray(listRes?.reports) ? listRes.reports : [];
      setReports(reportList);

      const urlRole = searchParams.get("role");
      if (urlRole) {
        setTargetRole(urlRole);
      } else if (ovRes?.latest_report?.target_role) {
        setTargetRole(ovRes.latest_report.target_role);
      } else if (evRes?.evidence?.roadmap_summary?.target_role) {
        setTargetRole(evRes.evidence.roadmap_summary.target_role);
      }

      if (reportList.length > 0) {
        const detailRes = await getCareerIntelligenceReport(reportList[0].id);
        setActiveReport(detailRes?.report || null);
      } else {
        setActiveReport(null);
      }
    } catch (err) {
      setError(getApiError(err, "Unable to load Career Intelligence data."));
    } finally {
      setLoading(false);
    }
  }, [searchParams]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
        setMoreOpen(false);
      }
      if (!e.target.closest?.(".ci-history-menu-wrap")) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const handleGenerateReport = async (e) => {
    e?.preventDefault();
    setGenerating(true);
    setError("");
    startActivity("intelligence", "Career Intelligence", `Generating ${targetRole} Career Intelligence Report...`);
    try {
      const res = await generateCareerIntelligenceReport({
        targetRole,
        language,
        analysisFocus,
      });
      const created = res?.report || null;
      if (created) {
        setActiveReport(created);
        setActiveTab("overview");
        setActiveSectionId(1);
        setFullReportMode(false);
        const [listRes, ovRes] = await Promise.all([
          listCareerIntelligenceReports(25),
          getCareerIntelligenceOverview(),
        ]);
        setReports(Array.isArray(listRes?.reports) ? listRes.reports : [created]);
        setOverview(ovRes || null);
      }
      endActivity("completed", "Career Intelligence report generated");
    } catch (err) {
      setError(getApiError(err, "Report generation failed. Please try again."));
      endActivity("error", "Report generation failed");
    } finally {
      setGenerating(false);
    }
  };

  const handleOpenReport = async (reportId) => {
    setError("");
    setOpenMenuId(null);
    try {
      const res = await getCareerIntelligenceReport(reportId);
      if (res?.report) {
        setActiveReport(res.report);
        if (res.report.target_role) setTargetRole(res.report.target_role);
        setActiveTab("overview");
        setActiveSectionId(1);
        setFullReportMode(false);
      }
    } catch (err) {
      setError(getApiError(err, "Unable to open the selected report."));
    }
  };

  const handleDownloadPdf = async (reportId) => {
    const idToDownload = reportId || activeReport?.id;
    if (!idToDownload) return;
    setDownloadingId(idToDownload);
    setOpenMenuId(null);
    setError("");
    try {
      const blob = await downloadCareerIntelligenceReportPdf(idToDownload);
      const url = window.URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      const roleSlug = (activeReport?.target_role || "career").replace(/[^a-z0-9]+/gi, "_");
      a.download = `careerverse_${roleSlug}_report.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(getApiError(err, "Unable to download PDF report."));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleShareReport = async () => {
    if (!activeReport?.id) return;
    setSharing(true);
    setError("");
    try {
      const res = await toggleCareerIntelligenceReportShare(activeReport.id, true);
      const token = res?.share_token;
      setActiveReport((prev) => (prev ? { ...prev, is_shared: true, share_token: token } : prev));
      if (token) {
        const apiBase = import.meta.env.VITE_API_BASE_URL || window.location.origin;
        const shareUrl = `${apiBase}/career-intelligence/shared/${token}`;
        await navigator.clipboard?.writeText(shareUrl);
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2600);
      }
    } catch (err) {
      setError(getApiError(err, "Unable to enable report sharing."));
    } finally {
      setSharing(false);
    }
  };

  const handleTogglePlanTask = async (taskId, completed) => {
    if (!activeReport?.id) return;
    setTaskBusyId(taskId);
    try {
      const res = await updateCareerIntelligencePlanTask(activeReport.id, taskId, completed);
      setActiveReport((prev) =>
        prev ? { ...prev, plan_progress: res?.plan_progress || { ...(prev.plan_progress || {}), [taskId]: completed } } : prev
      );
    } catch (err) {
      setError(getApiError(err, "Failed to update task progress."));
    } finally {
      setTaskBusyId(null);
    }
  };

  const handleToggleCompare = async (reportId) => {
    setOpenMenuId(null);
    setCompareIds((prev) => {
      const exists = prev.includes(reportId);
      const next = exists ? prev.filter((id) => id !== reportId) : [...prev.slice(-1), reportId];
      if (next.length === 2) {
        Promise.all([getCareerIntelligenceReport(next[0]), getCareerIntelligenceReport(next[1])])
          .then(([r1, r2]) => {
            if (r1?.report && r2?.report) {
              setCompareReports([r1.report, r2.report]);
            }
          })
          .catch((err) => setError(getApiError(err, "Unable to compare the selected reports.")));
      }
      return next;
    });
  };

  const navigateToSection = (sectionId, tabKey = null) => {
    const sec = REPORT_SECTIONS.find((s) => s.id === sectionId);
    setActiveSectionId(sectionId);
    setActiveTab(tabKey || sec?.tab || "overview");
    setFullReportMode(false);
    setMoreOpen(false);
    setTimeout(() => {
      sectionPanelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    }, 40);
  };

  const handleTopTabClick = (tab) => {
    if (tab.key === "overview") {
      setActiveTab("overview");
      setActiveSectionId(1);
      setFullReportMode(false);
      setMoreOpen(false);
      return;
    }
    navigateToSection(tab.sectionId, tab.key);
  };

  const rep = activeReport?.report || {};
  const ev = rep.profile_evidence || evidence || {};
  const student = rep.student || ev.student || {};
  const connectedSources = ev.connected_sources || [];
  const availableSourcesCount = (ev.available_sources || []).length;
  const totalSourcesCount = connectedSources.length || 6;

  const readinessAssessment = rep.readiness_assessment || {};
  const roleReadinessList = rep.role_suitability || rep.role_readiness?.roles || [];
  const targetRoleEntry = roleReadinessList.find((r) => r.is_target_role) || roleReadinessList[0];
  const readinessLabel =
    readinessAssessment.overall_category ||
    targetRoleEntry?.readiness_label ||
    (availableSourcesCount === 0 ? "Insufficient Evidence" : "Developing");
  const readinessTone = badgeTone(readinessLabel);

  const evidenceCoveragePct = Math.round(
    Number(activeReport?.evidence_coverage_pct ?? ev.evidence_coverage_pct ?? overview?.profile_sync?.evidence_coverage_pct ?? 0)
  );
  const profileCompletenessPct = Math.round(
    Number(activeReport?.profile_completeness_pct ?? ev.profile_completeness_pct ?? overview?.profile_sync?.profile_completeness_pct ?? 0)
  );
  const recommendedPath =
    rep.final_recommendations?.primary_recommended_career_path ||
    activeReport?.target_role ||
    targetRole ||
    "Software Engineer";

  const supportedRoles = useMemo(() => {
    const fromBackend = overview?.supported_roles || [];
    return [...new Set([...fromBackend, ...DEFAULT_ROLES, targetRole].filter(Boolean))];
  }, [overview, targetRole]);

  const execSummary = rep.executive_summary || {};
  const verifiedSkills = ev.verified_skills || [];
  const techSkills = rep.technical_skill_assessment?.skills?.length
    ? rep.technical_skill_assessment.skills
    : verifiedSkills;
  const skillGaps = rep.skill_gaps || [];

  const proficiencyRows = useMemo(() => {
    if (techSkills.length > 0) {
      return techSkills.slice(0, 5).map((s) => ({
        name: s.name,
        pct: Math.min(100, Math.max(12, Math.round(Number(s.confidence || 0) * 100))),
        label: normalizeAssessmentLabel(s.assessment_level),
      }));
    }
    return skillGaps.slice(0, 5).map((g) => ({
      name: g.domain,
      pct: Math.min(100, Math.max(8, Number(g.current_level_pct || 0))),
      label:
        g.gap_status === "On Track"
          ? "Strong Evidence"
          : g.gap_status === "Moderate Gap"
          ? "Developing"
          : g.current_level_pct > 0
          ? "Needs Improvement"
          : "Insufficient Evidence",
    }));
  }, [techSkills, skillGaps]);

  const keyInsightsList = useMemo(() => {
    const ki = rep.key_insights;
    if (ki && (ki.demonstrated_strengths?.length || ki.important_weaknesses?.length)) {
      const items = [];
      (ki.demonstrated_strengths || []).slice(0, 2).forEach((x) => items.push({ kind: "strength", ...x }));
      (ki.important_weaknesses || []).slice(0, 1).forEach((x) => items.push({ kind: "weakness", ...x }));
      (ki.career_opportunities || []).slice(0, 1).forEach((x) => items.push({ kind: "opportunity", ...x }));
      (ki.priority_recommendations || []).slice(0, 1).forEach((x) => items.push({ kind: "recommendation", ...x }));
      return items.slice(0, 4);
    }
    const fallback = [];
    (execSummary.key_strengths || []).slice(0, 2).forEach((s) =>
      fallback.push({ kind: "strength", title: s, evidence: "Observed across connected CareerVerse sources" })
    );
    (execSummary.major_development_areas || []).slice(0, 1).forEach((w) =>
      fallback.push({ kind: "weakness", title: w, evidence: "Identified in domain gap evaluation" })
    );
    (rep.recommendations || []).slice(0, 1).forEach((r) =>
      fallback.push({ kind: "recommendation", title: r.title, evidence: r.supporting_evidence || r.why })
    );
    return fallback;
  }, [rep, execSummary]);

  const visibleHistory = showAllHistory ? reports : reports.slice(0, 3);
  const topRoles = roleReadinessList.slice(0, 3);
  const activeSectionMeta = REPORT_SECTIONS.find((s) => s.id === activeSectionId) || REPORT_SECTIONS[0];

  return (
    <main className="career-intelligence-page ci-page">
      {error && (
        <div className="ci-error-banner" role="alert">
          <AlertTriangle size={16} />
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} className="ci-dismiss-btn">Dismiss</button>
        </div>
      )}

      <div className="ci-workspace">
        {/* ═══════════════════ LEFT MAIN REPORT COLUMN ═══════════════════ */}
        <div className="ci-main-col">
          {/* 1. Header Card */}
          <header className="ci-header-card">
            <div className="ci-header-left">
              <div className="ci-hero-emblem" aria-hidden="true">
                <Layers size={26} />
              </div>
              <div>
                <div className="ci-eyebrow-tag">Career Intelligence</div>
                <h1 className="ci-hero-title">
                  Career <span className="ci-title-accent">Intelligence Report</span>
                </h1>
                <p className="ci-hero-subtitle">
                  A comprehensive, evidence-driven career analysis that unifies your skills, projects, coding performance, interview insights and learning progress into a personalized career strategy.
                </p>
              </div>
            </div>
            <div className="ci-header-actions">
              <button
                type="button"
                className="ci-action-btn"
                onClick={() => handleDownloadPdf(activeReport?.id)}
                disabled={!activeReport?.id || Boolean(downloadingId)}
              >
                {downloadingId ? <RefreshCw size={15} className="ci-spin" /> : <Download size={15} />}
                <span>{downloadingId ? "Preparing PDF..." : "Download PDF"}</span>
              </button>
              <button
                type="button"
                className="ci-action-btn"
                onClick={handleShareReport}
                disabled={!activeReport?.id || sharing}
              >
                {shareCopied ? <Check size={15} /> : <Share2 size={15} />}
                <span>{shareCopied ? "Link Copied" : "Share"}</span>
              </button>
            </div>
          </header>

          {/* 2. Candidate Overview Strip */}
          <section className="ci-candidate-strip" aria-label="Candidate overview">
            <div className="ci-candidate-identity">
              <div className="ci-avatar-circle">{getInitials(student.name)}</div>
              <div>
                <h2>{student.name || "CareerVerse Candidate"}</h2>
                <p>
                  {[student.degree, student.college].filter(Boolean).join(" · ") || "Education details not added"}
                </p>
                <span className="ci-candidate-sub">
                  {student.graduation_year ? `Class of ${student.graduation_year}` : ""}
                  {student.graduation_year && student.location ? " | " : ""}
                  {student.location || (!student.graduation_year ? "Complete profile to add graduation & location" : "")}
                </span>
              </div>
            </div>

            <div className="ci-overview-meta">
              <div className="ci-meta-col">
                <span className="ci-meta-label"><Users size={13} /> Target Role</span>
                <span className="ci-target-role-pill">{activeReport?.target_role || targetRole}</span>
              </div>
              <div className="ci-meta-col">
                <span className="ci-meta-label"><Calendar size={13} /> Report Date</span>
                <strong className="ci-meta-val">{formatShortDate(activeReport?.created_at || rep.generated_at)}</strong>
              </div>
              <div className="ci-meta-col">
                <span className="ci-meta-label">
                  <span className="ci-dot-online" /> Data Sources ({availableSourcesCount}/{totalSourcesCount})
                </span>
                <div className="ci-source-icons">
                  {connectedSources.map((src) => {
                    const SIcon = sourceIcon(src.key);
                    return (
                      <span
                        key={src.key || src.source}
                        className={`ci-source-badge ${src.available ? "connected" : "missing"}`}
                        title={`${src.source}: ${src.status} — ${src.summary}`}
                      >
                        <SIcon size={13} />
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* 3. Four Summary Cards */}
          <section className="ci-summary-cards" aria-label="Career intelligence summary cards">
            <article className="ci-metric-card">
              <div className={`ci-metric-icon ${readinessTone}`}>
                <Target size={19} />
              </div>
              <div className="ci-metric-body">
                <span className="ci-metric-label">Career Readiness</span>
                <div className="ci-metric-value-row">
                  <strong className={`ci-metric-value ${readinessTone}`}>{readinessLabel}</strong>
                  <span
                    className="ci-info-tip"
                    title="Rubric-based alignment derived from verified skills, projects, DSA, and mock interview evidence."
                  >
                    <Info size={13} />
                  </span>
                </div>
              </div>
            </article>

            <article className="ci-metric-card">
              <div className="ci-metric-icon strong">
                <Layers size={19} />
              </div>
              <div className="ci-metric-body">
                <span className="ci-metric-label">Evidence Coverage</span>
                <strong className="ci-metric-value">{evidenceCoveragePct}%</strong>
                <div className="ci-mini-bar">
                  <div className="ci-mini-fill teal" style={{ width: `${Math.min(100, evidenceCoveragePct)}%` }} />
                </div>
              </div>
            </article>

            <article className="ci-metric-card">
              <div className="ci-metric-icon developing">
                <FileText size={19} />
              </div>
              <div className="ci-metric-body">
                <span className="ci-metric-label">Profile Completeness</span>
                <strong className="ci-metric-value">{profileCompletenessPct}%</strong>
                <div className="ci-mini-bar">
                  <div className="ci-mini-fill blue" style={{ width: `${Math.min(100, profileCompletenessPct)}%` }} />
                </div>
              </div>
            </article>

            <article className="ci-metric-card">
              <div className="ci-metric-icon strong">
                <TrendingUp size={19} />
              </div>
              <div className="ci-metric-body">
                <span className="ci-metric-label">Recommended Path</span>
                <strong className="ci-metric-value ci-path-val">{recommendedPath}</strong>
              </div>
            </article>
          </section>

          {/* 4. Horizontal Report Navigation */}
          <nav className="ci-report-tabs" aria-label="Report navigation">
            {TOP_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key && !fullReportMode;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => handleTopTabClick(tab)}
                  className={`ci-tab-btn ${isActive ? "active" : ""}`}
                >
                  <Icon size={14} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
            <div className="ci-more-wrap" ref={moreMenuRef}>
              <button
                type="button"
                className={`ci-tab-btn ${activeTab === "more" && !fullReportMode ? "active" : ""}`}
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
              >
                <span>More</span>
                <ChevronDown size={14} />
              </button>
              {moreOpen && (
                <div className="ci-more-dropdown" role="menu">
                  {MORE_SECTIONS.map((sec) => {
                    const Icon = sec.icon;
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        role="menuitem"
                        className={`ci-more-item ${activeSectionId === sec.id ? "active" : ""}`}
                        onClick={() => navigateToSection(sec.id, "more")}
                      >
                        <Icon size={14} />
                        <span>{sec.title}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>

          {/* 5. Loading / Empty / Main Report Views */}
          {loading ? (
            <section className="ci-panel-card ci-loading-box">
              <RefreshCw size={22} className="ci-spin" />
              <div>
                <h3>Loading Career Intelligence Dashboard…</h3>
                <p>Fetching your saved Career Intelligence reports and live multi-source evidence.</p>
              </div>
            </section>
          ) : generating ? (
            <section className="ci-panel-card ci-loading-box">
              <Sparkles size={24} className="ci-pulse" />
              <div>
                <h3>Generating Evidence-Based Career Intelligence Report…</h3>
                <p>Evaluating verified skills, role benchmarks, DSA mastery, GitHub projects, Knowledge Graph links, and mock interviews.</p>
              </div>
            </section>
          ) : !activeReport ? (
            <section className="ci-panel-card ci-empty-hero">
              <div>
                <h3>No Career Intelligence report generated yet</h3>
                <p>
                  {availableSourcesCount > 0
                    ? `You have ${availableSourcesCount} of ${totalSourcesCount} data sources connected (${(ev.available_sources || []).join(", ")}). Click "Generate New Report" on the right to create your full 15-section Career Intelligence Report.`
                    : "Connect your resume, GitHub, or coding profiles and generate your first evidence-based Career Intelligence Report."}
                </p>
              </div>
              <div className="ci-empty-actions">
                <button type="button" className="ci-generate-btn-inline" onClick={handleGenerateReport}>
                  <Sparkles size={15} /> Generate First Report
                </button>
                {availableSourcesCount < totalSourcesCount && (
                  <Link to="/profile" className="ci-action-btn">
                    <UserRound size={15} /> Connect Data Sources
                  </Link>
                )}
              </div>
            </section>
          ) : (
            <>
              {(ev.unavailable_sources || []).length > 0 && (
                <div className="ci-missing-sources-bar">
                  <AlertTriangle size={15} />
                  <span>
                    Missing evidence from: <strong>{ev.unavailable_sources.join(", ")}</strong>. Connect them in your{" "}
                    <Link to="/profile">Profile</Link> for higher confidence.
                  </span>
                </div>
              )}

              {activeTab === "overview" && !fullReportMode && (
                <div className="ci-overview-grid">
                  {/* Executive Summary */}
                  <section className="ci-panel-card">
                    <div className="ci-card-head">
                      <div className="ci-card-title">
                        <FileText size={16} className="ci-ico-blue" />
                        <h3>Executive Summary</h3>
                      </div>
                      {rep.llm_enriched && <span className="ci-ai-pill">AI Synthesized</span>}
                    </div>
                    <p className="ci-exec-copy">
                      {execSummary.overview || "Executive summary unavailable for this report."}
                    </p>
                    <div className="ci-chips-wrap">
                      {verifiedSkills.slice(0, 3).map((sk) => (
                        <span key={sk.name} className="ci-verified-chip">
                          <CheckCircle2 size={12} /> {sk.name}
                        </span>
                      ))}
                      {verifiedSkills.length > 3 && (
                        <button
                          type="button"
                          className="ci-more-skills-chip"
                          onClick={() => navigateToSection(3, "skills")}
                        >
                          +{verifiedSkills.length - 3} more
                        </button>
                      )}
                    </div>
                  </section>

                  {/* Key Insights */}
                  <section className="ci-panel-card">
                    <div className="ci-card-head">
                      <div className="ci-card-title">
                        <Zap size={16} className="ci-ico-purple" />
                        <h3>Key Insights</h3>
                      </div>
                    </div>
                    <ul className="ci-insights-list">
                      {keyInsightsList.map((item, idx) => (
                        <li key={idx} className="ci-insight-item">
                          <span className={`ci-insight-dot ${item.kind}`}>
                            {item.kind === "strength" || item.kind === "opportunity" ? (
                              <CheckCircle2 size={15} />
                            ) : (
                              <Target size={15} />
                            )}
                          </span>
                          <div>
                            <strong>{item.title}</strong>
                            {item.evidence && <small>Evidence: {item.evidence}</small>}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>

                  {/* Skill Proficiency */}
                  <section className="ci-panel-card">
                    <div className="ci-card-head">
                      <div className="ci-card-title">
                        <BarChart3 size={16} className="ci-ico-teal" />
                        <h3>Skill Proficiency</h3>
                      </div>
                      <button
                        type="button"
                        className="ci-link-btn"
                        onClick={() => navigateToSection(3, "skills")}
                      >
                        View Full Analysis <ArrowRight size={13} />
                      </button>
                    </div>
                    <div className="ci-proficiency-rows">
                      {proficiencyRows.length > 0 ? (
                        proficiencyRows.map((row) => {
                          const tone = badgeTone(row.label);
                          return (
                            <div key={row.name} className="ci-prof-row">
                              <span className="ci-prof-name" title={row.name}>{row.name}</span>
                              <div className="ci-progress-track">
                                <div className={`ci-progress-fill ${tone}`} style={{ width: `${row.pct}%` }} />
                              </div>
                              <span className={`ci-level-text ${tone}`}>{row.label}</span>
                            </div>
                          );
                        })
                      ) : (
                        <p className="ci-muted">No verified skills recorded yet.</p>
                      )}
                    </div>
                  </section>

                  {/* Career Role Suitability */}
                  <section className="ci-panel-card">
                    <div className="ci-card-head">
                      <div className="ci-card-title">
                        <Target size={16} className="ci-ico-purple" />
                        <h3>Career Role Suitability</h3>
                      </div>
                      <button
                        type="button"
                        className="ci-link-btn"
                        onClick={() => navigateToSection(8, "roles")}
                      >
                        View All Roles <ArrowRight size={13} />
                      </button>
                    </div>
                    <div className="ci-role-cards-row">
                      {topRoles.map((r) => {
                        const RIcon = roleIcon(r.role);
                        const tone = badgeTone(r.readiness_label);
                        const isSelected = selectedRoleCard === r.role;
                        return (
                          <button
                            key={r.role}
                            type="button"
                            onClick={() => setSelectedRoleCard(isSelected ? null : r.role)}
                            className={`ci-role-mini-card ${r.is_target_role ? "is-target" : ""} ${isSelected ? "selected" : ""}`}
                          >
                            <div className="ci-role-mini-icon">
                              <RIcon size={17} />
                            </div>
                            <strong>{r.role}</strong>
                            <span className={`ci-pill ${tone}`}>{r.readiness_label}</span>
                            <small>≈ {r.evidence_coverage_pct ?? 0}% coverage</small>
                          </button>
                        );
                      })}
                    </div>
                    {selectedRoleCard && (() => {
                      const chosen = topRoles.find((r) => r.role === selectedRoleCard);
                      if (!chosen) return null;
                      return (
                        <div className="ci-role-inline-detail">
                          <div><strong>Strengths:</strong> {(chosen.matching_skills || []).slice(0, 5).join(", ") || "None verified"}</div>
                          <div><strong>Missing:</strong> {(chosen.missing_skills || []).slice(0, 4).join(", ") || "Core skills covered"}</div>
                          <div><strong>Next Step:</strong> {(chosen.recommended_next_steps || [])[0]}</div>
                        </div>
                      );
                    })()}
                  </section>
                </div>
              )}

              {activeTab !== "overview" && !fullReportMode && (
                <section className="ci-panel-card ci-focused-section" ref={sectionPanelRef}>
                  <div className="ci-focused-head">
                    <div>
                      <button
                        type="button"
                        className="ci-back-link"
                        onClick={() => {
                          setActiveTab("overview");
                          setActiveSectionId(1);
                        }}
                      >
                        <ArrowLeft size={14} /> Back to Overview
                      </button>
                      <h3>{activeSectionMeta.title}</h3>
                    </div>
                    <div className="ci-step-arrows">
                      <button
                        type="button"
                        className="ci-action-btn"
                        disabled={activeSectionId <= 1}
                        onClick={() => navigateToSection(Math.max(1, activeSectionId - 1))}
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        className="ci-action-btn"
                        disabled={activeSectionId >= 15}
                        onClick={() => navigateToSection(Math.min(15, activeSectionId + 1))}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                  <SectionContent
                    sectionId={activeSectionId}
                    reportDetail={activeReport}
                    evidence={ev}
                    planProgress={activeReport?.plan_progress || {}}
                    onTogglePlanTask={handleTogglePlanTask}
                    taskBusyId={taskBusyId}
                  />
                </section>
              )}

              {/* 6. 15-Section Stepper Strip */}
              <section className="ci-panel-card ci-stepper-card" aria-label="15-Section Career Intelligence Report">
                <div className="ci-stepper-head">
                  <div className="ci-card-title">
                    <Layers size={18} className="ci-ico-purple" />
                    <div>
                      <h3>15-Section Career Intelligence Report</h3>
                      <p>A deep, evidence-backed analysis across all career dimensions.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ci-explore-btn"
                    onClick={() => setFullReportMode((v) => !v)}
                  >
                    <span>{fullReportMode ? "Collapse Full Report" : "Explore Full Report"}</span>
                    <ArrowDown size={14} className={fullReportMode ? "ci-rotated" : ""} />
                  </button>
                </div>

                <div className="ci-stepper-grid">
                  {REPORT_SECTIONS.map((sec) => {
                    const isCurrent =
                      (!fullReportMode && activeTab !== "overview" && activeSectionId === sec.id) ||
                      (!fullReportMode && activeTab === "overview" && sec.id === 1);
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        aria-label={`${sec.id}. ${sec.shortLabel}`}
                        onClick={() => navigateToSection(sec.id, sec.tab === "overview" ? "more" : sec.tab)}
                        className={`ci-step-item ${isCurrent ? "active" : ""}`}
                      >
                        <span className="ci-step-num">{sec.id}</span>
                        <span className="ci-step-label">{sec.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {fullReportMode && (
                <div className="ci-full-report-stack">
                  {REPORT_SECTIONS.map((sec) => (
                    <section key={sec.id} id={`ci-sec-${sec.id}`} className="ci-panel-card">
                      <div className="ci-card-head">
                        <h3>{sec.title}</h3>
                      </div>
                      <SectionContent
                        sectionId={sec.id}
                        reportDetail={activeReport}
                        evidence={ev}
                        planProgress={activeReport?.plan_progress || {}}
                        onTogglePlanTask={handleTogglePlanTask}
                        taskBusyId={taskBusyId}
                      />
                    </section>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* ═══════════════════ RIGHT CONTROL & HISTORY RAIL ═══════════════════ */}
        <aside className="ci-right-rail" aria-label="Report controls and history">
          <section className="ci-rail-card ci-generate-card">
            <div className="ci-rail-title">
              <Sparkles size={17} className="ci-ico-purple" />
              <h3>Generate Career Report</h3>
            </div>

            <form onSubmit={handleGenerateReport} className="ci-rail-form">
              <label className="ci-field">
                <span>Target Career Role</span>
                <select
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  disabled={generating}
                >
                  {supportedRoles.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </label>

              <label className="ci-field">
                <span>Analysis Focus</span>
                <select
                  value={analysisFocus}
                  onChange={(e) => setAnalysisFocus(e.target.value)}
                  disabled={generating}
                >
                  {ANALYSIS_FOCUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>

              <label className="ci-field">
                <span>Report Language</span>
                <div className="ci-select-icon-wrap">
                  <Globe size={14} className="ci-select-leading-ico" />
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    disabled={generating}
                  >
                    {LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </label>

              <button
                type="submit"
                className="ci-generate-cta"
                disabled={generating}
              >
                {generating ? (
                  <>
                    <RefreshCw size={16} className="ci-spin" />
                    <span>Generating Report…</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    <span>Generate New Report</span>
                  </>
                )}
              </button>
            </form>
          </section>

          <section className="ci-rail-card ci-history-card">
            <div className="ci-rail-head">
              <div className="ci-rail-title">
                <Calendar size={16} className="ci-ico-purple" />
                <h3>Report History</h3>
              </div>
              {reports.length > 3 && (
                <button
                  type="button"
                  className="ci-link-btn"
                  onClick={() => setShowAllHistory((v) => !v)}
                >
                  {showAllHistory ? "Show Less" : "View All"}
                </button>
              )}
            </div>

            {compareIds.length === 1 && (
              <div className="ci-compare-hint">
                Select one more report via <strong>Compare</strong> to view side-by-side diff.
              </div>
            )}

            {reports.length === 0 ? (
              <p className="ci-muted">No saved reports yet. Generate your first report above.</p>
            ) : (
              <div className="ci-history-list">
                {visibleHistory.map((item, idx) => {
                  const isCurrent = activeReport?.id === item.id;
                  const isComparePicked = compareIds.includes(item.id);
                  return (
                    <div
                      key={item.id}
                      className={`ci-history-item ${isCurrent ? "active" : ""} ${isComparePicked ? "compare-picked" : ""}`}
                    >
                      <button
                        type="button"
                        className="ci-history-main"
                        onClick={() => handleOpenReport(item.id)}
                      >
                        <div className="ci-history-doc-ico">
                          <FileText size={16} />
                        </div>
                        <div className="ci-history-info">
                          <strong>{item.title}</strong>
                          <div className="ci-history-sub">
                            <span>{formatShortDate(item.created_at)}</span>
                            {idx === 0 && <span className="ci-latest-badge">Latest</span>}
                          </div>
                          <small className="ci-history-role">{item.target_role}</small>
                        </div>
                      </button>

                      <div className="ci-history-menu-wrap">
                        <button
                          type="button"
                          className="ci-icon-btn"
                          aria-label={`Actions for ${item.title}`}
                          onClick={() => setOpenMenuId(openMenuId === item.id ? null : item.id)}
                        >
                          <MoreVertical size={15} />
                        </button>
                        {openMenuId === item.id && (
                          <div className="ci-history-menu" role="menu">
                            <button type="button" onClick={() => handleOpenReport(item.id)}>
                              <FileText size={13} /> Open Report
                            </button>
                            <button type="button" onClick={() => handleDownloadPdf(item.id)}>
                              <Download size={13} /> Download PDF
                            </button>
                            <button type="button" onClick={() => handleToggleCompare(item.id)}>
                              <GitCompareArrows size={13} />{" "}
                              {isComparePicked ? "Deselect Compare" : "Compare Report"}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </div>

      <CompareReportsModal
        reports={compareReports}
        onClose={() => {
          setCompareReports(null);
          setCompareIds([]);
        }}
      />
    </main>
  );
}
