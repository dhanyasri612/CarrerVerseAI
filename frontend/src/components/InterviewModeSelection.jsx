import React, { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import ThemeSelector from "./ThemeSelector";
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
  Clock,
  Globe,
  SlidersHorizontal,
  Play,
  ShieldCheck,
} from "lucide-react";
import "../pages/InterviewPage.css";

const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "ta", label: "Tamil (தமிழ்)" },
  { code: "tanglish", label: "Tanglish (Conversational Tamil)" },
  { code: "hi", label: "Hindi (हिन्दी)" },
  { code: "ml", label: "Malayalam (മലയാളം)" },
];

const DIFFICULTY_OPTIONS = [
  { id: "adaptive", label: "Adaptive", hint: "Scales with your answers" },
  { id: "easy", label: "Easy", hint: "Foundational concepts" },
  { id: "medium", label: "Medium", hint: "Standard SDE bar" },
  { id: "hard", label: "Hard", hint: "Staff / deep edge cases" },
];

const EXPERIENCE_LEVELS = [
  { id: "junior", label: "Junior (0–2 yrs)" },
  { id: "mid", label: "Mid-Level (2–5 yrs)" },
  { id: "senior", label: "Senior / Staff (5+ yrs)" },
];

const DURATION_PRESETS = [
  { mins: 15, questions: 6, label: "15 min", sub: "6 Qs • Express" },
  { mins: 30, questions: 10, label: "30 min", sub: "10 Qs • Standard" },
  { mins: 45, questions: 16, label: "45 min", sub: "16 Qs • Deep" },
  { mins: 60, questions: 22, label: "60 min", sub: "22 Qs • Onsite" },
];

