import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BookOpen,
  Bot,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  Clock3,
  Code2,
  Database,
  FileText,
  GitBranch,
  Globe2,
  History,
  Layers3,
  MessageSquareText,
  Network,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import ThemeSelector from "./ThemeSelector";
import "../pages/InterviewPage.css";

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "ta", label: "Tamil (தமிழ்)" },
  { code: "tanglish", label: "Tanglish" },
  { code: "hi", label: "Hindi (हिन्दी)" },
  { code: "ml", label: "Malayalam (മലയാളം)" },
];

const DURATIONS = [
  { minutes: 15, questions: 6 },
  { minutes: 30, questions: 10 },
  { minutes: 45, questions: 16 },
  { minutes: 60, questions: 22 },
];

const TRACK_CATEGORIES = [
  { id: "technical", label: "Technical" },
  { id: "coding", label: "Coding & DSA" },
  { id: "architecture", label: "Architecture" },
  { id: "projects", label: "Resume & Projects" },
  { id: "behavioral", label: "Behavioural & STAR" },
];

const CATEGORY_BY_TRACK = {
  comprehensive: "technical",
  backend: "technical",
  frontend: "technical",
  dsa: "coding",
  database: "architecture",
  system_design: "architecture",
  github: "projects",
  resume: "projects",
  behavioral: "behavioral",
};

const TRACK_RESOURCES = {
  comprehensive: ["resume", "github", "leetcode", "hackerrank"],
  dsa: ["leetcode", "hackerrank"],
  github: ["github"],
  resume: ["resume"],
  backend: ["resume", "github"],
  frontend: ["resume", "github"],
  database: ["hackerrank"],
  system_design: ["resume", "github"],
  behavioral: ["resume"],
};

const RESOURCE_LABELS = {
  resume: "Resume",
  github: "GitHub",
  leetcode: "LeetCode",
  hackerrank: "HackerRank",
};

const FALLBACK_TRACKS = [
  {
    id: "comprehensive",
    title: "Full-Stack Technical",
    role: "Full-Stack Engineer",
    description: "A broad interview across coding, architecture, projects and behavioural questions.",
    topics: ["Full stack", "Problem solving", "Projects"],
    icon: Sparkles,
  },
  {
    id: "dsa",
    title: "DSA & Coding",
    role: "Software Engineer (SDE / Algorithms)",
    description: "Solve coding problems and explain complexity, edge cases and trade-offs.",
    topics: ["Algorithms", "Data structures", "Coding"],
    icon: Code2,
  },
  {
    id: "github",
    title: "GitHub Codebase Review",
    role: "Full-Stack / Systems Engineer",
    description: "Discuss repository structure, implementation choices and production trade-offs.",
    topics: ["Code review", "Architecture", "Refactoring"],
    icon: GitBranch,
  },
  {
    id: "resume",
    title: "Resume & Projects",
    role: "Software Engineer",
    description: "Explain project ownership, technical decisions and measurable outcomes from your profile.",
    topics: ["Projects", "Ownership", "Impact"],
    icon: FileText,
  },
  {
    id: "backend",
    title: "Backend Engineering",
    role: "Backend Systems Engineer",
    description: "Cover API design, databases, concurrency and reliable service behaviour.",
    topics: ["APIs", "Concurrency", "Data"],
    icon: Layers3,
  },
  {
    id: "frontend",
    title: "Frontend Engineering",
    role: "Frontend Engineer",
    description: "Explore UI architecture, React behaviour, performance and browser fundamentals.",
    topics: ["React", "Performance", "Web"],
    icon: Layers3,
  },
  {
    id: "database",
    title: "Database & SQL",
    role: "Database & Backend Engineer",
    description: "Discuss query plans, indexes, transactions and data consistency.",
    topics: ["SQL", "Indexes", "Transactions"],
    icon: Database,
  },
  {
    id: "system_design",
    title: "System Design",
    role: "Distributed Systems Architect",
    description: "Design scalable services and explain reliability, storage and capacity choices.",
    topics: ["Scalability", "Reliability", "Trade-offs"],
    icon: Network,
  },
  {
    id: "behavioral",
    title: "Behavioural & STAR",
    role: "Software Engineer",
    description: "Practise clear stories about ownership, collaboration and difficult decisions.",
    topics: ["Leadership", "Collaboration", "STAR"],
    icon: MessageSquareText,
  },
];

const DIFFICULTIES = [
  { id: "adaptive", label: "Adaptive", detail: "Adjusts with your answers" },
  { id: "easy", label: "Easy", detail: "Foundational questions" },
  { id: "medium", label: "Medium", detail: "Standard interview depth" },
  { id: "hard", label: "Hard", detail: "Advanced trade-offs" },
];

