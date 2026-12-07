import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Database,
  FileText,
  GitBranch,
  Globe,
  History,
  Layers,
  MessageSquare,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Volume2,
} from "lucide-react";
import "../styles/interviewStudioRedesign.css";
import { PROCTORING_MODES, getProctoringPolicy } from "../services/proctoringPolicy";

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
  { id: "junior", label: "Junior (0–2y)" },
  { id: "mid", label: "Mid-Level (2–5y)" },
  { id: "senior", label: "Senior (5+y)" },
];

const DURATION_PRESETS = [
  { mins: 15, questions: 6, label: "15 min", sub: "6 Qs • Express" },
  { mins: 30, questions: 10, label: "30 min", sub: "10 Qs • Standard" },
  { mins: 45, questions: 16, label: "45 min", sub: "16 Qs • Deep" },
  { mins: 60, questions: 22, label: "60 min", sub: "22 Qs • Onsite" },
];

const ASSESSMENT_MODE_LABELS = {
  fresh: "Fresh Comprehensive",
  revision: "Targeted Revision",
  mock_exam: "Mock Assessment",
};

const CATEGORY_LABELS = {
  comprehensive: "Full Spectrum",
  dsa: "Coding & DSA",
  github: "Codebase Review",
  resume: "Resume & Projects",
  backend: "Backend Systems",
  frontend: "Frontend UI",
  database: "Databases & SQL",
  system_design: "System Design",
  behavioral: "HR & Behavioral",
};

function resolveTrackIcon(id) {
  switch (id) {
    case "comprehensive":
      return Sparkles;
    case "dsa":
      return Code2;
    case "github":
      return GitBranch;
    case "resume":
      return FileText;
    case "backend":
      return CheckCircle2;
    case "frontend":
      return Layers;
    case "database":
      return Database;
    case "system_design":
      return Layers;
    case "behavioral":
      return MessageSquare;
    default:
      return Layers;
  }
}