export default function InterviewModeSelection({
  candidateName = "Dhanyasri K",
  resourceMeta = null,
  loading = false,
  onStartInterview = () => {},
  onOpenHistory = () => {},
  renderQuestionHistoryModal = () => null,
  onTestVoice = () => {},
}) {
  const [selectedTrackId, setSelectedTrackId] = useState("comprehensive");
  const [targetRole, setTargetRole] = useState("Software Engineer (SDE)");
  const [selectedLang, setSelectedLang] = useState("en");
  const [difficulty, setDifficulty] = useState("adaptive");
  const [experienceLevel, setExperienceLevel] = useState("mid");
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
    const topRepo = ghRepos[0]?.name ? ghRepos[0] : null;
    const topProjName = projectsList[0]?.name || projectsList[0]?.title || null;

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

    return [
      {
        id: "comprehensive",
        title: topRepo
          ? `Comprehensive Full-Stack Onsite (${topRepo.name} + SDE Bank)`
          : "Comprehensive Full-Stack Onsite",
        badge: "Recommended",
        is_recommended: true,
        role: "Full-Stack Engineer",
        icon: Sparkles,
        description: topRepo
          ? `7-stage technical onsite grounded in ${topRepo.name}, verified resume projects, and algorithmic problem solving.`
          : "7-stage technical onsite covering technical, coding, profile, and behavioural rounds.",
        platforms: topRepo ? `GitHub: ${topRepo.name} • Full Spectrum` : "Full Spectrum",
        evidence_badges: ["7-Stage Onsite", ...(topRepo ? [topRepo.name] : []), "Adaptive", "STAR"],
      },
      {
        id: "dsa",
        title: "DSA & Algorithmic Problem Solving",
        badge: lcSolved > 0 ? `${lcSolved} Solved` : "Algorithm Bank",
        role: "Software Engineer (SDE / Algorithms)",
        icon: Code2,
        description: "Trees, dynamic programming, sliding window, and live Monaco compiler execution with Big-O checks.",
        platforms: "LeetCode & HackerRank Bank",
        evidence_badges: [lcSolved > 0 ? `${lcSolved} LeetCode` : "Algorithm Bank", "Live Compiler", "Big-O"],
      },
      {
        id: "github",
        title: topRepo ? `Codebase Review: ${topRepo.name}` : "GitHub & Codebase Review",
        badge: topRepo ? `Repo: ${topRepo.name}` : "Code Review",
        role: "Full-Stack / Systems Engineer",
        icon: GitBranch,
        description: topRepo
          ? `Deep dive into ${topRepo.name}: modularity, API contracts, domain models, and production trade-offs.`
          : "Walk through repository architecture, modularity, API contracts, and production trade-offs.",
        platforms: topRepo ? `GitHub: ${topRepo.name}` : "GitHub Repository Review",
        evidence_badges: [topRepo ? topRepo.name : "Architecture", topRepo?.language || "Codebase", `${ghRepos.length} Repos`],
      },
      {
        id: "resume",
        title: typeof topProjName === "string" ? `Resume Deep Dive: ${topProjName.slice(0, 28)}` : "Resume Deep Dive",
        badge: skillsList.length > 0 ? `${skillsList.length} Skills` : "Resume Grounded",
        role: "Software Engineer",
        icon: FileText,
        description: "Explore real resume achievements, production deployments, stack choices, and measurable outcomes.",
        platforms: "Resume & Project Portfolio",
        evidence_badges: [typeof topProjName === "string" ? topProjName.slice(0, 20) : "Projects", `${skillsList.length} Skills`],
      },
      {
        id: "backend",
        title: "Backend Engineering & Distributed APIs",
        badge: "Backend Systems",
        role: "Backend Systems Engineer",
        icon: CheckCircle2,
        description: "API contracts, async workers, connection pooling, Redis cache invalidation, and idempotent endpoints.",
        platforms: "FastAPI, PostgreSQL & Redis",
        evidence_badges: ["FastAPI", "PostgreSQL", "Redis", "Async IO"],
      },
      {
        id: "frontend",
        title: "Frontend Engineering & UI Architecture",
        badge: "Frontend",
        role: "Frontend Engineer",
        icon: Layers,
        description: "React 19, custom hooks, rendering lifecycles, virtualization, memory leaks, and Core Web Vitals.",
        platforms: "React, DOM & Web Architecture",
        evidence_badges: ["React 19", "Web Vitals", "Hooks"],
      },
      {
        id: "database",
        title: "Database Architecture, SQL & Transactions",
        badge: hrSolved > 0 ? `SQL (${hrSolved})` : "Databases",
        role: "Database & Backend Engineer",
        icon: CheckCircle2,
        description: "SQL query plans, B-Tree vs Hash indexes, deadlock prevention, and ACID isolation levels.",
        platforms: "PostgreSQL & Query Optimization",
        evidence_badges: ["Query Plans", "B-Tree", "ACID"],
      },
      {
        id: "system_design",
        title: "System Design & Distributed Scalability",
        badge: "Distributed Scale",
        role: "Distributed Systems Architect",
        icon: Layers,
        description: "Petabyte-scale distributed systems, sharding, caching tiers, rate limiters, and resilience.",
        platforms: "Cloud & Distributed Systems",
        evidence_badges: ["Scalability", "Microservices", "Sharding"],
      },
      {
        id: "behavioral",
        title: "Behavioral & STAR Leadership Round",
        badge: "Leadership & STAR",
        role: "Software Engineer",
        icon: MessageSquare,
        description: "Scenario questions using Situation, Task, Action, Result evaluating ownership and incident handling.",
        platforms: "STAR Framework & Leadership",
        evidence_badges: ["Situation", "Task", "Action", "Result"],
      },
    ];
  }, [resourceMeta, lcSolved, ghRepos, hrSolved, skillsList, projectsList]);

  const recommendedTrack = useMemo(() => {
    return (
      availableTracks.find((t) => t.is_recommended) ||
      availableTracks.find((t) => t.id === "comprehensive") ||
      availableTracks[0]
    );
  }, [availableTracks]);

  const filteredTracks = useMemo(() => {
    if (activeFilter === "codebase") {
      return availableTracks.filter((t) => ["github", "system_design", "backend", "frontend"].includes(t.id));
    }
    if (activeFilter === "coding") {
      return availableTracks.filter((t) => ["dsa", "database"].includes(t.id));
    }
    if (activeFilter === "experience") {
      return availableTracks.filter((t) => ["resume", "behavioral", "comprehensive"].includes(t.id));
    }
    return availableTracks;
  }, [availableTracks, activeFilter]);

  useEffect(() => {
    if (!availableTracks.some((t) => t.id === selectedTrackId) && availableTracks.length > 0) {
      setSelectedTrackId(availableTracks[0].id);
      setTargetRole(availableTracks[0].role);
    }
  }, [availableTracks, selectedTrackId]);

  const currentTrack = availableTracks.find((t) => t.id === selectedTrackId) || availableTracks[0];

  const handleSelectTrack = (track) => {
    setSelectedTrackId(track.id);
    if (track.role) setTargetRole(track.role);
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
      selectedLang,
      { difficulty, experienceLevel }
    );
  };

  const selectedLangLabel = SUPPORTED_LANGUAGES.find((l) => l.code === selectedLang)?.label || "English";
  const selectedDiffLabel = DIFFICULTY_OPTIONS.find((d) => d.id === difficulty)?.label || "Adaptive";
  const selectedExpLabel = EXPERIENCE_LEVELS.find((e) => e.id === experienceLevel)?.label || "Mid-Level";
  const selectedRepoLabel =
    ghRepos.find((r) => String(r.id || r.name) === String(selectedRepoId))?.name ||
    (ghRepos.length > 0 ? "Auto-Detect Best Repo" : "Profile Signals");

  return (
    <div className="interview-page-wrapper">
      {/* ── COMPACT WORKBENCH HEADER ─────────────────────────────────────── */}
      <header className="interview-header">
        <div className="interview-header-brand">
          <Link to="/dashboard" className="interview-back-btn" title="Return to Dashboard">
            <ArrowLeft size={15} /> Dashboard
          </Link>

          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: 30,
                height: 30,
                borderRadius: "8px",
                background: "var(--cv-accent)",
                color: "var(--cv-accent-contrast)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Bot size={16} />
            </span>
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--cv-text)", lineHeight: 1.2 }}>
                Interview Studio Setup
              </div>
              <div className="interview-header-status">
                <span className="interview-pulse-dot" />
                Cyra AI Proctor Ready
              </div>
            </div>
          </div>
        </div>

        <div className="interview-header-controls">
          <ThemeSelector compact />
          <button
            type="button"
            data-testid="open-history-btn"
            onClick={onOpenHistory}
            className="interview-back-btn"
          >
            <History size={15} /> Question History
          </button>
        </div>
      </header>

      {/* ── 2-COLUMN PROGRESSIVE CONFIGURATION WORKBENCH ─────────────────── */}
      <main className="iv-setup-workbench" data-testid="interview-setup-workbench">
        {/* LEFT COLUMN: Progressive 3-Step Configuration */}
        <div className="iv-setup-main">
          <div className="iv-setup-intro">
            <h1 className="iv-setup-h1">Configure Your Interview Session</h1>
            <p className="iv-setup-lead">
              Choose an interview track, calibrate difficulty and duration, and launch with your verified profile context.
            </p>
          </div>

          {/* STEP 1: INTERVIEW TRACK & CATEGORY */}
          <section className="iv-setup-section" aria-labelledby="setup-step-1">
            <div className="iv-setup-section-head">
              <div>
                <span className="iv-setup-step-tag">Step 1</span>
                <h2 id="setup-step-1" className="iv-setup-section-title">
                  Interview Track &amp; Category
                </h2>
              </div>

              <div className="iv-setup-tabs" role="tablist" aria-label="Track Categories">
                {[
                  { id: "all", label: `All (${availableTracks.length})` },
                  { id: "codebase", label: "Systems & Code" },
                  { id: "coding", label: "DSA & SQL" },
                  { id: "experience", label: "Resume & STAR" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeFilter === tab.id}
                    className={`iv-setup-tab ${activeFilter === tab.id ? "active" : ""}`}
                    onClick={() => setActiveFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {recommendedTrack && activeFilter === "all" && (
              <div className="iv-setup-recommended-strip">
                <div className="iv-setup-rec-copy">
                  <span className="iv-setup-rec-pill">
                    <Sparkles size={12} /> Recommended for your profile
                  </span>
                  <strong>{recommendedTrack.title}</strong>
                </div>
                <button
                  type="button"
                  className="iv-setup-rec-btn"
                  onClick={() => handleSelectTrack(recommendedTrack)}
                >
                  {selectedTrackId === recommendedTrack.id ? "Selected ✓" : "Select Track"}
                </button>
              </div>
            )}

            <div className="iv-track-list" role="radiogroup" aria-label="Interview Tracks">
              {filteredTracks.map((track) => {
                const isSelected = selectedTrackId === track.id;
                const Icon = track.icon || Layers;
                return (
                  <button
                    key={track.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleSelectTrack(track)}
                    className={`iv-track-row ${isSelected ? "selected" : ""}`}
                  >
                    <span className="iv-track-row-icon">
                      <Icon size={17} />
                    </span>
                    <div className="iv-track-row-body">
                      <div className="iv-track-row-top">
                        <span className="iv-track-row-title">{track.title}</span>
                        <span className="iv-track-row-badge">{track.badge}</span>
                      </div>
                      <p className="iv-track-row-desc">{track.description}</p>
                      <div className="iv-track-row-meta">
                        <span>{track.platforms || track.role}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* STEP 2: DIFFICULTY, EXPERIENCE & SESSION CALIBRATION */}
          <section className="iv-setup-section" aria-labelledby="setup-step-2">
            <div className="iv-setup-section-head">
              <div>
                <span className="iv-setup-step-tag">Step 2</span>
                <h2 id="setup-step-2" className="iv-setup-section-title">
                  Role, Difficulty &amp; Experience Level
                </h2>
              </div>
              <SlidersHorizontal size={16} color="var(--cv-text-muted)" />
            </div>

            <div className="iv-setup-form-grid">
              <div className="iv-field">
                <label className="iv-field-label" htmlFor="iv-target-role">
                  Target Role
                </label>
                <input
                  id="iv-target-role"
                  type="text"
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  placeholder="e.g. Software Engineer (SDE)"
                  className="interview-input"
                />
              </div>

              <div className="iv-field">
                <label className="iv-field-label" htmlFor="iv-session-mode">
                  Assessment Mode
                </label>
                <select
                  id="iv-session-mode"
                  value={sessionMode}
                  onChange={(e) => setSessionMode(e.target.value)}
                  className="interview-select"
                >
                  <option value="fresh">Fresh Comprehensive (Adaptive Sequence)</option>
                  <option value="revision">Targeted Revision (Weak Areas Focus)</option>
                  <option value="mock_exam">Mock Assessment (Strict SDE Bar)</option>
                </select>
              </div>
            </div>

            <div className="iv-setup-form-grid" style={{ marginTop: "14px" }}>
              <div className="iv-field">
                <span className="iv-field-label">Difficulty Calibration</span>
                <div className="iv-segmented" role="group" aria-label="Difficulty">
                  {DIFFICULTY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`iv-seg-btn ${difficulty === opt.id ? "active" : ""}`}
                      onClick={() => setDifficulty(opt.id)}
                      title={opt.hint}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="iv-field">
                <span className="iv-field-label">Experience Level</span>
                <div className="iv-segmented" role="group" aria-label="Experience Level">
                  {EXPERIENCE_LEVELS.map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      className={`iv-seg-btn ${experienceLevel === lvl.id ? "active" : ""}`}
                      onClick={() => setExperienceLevel(lvl.id)}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* STEP 3: DURATION, LANGUAGE & CONTEXT */}
          <section className="iv-setup-section" aria-labelledby="setup-step-3">
            <div className="iv-setup-section-head">
              <div>
                <span className="iv-setup-step-tag">Step 3</span>
                <h2 id="setup-step-3" className="iv-setup-section-title">
                  Duration, Language &amp; Grounding
                </h2>
              </div>
              <Clock size={16} color="var(--cv-text-muted)" />
            </div>

            <div className="iv-field" style={{ marginBottom: "14px" }}>
              <span className="iv-field-label">Interview Duration &amp; Question Depth</span>
              <div className="iv-duration-grid">
                {DURATION_PRESETS.map((preset) => {
                  const active = durationMinutes === preset.mins;
                  return (
                    <button
                      key={preset.mins}
                      type="button"
                      onClick={() => {
                        setDurationMinutes(preset.mins);
                        setQuestionCount(preset.questions);
                      }}
                      className={`iv-duration-pill ${active ? "active" : ""}`}
                    >
                      <strong>{preset.label}</strong>
                      <span>{preset.sub}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="iv-setup-form-grid">
              <div className="iv-field">
                <label className="iv-field-label" htmlFor="iv-spoken-lang">
                  <Globe size={13} style={{ display: "inline", marginRight: 5, verticalAlign: "text-bottom" }} />
                  Spoken &amp; Prompt Language
                </label>
                <select
                  id="iv-spoken-lang"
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

              {ghRepos.length > 0 ? (
                <div className="iv-field">
                  <label className="iv-field-label" htmlFor="iv-grounded-repo">
                    Grounded Repository
                  </label>
                  <select
                    id="iv-grounded-repo"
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
              ) : (
                <div className="iv-field">
                  <span className="iv-field-label">Cyra Audio Check</span>
                  <button
                    type="button"
                    onClick={handleTestVoiceAudio}
                    disabled={isTestingVoice}
                    className="interview-back-btn"
                    style={{ width: "100%", height: "42px", justifyContent: "center" }}
                  >
                    <Volume2 size={15} color="var(--cv-accent)" />
                    {isTestingVoice ? "Speaking sample…" : "Test Cyra's Voice"}
                  </button>
                </div>
              )}
            </div>

            {ghRepos.length > 0 && (
              <div style={{ marginTop: "12px", display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={handleTestVoiceAudio}
                  disabled={isTestingVoice}
                  className="interview-back-btn"
                >
                  <Volume2 size={15} color="var(--cv-accent)" />
                  {isTestingVoice ? "Speaking sample…" : "Test Cyra's Voice"}
                </button>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Sticky Session Summary & Verified Profile Context */}
        <aside className="iv-setup-rail" aria-label="Configuration Summary">
          <div className="iv-summary-panel">
            <div className="iv-summary-head">
              <Target size={16} color="var(--cv-accent)" />
              <h3>Session Summary</h3>
            </div>

            <div className="iv-summary-track">
              <span className="iv-summary-kicker">Selected Track</span>
              <div className="iv-summary-track-name">{currentTrack.title}</div>
            </div>

            <dl className="iv-summary-list">
              <div>
                <dt>Target Role</dt>
                <dd>{targetRole || "Software Engineer"}</dd>
              </div>
              <div>
                <dt>Difficulty</dt>
                <dd>{selectedDiffLabel}</dd>
              </div>
              <div>
                <dt>Experience</dt>
                <dd>{selectedExpLabel}</dd>
              </div>
              <div>
                <dt>Duration &amp; Depth</dt>
                <dd>{durationMinutes} min ({questionCount} questions)</dd>
              </div>
              <div>
                <dt>Language</dt>
                <dd>{selectedLangLabel}</dd>
              </div>
              <div>
                <dt>Grounding Context</dt>
                <dd>{selectedRepoLabel}</dd>
              </div>
            </dl>

            <button
              type="button"
              data-testid="start-interview-btn"
              onClick={handleLaunch}
              disabled={loading}
              className="iv-launch-cta"
            >
              <Play size={16} />
              {loading ? "Starting Interview…" : "Start Interview"}
            </button>
          </div>

          <div className="iv-evidence-panel">
            <div className="iv-evidence-head">
              <div style={{ display: "flex", alignItems: "center", gap: "7px" }}>
                <ShieldCheck size={15} color="var(--cv-accent)" />
                <span>Profile Context</span>
              </div>
              <Link to="/resume" className="iv-evidence-link">
                Manage →
              </Link>
            </div>

            <ul className="iv-evidence-rows">
              <li>
                <span>LeetCode</span>
                <strong>{lcSolved > 0 ? `${lcSolved} solved` : lcProfile ? "Connected (0 solved)" : "Not connected"}</strong>
              </li>
              <li>
                <span>GitHub</span>
                <strong>{ghRepos.length > 0 ? `${ghRepos.length} repositories` : ghProfile ? "Connected (0 repos)" : "Not connected"}</strong>
              </li>
              <li>
                <span>HackerRank</span>
                <strong>{hrSolved > 0 ? `${hrSolved} solved` : hrProfile ? "Connected (0 solved)" : "Not connected"}</strong>
              </li>
              <li>
                <span>Resume Skills</span>
                <strong>{skillsList.length > 0 ? `${skillsList.length} verified` : "No resume uploaded"}</strong>
              </li>
              {certsList.length > 0 && (
                <li>
                  <span>Certifications</span>
                  <strong>{certsList.length} credentials</strong>
                </li>
              )}
            </ul>
          </div>
        </aside>
      </main>

      {renderQuestionHistoryModal()}
    </div>
  );
}