const EXPERIENCE_LEVELS = [
  { id: "junior", label: "Junior", detail: "0–2 years" },
  { id: "mid", label: "Mid-level", detail: "2–5 years" },
  { id: "senior", label: "Senior", detail: "5+ years" },
];

const PERSONALITIES = [
  { id: "supportive", label: "Supportive", detail: "Patient prompts and clear guidance" },
  { id: "balanced", label: "Balanced", detail: "Professional and conversational" },
  { id: "challenging", label: "Challenging", detail: "Direct questions and deeper probes" },
];

const QUESTION_SOURCES = [
  { id: "adaptive", label: "Cyra adaptive", detail: "Cyra creates questions for the selected track." },
  { id: "question_bank", label: "Question bank first", detail: "Start from a bank question; Cyra generates later questions and follow-ups." },
];

const CODING_LANGUAGES = [
  { id: "python", label: "Python 3", domain: "dsa_py" },
  { id: "javascript", label: "JavaScript", domain: "dsa_js" },
  { id: "typescript", label: "TypeScript", domain: "dsa_ts" },
  { id: "java", label: "Java 17", domain: "dsa_java" },
  { id: "cpp", label: "C++ 20", domain: "dsa_cpp" },
];

const STEPS = [
  { id: 1, title: "Choose track", description: "Select an interview focus" },
  { id: 2, title: "Personalize", description: "Set your session preferences" },
  { id: 3, title: "Review & launch", description: "Check the session details" },
];

function getResourceState(resource, hasRecords) {
  if (resource?.verified === true || resource?.is_verified === true || resource?.verification_status === "verified") {
    return "verified";
  }
  if (!resource && !hasRecords) return "unavailable";
  if (resource?.connected === true && hasRecords) return "connected";
  if (resource?.connected === true || hasRecords || resource?.exists === true) return "partial";
  return "unavailable";
}

function getResourceText(state) {
  return {
    verified: "Verified",
    connected: "Connected",
    partial: "Partially available",
    unavailable: "Unavailable",
  }[state];
}

