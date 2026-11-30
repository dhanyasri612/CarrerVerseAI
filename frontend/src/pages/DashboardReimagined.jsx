import React, { useEffect, useMemo, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import CareerVerseLogo from "../components/CareerVerseLogo";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  BookOpen,
  Bot,
  Brain,
  CheckCircle2,
  Clock,
  Code2,
  FileText,
  Flame,
  GitBranch,
  GraduationCap,
  History,
  Layers,
  LayoutDashboard,
  Menu,
  Mic,
  Moon,
  PanelLeft,
  Search,
  Settings,
  Sparkles,
  Sun,
  Target,
  User,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import {
  getInterviewQuestionHistory,
  getInterviewSessionsList,
  getPersonalizedRoadmap,
  getProfileSnapshot,
  getSkillGapAnalysis,
  getTeachingProgress,
} from "../services/careerService";
import { getActivityMetrics, getLocalDateString } from "../services/activityTracker";
import CareerVerseActivityCard from "../components/dashboard/CareerVerseActivityCard";
import CyraAssistantDrawer from "../components/dashboard/CyraAssistantDrawer";
import CyraMascot from "../components/CyraMascot";
import {
  CareerVerseTracksBarChart,
  InterviewDonutChart,
  InterviewTrendLineChart,
  SkillRadarChart,
} from "../components/dashboard/DashboardCharts";
import { SIDEBAR_PRIMARY, SIDEBAR_SECONDARY, useSidebarCollapsed } from "../utils/navigationConfig";
import "./DashboardReimagined.css";

function computeReadinessBadge(score) {
  if (score === null || score === undefined) return "Not Evaluated";
  if (score >= 80) return "Job Ready";
  if (score >= 55) return "Developing";
  return "Getting Started";
}

function classifyInterviewCategory(sess) {
  const mode = `${sess?.interview_mode || ""} ${sess?.category || ""} ${sess?.focus_topic || ""}`.toLowerCase();
  if (mode.includes("dsa") || mode.includes("coding") || mode.includes("algo")) return "dsa";
  if (mode.includes("github") || mode.includes("repo") || mode.includes("codebase")) return "github";
  if (mode.includes("resume") || mode.includes("project") || mode.includes("behav") || mode.includes("hr")) return "resume";
  return "github";
}

export default function DashboardReimagined() {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, toggleSidebarCollapsed] = useSidebarCollapsed();
  const [cyraOpen, setCyraOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const [snapshot, setSnapshot] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [questionHistory, setQuestionHistory] = useState([]);
  const [skillGap, setSkillGap] = useState(null);
  const [roadmap, setRoadmap] = useState(null);
  const [teachingProgress, setTeachingProgress] = useState(null);
  const [activityMetrics, setActivityMetrics] = useState(() => getActivityMetrics());

  useEffect(() => {
    let cancelled = false;
    async function loadDashboard() {
      setLoading(true);
      const results = await Promise.allSettled([
        getProfileSnapshot(),
        getInterviewSessionsList(50, 0),
        getInterviewQuestionHistory(),
        getSkillGapAnalysis(),
        getPersonalizedRoadmap(),
        getTeachingProgress(),
      ]);
      if (cancelled) return;

      if (results[0].status === "fulfilled") setSnapshot(results[0].value);
      if (results[1].status === "fulfilled") setSessions(Array.isArray(results[1].value) ? results[1].value : []);
      if (results[2].status === "fulfilled") setQuestionHistory(Array.isArray(results[2].value) ? results[2].value : []);
      if (results[3].status === "fulfilled") setSkillGap(results[3].value);
      if (results[4].status === "fulfilled") setRoadmap(results[4].value);
      if (results[5].status === "fulfilled") setTeachingProgress(results[5].value);

      setActivityMetrics(getActivityMetrics());
      setLoading(false);
    }
    loadDashboard();
    return () => {
      cancelled = true;
    };
  }, []);

  const profile = snapshot?.unified;
  const basic = snapshot?.basic || profile?.user_profile || {};
  const fullName = basic?.name || user?.name || user?.email?.split("@")[0] || "Candidate";
  const firstName = fullName.split(" ")[0];
  const userInitial = fullName.trim().charAt(0).toUpperCase();

  // Real connection statuses
  const completenessScore = profile?.completeness?.score ?? null;
  const resumeUploaded = Boolean(profile?.resume_summary?.uploaded);
  const resumeParsed = Boolean(profile?.resume_summary?.parsed || (profile?.unified_skills?.length || 0) > 0);
  const githubConnected = Boolean(profile?.github_summary?.connected);
  const leetcodeConnected = Boolean(profile?.leetcode_summary?.connected || (profile?.leetcode_summary?.total_solved ?? 0) > 0);
  const hackerrankConnected = Boolean(profile?.hackerrank_summary?.connected || (profile?.hackerrank_summary?.total_solved ?? 0) > 0);

  // Real Career Readiness Score (computed from available profile + skill gap + interview avg)
  const careerReadinessScore = useMemo(() => {
    const parts = [];
    if (typeof completenessScore === "number") parts.push(completenessScore);
    if (typeof skillGap?.readiness_score === "number") {
      parts.push(skillGap.readiness_score <= 1 ? Math.round(skillGap.readiness_score * 100) : Math.round(skillGap.readiness_score));
    }
    const scoredSessions = sessions.filter((s) => typeof s.overall_score === "number");
    if (scoredSessions.length > 0) {
      const avg10 = scoredSessions.reduce((acc, s) => acc + s.overall_score, 0) / scoredSessions.length;
      parts.push(Math.round(avg10 * 10));
    }
    if (parts.length === 0) return null;
    return Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
  }, [completenessScore, skillGap, sessions]);

  // Merge real backend session & question dates into CareerVerse Activity
  const backendExtraActivities = useMemo(() => {
    const items = [];
    sessions.forEach((s) => {
      const ts = s.completed_at || s.created_at;
      if (!ts) return;
      const d = getLocalDateString(new Date(ts));
      items.push({
        id: `sess_${s.session_id}`,
        date: d,
        timestamp: ts,
        type: classifyInterviewCategory(s) === "dsa" ? "dsa" : "interview",
        title: `Completed ${s.role || "Technical"} Interview`,
        detail: typeof s.overall_score === "number" ? `Score: ${Math.round(s.overall_score * 10)}%` : s.interview_mode || "Interview",
        href: "/question-bank",
      });
    });
    questionHistory.forEach((q, idx) => {
      if (!q.created_at) return;
      const d = getLocalDateString(new Date(q.created_at));
      items.push({
        id: `qh_${q.question_id || q.id || idx}`,
        date: d,
        timestamp: q.created_at,
        type: String(q.interview_mode || "").toLowerCase().includes("dsa") ? "dsa" : "interview",
        title: q.topic ? `Practiced ${q.topic}` : "Answered Interview Question",
        detail: q.category || "Interview Practice",
        href: "/question-bank",
      });
    });
    return items;
  }, [sessions, questionHistory]);

  // Performance Overview (Donut) — split across CareerVerse's 3 interview categories: GitHub, Resume, DSA
  const interviewCategoryStats = useMemo(() => {
    const buckets = { github: [], resume: [], dsa: [] };
    sessions.forEach((s) => {
      if (typeof s.overall_score !== "number") return;
      const pct = Math.min(100, Math.round(s.overall_score <= 10 ? s.overall_score * 10 : s.overall_score));
      const cat = classifyInterviewCategory(s);
      if (buckets[cat]) buckets[cat].push(pct);
    });
    const out = [];
    if (buckets.github.length > 0) {
      out.push({ label: "GitHub Interview", pct: Math.round(buckets.github.reduce((a, b) => a + b, 0) / buckets.github.length), icon: GitBranch });
    }
    if (buckets.resume.length > 0) {
      out.push({ label: "Resume Interview", pct: Math.round(buckets.resume.reduce((a, b) => a + b, 0) / buckets.resume.length), icon: FileText });
    }
    if (buckets.dsa.length > 0) {
      out.push({ label: "DSA Interview", pct: Math.round(buckets.dsa.reduce((a, b) => a + b, 0) / buckets.dsa.length), icon: Code2 });
    }
    return out;
  }, [sessions]);

  const interviewOverallAvg = useMemo(() => {
    if (interviewCategoryStats.length === 0) return null;
    return Math.round(
      interviewCategoryStats.reduce((sum, s) => sum + s.pct, 0) / interviewCategoryStats.length
    );
  }, [interviewCategoryStats]);

  const interviewTrendPoints = useMemo(() => {
    return sessions
      .filter((s) => typeof s.overall_score === "number" && (s.completed_at || s.created_at))
      .slice()
      .sort((a, b) => new Date(a.completed_at || a.created_at) - new Date(b.completed_at || b.created_at))
      .slice(-8)
      .map((s) => {
        const d = new Date(s.completed_at || s.created_at);
        const pct = Math.min(100, Math.round(s.overall_score <= 10 ? s.overall_score * 10 : s.overall_score));
        return {
          label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
          score: pct,
          role: s.role || s.interview_mode || "Interview",
        };
      });
  }, [sessions]);

  // CareerVerse AI Track Performance ONLY (DSA, Resume Interview, GitHub Interview — excludes LeetCode/HackerRank)
  const careerVerseTrackStats = useMemo(() => {
    const dsaScores = [];
    const resumeScores = [];
    const githubScores = [];

    sessions.forEach((s) => {
      if (typeof s.overall_score !== "number") return;
      const pct = Math.min(100, Math.round(s.overall_score <= 10 ? s.overall_score * 10 : s.overall_score));
      const mode = `${s.interview_mode || ""} ${s.category || ""}`.toLowerCase();
      if (mode.includes("dsa") || mode.includes("coding") || mode.includes("algo")) dsaScores.push(pct);
      else if (mode.includes("resume") || mode.includes("project")) resumeScores.push(pct);
      else if (mode.includes("github") || mode.includes("repo") || mode.includes("codebase")) githubScores.push(pct);
    });

    const avg = (arr) => (arr.length > 0 ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0);
    return [
      { label: "DSA", pct: avg(dsaScores), count: dsaScores.length, color: "#2563eb" },
      { label: "Resume Interview", pct: avg(resumeScores), count: resumeScores.length, color: "#7c3aed" },
      { label: "GitHub Interview", pct: avg(githubScores), count: githubScores.length, color: "#10b981" },
    ];
  }, [sessions]);

  // Candidate Stronger Areas & Weaker Areas derived from per-topic/domain interview performance & skill intelligence
  const { strongerAreas, weakerAreas } = useMemo(() => {
    const strong = [];
    const weak = [];

    // 1. Per-topic / per-domain performance from evaluated interview questions
    const topicBuckets = new Map();
    questionHistory.forEach((q) => {
      if (typeof q.score !== "number") return;
      const topicName = (q.topic || q.category || "").trim();
      if (!topicName) return;
      const pct = Math.min(100, Math.round(q.score <= 10 ? q.score * 10 : q.score));
      const catLabel =
        classifyInterviewCategory(q) === "dsa"
          ? "DSA Interview"
          : classifyInterviewCategory(q) === "resume"
          ? "Resume Interview"
          : "GitHub Interview";
      const key = topicName.toLowerCase();
      if (!topicBuckets.has(key)) {
        topicBuckets.set(key, { name: topicName, catLabel, scores: [] });
      }
      topicBuckets.get(key).scores.push(pct);
    });

    topicBuckets.forEach((bucket) => {
      const avg = Math.round(bucket.scores.reduce((a, b) => a + b, 0) / bucket.scores.length);
      const countLabel = `${bucket.scores.length} ${bucket.scores.length === 1 ? "question" : "questions"}`;
      if (avg >= 70) {
        strong.push({ name: bucket.name, detail: `${bucket.catLabel} • ${avg}% (${countLabel})`, score: avg });
      } else {
        weak.push({ name: bucket.name, detail: `${bucket.catLabel} • ${avg}% (${countLabel})`, score: avg, to: "/ai/interview" });
      }
    });

    // 2. Track-level averages from GitHub / Resume / DSA interviews
    careerVerseTrackStats.forEach((t) => {
      if (t.count === 0) return;
      if (t.pct >= 70) {
        strong.push({ name: `CareerVerse ${t.label}`, detail: `${t.pct}% avg across ${t.count} round(s)`, score: t.pct });
      } else {
        weak.push({ name: `CareerVerse ${t.label}`, detail: `${t.pct}% avg across ${t.count} round(s)`, score: t.pct, to: "/ai/interview" });
      }
    });

    // 3. Verified Skill Intelligence strengths & gaps
    const skillsList = Array.isArray(skillGap?.skills) ? skillGap.skills : [];
    skillsList.forEach((sk) => {
      if (sk.status === "strong" && !strong.some((s) => s.name.toLowerCase() === sk.name.toLowerCase())) {
        strong.push({ name: sk.name, detail: `${sk.category} • ${sk.proficiency ?? 80}%`, score: sk.proficiency ?? 80 });
      } else if ((sk.status === "verified_gap" || sk.status === "needs_assessment") && !weak.some((w) => w.name.toLowerCase() === sk.name.toLowerCase())) {
        weak.push({
          name: sk.name,
          detail: `${sk.category} • Verified Gap`,
          score: sk.proficiency ?? 0,
          to: "/skill-gap",
        });
      }
    });

    return {
      strongerAreas: strong.sort((a, b) => b.score - a.score).slice(0, 6),
      weakerAreas: weak.sort((a, b) => a.score - b.score).slice(0, 6),
    };
  }, [questionHistory, careerVerseTrackStats, skillGap]);

  // Skill Readiness (Card 2) — entire knowledge graph categories when available, else top skills
  const skillReadinessRows = useMemo(() => {
    if (Array.isArray(skillGap?.category_summary) && skillGap.category_summary.length > 0) {
      const activeCats = skillGap.category_summary.filter((c) => c.skill_count > 0 || c.avg_proficiency > 0);
      const sourceCats = activeCats.length >= 3 ? activeCats : skillGap.category_summary.slice(0, 6);
      return sourceCats.slice(0, 6).map((c) => ({
        name: c.short_label || c.category,
        pct: c.avg_proficiency || 0,
        target: c.target_proficiency || 80,
        tone: c.avg_proficiency >= 75 ? "#2563eb" : "#7c3aed",
      }));
    }
    const matched = Array.isArray(skillGap?.matched_skills) ? skillGap.matched_skills : [];
    const partial = Array.isArray(skillGap?.partial_skills) ? skillGap.partial_skills : [];
    const missing = Array.isArray(skillGap?.missing_skills) ? skillGap.missing_skills : [];
    const rows = [];

    matched.slice(0, 3).forEach((s) => {
      const name = typeof s === "string" ? s : s.name || s.skill;
      if (name) rows.push({ name, pct: typeof s.proficiency === "number" ? s.proficiency : 85, tone: "#2563eb" });
    });
    partial.slice(0, 2).forEach((s) => {
      const name = typeof s === "string" ? s : s.name || s.skill;
      if (name) rows.push({ name, pct: typeof s.proficiency === "number" ? s.proficiency : 55, tone: "#7c3aed" });
    });
    if (rows.length < 4) {
      missing.slice(0, 4 - rows.length).forEach((s) => {
        const name = typeof s === "string" ? s : s.name || s.skill;
        if (name) rows.push({ name, pct: 25, tone: "#f59e0b" });
      });
    }
    if (rows.length === 0 && Array.isArray(profile?.unified_skills)) {
      profile.unified_skills.slice(0, 4).forEach((s) => {
        const name = typeof s === "string" ? s : s.name || s.skill;
        if (name) rows.push({ name, pct: 75, tone: "#2563eb" });
      });
    }
    return rows.slice(0, 6);
  }, [skillGap, profile]);

  // Learning Progress (Card 3) — from real roadmap + teachingProgress
  const learningStats = useMemo(() => {
    const stages = Array.isArray(roadmap?.stages)
      ? roadmap.stages
      : Array.isArray(roadmap?.milestones)
      ? roadmap.milestones
      : [];
    const completed = stages.filter((m) => m.completed || m.status === "completed").length;
    const total = stages.length;
    const completionPct =
      typeof roadmap?.completion_percentage === "number"
        ? Math.round(roadmap.completion_percentage)
        : total > 0
        ? Math.round((completed / total) * 100)
        : null;
    const currentStage =
      stages.find((m) => !m.completed && m.status !== "completed")?.title ||
      teachingProgress?.current_topic ||
      null;

    return {
      completionPct,
      completed,
      total,
      currentStage,
      streak: activityMetrics.streak || 0,
    };
  }, [roadmap, teachingProgress, activityMetrics.streak]);

  // Combined Chronological Recent Activity (real records only)
  const recentActivityItems = useMemo(() => {
    const combined = [...(activityMetrics.recentActivities || []), ...backendExtraActivities];
    const seen = new Set();
    const deduped = [];
    for (const item of combined) {
      const key = item.id || `${item.date}_${item.title}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(item);
    }
    return deduped
      .sort((a, b) => new Date(b.timestamp || b.date || 0) - new Date(a.timestamp || a.date || 0))
      .slice(0, 5);
  }, [activityMetrics.recentActivities, backendExtraActivities]);

  // Personalized Next Best Action (from real gaps / profile / evaluations)
  const nextBestAction = useMemo(() => {
    const missing = Array.isArray(skillGap?.missing_skills) ? skillGap.missing_skills : [];
    if (!resumeUploaded) {
      return {
        action: "Upload & Analyze Your Resume",
        priority: "High Priority",
        reason: "Your resume is not yet uploaded. Grounding your profile unlocks accurate skill-gap and interview calibration.",
        ctaLabel: "Upload Resume",
        to: "/resume",
      };
    }
    if (missing.length > 0) {
      const topGap = typeof missing[0] === "string" ? missing[0] : missing[0].name || missing[0].skill;
      return {
        action: `Close Skill Gap: ${topGap}`,
        priority: "High Priority",
        reason: `Your target role analysis flagged ${topGap} as a missing requirement based on your current evidence.`,
        ctaLabel: "Start Learning",
        to: "/career-roadmap",
      };
    }
    if (sessions.length === 0) {
      return {
        action: "Complete Your First Mock Interview",
        priority: "Recommended",
        reason: "You haven't completed an evaluated interview round yet. Practice with Cyra to benchmark your readiness.",
        ctaLabel: "Start Interview",
        to: "/ai/interview",
      };
    }
    return {
      action: "Review Interview Feedback & Target Weak Areas",
      priority: "Keep Momentum",
      reason: `You have ${sessions.length} recorded interview ${sessions.length === 1 ? "session" : "sessions"}. Inspect evaluations and refine weaker topics.`,
      ctaLabel: "View Feedback",
      to: "/question-bank",
    };
  }, [resumeUploaded, skillGap, sessions.length]);

  // Integrated Search Results (skills, roles, routes)
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const pool = [
      ...SIDEBAR_PRIMARY.map((i) => ({ label: i.label, sub: "Workspace", to: i.href })),
      ...SIDEBAR_SECONDARY.map((i) => ({ label: i.label, sub: "Account", to: i.href })),
      ...(profile?.unified_skills || []).slice(0, 12).map((s) => {
        const name = typeof s === "string" ? s : s.name || s.skill;
        return { label: name, sub: "Verified Skill → Skill Gap", to: "/skill-gap" };
      }),
      ...(skillGap?.target_role ? [{ label: skillGap.target_role, sub: "Target Role", to: "/career-discovery" }] : []),
    ];
    return pool.filter((item) => item.label && item.label.toLowerCase().includes(q)).slice(0, 6);
  }, [searchQuery, profile, skillGap]);

  const connectionStatuses = [
    {
      label: "Profile Completion",
      status: completenessScore !== null ? `${completenessScore}%` : "Pending",
      ok: (completenessScore ?? 0) >= 60,
      to: "/profile",
      icon: User,
    },
    {
      label: "Resume Analysis",
      status: resumeParsed ? "Analyzed" : resumeUploaded ? "Pending" : "Not Connected",
      ok: resumeParsed,
      to: "/resume",
      icon: FileText,
    },
    {
      label: "GitHub",
      status: githubConnected ? "Connected" : "Not Connected",
      ok: githubConnected,
      to: "/resume",
      icon: GitBranch,
    },
    {
      label: "LeetCode",
      status: leetcodeConnected ? "Connected" : "Not Connected",
      ok: leetcodeConnected,
      to: "/resume",
      icon: Code2,
    },
    {
      label: "HackerRank",
      status: hackerrankConnected ? "Connected" : "Not Connected",
      ok: hackerrankConnected,
      to: "/resume",
      icon: Layers,
    },
  ];

  return (
    <div className="cvd-shell" data-testid="dashboard-page">
      {/* ── SECTION A: DEEP NAVY SIDEBAR ────────────────────────────────── */}
      <aside className={`cvd-sidebar ${sidebarCollapsed ? "collapsed" : ""} ${mobileSidebarOpen ? "open" : ""}`} aria-label="Dashboard Sidebar">
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <Link to="/dashboard" className="cvd-brand">
              <CareerVerseLogo size={32} />
              <span>CareerVerse AI</span>
            </Link>
            <button
              type="button"
              className="cvd-sidebar-toggle-btn"
              data-testid="sidebar-collapse-btn"
              onClick={() => (mobileSidebarOpen ? setMobileSidebarOpen(false) : toggleSidebarCollapsed())}
              aria-label="Collapse Sidebar"
              title="Toggle sidebar"
            >
              <PanelLeft size={16} />
            </button>
          </div>

          <nav className="cvd-nav-list">
            {SIDEBAR_PRIMARY.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.label}
                  to={item.href}
                  end={item.href === "/dashboard"}
                  className={({ isActive }) => `cvd-nav-item ${isActive ? "active" : ""}`}
                  onClick={() => setMobileSidebarOpen(false)}
                >
                  <Icon size={17} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="cvd-nav-divider" />

          <nav className="cvd-nav-list">
            {SIDEBAR_SECONDARY.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.label}
                  to={item.href}
                  className={({ isActive }) => `cvd-nav-item ${isActive ? "active" : ""}`}
                  onClick={() => setMobileSidebarOpen(false)}
                >
                  <Icon size={17} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Bottom: Meet Cyra Companion Card */}
        <div className="cvd-cyra-card">
          <CyraMascot size={76} style={{ margin: "0 auto", display: "block" }} />
          <h4>Meet Cyra</h4>
          <p>Your AI Career Companion</p>
          <button
            type="button"
            className="cvd-cyra-btn"
            onClick={() => setCyraOpen(true)}
            data-testid="chat-with-cyra-btn"
          >
            Chat with Cyra <ArrowRight size={13} />
          </button>
        </div>
      </aside>

      {/* ── MAIN SCROLLABLE COLUMN ──────────────────────────────────────── */}
      <div className="cvd-main">
        {/* SECTION B: TOP HEADER */}
        <header className="cvd-topbar">
          <div className="cvd-topbar-left">
            {sidebarCollapsed && (
              <button
                type="button"
                className="cvd-topbar-toggle-btn"
                data-testid="sidebar-expand-btn"
                onClick={toggleSidebarCollapsed}
                aria-label="Open Sidebar"
                title="Open sidebar"
              >
                <PanelLeft size={16} />
              </button>
            )}
            <button
              type="button"
              className="cvd-mobile-menu-btn"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open Navigation"
            >
              <Menu size={18} />
            </button>
            <h1 className="cvd-page-title">Dashboard</h1>
          </div>

          <div className="cvd-search-wrap">
            <Search
              size={15}
              color="var(--cvd-text-muted)"
              style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)" }}
            />
            <input
              type="text"
              className="cvd-search-input"
              placeholder="Search anything (skills, roles, interviews...)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search CareerVerse"
            />
            {searchResults.length > 0 && (
              <div className="cvd-search-dropdown">
                {searchResults.map((res, idx) => (
                  <button
                    key={`${res.label}-${idx}`}
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      navigate(res.to);
                    }}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      padding: "8px 10px",
                      border: "none",
                      borderRadius: "8px",
                      background: "transparent",
                      color: "var(--cvd-text)",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "0.82rem",
                    }}
                  >
                    <strong>{res.label}</strong>
                    <span style={{ color: "var(--cvd-text-muted)", fontSize: "0.74rem" }}>{res.sub}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="cvd-topbar-actions">
            <button
              type="button"
              data-testid="global-theme-toggle"
              onClick={toggleTheme}
              className="cvd-icon-btn"
              aria-label={`Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`}
              title={`Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`}
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen(!notifOpen)}
              className="cvd-icon-btn"
              aria-label="Notifications"
            >
              <Bell size={16} />
            </button>

            {notifOpen && (
              <div
                style={{
                  position: "absolute",
                  top: 44,
                  right: 44,
                  width: 280,
                  background: "var(--cvd-surface)",
                  border: "1px solid var(--cvd-border-strong)",
                  borderRadius: "12px",
                  padding: "12px",
                  boxShadow: "var(--cvd-shadow-md)",
                  zIndex: 50,
                  fontSize: "0.8rem",
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: "6px" }}>Insights &amp; Status</div>
                <div style={{ color: "var(--cvd-text-secondary)" }}>{nextBestAction.action}</div>
              </div>
            )}

            <button
              type="button"
              onClick={() => navigate("/profile")}
              className="cvd-avatar-btn"
              title="Open Profile"
            >
              {userInitial}
            </button>
          </div>
        </header>

        {/* SINGLE VERTICALLY SCROLLABLE DASHBOARD BODY */}
        <main className="cvd-content">
          {/* SECTION C: PERSONALIZED WELCOME BANNER */}
          <section className="cvd-welcome">
            <div className="cvd-welcome-left">
              <div className="cvd-welcome-avatar">{userInitial}</div>
              <div>
                <h2 style={{ margin: "0 0 4px", fontSize: "1.35rem", fontWeight: 800 }}>
                  Welcome back, <span style={{ color: "var(--cvd-violet)" }}>{firstName}!</span> 👋
                </h2>
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--cvd-text-secondary)" }}>
                  Continue your career journey and get closer to your goal.
                </p>
              </div>
            </div>

            <div className="cvd-readiness-box">
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: "50%",
                  background: "var(--cvd-accent-soft)",
                  color: "var(--cvd-violet)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Target size={20} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "5px" }}>
                  <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--cvd-text-muted)" }}>
                    Career Readiness Score
                  </span>
                  <span
                    style={{
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: "999px",
                      background: careerReadinessScore >= 80 ? "rgba(16, 185, 129, 0.14)" : "var(--cvd-accent-soft)",
                      color: careerReadinessScore >= 80 ? "#10b981" : "var(--cvd-blue)",
                    }}
                  >
                    {computeReadinessBadge(careerReadinessScore)}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <strong style={{ fontSize: "1.2rem", fontWeight: 800 }}>
                    {loading ? "…" : careerReadinessScore !== null ? `${careerReadinessScore}%` : "N/A"}
                  </strong>
                  <div style={{ flex: 1, height: 7, borderRadius: 999, background: "var(--cvd-border-strong)", overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${careerReadinessScore ?? 0}%`,
                        height: "100%",
                        background: "linear-gradient(90deg, #2563eb, #7c3aed)",
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION D: PROFILE CONNECTION STATUS */}
          <section className="cvd-status-strip" aria-label="Profile Connection Status">
            {connectionStatuses.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.label} to={item.to} className="cvd-status-item">
                  <div style={{ display: "flex", alignItems: "center", gap: "9px", minWidth: 0 }}>
                    <Icon size={16} color="var(--cvd-blue)" style={{ flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "0.72rem", color: "var(--cvd-text-muted)", fontWeight: 600 }}>
                        {item.label}
                      </div>
                      <div style={{ fontSize: "0.8rem", fontWeight: 700, color: item.ok ? "#10b981" : "var(--cvd-text-secondary)" }}>
                        {item.status}
                      </div>
                    </div>
                  </div>
                  {item.ok ? (
                    <CheckCircle2 size={15} color="#10b981" style={{ flexShrink: 0 }} />
                  ) : (
                    <AlertCircle size={15} color="var(--cvd-text-muted)" style={{ flexShrink: 0 }} />
                  )}
                </Link>
              );
            })}
          </section>

          {/* SECTION 4: CAREERVERSE ACTIVITY (HEATMAP, RING, STREAKS, BADGES) */}
          <CareerVerseActivityCard extraActivities={backendExtraActivities} />

          {/* SECTION 5A: INTERVIEW PERFORMANCE DONUT + SCORE TREND LINE */}
          <section className="cvd-charts-2col" data-testid="interview-charts-section">
            <div className="cvd-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 800 }}>Interview Performance</h3>
                  <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "var(--cvd-text-muted)" }}>
                    Breakdown across GitHub, Resume, and DSA interviews.
                  </p>
                </div>
                <Link to="/ai/interview" style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--cvd-blue)", textDecoration: "none" }}>
                  Practice →
                </Link>
              </div>
              <InterviewDonutChart items={interviewCategoryStats} avgScore={interviewOverallAvg} />
            </div>

            <div className="cvd-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 800 }}>Interview Score Trend</h3>
                  <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "var(--cvd-text-muted)" }}>
                    Score progression across your evaluated sessions.
                  </p>
                </div>
                <Link to="/question-bank?view=sessions" style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--cvd-blue)", textDecoration: "none" }}>
                  Sessions →
                </Link>
              </div>
              <InterviewTrendLineChart points={interviewTrendPoints} />
            </div>
          </section>

          {/* SECTION 5B: SKILL READINESS RADAR + DSA BAR CHART + LEARNING PROGRESS */}
          <section className="cvd-perf-grid" data-testid="skill-dsa-learning-section">
            {/* Card 1: Skill Readiness (Radar + Compact List) */}
            <div className="cvd-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                <h3 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 800 }}>Skill Readiness</h3>
                <Link to="/skill-gap" style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--cvd-blue)", textDecoration: "none" }}>
                  Analyze →
                </Link>
              </div>
              <SkillRadarChart skills={skillReadinessRows} />
              {skillReadinessRows.length > 0 && (
                <div style={{ marginTop: "10px", display: "flex", flexDirection: "column", gap: "6px" }}>
                  {skillReadinessRows.map((sk) => (
                    <div key={sk.name} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", paddingTop: "5px", borderTop: "1px solid var(--cvd-border)" }}>
                      <span style={{ fontWeight: 600 }}>{sk.name}</span>
                      <span style={{ color: sk.pct >= 75 ? "#10b981" : "#f59e0b", fontWeight: 700 }}>
                        {sk.pct}% / 85%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Card 2: CareerVerse AI Performance (DSA, Resume Interview, GitHub Interview) */}
            <div className="cvd-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <h3 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 800 }}>CareerVerse AI Performance</h3>
                <Link to="/ai/interview" style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--cvd-blue)", textDecoration: "none" }}>
                  Practice →
                </Link>
              </div>
              <CareerVerseTracksBarChart tracks={careerVerseTrackStats} />
            </div>

            {/* Card 3: Learning Progress */}
            <div className="cvd-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <h3 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 800 }}>Learning Progress</h3>
                <Link to="/career-roadmap" style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--cvd-blue)", textDecoration: "none" }}>
                  Roadmap →
                </Link>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "14px" }}>
                <div>
                  <div style={{ fontSize: "1.55rem", fontWeight: 800 }}>
                    {learningStats.completionPct !== null ? `${learningStats.completionPct}%` : "Not started"}
                  </div>
                  <div style={{ fontSize: "0.76rem", color: "var(--cvd-text-muted)" }}>
                    Roadmap Completion
                  </div>
                </div>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "7px 11px",
                    borderRadius: "10px",
                    background: "rgba(16, 185, 129, 0.12)",
                    color: "#10b981",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                  }}
                >
                  <Flame size={15} /> {learningStats.streak} Days Streak
                </div>
              </div>
              <div style={{ height: 8, borderRadius: 999, background: "var(--cvd-border-strong)", overflow: "hidden", marginBottom: "12px" }}>
                <div
                  style={{
                    width: `${learningStats.completionPct ?? 0}%`,
                    height: "100%",
                    background: "linear-gradient(90deg, #2563eb, #7c3aed)",
                  }}
                />
              </div>
              <div style={{ fontSize: "0.8rem", color: "var(--cvd-text-secondary)" }}>
                {learningStats.total > 0
                  ? `${learningStats.completed} of ${learningStats.total} milestones completed`
                  : "Visit Learning Roadmap to generate your milestones."}
                {learningStats.currentStage ? ` • Next: ${learningStats.currentStage}` : ""}
              </div>
            </div>
          </section>

          {/* SECTION 5C: STRONGER AREAS & WEAKER AREAS */}
          <section className="cvd-charts-2col" data-testid="stronger-weaker-areas-section">
            <div className="cvd-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 800, color: "#10b981" }}>Stronger Areas</h3>
                  <p style={{ margin: "2px 0 0", fontSize: "0.76rem", color: "var(--cvd-text-muted)" }}>
                    High-performing CareerVerse interview tracks and verified strong skills.
                  </p>
                </div>
                <CheckCircle2 size={18} color="#10b981" />
              </div>
              {strongerAreas.length === 0 ? (
                <div style={{ padding: "14px 0", fontSize: "0.82rem", color: "var(--cvd-text-muted)" }}>
                  No stronger areas identified yet. Complete CareerVerse interviews or skill assessments to surface your strengths.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {strongerAreas.map((item) => (
                    <div
                      key={item.name}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "9px 12px",
                        borderRadius: "9px",
                        background: "rgba(16, 185, 129, 0.08)",
                        border: "1px solid rgba(16, 185, 129, 0.22)",
                        fontSize: "0.82rem",
                      }}
                    >
                      <div>
                        <strong style={{ color: "var(--cvd-text)" }}>{item.name}</strong>
                        <div style={{ fontSize: "0.74rem", color: "var(--cvd-text-muted)" }}>{item.detail}</div>
                      </div>
                      <span style={{ fontWeight: 800, color: "#10b981" }}>{item.score}%</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="cvd-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 800, color: "#f59e0b" }}>Weaker Areas</h3>
                  <p style={{ margin: "2px 0 0", fontSize: "0.76rem", color: "var(--cvd-text-muted)" }}>
                    Lower-scoring interview rounds and verified skill gaps to prioritize.
                  </p>
                </div>
                <AlertCircle size={18} color="#f59e0b" />
              </div>
              {weakerAreas.length === 0 ? (
                <div style={{ padding: "14px 0", fontSize: "0.82rem", color: "var(--cvd-text-muted)" }}>
                  No weaker areas flagged yet. Run Skill Gap Analysis or complete CareerVerse interviews to identify focus areas.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {weakerAreas.map((item) => (
                    <Link
                      key={item.name}
                      to={item.to || "/skill-gap"}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "9px 12px",
                        borderRadius: "9px",
                        background: "rgba(245, 158, 11, 0.08)",
                        border: "1px solid rgba(245, 158, 11, 0.25)",
                        fontSize: "0.82rem",
                        textDecoration: "none",
                        color: "inherit",
                      }}
                    >
                      <div>
                        <strong style={{ color: "var(--cvd-text)" }}>{item.name}</strong>
                        <div style={{ fontSize: "0.74rem", color: "var(--cvd-text-muted)" }}>{item.detail}</div>
                      </div>
                      <span style={{ fontWeight: 700, color: "#f59e0b", fontSize: "0.76rem" }}>Improve →</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* SECTION 6 & 7: RECENT ACTIVITY + NEXT BEST ACTION */}
          <section className="cvd-bottom-grid">
            {/* Recent Activity */}
            <div className="cvd-card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 800 }}>Recent Activity</h3>
                  <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "var(--cvd-text-muted)" }}>
                    Your latest recorded actions on CareerVerse AI.
                  </p>
                </div>
                <Link to="/question-bank" style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--cvd-blue)", textDecoration: "none" }}>
                  View All Activity →
                </Link>
              </div>

              {recentActivityItems.length === 0 ? (
                <div style={{ padding: "18px 0", fontSize: "0.84rem", color: "var(--cvd-text-muted)" }}>
                  No recorded activity yet. Complete a DSA problem, mock interview, or roadmap milestone to build your timeline.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {recentActivityItems.map((act, idx) => (
                    <Link
                      key={act.id || idx}
                      to={act.href || "/question-bank"}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                        padding: "10px 12px",
                        borderRadius: "10px",
                        background: "var(--cvd-surface-subtle)",
                        border: "1px solid var(--cvd-border)",
                        textDecoration: "none",
                        color: "inherit",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                        <Clock size={15} color="var(--cvd-violet)" style={{ flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: "0.84rem", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {act.title}
                          </div>
                          {act.detail && (
                            <div style={{ fontSize: "0.74rem", color: "var(--cvd-text-muted)" }}>
                              {act.detail}
                            </div>
                          )}
                        </div>
                      </div>
                      <span style={{ fontSize: "0.72rem", color: "var(--cvd-text-muted)", flexShrink: 0 }}>
                        {act.date || ""}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Next Best Action */}
            <div className="cvd-nba-card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Sparkles size={18} />
                  <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 800 }}>Next Best Action</h3>
                </div>
                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: 700,
                    padding: "3px 9px",
                    borderRadius: "999px",
                    background: "rgba(255, 255, 255, 0.2)",
                  }}
                >
                  {nextBestAction.priority}
                </span>
              </div>
              <p style={{ margin: "0 0 14px", fontSize: "0.8rem", opacity: 0.9 }}>
                A personalized recommendation to stay on track.
              </p>

              <div
                style={{
                  background: "rgba(255, 255, 255, 0.14)",
                  border: "1px solid rgba(255, 255, 255, 0.22)",
                  borderRadius: "12px",
                  padding: "14px",
                  marginBottom: "14px",
                }}
              >
                <div style={{ fontWeight: 800, fontSize: "0.95rem", marginBottom: "5px" }}>
                  {nextBestAction.action}
                </div>
                <div style={{ fontSize: "0.8rem", lineHeight: 1.5, opacity: 0.95 }}>
                  {nextBestAction.reason}
                </div>
              </div>

              <Link
                to={nextBestAction.to}
                style={{
                  width: "100%",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "7px",
                  padding: "10px 16px",
                  borderRadius: "9px",
                  background: "#ffffff",
                  color: "#4f46e5",
                  fontWeight: 800,
                  fontSize: "0.86rem",
                  textDecoration: "none",
                  boxSizing: "border-box",
                }}
              >
                {nextBestAction.ctaLabel} <ArrowRight size={15} />
              </Link>
            </div>
          </section>
        </main>
      </div>

      {/* Live Cyra AI Companion Drawer */}
      <CyraAssistantDrawer
        isOpen={cyraOpen}
        onClose={() => setCyraOpen(false)}
        candidateName={firstName}
      />
    </div>
  );
}
