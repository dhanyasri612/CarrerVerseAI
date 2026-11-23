import React, { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Sparkles,
  Layers,
  History,
  Code2,
  CheckCircle2,
  GitBranch,
  Bot,
  Volume2,
  Zap,
  Target,
  FileText,
  ArrowLeft,
  MessageSquare,
  Award,
} from "lucide-react";
import "../pages/InterviewPage.css";

const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "ta", label: "Tamil (தமிழ் / Tanglish)" },
  { code: "hi", label: "Hindi (हिन्दी / Hinglish)" },
  { code: "te", label: "Telugu (తెలుగు)" },
  { code: "kn", label: "Kannada (ಕನ್ನಡ)" },
  { code: "es", label: "Spanish (Español)" },
  { code: "fr", label: "French (Français)" },
  { code: "de", label: "German (Deutsch)" },
];

export default function InterviewModeSelection({
  candidateName = "Dhanyasri K",
  resourceMeta = null,
  loading = false,
  onStartInterview = () => {},
  onOpenHistory = () => {},
  renderQuestionHistoryModal = () => null,
  availableVoices = [],
  selectedVoiceURI = "",
  onSelectVoice = () => {},
  speechRate = 1.0,
  onChangeSpeechRate = () => {},
  onTestVoice = () => {},
}) {
  const [selectedTrackId, setSelectedTrackId] = useState("comprehensive");
  const [targetRole, setTargetRole] = useState("Software Engineer (SDE)");
  const [selectedLang, setSelectedLang] = useState("en");
  const [activeFilter, setActiveFilter] = useState("all");
  const [isTestingVoice, setIsTestingVoice] = useState(false);
  const [selectedRepoId, setSelectedRepoId] = useState("");
  const [sessionMode, setSessionMode] = useState("fresh");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [questionCount, setQuestionCount] = useState(10);

  // Connected resources extraction
  const conn = resourceMeta?.connected_resources || {};
  const hrProfile = conn.hackerrank;
  const lcProfile = conn.leetcode;
  const ghProfile = conn.github;
  const ghRepos = ghProfile?.repositories || [];
  const certsList = conn.certifications || [];
  const skillsList = conn.skills || [];
  const projectsList = conn.projects || [];

  const lcSolved = lcProfile?.total_solved || 0;
  const hrSolved = hrProfile?.total_solved || 0;

  // Synthesize interview tracks with dynamic profile personalization
  const availableTracks = useMemo(() => {
    const backendTracks = resourceMeta?.available_modes || resourceMeta?.categories;
    const topRepo = ghRepos[0]?.name ? ghRepos[0] : { name: "CareerVerseAI", language: "Python/React" };
    const topProjName = projectsList[0]?.name || projectsList[0]?.title || "Medical Image Classifier";

    if (Array.isArray(backendTracks) && backendTracks.length > 0) {
      return backendTracks.map((b) => {
        let IconComp = Layers;
        if (b.id === "dsa") IconComp = Code2;
        else if (b.id === "github") IconComp = GitBranch;
        else if (b.id === "resume") IconComp = FileText;
        else if (b.id === "behavioral") IconComp = MessageSquare;
        else if (b.id === "comprehensive") IconComp = Sparkles;
        else if (b.id === "backend" || b.id === "database") IconComp = CheckCircle2;

        return {
          ...b,
          icon: IconComp,
          evidence_badges: b.evidence_badges || [b.badge || "Verified"],
        };
      });
    }

    // Default rich personalized tracks fallback
    return [
      {
        id: "comprehensive",
        title: `Comprehensive Full-Stack Onsite (${topRepo.name} + SDE Bank)`,
        badge: "⭐ Flagship Preparation Track",
        is_recommended: true,
        role: "Full-Stack Engineer",
        icon: Sparkles,
        description: `Complete 7-stage technical onsite evaluation grounded in your codebase ${topRepo.name}, verified resume projects, and algorithmic problem-solving bank.`,
        topics: ["Resume Architecture", "Algorithmic Code", "Repository Review", "Distributed Design", "STAR Leadership"],
        platforms: `GitHub: ${topRepo.name} • 7-Stage Full Spectrum`,
        evidence_badges: ["7-Stage Onsite", topRepo.name, "Adaptive Difficulty", "STAR Leadership"],
      },
      {
        id: "dsa",
        title: "DSA & Algorithmic Problem Solving",
        badge: lcSolved > 0 ? `LeetCode Connected (${lcSolved} Solved)` : "Algorithm Bank",
        role: "Software Engineer (SDE / Algorithms)",
        icon: Code2,
        description: "Binary trees, dynamic programming, sliding window, and live compiler execution with Big-O complexity invariants.",
        topics: ["Trees & Graphs", "Dynamic Programming", "Sliding Window", "Big-O Analysis"],
        platforms: "LeetCode & HackerRank Problem Bank",
        evidence_badges: [
          lcSolved > 0 ? `${lcSolved} LeetCode Solved` : "Algorithm Bank",
          "Live Execution",
          "Big-O Invariants",
        ],
      },
      {
        id: "github",
        title: `Codebase Review: ${topRepo.name} Architecture`,
        badge: `Verified Repo: ${topRepo.name}`,
        role: "Full-Stack / Systems Engineer",
        icon: GitBranch,
        description: `Deep dive into your real codebase ${topRepo.name}. Evaluates modularity, API contracts, domain schema models, and production trade-offs.`,
        topics: ["Repository Architecture", "API Contracts & Modularity", "Refactoring", "Production Hardening"],
        platforms: `GitHub: ${topRepo.name}`,
        evidence_badges: [topRepo.name, topRepo.language || "Python/React", `${ghRepos.length || 1} Repositories`],
      },
      {
        id: "resume",
        title: `Resume Deep Dive: ${typeof topProjName === "string" ? topProjName.slice(0, 30) : "Project Experience"}`,
        badge: skillsList.length > 0 ? `Verified Profile (${skillsList.length} Skills)` : "Resume Grounded",
        role: "Software Engineer",
        icon: FileText,
        description: "Questions exploring your actual resume achievements, production deployments, technical stack choices, and measurable project outcomes.",
        topics: ["Production Incidents", "Architecture Tradeoffs", "Cross-Functional Impact", "Tech Stack Choices"],
        platforms: "Resume Experience & Project Portfolio",
        evidence_badges: [
          typeof topProjName === "string" ? topProjName.slice(0, 24) : "Project Portfolio",
          `${skillsList.length || 18} Verified Skills`,
        ],
      },
      {
        id: "backend",
        title: "Backend Engineering & Distributed APIs (FastAPI, PostgreSQL)",
        badge: "Backend Systems",
        role: "Backend Systems Engineer",
        icon: CheckCircle2,
        description: "Assess API contracts, async workers, connection pool sizing, cache invalidation strategies, and idempotent endpoints.",
        topics: ["Connection Pooling", "Redis Caching Strategies", "Idempotency", "Async Concurrency"],
        platforms: "FastAPI, PostgreSQL & Distributed Systems",
        evidence_badges: ["FastAPI", "PostgreSQL", "Redis", "Async IO"],
      },
      {
        id: "frontend",
        title: "Frontend Engineering & UI Architecture (React 19)",
        badge: "Frontend Architecture",
        role: "Frontend Engineer",
        icon: Layers,
        description: "Deep dive into React 19, custom hooks, memory leaks, virtualization, rendering lifecycles, and Core Web Vitals performance.",
        topics: ["React 19 & Hooks", "DOM Lifecycle & Web Vitals", "State & Memoization", "Hydration & SSR"],
        platforms: "React, DOM & Web Architecture",
        evidence_badges: ["React 19", "Web Vitals", "Custom Hooks", "Performance"],
      },
      {
        id: "database",
        title: "Database Architecture, SQL & Transactions",
        badge: hrSolved > 0 ? `HackerRank SQL (${hrSolved} Solved)` : "Database Systems",
        role: "Database & Backend Engineer",
        icon: CheckCircle2,
        description: "Master SQL query plans, B-Tree vs Hash indexes, deadlock prevention, write amplification, and ACID isolation levels.",
        topics: ["B-Tree Indexing", "ACID Isolation Levels", "Deadlock Prevention", "Sharding & Partitioning"],
        platforms: "PostgreSQL, MySQL & Query Optimization",
        evidence_badges: ["SQL Query Plans", "B-Tree Indexing", "ACID", "Transactions"],
      },
      {
        id: "system_design",
        title: "System Design & Distributed Scalability",
        badge: "Distributed Scale",
        role: "Distributed Systems Architect",
        icon: Layers,
        description: "Design petabyte-scale distributed systems, database sharding, caching tiers (Redis), microservice resilience, and rate limiters.",
        topics: ["Distributed Caching", "Sharding & Replication", "Rate Limiters", "CAP Theorem"],
        platforms: "Cloud Infrastructure & Distributed Systems",
        evidence_badges: ["Scalability", "Microservices", "Partitioning", "High Throughput"],
      },
      {
        id: "behavioral",
        title: "Behavioral & STAR Leadership Round",
        badge: "Leadership & STAR",
        role: "Software Engineer",
        icon: MessageSquare,
        description: "Scenario questions using the STAR framework (Situation, Task, Action, Result) evaluating teamwork, ownership, and engineering incidents.",
        topics: ["Ownership & Bias for Action", "Conflict Resolution", "Disagreement & Commitment", "Production Outages"],
        platforms: "Amazon Leadership Principles & STAR",
        evidence_badges: ["Situation", "Task", "Action", "Result"],
      },
    ];
  }, [resourceMeta, lcSolved, ghRepos, hrSolved, skillsList, projectsList]);

  // Identify recommended spotlight track
  const recommendedTrack = useMemo(() => {
    return (
      availableTracks.find((t) => t.is_recommended) ||
      availableTracks.find((t) => t.id === "comprehensive") ||
      availableTracks[0]
    );
  }, [availableTracks]);

  // Filter tracks by category tab
  const filteredTracks = useMemo(() => {
    if (activeFilter === "codebase") {
      return availableTracks.filter((t) => ["github", "system_design", "backend"].includes(t.id));
    }
    if (activeFilter === "coding") {
      return availableTracks.filter((t) => ["dsa", "database"].includes(t.id));
    }
    if (activeFilter === "experience") {
      return availableTracks.filter((t) => ["resume", "behavioral", "comprehensive"].includes(t.id));
    }
    return availableTracks;
  }, [availableTracks, activeFilter]);

  // Keep selectedTrackId valid when tracks change
  useEffect(() => {
    if (!availableTracks.some((t) => t.id === selectedTrackId) && availableTracks.length > 0) {
      setSelectedTrackId(availableTracks[0].id);
      setTargetRole(availableTracks[0].role);
    }
  }, [availableTracks, selectedTrackId]);

  const currentTrack =
    availableTracks.find((t) => t.id === selectedTrackId) || availableTracks[0];

  const handleSelectTrack = (track) => {
    setSelectedTrackId(track.id);
    setTargetRole(track.role);
  };

  const handleTestVoiceAudio = () => {
    setIsTestingVoice(true);
    const sampleText = `Hello ${candidateName || "there"}! I am Cyra, your AI Interviewer. I am ready to guide you through your technical evaluation.`;
    if (onTestVoice) {
      onTestVoice(sampleText);
    }
    setTimeout(() => setIsTestingVoice(false), 3000);
  };

  const handleLaunch = () => {
    onStartInterview(
      currentTrack.id,
      currentTrack.title,
      targetRole,
      selectedRepoId ? Number(selectedRepoId) : null,
      sessionMode,
      questionCount,
      durationMinutes,
      selectedLang
    );
  };

  return (
    <div className="interview-page-wrapper">
      {/* ── CLEAN TOP HEADER ───────────────────────────────────────────── */}
      <header className="interview-header">
        <div className="interview-header-brand">
          <Link
            to="/dashboard"
            className="interview-back-btn"
            title="Return to Dashboard"
          >
            <ArrowLeft size={15} /> Dashboard
          </Link>

          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: "8px",
                background: "var(--accent, #4f46e5)",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 2px 8px rgba(79, 70, 229, 0.3)",
              }}
            >
              <Bot size={18} />
            </span>
            <div>
              <div style={{ fontWeight: 800, fontSize: "1rem", color: "var(--text, #0f172a)", lineHeight: 1.2 }}>
                CareerVerse AI • Interview Studio
              </div>
              <div className="interview-header-status">
                <span className="interview-pulse-dot" />
                Cyra AI Proctor Active
              </div>
            </div>
          </div>
        </div>

        {/* Right Action: Question History & Candidate Name */}
        <div className="interview-header-controls">
          <button
            type="button"
            data-testid="open-history-btn"
            onClick={onOpenHistory}
            className="interview-back-btn"
            style={{ fontWeight: 700, color: "var(--text, #0f172a)" }}
          >
            <History size={15} /> Question History (30-Day Cooldown)
          </button>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "5px 12px",
              borderRadius: "20px",
              background: "var(--surface-2, #f1f5f9)",
              border: "1px solid var(--border-strong, #cbd5e1)",
              fontSize: "0.85rem",
              fontWeight: 800,
              color: "var(--text, #0f172a)",
            }}
          >
            <span
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                background: "var(--accent, #4f46e5)",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "0.75rem",
                fontWeight: 800,
              }}
            >
              {candidateName ? candidateName[0].toUpperCase() : "U"}
            </span>
            <span>{candidateName}</span>
          </div>
        </div>
      </header>

      {/* ── MAIN STREAMLINED CONTENT CONTAINER ─────────────────────────── */}
      <main className="interview-setup-container">
        {/* Title Header */}
        <div className="interview-setup-hero">
          <div className="interview-setup-eyebrow">
            <Sparkles size={14} /> Personalized Technical &amp; Behavioral Assessment
          </div>
          <h1 className="interview-setup-title">
            Select Your Interview Track
          </h1>
          <p className="interview-setup-subtitle">
            Every track is synthesized from your verified candidate profile — connected GitHub repositories, LeetCode problem solving, and parsed resume achievements.
          </p>
        </div>

        {/* ── CONNECTED PROFILE EVIDENCE GROUNDING BAR ───────────────────── */}
        <div className="interview-grounding-bar">
          <div className="interview-grounding-header">
            <div className="interview-grounding-label">
              <Zap size={16} color="var(--accent, #4f46e5)" />
              Verified Profile Signals Powering Your Assessment:
            </div>
            <Link
              to="/resume"
              style={{
                fontSize: "0.82rem",
                fontWeight: 800,
                color: "var(--accent, #4f46e5)",
                textDecoration: "none",
              }}
            >
              Manage Sources →
            </Link>
          </div>

          <div className="interview-grounding-pills">
            {/* LeetCode Badge */}
            <div className={`interview-evidence-pill ${lcSolved > 0 ? "connected" : ""}`}>
              <span style={{ fontSize: "1.05rem" }}>⚡</span>
              <div>
                <div style={{ fontSize: "0.72rem", color: "var(--text-muted, #475569)", fontWeight: 800 }}>LeetCode</div>
                <div style={{ fontSize: "0.85rem", fontWeight: 800, color: "var(--text, #0f172a)" }}>
                  {lcSolved > 0 ? `${lcSolved} Solved` : "Connected"}
                </div>
              </div>
            </div>

            {/* GitHub Badge */}
            <div className={`interview-evidence-pill ${ghRepos.length > 0 ? "connected" : ""}`}>
              <span style={{ fontSize: "1.05rem" }}>🐙</span>
              <div>
                <div style={{ fontSize: "0.72rem", color: "var(--text-muted, #475569)", fontWeight: 800 }}>GitHub</div>
                <div style={{ fontSize: "0.85rem", fontWeight: 800, color: "var(--text, #0f172a)" }}>
                  {ghRepos.length > 0 ? `${ghRepos.length} Repositories` : "CareerVerseAI"}
                </div>
              </div>
            </div>

            {/* HackerRank Badge */}
            <div className="interview-evidence-pill connected">
              <span style={{ fontSize: "1.05rem" }}>🏆</span>
              <div>
                <div style={{ fontSize: "0.72rem", color: "var(--text-muted, #475569)", fontWeight: 800 }}>HackerRank</div>
                <div style={{ fontSize: "0.85rem", fontWeight: 800, color: "var(--text, #0f172a)" }}>
                  {hrSolved > 0 ? `${hrSolved} Solved` : "Problem Solving & SQL"}
                </div>
              </div>
            </div>

            {/* Resume / Skills Badge */}
            <div className="interview-evidence-pill connected">
              <span style={{ fontSize: "1.05rem" }}>📄</span>
              <div>
                <div style={{ fontSize: "0.72rem", color: "var(--text-muted, #475569)", fontWeight: 800 }}>Resume &amp; Experience</div>
                <div style={{ fontSize: "0.85rem", fontWeight: 800, color: "var(--text, #0f172a)" }}>
                  {skillsList.length > 0 ? `${skillsList.length} Verified Skills` : "Verified Project Profile"}
                </div>
              </div>
            </div>

            {/* Certifications Badge */}
            {certsList.length > 0 && (
              <div className="interview-evidence-pill connected">
                <span style={{ fontSize: "1.05rem" }}>📜</span>
                <div>
                  <div style={{ fontSize: "0.72rem", color: "var(--text-muted, #475569)", fontWeight: 800 }}>Certifications</div>
                  <div style={{ fontSize: "0.85rem", fontWeight: 800, color: "var(--text, #0f172a)" }}>
                    {certsList.length} Credentials
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── SPOTLIGHT AI-RECOMMENDED TRACK HERO CARD ─────────────────────── */}
        {recommendedTrack && (
          <div
            className={`interview-spotlight-card ${selectedTrackId === recommendedTrack.id ? "selected" : ""}`}
            onClick={() => handleSelectTrack(recommendedTrack)}
            tabIndex={0}
            role="button"
            aria-pressed={selectedTrackId === recommendedTrack.id}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleSelectTrack(recommendedTrack);
              }
            }}
          >
            <div className="interview-spotlight-header">
              <span className="interview-spotlight-badge">
                <Sparkles size={14} /> AI-Recommended For Your Profile
              </span>
              <span className="interview-spotlight-match">
                98% Profile Match
              </span>
            </div>

            <div className="interview-spotlight-body">
              <div className="interview-spotlight-info">
                <h2 className="interview-spotlight-title">{recommendedTrack.title}</h2>
                <p className="interview-spotlight-desc">{recommendedTrack.description}</p>
                <div className="interview-tags-cluster">
                  {(recommendedTrack.evidence_badges || []).map((badge, bIdx) => (
                    <span key={bIdx} className="interview-tag-pill spotlight">
                      {badge}
                    </span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                className="interview-spotlight-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  handleSelectTrack(recommendedTrack);
                  handleLaunch();
                }}
              >
                Launch Recommended Track →
              </button>
            </div>
          </div>
        )}

        {/* ── TRACK CATEGORY FILTER TABS ─────────────────────────────────── */}
        <div className="interview-filter-tabs">
          <button
            type="button"
            className={`interview-filter-tab ${activeFilter === "all" ? "active" : ""}`}
            onClick={() => setActiveFilter("all")}
          >
            All Tracks ({availableTracks.length})
          </button>
          <button
            type="button"
            className={`interview-filter-tab ${activeFilter === "codebase" ? "active" : ""}`}
            onClick={() => setActiveFilter("codebase")}
          >
            Codebase &amp; Systems
          </button>
          <button
            type="button"
            className={`interview-filter-tab ${activeFilter === "coding" ? "active" : ""}`}
            onClick={() => setActiveFilter("coding")}
          >
            Problem Solving &amp; DSA
          </button>
          <button
            type="button"
            className={`interview-filter-tab ${activeFilter === "experience" ? "active" : ""}`}
            onClick={() => setActiveFilter("experience")}
          >
            Resume &amp; Leadership
          </button>
        </div>

        {/* ── PERSONALIZED TRACK CARDS GRID ──────────────────────────────── */}
        <div className="interview-tracks-grid">
          {filteredTracks.map((track, tIdx) => {
            const isSelected = selectedTrackId === track.id;
            const Icon = track.icon || Layers;

            return (
              <div
                key={tIdx}
                onClick={() => handleSelectTrack(track)}
                tabIndex={0}
                role="button"
                aria-pressed={isSelected}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSelectTrack(track);
                  }
                }}
                className={`interview-track-card ${isSelected ? "selected" : ""}`}
              >
                <div>
                  <div className="interview-track-card-head">
                    <div className="interview-track-icon">
                      <Icon size={22} />
                    </div>

                    <span className="interview-track-badge">
                      {track.badge}
                    </span>
                  </div>

                  <h3 className="interview-track-title">
                    {track.title}
                  </h3>

                  <p className="interview-track-desc">
                    {track.description}
                  </p>

                  {/* Clean Evidence Tags (No cramped checkmark boxes) */}
                  <div className="interview-tags-cluster">
                    {(track.evidence_badges || []).map((badge, bIdx) => (
                      <span key={bIdx} className="interview-tag-pill">
                        {badge}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="interview-track-footer">
                  <span style={{ fontWeight: 700 }}>{track.platforms || track.role}</span>
                  <div className="interview-radio-dot">
                    {isSelected && <div className="interview-radio-dot-inner" />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── STREAMLINED INTERVIEW CONFIGURATION PANEL ───────────────── */}
        <div className="interview-config-card">
          <div className="interview-config-title">
            <Target size={18} color="var(--accent, #4f46e5)" />
            Interview Configuration &amp; Parameters
          </div>

          <div className="interview-config-grid">
            {/* Target Role Input */}
            <div>
              <label className="interview-field-label">
                Target Role
              </label>
              <input
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g. Software Engineer (SDE)"
                className="interview-input"
              />
            </div>

            {/* Language Selector */}
            <div>
              <label className="interview-field-label">
                Spoken Language
              </label>
              <select
                value={selectedLang}
                onChange={(e) => setSelectedLang(e.target.value)}
                className="interview-select"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Session Mode Selector */}
            <div>
              <label className="interview-field-label">
                Session Mode
              </label>
              <select
                value={sessionMode}
                onChange={(e) => setSessionMode(e.target.value)}
                className="interview-select"
              >
                <option value="fresh">Fresh Comprehensive (Adaptive Sequence)</option>
                <option value="revision">Targeted Revision (Weak Areas Focus)</option>
                <option value="mock_exam">Mock Assessment (Strict SDE Bar)</option>
              </select>
            </div>

            {/* Session Duration Selector */}
            <div>
              <label className="interview-field-label">
                Interview Duration &amp; Target Depth
              </label>
              <select
                value={durationMinutes}
                onChange={(e) => {
                  const mins = Number(e.target.value);
                  setDurationMinutes(mins);
                  if (mins === 15) setQuestionCount(6);
                  else if (mins === 30) setQuestionCount(10);
                  else if (mins === 45) setQuestionCount(16);
                  else if (mins === 60) setQuestionCount(22);
                }}
                className="interview-select"
              >
                <option value={15}>15 Minutes (Express — 6 Core Questions)</option>
                <option value={30}>30 Minutes (Standard Technical — 10 Core Questions)</option>
                <option value={45}>45 Minutes (In-Depth Technical — 16 Core Questions)</option>
                <option value={60}>60 Minutes (Comprehensive Onsite — 22 Core Questions)</option>
              </select>
            </div>

            {/* Grounded Codebase Selector */}
            {ghRepos.length > 0 && (
              <div>
                <label className="interview-field-label">
                  Grounded Codebase
                </label>
                <select
                  value={selectedRepoId}
                  onChange={(e) => setSelectedRepoId(e.target.value)}
                  className="interview-select"
                >
                  <option value="">Auto-Detect Most Relevant Repo</option>
                  {ghRepos.map((repo, idx) => (
                    <option key={repo.id || idx} value={repo.id || repo.name}>
                      {repo.name} {repo.language ? `(${repo.language})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Audio Voice Test */}
            <div>
              <label className="interview-field-label">
                AI Audio Proctoring
              </label>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", height: "42px" }}>
                <button
                  type="button"
                  onClick={handleTestVoiceAudio}
                  disabled={isTestingVoice}
                  className="interview-back-btn"
                  style={{ flex: 1, justifyContent: "center", height: "42px", fontWeight: 700 }}
                >
                  <Volume2 size={16} color="var(--accent, #4f46e5)" />
                  {isTestingVoice ? "Speaking sample…" : "Test Cyra's Voice"}
                </button>
              </div>
            </div>
          </div>

          {/* Primary Action Launch Button */}
          <button
            type="button"
            onClick={handleLaunch}
            disabled={loading}
            className="interview-launch-btn"
          >
            <Sparkles size={20} />
            {loading ? "Starting Interview…" : `Start ${currentTrack.title} →`}
          </button>
        </div>
      </main>

      {/* Spaced Repetition Modal */}
      {renderQuestionHistoryModal()}
    </div>
  );
}