function OptionCards({ label, value, options, onChange, name, className = "" }) {
  return (
    <fieldset className={`ivw-option-field ${className}`}>
      <legend>{label}</legend>
      <div className="ivw-option-grid" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className={`ivw-option-card ${value === option.id ? "is-selected" : ""}`}
            aria-pressed={value === option.id}
            name={name}
            onClick={() => onChange(option.id)}
          >
            <span className="ivw-option-title">{option.label}</span>
            {option.detail && <span className="ivw-option-detail">{option.detail}</span>}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export default function InterviewSetupWizard({
  candidateName = "there",
  initialRole = "",
  resourceMeta = null,
  loading = false,
  onStartInterview = () => {},
  onOpenHistory = () => {},
  renderQuestionHistoryModal = () => null,
  onTestVoice = () => {},
}) {
  const [step, setStep] = useState(1);
  const [selectedTrackId, setSelectedTrackId] = useState("comprehensive");
  const [targetRole, setTargetRole] = useState(initialRole || FALLBACK_TRACKS[0].role);
  const [roleWasEdited, setRoleWasEdited] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState("en");
  const [difficulty, setDifficulty] = useState("adaptive");
  const [experienceLevel, setExperienceLevel] = useState("mid");
  const [activeCategory, setActiveCategory] = useState("all");
  const [isTestingVoice, setIsTestingVoice] = useState(false);
  const [selectedRepoId, setSelectedRepoId] = useState("");
  const [sessionMode, setSessionMode] = useState("fresh");
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [questionCount, setQuestionCount] = useState(10);
  const [personality, setPersonality] = useState("balanced");
  const [questionSource, setQuestionSource] = useState("adaptive");
  const [followUpDepth, setFollowUpDepth] = useState(1);
  const [feedbackFrequency, setFeedbackFrequency] = useState("each_answer");
  const [voiceInteraction, setVoiceInteraction] = useState(true);
  const [codingLanguage, setCodingLanguage] = useState("python");
  const [profileSources, setProfileSources] = useState([]);
  const [profileSourcesTouched, setProfileSourcesTouched] = useState(false);
  const [launchError, setLaunchError] = useState("");
  const testingTimerRef = useRef(null);

  const connectedResources = resourceMeta?.connected_resources || {};
  const github = connectedResources.github;
  const repositories = Array.isArray(github?.repositories) ? github.repositories : [];
  const leetcode = connectedResources.leetcode;
  const hackerrank = connectedResources.hackerrank;
  const resume = connectedResources.resume;
  const skills = Array.isArray(connectedResources.skills) ? connectedResources.skills : [];
  const projects = Array.isArray(connectedResources.projects) ? connectedResources.projects : [];

  const resources = useMemo(() => {
    const records = {
      resume: getResourceState(resume, Boolean(
        resume?.parsed || resume?.parsed_at || resume?.skills?.length || resume?.projects?.length
      )),
      github: getResourceState(github, repositories.length > 0),
      leetcode: getResourceState(leetcode, Boolean(leetcode?.username || leetcode?.total_solved > 0)),
      hackerrank: getResourceState(hackerrank, Boolean(hackerrank?.username || hackerrank?.total_solved > 0)),
    };
    return Object.entries(records).map(([id, state]) => ({
      id,
      label: RESOURCE_LABELS[id],
      state,
      detail:
        id === "resume" && resume?.skills_count
          ? `${resume.skills_count} extracted skills`
          : id === "github" && repositories.length
            ? `${repositories.length} ${repositories.length === 1 ? "repository" : "repositories"}`
            : id === "leetcode" && leetcode?.total_solved > 0
              ? `${leetcode.total_solved} solved`
              : id === "hackerrank" && hackerrank?.total_solved > 0
                ? `${hackerrank.total_solved} solved`
                : null,
    }));
  }, [resume, github, repositories.length, leetcode, hackerrank]);

  const availableTracks = useMemo(() => {
    const remoteTracks = resourceMeta?.available_modes || resourceMeta?.categories;
    const remoteById = new Map(
      Array.isArray(remoteTracks) ? remoteTracks.map((track) => [track.id, track]) : []
    );
    return FALLBACK_TRACKS.map((base) => {
      const remote = remoteById.get(base.id) || {};
      return {
        ...base,
        ...remote,
        id: base.id,
        icon: base.icon,
        category: CATEGORY_BY_TRACK[base.id],
        topics: Array.isArray(remote.topics) && remote.topics.length ? remote.topics : base.topics,
        connected_platforms: remote.connected_platforms || [],
      };
    });
  }, [resourceMeta]);

  const currentTrack =
    availableTracks.find((track) => track.id === selectedTrackId) || availableTracks[0];
  const selectedLanguageLabel =
    LANGUAGES.find((language) => language.code === selectedLanguage)?.label || "English";
  const selectedDifficultyLabel =
    DIFFICULTIES.find((option) => option.id === difficulty)?.label || "Adaptive";
  const selectedExperienceLabel =
    EXPERIENCE_LEVELS.find((option) => option.id === experienceLevel)?.label || "Mid-level";
  const selectedPersonalityLabel =
    PERSONALITIES.find((option) => option.id === personality)?.label || "Balanced";
  const selectedSourceLabel =
    QUESTION_SOURCES.find((option) => option.id === questionSource)?.label || "Cyra adaptive";
  const selectedRepo =
    repositories.find((repository) => String(repository.id) === String(selectedRepoId)) || null;

  const filteredTracks = useMemo(
    () => activeCategory === "all"
      ? availableTracks
      : availableTracks.filter((track) => track.category === activeCategory),
    [activeCategory, availableTracks]
  );

  useEffect(() => {
    if (!availableTracks.some((track) => track.id === selectedTrackId) && availableTracks.length) {
      setSelectedTrackId(availableTracks[0].id);
    }
  }, [availableTracks, selectedTrackId]);

  useEffect(() => {
    if (profileSourcesTouched) return;
    setProfileSources(resources.filter((resource) => resource.state !== "unavailable").map((resource) => resource.id));
  }, [resources, profileSourcesTouched]);

  useEffect(() => () => {
    if (testingTimerRef.current) window.clearTimeout(testingTimerRef.current);
  }, []);

  const handleSelectTrack = (track) => {
    setSelectedTrackId(track.id);
    setLaunchError("");
    if (!roleWasEdited && track.role) setTargetRole(track.role);
  };

  const handleTestVoice = () => {
    if (testingTimerRef.current) window.clearTimeout(testingTimerRef.current);
    setIsTestingVoice(true);
    onTestVoice(
      `Hello ${candidateName || "there"}. I am Cyra, your AI interviewer. I am ready to guide you through this session.`,
      selectedLanguage
    );
    testingTimerRef.current = window.setTimeout(() => setIsTestingVoice(false), 3000);
  };

  const toggleProfileSource = (resourceId) => {
    setProfileSourcesTouched(true);
    setProfileSources((selected) => selected.includes(resourceId)
      ? selected.filter((item) => item !== resourceId)
      : [...selected, resourceId]);
  };

  const handleLaunch = () => {
    if (!currentTrack || !targetRole.trim()) {
      setLaunchError("Enter a target role before starting your interview.");
      setStep(2);
      return;
    }
    if (!Number.isInteger(Number(questionCount)) || Number(questionCount) < 1 || Number(questionCount) > 30) {
      setLaunchError("Choose between 1 and 30 questions.");
      setStep(2);
      return;
    }
    const language = CODING_LANGUAGES.find((option) => option.id === codingLanguage);
    const preferences = {
      difficulty,
      experienceLevel,
      questionSource,
      personality,
      followUpDepth,
      feedbackFrequency,
      voiceInteraction,
      codingLanguage,
      profileSources,
    };
    onStartInterview(
      currentTrack.id,
      currentTrack.title,
      targetRole.trim(),
      profileSources.includes("github") && selectedRepo?.id ? Number(selectedRepo.id) : null,
      sessionMode,
      Number(questionCount),
      Number(durationMinutes),
      selectedLanguage,
      null,
      preferences,
      language?.domain || "dsa_py"
    );
  };

  const trackStages = currentTrack?.topics?.slice(0, 4) || [];
  const SelectedTrackIcon = currentTrack?.icon || Sparkles;
  const resourceNames = resources
    .filter((resource) => profileSources.includes(resource.id))
    .map((resource) => resource.label);
  const isDsaTrack = selectedTrackId === "dsa";
  const launchDisabled = loading || !targetRole.trim();
  const handlePreviewAction = () => {
    if (step < 3) {
      setStep(step + 1);
      setLaunchError("");
      return;
    }
    handleLaunch();
  };

  return (
    <div className="interview-page-wrapper">
      <header className="interview-header">
        <div className="interview-header-brand">
          <Link to="/dashboard" className="interview-back-btn" title="Return to Dashboard">
            <ArrowLeft size={15} /> Dashboard
          </Link>
          <div className="ivw-brand">
            <span className="ivw-brand-mark"><Bot size={17} /></span>
            <div>
              <div className="ivw-brand-title">Interview Studio</div>
              <div className="interview-header-status"><span className="interview-pulse-dot" /> Setup</div>
            </div>
          </div>
        </div>
        <div className="interview-header-controls">
          <ThemeSelector compact />
          <button type="button" data-testid="open-history-btn" onClick={onOpenHistory} className="interview-back-btn">
            <History size={15} /> Question History
          </button>
        </div>
      </header>

      <main className="ivw-layout" data-testid="interview-setup-workbench">
        <div className="ivw-main">
          <div className="ivw-intro">
            <div>
              <span className="ivw-eyebrow"><Sparkles size={14} /> Interview setup</span>
              <h1>Build your interview session</h1>
              <p>Choose what to practise. Set how Cyra interviews you.</p>
            </div>
            <div className="ivw-stepper" role="navigation" aria-label="Interview setup steps">
              {STEPS.map((item, index) => (
                <React.Fragment key={item.id}>
                  <button
                    type="button"
                    className={`ivw-step ${step === item.id ? "is-current" : ""} ${step > item.id ? "is-complete" : ""}`}
                    aria-current={step === item.id ? "step" : undefined}
                    aria-label={`Step ${item.id}: ${item.title}. ${item.description}`}
                    onClick={() => { setStep(item.id); setLaunchError(""); }}
                  >
                    <span className="ivw-step-number">{step > item.id ? <Check size={14} /> : item.id}</span>
                    <span className="ivw-step-copy"><strong>{item.title}</strong><small>{item.description}</small></span>
                  </button>
                  {index < STEPS.length - 1 && <span className="ivw-step-connector" aria-hidden="true" />}
                </React.Fragment>
              ))}
            </div>
          </div>

          {step === 1 && (
            <section className="ivw-section" aria-labelledby="ivw-track-heading">
              <div className="ivw-section-heading">
                <div>
                  <span className="ivw-kicker">Step 1</span>
                  <h2 id="ivw-track-heading">Choose an interview track</h2>
                  <p>All nine CareerVerse tracks are available. Choose one to see its focus.</p>
                </div>
                <span className="ivw-count">{availableTracks.length} tracks</span>
              </div>
              <div className="ivw-category-tabs" role="tablist" aria-label="Filter tracks by category">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeCategory === "all"}
                  className={activeCategory === "all" ? "is-active" : ""}
                  onClick={() => setActiveCategory("all")}
                >
                  All tracks
                </button>
                {TRACK_CATEGORIES.map((category) => (
                  <button
                    type="button"
                    role="tab"
                    key={category.id}
                    aria-selected={activeCategory === category.id}
                    className={activeCategory === category.id ? "is-active" : ""}
                    onClick={() => setActiveCategory(category.id)}
                  >
                    {category.label}
                  </button>
                ))}
              </div>
              <div className="ivw-track-grid" role="group" aria-label="Interview tracks">
                {filteredTracks.map((track) => {
                  const Icon = track.icon;
                  const isSelected = selectedTrackId === track.id;
                  const linkedResources = (TRACK_RESOURCES[track.id] || [])
                    .map((id) => resources.find((resource) => resource.id === id))
                    .filter((resource) => resource && resource.state !== "unavailable");
                  return (
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      key={track.id}
                      className={`ivw-track-card ${isSelected ? "is-selected" : ""}`}
                      onClick={() => handleSelectTrack(track)}
                    >
                      <span className="ivw-track-card-top">
                        <span className="ivw-track-icon"><Icon size={19} /></span>
                        {track.is_recommended && <span className="ivw-recommended"><Sparkles size={12} /> Recommended</span>}
                        {isSelected && <span className="ivw-selected-mark"><Check size={13} /></span>}
                      </span>
                      <span className="ivw-track-title">{track.title}</span>
                      <span className="ivw-track-description">{track.description || track.subtitle}</span>
                      <span className="ivw-track-tags">
                        {(track.topics || []).slice(0, 3).map((topic) => <span key={topic}>{topic}</span>)}
                      </span>
                      {linkedResources.length > 0 && (
                        <span className="ivw-track-sources" aria-label="Connected profile resources">
                          <CheckCircle2 size={13} />
                          {linkedResources.map((resource) => `${resource.label} ${getResourceText(resource.state).toLowerCase()}`).join(" · ")}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="ivw-step-actions">
                <span className="ivw-action-note">Your selected track stays saved as you move between steps.</span>
                <button type="button" className="ivw-primary-button" onClick={() => setStep(2)}>
                  Personalize session <ArrowRight size={16} />
                </button>
              </div>
            </section>
          )}

          {step === 2 && (
            <section className="ivw-section" aria-labelledby="ivw-personalize-heading">
              <div className="ivw-section-heading">
                <div>
                  <span className="ivw-kicker">Step 2</span>
                  <h2 id="ivw-personalize-heading">Personalize your session</h2>
                  <p>These preferences shape question selection, follow-ups and Cyra’s responses.</p>
                </div>
                <SlidersHorizontal size={19} />
              </div>

              <div className="ivw-setting-grid">
                <div className="ivw-control-group">
                  <label htmlFor="ivw-target-role">Target role</label>
                  <input
                    id="ivw-target-role"
                    value={targetRole}
                    maxLength={200}
                    onChange={(event) => {
                      setTargetRole(event.target.value);
                      setRoleWasEdited(true);
                      setLaunchError("");
                    }}
                    placeholder="For example, Backend Engineer"
                  />
                </div>
                <div className="ivw-control-group">
                  <label htmlFor="ivw-session-mode">Session format</label>
                  <select id="ivw-session-mode" value={sessionMode} onChange={(event) => setSessionMode(event.target.value)}>
                    <option value="fresh">Fresh interview</option>
                    <option value="revision">Targeted revision</option>
                    <option value="mock_exam">Mock assessment</option>
                  </select>
                </div>
              </div>

              <OptionCards
                label="Experience level"
                name="experience-level"
                value={experienceLevel}
                onChange={setExperienceLevel}
                options={EXPERIENCE_LEVELS}
              />
              <OptionCards
                label="Difficulty"
                name="difficulty"
                value={difficulty}
                onChange={setDifficulty}
                options={DIFFICULTIES}
              />

              <div className="ivw-setting-grid ivw-session-controls">
                <div className="ivw-control-group ivw-control-span">
                  <span className="ivw-control-label">Duration</span>
                  <div className="ivw-duration-options" role="group" aria-label="Interview duration">
                    {DURATIONS.map((duration) => (
                      <button
                        key={duration.minutes}
                        type="button"
                        aria-pressed={durationMinutes === duration.minutes}
                        className={durationMinutes === duration.minutes ? "is-selected" : ""}
                        onClick={() => {
                          setDurationMinutes(duration.minutes);
                          setQuestionCount(duration.questions);
                        }}
                      >
                        <strong>{duration.minutes} min</strong>
                        <span>{duration.questions} questions suggested</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="ivw-control-group">
                  <label htmlFor="ivw-question-count">Question count</label>
                  <div className="ivw-number-control">
                    <button
                      type="button"
                      aria-label="Decrease question count"
                      disabled={questionCount <= 1}
                      onClick={() => setQuestionCount((count) => Math.max(1, count - 1))}
                    >−</button>
                    <input
                      id="ivw-question-count"
                      type="number"
                      min="1"
                      max="30"
                      value={questionCount}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        if (Number.isInteger(next)) setQuestionCount(Math.min(30, Math.max(1, next)));
                        else if (event.target.value === "") setQuestionCount("");
                      }}
                      onBlur={() => {
                        if (!questionCount) setQuestionCount(1);
                      }}
                    />
                    <button
                      type="button"
                      aria-label="Increase question count"
                      disabled={questionCount >= 30}
                      onClick={() => setQuestionCount((count) => Math.min(30, count + 1))}
                    >+</button>
                  </div>
                </div>
                <div className="ivw-control-group">
                  <label htmlFor="ivw-language">Interview language</label>
                  <select id="ivw-language" value={selectedLanguage} onChange={(event) => setSelectedLanguage(event.target.value)}>
                    {LANGUAGES.map((language) => <option key={language.code} value={language.code}>{language.label}</option>)}
                  </select>
                </div>
              </div>

              {isDsaTrack && (
                <div className="ivw-control-group ivw-code-language">
                  <label htmlFor="ivw-coding-language"><Code2 size={15} /> Coding language</label>
                  <select id="ivw-coding-language" value={codingLanguage} onChange={(event) => setCodingLanguage(event.target.value)}>
                    {CODING_LANGUAGES.map((language) => <option key={language.id} value={language.id}>{language.label}</option>)}
                  </select>
                </div>
              )}

              <div className="ivw-setting-divider" />
              <h3 className="ivw-subheading"><Bot size={17} /> Cyra’s interview style</h3>
              <OptionCards
                label="Interviewer personality"
                name="interviewer-personality"
                value={personality}
                onChange={setPersonality}
                options={PERSONALITIES}
              />
              <div className="ivw-setting-grid">
                <div className="ivw-control-group">
                  <label htmlFor="ivw-question-source">Question source</label>
                  <select id="ivw-question-source" value={questionSource} onChange={(event) => setQuestionSource(event.target.value)}>
                    {QUESTION_SOURCES.map((source) => <option key={source.id} value={source.id}>{source.label}</option>)}
                  </select>
                  <small>{QUESTION_SOURCES.find((source) => source.id === questionSource)?.detail}</small>
                </div>
                <div className="ivw-control-group">
                  <label htmlFor="ivw-follow-up-depth">Follow-up depth</label>
                  <select id="ivw-follow-up-depth" value={followUpDepth} onChange={(event) => setFollowUpDepth(Number(event.target.value))}>
                    <option value={0}>No follow-up questions</option>
                    <option value={1}>Up to 1 follow-up</option>
                    <option value={2}>Up to 2 follow-ups</option>
                  </select>
                </div>
                <div className="ivw-control-group">
                  <label htmlFor="ivw-feedback-frequency">Feedback frequency</label>
                  <select id="ivw-feedback-frequency" value={feedbackFrequency} onChange={(event) => setFeedbackFrequency(event.target.value)}>
                    <option value="each_answer">After every answer</option>
                    <option value="final_summary">End-of-session summary</option>
                  </select>
                </div>
                <div className="ivw-toggle-card">
                  <span className="ivw-toggle-copy"><AudioLines size={17} /><span><strong>Spoken questions and Cyra replies</strong><small>Hear interview questions, feedback and Cyra’s responses</small></span></span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={voiceInteraction}
                    aria-label="Voice interaction"
                    className={`ivw-switch ${voiceInteraction ? "is-on" : ""}`}
                    onClick={() => setVoiceInteraction((enabled) => !enabled)}
                  ><span /></button>
                </div>
              </div>

              <div className="ivw-setting-divider" />
              <div className="ivw-resource-heading">
                <div>
                  <h3 className="ivw-subheading"><ShieldCheck size={17} /> Profile grounding</h3>
                  <p>Select the connected resources Cyra may use. Unavailable sources stay off.</p>
                </div>
                <Link to="/resume" className="ivw-manage-link">Manage profile <ArrowRight size={14} /></Link>
              </div>
              <div className="ivw-resource-grid">
                {resources.map((resource) => {
                  const selected = profileSources.includes(resource.id);
                  const unavailable = resource.state === "unavailable";
                  return (
                    <label className={`ivw-resource-card ${unavailable ? "is-unavailable" : ""}`} key={resource.id}>
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={unavailable}
                        onChange={() => toggleProfileSource(resource.id)}
                      />
                      <span className="ivw-resource-icon">
                        {resource.id === "resume" ? <FileText size={17} />
                          : resource.id === "github" ? <GitBranch size={17} />
                            : resource.id === "leetcode" ? <Code2 size={17} />
                              : <BookOpen size={17} />}
                      </span>
                      <span className="ivw-resource-copy">
                        <strong>{resource.label}</strong>
                        <small>{resource.detail || getResourceText(resource.state)}</small>
                      </span>
                      <span className={`ivw-resource-state state-${resource.state}`}>
                        {resource.state === "verified" && <CheckCircle2 size={13} />}
                        {getResourceText(resource.state)}
                      </span>
                    </label>
                  );
                })}
              </div>

              {github && repositories.length > 0 && profileSources.includes("github") && (
                <div className="ivw-control-group ivw-repository-select">
                  <label htmlFor="ivw-repository">GitHub repository</label>
                  <select id="ivw-repository" value={selectedRepoId} onChange={(event) => setSelectedRepoId(event.target.value)}>
                    <option value="">Use the most relevant connected repository</option>
                    {repositories.filter((repository) => repository.id != null).map((repository) => (
                      <option key={repository.id} value={repository.id}>
                        {repository.name}{repository.language ? ` · ${repository.language}` : ""}
                      </option>
                    ))}
                  </select>
                  {!repositories.some((repository) => repository.id != null) && (
                    <small>Repository IDs are not available, so Cyra will use the connected profile context.</small>
                  )}
                </div>
              )}

              {onTestVoice && (
                <button type="button" className="ivw-test-voice" onClick={handleTestVoice} disabled={isTestingVoice}>
                  <AudioLines size={16} /> {isTestingVoice ? "Playing voice sample…" : "Test Cyra’s voice"}
                </button>
              )}

              {launchError && <p className="ivw-error" role="alert">{launchError}</p>}
              <div className="ivw-step-actions">
                <button type="button" className="ivw-secondary-button" onClick={() => { setStep(1); setLaunchError(""); }}>
                  <ArrowLeft size={16} /> Back to tracks
                </button>
                <button type="button" className="ivw-primary-button" onClick={() => { setStep(3); setLaunchError(""); }}>
                  Review session <ArrowRight size={16} />
                </button>
              </div>
            </section>
          )}

          {step === 3 && (
            <section className="ivw-section" aria-labelledby="ivw-review-heading">
              <div className="ivw-section-heading">
                <div>
                  <span className="ivw-kicker">Step 3</span>
                  <h2 id="ivw-review-heading">Review your interview</h2>
                  <p>Check the track and preferences before creating your session.</p>
                </div>
                <CheckCircle2 size={20} />
              </div>
              <div className="ivw-review-track">
                <span className="ivw-track-icon"><SelectedTrackIcon size={20} /></span>
                <div><small>Selected track</small><strong>{currentTrack.title}</strong><p>{currentTrack.description || currentTrack.subtitle}</p></div>
                <button type="button" className="ivw-text-button" onClick={() => setStep(1)}>Change</button>
              </div>
              <div className="ivw-review-grid">
                <div><span>Target role</span><strong>{targetRole || "Not set"}</strong></div>
                <div><span>Experience</span><strong>{selectedExperienceLabel}</strong></div>
                <div><span>Difficulty</span><strong>{selectedDifficultyLabel}</strong></div>
                <div><span>Session length</span><strong>{durationMinutes} minutes</strong></div>
                <div><span>Question count</span><strong>{questionCount} questions</strong></div>
                <div><span>Language</span><strong>{selectedLanguageLabel}</strong></div>
                <div><span>Question source</span><strong>{selectedSourceLabel}</strong></div>
                <div><span>Cyra’s style</span><strong>{selectedPersonalityLabel}</strong></div>
                <div><span>Follow-up depth</span><strong>{followUpDepth} {followUpDepth === 1 ? "question" : "questions"}</strong></div>
                <div><span>Feedback</span><strong>{feedbackFrequency === "each_answer" ? "After every answer" : "End-of-session summary"}</strong></div>
                {isDsaTrack && <div><span>Coding language</span><strong>{CODING_LANGUAGES.find((option) => option.id === codingLanguage)?.label}</strong></div>}
                <div><span>Cyra voice output</span><strong>{voiceInteraction ? "On" : "Off"}</strong></div>
              </div>
              <div className="ivw-review-resources">
                <strong>Profile sources</strong>
                <span>{resourceNames.length ? resourceNames.join(" · ") : "No profile resources selected"}</span>
              </div>
              <div className="ivw-review-stages">
                <strong>Interview focus</strong>
                <div>{trackStages.map((stage, index) => <span key={`${stage}-${index}`}><i>{index + 1}</i>{stage}</span>)}</div>
              </div>
              {launchError && <p className="ivw-error" role="alert">{launchError}</p>}
              <div className="ivw-step-actions">
                <button type="button" className="ivw-secondary-button" onClick={() => setStep(2)}>
                  <ArrowLeft size={16} /> Back to settings
                </button>
                <button type="button" className="ivw-primary-button" data-testid="start-interview-btn" onClick={handleLaunch} disabled={launchDisabled}>
                  <Play size={16} /> {loading ? "Starting interview…" : "Start interview"}
                </button>
              </div>
            </section>
          )}
        </div>

        <aside className="ivw-preview-rail" aria-label="Live session preview">
          <section className="ivw-preview-card" aria-live="polite">
            <div className="ivw-preview-heading"><span><Play size={14} /></span><h2>Session preview</h2></div>
            <div className="ivw-preview-track">
              <span>Selected track</span><strong>{currentTrack?.title}</strong>
            </div>
            <dl className="ivw-preview-list">
              <div><dt><BriefcaseBusiness size={14} /> Target role</dt><dd>{targetRole || "Add a target role"}</dd></div>
              <div><dt><Layers3 size={14} /> Experience</dt><dd>{selectedExperienceLabel}</dd></div>
              <div><dt><SlidersHorizontal size={14} /> Difficulty</dt><dd>{selectedDifficultyLabel}</dd></div>
              <div><dt><Clock3 size={14} /> Duration</dt><dd>{durationMinutes} minutes</dd></div>
              <div><dt><MessageSquareText size={14} /> Questions</dt><dd>{questionCount}</dd></div>
              <div><dt><Globe2 size={14} /> Language</dt><dd>{selectedLanguageLabel}</dd></div>
              <div><dt><Bot size={14} /> Cyra</dt><dd>{selectedPersonalityLabel}</dd></div>
              <div><dt><BookOpen size={14} /> Question source</dt><dd>{selectedSourceLabel}</dd></div>
              <div><dt><MessageSquareText size={14} /> Follow-up depth</dt><dd>{followUpDepth}</dd></div>
              <div><dt><ShieldCheck size={14} /> Feedback</dt><dd>{feedbackFrequency === "each_answer" ? "After every answer" : "End-of-session summary"}</dd></div>
              <div><dt><AudioLines size={14} /> Voice output</dt><dd>{voiceInteraction ? "On" : "Off"}</dd></div>
              {isDsaTrack && (
                <div>
                  <dt><Code2 size={14} /> Coding language</dt>
                  <dd>{CODING_LANGUAGES.find((option) => option.id === codingLanguage)?.label}</dd>
                </div>
              )}
              {selectedRepo && <div><dt><GitBranch size={14} /> Repository</dt><dd>{selectedRepo.name}</dd></div>}
            </dl>
            <div className="ivw-preview-journey">
              <h3>Interview focus</h3>
              <div className="ivw-journey-list">
                {trackStages.map((stage, index) => (
                  <span key={`${stage}-${index}`}><i>{index + 1}</i><span>{stage}</span></span>
                ))}
              </div>
            </div>
          </section>

          <section className="ivw-preview-card ivw-preview-resources">
            <div className="ivw-preview-heading"><span><ShieldCheck size={15} /></span><h2>Profile resources</h2></div>
            <div className="ivw-preview-resource-list">
              {resources.map((resource) => (
                <div key={resource.id}>
                  <span>{resource.label}</span>
                  <strong className={`state-${resource.state}`}>
                    {profileSources.includes(resource.id) && <CheckCircle2 size={13} />}
                    {getResourceText(resource.state)}
                  </strong>
                </div>
              ))}
            </div>
            <p>Only selected resources are available to Cyra for this session.</p>
          </section>

          <div className="ivw-preview-launch">
            <button type="button" className="ivw-primary-button" onClick={handlePreviewAction} disabled={step === 3 && launchDisabled}>
              {step < 3 ? <ArrowRight size={16} /> : <Play size={16} />}
              {loading ? "Starting interview…" : step < 3 ? "Continue setup" : "Start interview"}
            </button>
            <small>{step < 3 ? "You can keep editing before the interview starts." : "Your session will use the settings shown above."}</small>
            {launchError && step !== 2 && <p className="ivw-error" role="alert">{launchError}</p>}
          </div>
        </aside>
      </main>
      {renderQuestionHistoryModal()}
    </div>
  );
}