export default function InterviewModeSelection({
  candidateName = "Candidate",
  resourceMeta = null,
  loading = false,
  onStartInterview = () => {},
  onOpenHistory = () => {},
  renderQuestionHistoryModal = () => null,
  onTestVoice = () => {},
  resumableBanner = null,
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
  const [proctoringMode, setProctoringMode] = useState("standard");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [questionCount, setQuestionCount] = useState(10);
  const [isLaunching, setIsLaunching] = useState(false);
  const launchLockRef = useRef(false);

  // Connected resources extraction
  const conn = resourceMeta?.connected_resources || {};
  const hrProfile = conn.hackerrank;
  const lcProfile = conn.leetcode;
  const ghProfile = conn.github;
  const ghRepos = Array.isArray(ghProfile?.repositories) ? ghProfile.repositories : [];
  const certsList = Array.isArray(conn.certifications) ? conn.certifications : [];
  const skillsList = Array.isArray(conn.skills) ? conn.skills : [];
  const projectsList = Array.isArray(conn.projects) ? conn.projects : [];

  const lcSolved = lcProfile?.total_solved || 0;
  const hrSolved = hrProfile?.total_solved || 0;

  useEffect(() => {
    if (!loading) {
      launchLockRef.current = false;
      setIsLaunching(false);
    }
  }, [loading]);

  // Synthesize interview tracks preserving all backend-supported categories
  const availableTracks = useMemo(() => {
    const backendTracks = resourceMeta?.available_modes || resourceMeta?.categories;
    const topRepo = ghRepos[0]?.name ? ghRepos[0] : null;
    const topProjName = projectsList[0]?.name || projectsList[0]?.title || null;

    if (Array.isArray(backendTracks) && backendTracks.length > 0) {
      return backendTracks.map((b) => ({
        ...b,
        icon: resolveTrackIcon(b.id),
        categoryLabel: CATEGORY_LABELS[b.id] || b.badge || "Technical",
      }));
    }

    return [
      {
        id: "comprehensive",
        title: topRepo
          ? `Comprehensive Full-Stack Onsite (${topRepo.name} + SDE Bank)`
          : "Comprehensive Full-Stack Onsite",
        categoryLabel: CATEGORY_LABELS.comprehensive,
        role: "Full-Stack Engineer",
        icon: Sparkles,
        description: topRepo
          ? `Multi-stage technical onsite grounded in ${topRepo.name}, verified resume projects, and algorithmic problem solving.`
          : "Multi-stage technical onsite covering technical, coding, profile, and behavioural rounds.",
        platforms: topRepo ? `GitHub: ${topRepo.name} • Full Spectrum` : "Full Spectrum",
      },
      {
        id: "dsa",
        title: "DSA & Algorithmic Problem Solving",
        categoryLabel: CATEGORY_LABELS.dsa,
        role: "Software Engineer (SDE / Algorithms)",
        icon: Code2,
        description:
          "Trees, dynamic programming, sliding window, and live Monaco editor execution with Big-O complexity checks.",
        platforms: lcSolved > 0 ? `${lcSolved} LeetCode Solved` : "Algorithm Bank",
      },
      {
        id: "github",
        title: topRepo ? `Codebase Review: ${topRepo.name}` : "GitHub & Codebase Review",
        categoryLabel: CATEGORY_LABELS.github,
        role: "Full-Stack / Systems Engineer",
        icon: GitBranch,
        description: topRepo
          ? `Deep dive into ${topRepo.name}: modularity, API contracts, domain models, and production trade-offs.`
          : "Walk through repository architecture, modularity, API contracts, and production trade-offs.",
        platforms: topRepo ? `GitHub: ${topRepo.name}` : "GitHub Repository Review",
      },
      {
        id: "resume",
        title:
          typeof topProjName === "string"
            ? `Resume Deep Dive: ${topProjName.slice(0, 28)}`
            : "Resume Deep Dive",
        categoryLabel: CATEGORY_LABELS.resume,
        role: "Software Engineer",
        icon: FileText,
        description:
          "Explore real resume achievements, production deployments, stack choices, and measurable outcomes.",
        platforms: skillsList.length > 0 ? `${skillsList.length} Verified Skills` : "Resume & Portfolio",
      },
      {
        id: "backend",
        title: "Backend Engineering & Distributed APIs",
        categoryLabel: CATEGORY_LABELS.backend,
        role: "Backend Systems Engineer",
        icon: CheckCircle2,
        description:
          "API contracts, async workers, connection pooling, Redis cache invalidation, and idempotent endpoints.",
        platforms: "FastAPI, PostgreSQL & Redis",
      },
      {
        id: "frontend",
        title: "Frontend Engineering & UI Architecture",
        categoryLabel: CATEGORY_LABELS.frontend,
        role: "Frontend Engineer",
        icon: Layers,
        description:
          "React 19, custom hooks, rendering lifecycles, virtualization, memory leaks, and Core Web Vitals.",
        platforms: "React, DOM & Web Architecture",
      },
      {
        id: "database",
        title: "Database Architecture, SQL & Transactions",
        categoryLabel: CATEGORY_LABELS.database,
        role: "Database & Backend Engineer",
        icon: Database,
        description:
          "SQL query plans, B-Tree vs Hash indexes, deadlock prevention, and ACID isolation levels.",
        platforms: hrSolved > 0 ? `SQL • ${hrSolved} Solved` : "PostgreSQL & Query Optimization",
      },
      {
        id: "system_design",
        title: "System Design & Distributed Scalability",
        categoryLabel: CATEGORY_LABELS.system_design,
        role: "Distributed Systems Architect",
        icon: Layers,
        description:
          "Distributed systems, sharding, caching tiers, rate limiters, and high-throughput resilience.",
        platforms: "Cloud & Distributed Systems",
      },
      {
        id: "behavioral",
        title: "Behavioral & STAR Leadership Round",
        categoryLabel: CATEGORY_LABELS.behavioral,
        role: "Software Engineer",
        icon: MessageSquare,
        description:
          "Scenario questions using Situation, Task, Action, Result evaluating ownership and incident handling.",
        platforms: "STAR Framework & Leadership",
      },
    ];
  }, [resourceMeta, lcSolved, ghRepos, hrSolved, skillsList, projectsList]);

  // Show recommendation only when backed by real profile / backend data
  const recommendedTrack = useMemo(() => {
    const backendRec = resourceMeta?.recommended_track;
    if (backendRec && backendRec.id) {
      return (
        availableTracks.find((t) => t.id === backendRec.id) || {
          ...backendRec,
          icon: resolveTrackIcon(backendRec.id),
          categoryLabel: CATEGORY_LABELS[backendRec.id] || "Recommended",
        }
      );
    }
    const backendModes = resourceMeta?.available_modes || resourceMeta?.categories;
    if (Array.isArray(backendModes)) {
      const flagged = availableTracks.find((t) => t.is_recommended);
      if (flagged) return flagged;
    }
    return null;
  }, [resourceMeta, availableTracks]);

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
      if (availableTracks[0].role) setTargetRole(availableTracks[0].role);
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
    if (loading || launchLockRef.current) return;
    launchLockRef.current = true;
    setIsLaunching(true);
    onStartInterview(
      currentTrack.id,
      currentTrack.title,
      targetRole,
      selectedRepoId ? Number(selectedRepoId) : null,
      sessionMode,
      questionCount,
      durationMinutes,
      selectedLang,
      { difficulty, experienceLevel, proctoringMode }
    );
    setTimeout(() => {
      launchLockRef.current = false;
      setIsLaunching(false);
    }, 600);
  };

  const selectedLangLabel = SUPPORTED_LANGUAGES.find((l) => l.code === selectedLang)?.label || "English";
  const selectedDiffLabel = DIFFICULTY_OPTIONS.find((d) => d.id === difficulty)?.label || "Adaptive";
  const selectedExpLabel = EXPERIENCE_LEVELS.find((e) => e.id === experienceLevel)?.label || "Mid-Level";
  const selectedProctorPolicy = getProctoringPolicy(proctoringMode);
  const selectedRepoLabel =
    ghRepos.find((r) => String(r.id || r.name) === String(selectedRepoId))?.name ||
    (ghRepos.length > 0 ? "Auto-Detect Best Repo" : "Profile Signals");

  return (
    <div className="iv-sel-page" data-testid="interview-setup-workbench">
      {resumableBanner}

      {/* Compact Page Header */}
      <header className="iv-sel-header">
        <div>
          <h1 className="iv-sel-title">Prepare for Your Interview</h1>
          <p className="iv-sel-subtitle">
            Practice with personalized AI interviews based on your skills, experience and career goals.
          </p>
        </div>

        <div className="iv-sel-header-actions">
          <button
            type="button"
            data-testid="open-history-btn"
            onClick={onOpenHistory}
            className="iv-sel-ghost-btn"
          >
            <History size={15} />
            <span>Question History</span>
          </button>
          <Link to="/question-bank?view=sessions" className="iv-sel-ghost-btn">
            <Clock size={15} />
            <span>Past Sessions</span>
          </Link>
        </div>
      </header>

      {/* Main 2-Column Layout */}
      <div className="iv-sel-layout">
        {/* Left: Track Selection + Session Configuration */}
        <div className="iv-sel-main">
          {/* Section 1: Track Selection */}
          <section className="iv-sel-card" aria-labelledby="iv-tracks-heading">
            <div className="iv-sel-card-head">
              <div>
                <span className="iv-sel-kicker">Step 1 · Interview Track</span>
                <h2 id="iv-tracks-heading" className="iv-sel-card-title">
                  Choose an Interview Track
                </h2>
              </div>

              <div className="iv-sel-tabs" role="tablist" aria-label="Track Categories">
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
                    className={`iv-sel-tab ${activeFilter === tab.id ? "active" : ""}`}
                    onClick={() => setActiveFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {recommendedTrack && activeFilter === "all" && (
              <div className="iv-sel-rec-card" data-testid="recommended-track-card">
                <div className="iv-sel-rec-meta">
                  <span className="iv-sel-rec-pill">
                    <Sparkles size={12} /> Recommended for you
                  </span>
                  <span className="iv-sel-rec-title">{recommendedTrack.title}</span>
                  {recommendedTrack.grounding_summary && (
                    <span className="iv-sel-rec-sub">{recommendedTrack.grounding_summary}</span>
                  )}
                </div>
                <button
                  type="button"
                  className="iv-sel-rec-btn"
                  onClick={() => handleSelectTrack(recommendedTrack)}
                >
                  {selectedTrackId === recommendedTrack.id ? "Selected ✓" : "Select Track"}
                </button>
              </div>
            )}

            <div className="iv-sel-track-grid" role="radiogroup" aria-label="Interview Tracks">
              {filteredTracks.map((track) => {
                const isSelected = selectedTrackId === track.id;
                const Icon = track.icon || Layers;
                const showRec = Boolean(track.is_recommended || recommendedTrack?.id === track.id);
                return (
                  <button
                    key={track.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleSelectTrack(track)}
                    className={`iv-sel-track-card ${isSelected ? "selected" : ""}`}
                  >
                    <div className="iv-sel-track-top">
                      <span className="iv-sel-track-icon">
                        <Icon size={17} />
                      </span>
                      <span className="iv-sel-track-cat">
                        {showRec ? "Recommended · " : ""}
                        {track.categoryLabel || CATEGORY_LABELS[track.id] || track.badge}
                      </span>
                    </div>

                    <h3 className="iv-sel-track-title">{track.title}</h3>
                    <p className="iv-sel-track-desc">{track.description}</p>

                    <div className="iv-sel-track-foot">
                      <span>{track.platforms || track.role}</span>
                      {isSelected && (
                        <span className="iv-sel-track-selected">
                          <Check size={13} /> Selected
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 2: Session Configuration */}
          <section className="iv-sel-card" aria-labelledby="iv-config-heading">
            <div className="iv-sel-card-head">
              <div>
                <span className="iv-sel-kicker">Step 2 · Session Configuration</span>
                <h2 id="iv-config-heading" className="iv-sel-card-title">
                  Configure Role, Difficulty &amp; Format
                </h2>
              </div>
              <SlidersHorizontal size={16} color="var(--ivs-text-faint)" />
            </div>

            <div className="iv-sel-form-grid">
              <div className="iv-sel-field">
                <label className="iv-sel-label" htmlFor="iv-target-role">
                  Target Role
                </label>
                <input
                  id="iv-target-role"
                  type="text"
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  placeholder="e.g. Software Engineer (SDE)"
                  className="iv-sel-input"
                />
              </div>

              <div className="iv-sel-field">
                <label className="iv-sel-label" htmlFor="iv-session-mode">
                  Assessment Mode
                </label>
                <select
                  id="iv-session-mode"
                  value={sessionMode}
                  onChange={(e) => setSessionMode(e.target.value)}
                  className="iv-sel-select"
                >
                  <option value="fresh">Fresh Comprehensive (Adaptive Sequence)</option>
                  <option value="revision">Targeted Revision (Weak Areas Focus)</option>
                  <option value="mock_exam">Mock Assessment (Strict SDE Bar)</option>
                </select>
              </div>

              <div className="iv-sel-field">
                <span className="iv-sel-label">Difficulty</span>
                <div className="iv-sel-segmented" role="group" aria-label="Difficulty">
                  {DIFFICULTY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`iv-sel-seg-btn ${difficulty === opt.id ? "active" : ""}`}
                      onClick={() => setDifficulty(opt.id)}
                      title={opt.hint}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="iv-sel-field">
                <span className="iv-sel-label">Experience Level</span>
                <div className="iv-sel-segmented" role="group" aria-label="Experience Level">
                  {EXPERIENCE_LEVELS.map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      className={`iv-sel-seg-btn ${experienceLevel === lvl.id ? "active" : ""}`}
                      onClick={() => setExperienceLevel(lvl.id)}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="iv-sel-field iv-sel-field-full">
                <span className="iv-sel-label">
                  <Clock size={13} /> Session Duration &amp; Question Depth
                </span>
                <div className="iv-sel-duration-grid">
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
                        className={`iv-sel-duration-btn ${active ? "active" : ""}`}
                      >
                        <strong>{preset.label}</strong>
                        <span>{preset.sub}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="iv-sel-field">
                <label className="iv-sel-label" htmlFor="iv-spoken-lang">
                  <Globe size={13} /> Interview Language
                </label>
                <select
                  id="iv-spoken-lang"
                  value={selectedLang}
                  onChange={(e) => setSelectedLang(e.target.value)}
                  className="iv-sel-select"
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>

              {ghRepos.length > 0 ? (
                <div className="iv-sel-field">
                  <label className="iv-sel-label" htmlFor="iv-grounded-repo">
                    Grounded Repository
                  </label>
                  <select
                    id="iv-grounded-repo"
                    value={selectedRepoId}
                    onChange={(e) => setSelectedRepoId(e.target.value)}
                    className="iv-sel-select"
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
                <div className="iv-sel-field">
                  <span className="iv-sel-label">Audio Check</span>
                  <button
                    type="button"
                    onClick={handleTestVoiceAudio}
                    disabled={isTestingVoice}
                    className="iv-sel-ghost-btn"
                    style={{ width: "100%", height: "40px", justifyContent: "center" }}
                  >
                    <Volume2 size={15} color="var(--ivs-accent)" />
                    <span>{isTestingVoice ? "Speaking sample…" : "Test Cyra's Voice"}</span>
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
                  className="iv-sel-ghost-btn"
                >
                  <Volume2 size={15} color="var(--ivs-accent)" />
                  <span>{isTestingVoice ? "Speaking sample…" : "Test Cyra's Voice"}</span>
                </button>
              </div>
            )}

            {/* Proctoring Mode Selector */}
            <div style={{ marginTop: "16px", paddingTop: "16px", borderTop: "1px solid var(--ivs-border)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "10px", flexWrap: "wrap" }}>
                <span className="iv-sel-label" style={{ margin: 0 }}>
                  <ShieldCheck size={14} color="var(--ivs-accent)" /> Proctoring &amp; Monitoring Mode
                </span>
                <span style={{ fontSize: "0.74rem", color: "var(--ivs-text-faint)" }}>
                  Pre-interview consent &amp; device verification runs before start
                </span>
              </div>
              <div className="iv-proctor-mode-grid" role="radiogroup" aria-label="Proctoring Modes">
                {Object.values(PROCTORING_MODES).map((pm) => {
                  const isSel = proctoringMode === pm.id;
                  return (
                    <button
                      key={pm.id}
                      type="button"
                      role="radio"
                      aria-checked={isSel}
                      data-testid={`proctoring-mode-${pm.id}`}
                      onClick={() => setProctoringMode(pm.id)}
                      className={`iv-proctor-mode-card ${isSel ? "active" : ""}`}
                    >
                      <div className="iv-proctor-mode-title">{pm.label}</div>
                      <div className="iv-proctor-mode-desc">{pm.description}</div>
                      <div className="iv-proctor-badges">
                        {pm.highlights.map((h) => (
                          <span key={h} className="iv-proctor-badge">{h}</span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Sticky Right Rail: Session Summary + Profile Context */}
        <aside className="iv-sel-rail" aria-label="Session Summary">
          <div className="iv-sel-card">
            <div className="iv-sel-summary-head">
              <Target size={16} color="var(--ivs-accent)" />
              <h2>Session Summary</h2>
            </div>

            <div className="iv-sel-summary-track">
              <span className="iv-sel-summary-kicker">Selected Track</span>
              <div className="iv-sel-summary-name">{currentTrack.title}</div>
            </div>

            <dl className="iv-sel-summary-list">
              <div>
                <dt>Target Role</dt>
                <dd>{targetRole || "Software Engineer"}</dd>
              </div>
              <div>
                <dt>Mode</dt>
                <dd>{ASSESSMENT_MODE_LABELS[sessionMode] || sessionMode}</dd>
              </div>
              <div>
                <dt>Experience</dt>
                <dd>{selectedExpLabel}</dd>
              </div>
              <div>
                <dt>Difficulty</dt>
                <dd>{selectedDiffLabel}</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>{durationMinutes} min ({questionCount} Qs)</dd>
              </div>
              <div>
                <dt>Language</dt>
                <dd>{selectedLangLabel}</dd>
              </div>
              <div>
                <dt>Proctoring</dt>
                <dd>{selectedProctorPolicy.label}</dd>
              </div>
              <div>
                <dt>Context</dt>
                <dd>{selectedRepoLabel}</dd>
              </div>
            </dl>

            <button
              type="button"
              data-testid="start-interview-btn"
              onClick={handleLaunch}
              disabled={loading || isLaunching}
              className="iv-sel-primary-btn"
            >
              <Play size={16} />
              <span>{loading || isLaunching ? "Starting Interview…" : "Start Interview"}</span>
            </button>
          </div>

          <div className="iv-sel-card">
            <div className="iv-sel-context-head">
              <span style={{ display: "inline-flex", alignItems: "center", gap: "7px" }}>
                <ShieldCheck size={15} color="var(--ivs-accent)" />
                Profile Context
              </span>
              <Link to="/profile" className="iv-sel-context-link">
                Manage →
              </Link>
            </div>

            <ul className="iv-sel-context-rows">
              <li>
                <span>LeetCode</span>
                <strong>
                  {lcSolved > 0 ? `${lcSolved} solved` : lcProfile ? "Connected (0 solved)" : "Not connected"}
                </strong>
              </li>
              <li>
                <span>GitHub</span>
                <strong>
                  {ghRepos.length > 0 ? `${ghRepos.length} repositories` : ghProfile ? "Connected (0 repos)" : "Not connected"}
                </strong>
              </li>
              <li>
                <span>HackerRank</span>
                <strong>
                  {hrSolved > 0 ? `${hrSolved} solved` : hrProfile ? "Connected (0 solved)" : "Not connected"}
                </strong>
              </li>
              <li>
                <span>Resume Skills</span>
                <strong>
                  {skillsList.length > 0 ? `${skillsList.length} verified` : "No resume uploaded"}
                </strong>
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
      </div>

      {renderQuestionHistoryModal()}
    </div>
  );
}
