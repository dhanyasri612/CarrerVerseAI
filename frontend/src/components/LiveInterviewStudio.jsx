import React, { useEffect, useMemo, useState } from "react";
import Editor from "@monaco-editor/react";
import { marked } from "marked";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  FlaskConical,
  Globe,
  Layers,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  PhoneOff,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  Terminal,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import CyraRobotAvatar from "./CyraRobotAvatar";
import ThemeSelector from "./ThemeSelector";
import ProctoringMonitorPanel from "./ProctoringMonitorPanel";
import InterviewStageTimeline from "./InterviewStageTimeline";
import SessionIntelligencePanel from "./SessionIntelligencePanel";
import CyraChatPanel from "./CyraChatPanel";
import { useTheme } from "../context/ThemeContext";
import { chatWithCyra } from "../services/careerService";
import { proctoringController } from "../services/proctoringController";
import { getLanguageConfig } from "../services/speechService";
import "../styles/interviewStudioRedesign.css";

const DOMAIN_META = {
  dsa_py: { label: "Python 3", file: "solution.py", monaco: "python" },
  dsa_js: { label: "JavaScript", file: "solution.js", monaco: "javascript" },
  dsa_ts: { label: "TypeScript", file: "solution.ts", monaco: "typescript" },
  dsa_java: { label: "Java 17", file: "Solution.java", monaco: "java" },
  dsa_cpp: { label: "C++ 20", file: "solution.cpp", monaco: "cpp" },
  db_sql: { label: "SQL", file: "query.sql", monaco: "sql" },
  backend_fastapi: { label: "FastAPI (Python)", file: "app.py", monaco: "python" },
  backend_node: { label: "Node.js", file: "server.js", monaco: "javascript" },
  frontend_react: { label: "React / JS", file: "App.jsx", monaco: "javascript" },
};

function renderMarkdownHtml(text) {
  if (!text) return "";
  try {
    return marked.parse(String(text), { gfm: true, breaks: true });
  } catch {
    return String(text);
  }
}

export default function LiveInterviewStudio({
  role = "Software Engineer (SDE)",
  timeLeft = 120,
  isTimerPaused = false,
  toggleTimerPause = null,
  isFullscreen = false,
  toggleFullscreen = () => {},
  handleCompleteInterview = () => {},
  handleResetToSetup = () => {},
  selectedLanguage = "en",
  setSelectedLanguage = () => {},
  supportedLanguages = [],
  handleLanguageChange = null,
  isTranslatingLanguage = false,
  handleSpeakAgain = null,
  voiceStatus = null,
  micStatus = null,
  isGeneratingQuestion = false,
  currentQuestion = null,
  session = null,
  currentQIndex = 1,
  coreQuestionNumber = null,
  totalCoreQuestions = null,
  isFollowUp = false,
  parsedQ = null,
  selectedDomainKey = "dsa_py",
  handleDomainChange = () => {},
  codeSnippet = "",
  setCodeSnippet = () => {},
  handleRunCode = () => {},
  handleResetTemplate = () => {},
  isRunningCode = false,
  executionOutput = null,
  isAgentSpeaking = false,
  speakText = () => {},
  isMuted = false,
  toggleMute = null,
  cameraActive = false,
  startCamera = () => {},
  stopCamera = () => {},
  videoRef = null,
  showSettingsModal = false,
  setShowSettingsModal = () => {},
  speechRate = 1.0,
  onChangeSpeechRate = null,
  candidateAnswer = "",
  setCandidateAnswer = () => {},
  handleAnswerSubmit = () => {},
  loading = false,
  isListening = false,
  toggleListening = () => {},
  feedback = null,
  dismissFeedback = false,
  setDismissFeedback = () => {},
  renderQuestionHistoryModal = () => null,
  codeExecutionResults = null,
  handleSubmitCodeFromWorkbench = () => {},
  submissionsHistory = [],
  mode = "dsa",
  interviewMode = "dsa",
  connectedResources = null,
  proctoringStatus = null,
  onAcknowledgeWarning = () => {},
  onPausePractice = () => {},
  onResumePractice = () => {},
  isDsaQuestion = false,
  showCodeScratchpad = false,
  setShowCodeScratchpad = null,
  isPostAnswerTeaching = false,
  pendingNextQuestion = null,
  onProceedToNextQuestion = null,
  onRetryCurrentQuestion = null,
  onSkipUnansweredQuestion = null,
  timerAlert = false,
  error = null,
  setError = () => {},
  availableVoices = [],
  onSelectVoice = () => {},
}) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const activeMode = (mode || interviewMode || "dsa").toLowerCase();
  const qObj = typeof currentQuestion === "object" && currentQuestion !== null ? currentQuestion : {};
  const qTypeLow = String(qObj.question_type || "").toLowerCase();

  const isExplicitNonCoding =
    qTypeLow === "behavioral" ||
    qTypeLow === "hr" ||
    qTypeLow === "resume" ||
    qTypeLow === "conceptual" ||
    qTypeLow === "system_design";

  const isBehavioral =
    qTypeLow === "behavioral" ||
    qTypeLow === "hr" ||
    (!qObj.requires_code && (activeMode.includes("behavioral") || activeMode.includes("hr")));

  const isGithub =
    qTypeLow === "github" ||
    qTypeLow === "project" ||
    (!qObj.requires_code && (activeMode.includes("github") || activeMode.includes("project")));

  const isCodingDomain =
    Boolean(qObj.requires_code) ||
    qTypeLow === "coding" ||
    (!isExplicitNonCoding &&
      (Boolean(isDsaQuestion) ||
        activeMode.includes("dsa") ||
        activeMode.includes("coding") ||
        activeMode.includes("algo") ||
        activeMode.includes("database") ||
        activeMode.includes("sql")));

  const isCodingLayout = isCodingDomain || Boolean(showCodeScratchpad);

  const effectiveCoreIndex =
    coreQuestionNumber ||
    session?.core_question_number ||
    qObj.core_question_index ||
    currentQIndex ||
    1;
  const effectiveTotalQuestions =
    totalCoreQuestions ||
    session?.total_core_questions ||
    qObj.total_core_questions ||
    5;
  const effectiveFollowUp = Boolean(isFollowUp || session?.is_follow_up || qObj.is_follow_up);

  const [centerTab, setCenterTab] = useState("editor");
  const [activeLesson, setActiveLesson] = useState(null);
  const [isFetchingLesson, setIsFetchingLesson] = useState(false);
  const [responseTab, setResponseTab] = useState("text");
  const [questionDetailTab, setQuestionDetailTab] = useState("constraints");
  const [mobilePane, setMobilePane] = useState("interview"); // interview | cyra | proctoring | chat
  const [tabletRightTab, setTabletRightTab] = useState("all"); // all | chat | proctoring | session
  const [primaryLeftView, setPrimaryLeftView] = useState("robot");
  const [editorExpanded, setEditorExpanded] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [hasCodeEdited, setHasCodeEdited] = useState(false);
  const [testCasesList, setTestCasesList] = useState([]);

  useEffect(() => {
    setHasCodeEdited(false);
  }, [currentQuestion]);

  const answeredCount = useMemo(() => {
    const tList = Array.isArray(session?.transcript) ? session.transcript : [];
    const fromTranscript = tList.filter((t) => Boolean(String(t?.answer || "").trim())).length;
    return Math.max(fromTranscript, Math.max(0, Number(effectiveCoreIndex) - 1));
  }, [session?.transcript, effectiveCoreIndex]);

  useEffect(() => {
    const exs = qObj.examples || [];
    if (exs.length > 0) {
      setTestCasesList(
        exs.map((ex, idx) => ({
          id: idx + 1,
          input: typeof ex.input === "object" ? JSON.stringify(ex.input) : String(ex.input || ""),
          expected: typeof ex.output === "object" ? JSON.stringify(ex.output) : String(ex.output || ""),
          actual: null,
          status: "pending",
          error: null,
        }))
      );
    } else {
      setTestCasesList([
        { id: 1, input: "Sample Case 1", expected: "Expected Output 1", actual: null, status: "pending", error: null },
        { id: 2, input: "Edge Case", expected: "Expected Output 2", actual: null, status: "pending", error: null },
      ]);
    }
  }, [currentQuestion]);

  useEffect(() => {
    if (codeExecutionResults && Array.isArray(codeExecutionResults.results)) {
      setTestCasesList((prev) =>
        prev.map((tc, idx) => {
          const resItem =
            codeExecutionResults.results[idx] ||
            codeExecutionResults.results.find((r) => r.caseNumber === tc.id);
          if (!resItem) return tc;
          return {
            ...tc,
            input: resItem.input || tc.input,
            expected: resItem.expected || tc.expected,
            actual: resItem.actual,
            status: resItem.passed ? "passed" : "failed",
            error: resItem.error || null,
          };
        })
      );
    }
  }, [codeExecutionResults]);

  const attachVideoSource = (node) => {
    if (!node) return;
    if (videoRef) {
      if (typeof videoRef === "function") videoRef(node);
      else videoRef.current = node;
    }
    const stream = window.__activeVideoStream;
    if (stream && node.srcObject !== stream) {
      node.srcObject = stream;
      node.play().catch(() => {});
    }
  };

  useEffect(() => {
    if (cameraActive && window.__activeVideoStream) {
      document.querySelectorAll("video[data-candidate-camera='true']").forEach((el) => {
        if (el.srcObject !== window.__activeVideoStream) {
          el.srcObject = window.__activeVideoStream;
          el.play().catch(() => {});
        }
      });
    }
  }, [cameraActive, primaryLeftView, videoRef]);

  const questionTitle =
    qObj.topic ||
    parsedQ?.topic ||
    (isCodingDomain
      ? "Algorithmic Problem Solving"
      : isBehavioral
      ? "Behavioral & Leadership Scenario"
      : isGithub
      ? "Codebase Architecture & Trade-offs"
      : "Technical & System Architecture");

  const questionDifficulty = (qObj.difficulty || qObj.difficulty_tier || "Medium").toUpperCase();
  const questionText =
    qObj.question ||
    (typeof currentQuestion === "string"
      ? currentQuestion
      : parsedQ?.description || "Analyze the problem scenario and formulate your optimal solution.");

  const constraintsList =
    Array.isArray(qObj.constraints) && qObj.constraints.length > 0
      ? qObj.constraints
      : [
          "Formulate an optimal solution meeting time & space complexity bounds.",
          "Handle boundary conditions, empty inputs, and edge cases cleanly.",
        ];

  const examplesList = Array.isArray(qObj.examples) ? qObj.examples : [];
  const hintsList =
    Array.isArray(qObj.hints) && qObj.hints.length > 0
      ? qObj.hints
      : ["Identify the key invariant and evaluate time/space trade-offs before coding."];

  const suggestedPoints =
    Array.isArray(qObj.suggested_points) && qObj.suggested_points.length > 0
      ? qObj.suggested_points
      : [
          "Situation — Set concise technical context",
          "Task — Define your specific ownership",
          "Action — Explain architecture, steps, and trade-offs",
          "Result — Share measurable outcomes and lessons",
        ];

  const connectedRepos = Array.isArray(connectedResources?.github?.repositories)
    ? connectedResources.github.repositories
    : [];

  const repoContext = qObj.repository_context || {
    tech_stack: "Connected Candidate Profile & Stack",
    key_features: "Production architecture, API contracts, and system design",
    architecture: "Modular services and verified portfolio repositories",
    repositories: connectedRepos.slice(0, 3).map((r) => ({
      name: r.name,
      desc: r.language ? `${r.language} repository` : "Connected repository",
    })),
  };

  const relatedFilesList = (qObj.related_files || []).map((rf) =>
    typeof rf === "string"
      ? { file: rf, desc: "Repository source file" }
      : { file: rf.file || rf.name || "source_file", desc: rf.description || rf.desc || "Repository file" }
  );

  const followUpsList =
    Array.isArray(qObj.follow_ups) && qObj.follow_ups.length > 0
      ? qObj.follow_ups
      : [
          "How does your design behave under peak load or edge-case inputs?",
          "What alternative trade-offs did you consider and why?",
        ];

  const groundingEvidence =
    qObj.evidence_source ||
    (isCodingDomain
      ? "Algorithm & Live Sandbox Evaluation"
      : isGithub
      ? "Connected GitHub Codebase"
      : isBehavioral
      ? "STAR Leadership & Experience"
      : "Profile-Grounded Technical Interview");

  const interviewerState = useMemo(() => {
    if (isGeneratingQuestion || isFetchingLesson || loading) return { key: "thinking", label: "Thinking" };
    if (isAgentSpeaking) return { key: "speaking", label: "Speaking" };
    if (isListening) return { key: "listening", label: "Listening" };
    return { key: "waiting", label: "Waiting" };
  }, [isGeneratingQuestion, isFetchingLesson, loading, isAgentSpeaking, isListening]);

  const formatTime = (secs) => {
    const sTotal = Math.max(0, Number(secs) || 0);
    const hrs = Math.floor(sTotal / 3600);
    const mins = Math.floor((sTotal % 3600) / 60);
    const s = sTotal % 60;
    if (hrs > 0) {
      return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const domainMeta = DOMAIN_META[selectedDomainKey] || DOMAIN_META.dsa_py;

  const handleCopyCodeClick = async () => {
    try {
      await navigator.clipboard.writeText(codeSnippet || "");
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setCopiedCode(false);
    }
  };

  const handleFetchTeachLesson = async () => {
    if (isFetchingLesson) return;
    setIsFetchingLesson(true);
    try {
      const resp = await chatWithCyra({
        message: "Can you teach me the core concepts, mental model, and best-practice framework for this topic?",
        current_question: questionText || "",
        role,
        candidate_code: codeSnippet || "",
        programming_language: domainMeta.label,
        interview_mode: interviewMode || mode,
        interview_stage: `Question ${effectiveCoreIndex} of ${effectiveTotalQuestions}`,
        session_id: session?.session_id || session?.id || undefined,
        teaching_mode: true,
        action_type: "teach",
        language: selectedLanguage,
      });
      setActiveLesson(
        resp?.reply ||
          resp?.response ||
          "**Core Mental Model**: Identify the state invariant first, minimize repeated scans, and verify boundary inputs."
      );
    } catch {
      setActiveLesson(
        "**Core Mental Model**: Identify the state invariant first, minimize repeated scans, and verify boundary inputs."
      );
    } finally {
      setIsFetchingLesson(false);
    }
  };

  const activeCategoryLabel = isCodingDomain
    ? activeMode.includes("database") || activeMode.includes("sql")
      ? "Database & SQL"
      : "DSA & Coding"
    : isBehavioral
    ? "Behavioral STAR"
    : isGithub
    ? "Codebase Review"
    : activeMode.includes("system")
    ? "System Design"
    : activeMode.includes("resume")
    ? "Resume Deep Dive"
    : "Technical";

  const studioTitle = isCodingDomain
    ? `${role} · Coding Round`
    : isBehavioral
    ? "Behavioral & Leadership Interview"
    : isGithub
    ? "GitHub & Codebase Review"
    : `${role} · Technical Interview`;

  const evalPassPct =
    codeExecutionResults && typeof codeExecutionResults.passedCount === "number" && codeExecutionResults.totalCount > 0
      ? Math.round((codeExecutionResults.passedCount / codeExecutionResults.totalCount) * 100)
      : null;

  const feedbackScoreDisplay =
    feedback && typeof feedback.score === "number" ? feedback.score : null;

  return (
    <div className="iv-studio-shell" data-studio="live" data-testid="live-interview-studio">
      {/* ── STUDIO TOPBAR ─────────────────────────────────────────────────── */}
      <header className="iv-studio-topbar">
        <div className="iv-studio-brand">
          <button
            type="button"
            onClick={handleResetToSetup}
            className="iv-studio-btn"
            title="Return to Interview Selection"
          >
            <ArrowLeft size={15} />
            <span>Back to Modes</span>
          </button>

          <div>
            <div className="iv-studio-title-row">
              <h1 className="iv-studio-title">{studioTitle}</h1>
              <span className="iv-studio-live-pill">
                <span className="iv-studio-live-dot" />
                Live Interview
              </span>
              {proctoringStatus?.monitoringActive && !proctoringStatus?.unproctored ? (
                <span className="iv-studio-status-chip success">
                  <ShieldCheck size={12} /> {proctoringStatus?.mode === "strict" ? "Strict Proctored" : "Proctored"}
                </span>
              ) : (
                <span className="iv-studio-status-chip">
                  <ShieldCheck size={12} /> {proctoringStatus?.paused ? "Paused" : "Practice Mode"}
                </span>
              )}
            </div>
            <div className="iv-studio-subtitle">
              {groundingEvidence} · Question {effectiveCoreIndex} of {effectiveTotalQuestions}
            </div>
          </div>
        </div>

        <div className="iv-studio-controls">
          <div className="iv-studio-select-pill">
            <Globe size={14} color="var(--ivs-accent)" />
            <select
              aria-label="Interview Language"
              value={selectedLanguage}
              onChange={(e) =>
                handleLanguageChange
                  ? handleLanguageChange(e.target.value)
                  : setSelectedLanguage(e.target.value)
              }
            >
              {(supportedLanguages && supportedLanguages.length > 0
                ? supportedLanguages
                : [
                    { code: "en", label: "English", flag: "🇮🇳", native: "English" },
                    { code: "ta", label: "Tamil", flag: "🇮🇳", native: "தமிழ்" },
                    { code: "tanglish", label: "Tanglish", flag: "🇮🇳", native: "Tanglish" },
                    { code: "hi", label: "Hindi", flag: "🇮🇳", native: "हिन्दी" },
                    { code: "ml", label: "Malayalam", flag: "🇮🇳", native: "മലയാളം" },
                  ]
              ).map((l) => (
                <option key={l.code} value={l.code}>
                  {l.flag ? `${l.flag} ` : ""}
                  {l.label} ({l.native || l.label})
                </option>
              ))}
            </select>
          </div>

          {availableVoices && availableVoices.length > 0 && (
            <div className="iv-studio-select-pill">
              <Volume2 size={14} color="var(--ivs-accent)" />
              <select
                aria-label="TTS Voice"
                value={voiceStatus?.voice?.voiceURI || ""}
                onChange={(e) => onSelectVoice(e.target.value)}
                style={{ maxWidth: "145px" }}
              >
                <option value="">Default Voice</option>
                {availableVoices.slice(0, 20).map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {(isGeneratingQuestion || isTranslatingLanguage) && (
            <span className="iv-studio-status-chip accent">
              <Loader2 size={12} className="animate-spin" />
              {isTranslatingLanguage ? "Translating…" : `Preparing ${getLanguageConfig(selectedLanguage).label}…`}
            </span>
          )}

          {isAgentSpeaking && (
            <span className="iv-studio-status-chip accent">
              <Volume2 size={12} /> Speaking
            </span>
          )}

          {isListening && (
            <span className="iv-studio-status-chip danger">
              <Mic size={12} /> Listening
            </span>
          )}

          {voiceStatus && !voiceStatus.isSupported && selectedLanguage !== "en" && (
            <span className="iv-studio-status-chip warn" title={voiceStatus.message}>
              <AlertTriangle size={12} /> Text Mode
            </span>
          )}

          <div
            className={`iv-studio-timer ${timerAlert ? "alert" : ""}`}
            onClick={toggleTimerPause || undefined}
            style={{ cursor: toggleTimerPause ? "pointer" : "default" }}
            title={toggleTimerPause ? (isTimerPaused ? "Resume timer" : "Pause timer") : "Time remaining"}
          >
            <Clock size={15} color={timerAlert ? "var(--ivs-danger)" : "var(--ivs-accent)"} />
            <div>
              <div className="iv-studio-timer-val">{formatTime(timeLeft)}</div>
              <div className="iv-studio-timer-lbl">{isTimerPaused ? "Paused" : "Remaining"}</div>
            </div>
          </div>

          <ThemeSelector compact />

          <button type="button" onClick={handleCompleteInterview} className="iv-studio-btn danger">
            <PhoneOff size={14} />
            <span>End Interview</span>
          </button>

          <button type="button" onClick={toggleFullscreen} className="iv-studio-btn">
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{isFullscreen ? "Exit" : "Fullscreen"}</span>
          </button>
        </div>
      </header>

      {/* Error / Proctoring Warning Banners */}
      {error && (
        <div className="iv-studio-alert-bar error" role="alert">
          <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
            <AlertCircle size={16} />
            {error}
          </span>
          <button type="button" className="iv-studio-btn" onClick={() => setError("")}>
            <X size={13} /> Dismiss
          </button>
        </div>
      )}

      {proctoringStatus?.warning && (
        <div className="iv-studio-alert-bar warn" role="status" aria-live="polite" data-testid="proctoring-warning-banner">
          <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontWeight: 700 }}>
              <AlertTriangle size={16} />
              {proctoringStatus.warning}
            </span>
            {proctoringStatus?.warningDetails?.resolutionHint && (
              <span style={{ fontSize: "0.75rem", color: "var(--ivs-text-soft)", paddingLeft: "24px" }}>
                {proctoringStatus.warningDetails.resolutionHint}
              </span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            {proctoringStatus?.warningDetails?.eventType === "fullscreen_exit" && !isFullscreen && (
              <button type="button" className="iv-studio-btn" onClick={toggleFullscreen}>
                Re-enter Fullscreen
              </button>
            )}
            {proctoringStatus?.warningDetails?.eventType === "camera_interrupted" && !cameraActive && (
              <button type="button" className="iv-studio-btn" onClick={startCamera}>
                Reconnect Camera
              </button>
            )}
            <button type="button" className="iv-studio-btn primary" onClick={onAcknowledgeWarning} data-testid="acknowledge-warning-btn">
              Acknowledge
            </button>
          </div>
        </div>
      )}

      {/* Mobile Responsive Section Switcher */}
      <nav className="iv-studio-mobile-nav" aria-label="Mobile studio sections">
        {[
          { id: "interview", label: "Interview" },
          { id: "cyra", label: "Cyra" },
          { id: "proctoring", label: "Proctoring" },
          { id: "chat", label: "Chat" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            className={`iv-studio-mobile-tab ${mobilePane === item.id ? "active" : ""}`}
            onClick={() => setMobilePane(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* ── MAIN 3-COLUMN ADAPTIVE WORKSPACE ─────────────────────────────── */}
      <main className={`iv-studio-grid ${isCodingLayout ? "coding" : "behavioral"}`}>
        {/* ─── LEFT PANEL: CYRA INTERVIEWER & MEDIA CONTROLS ────────────────── */}
        <aside
          className={`iv-studio-col ${mobilePane !== "cyra" ? "iv-studio-mobile-hidden" : ""}`}
          aria-label="Cyra Interviewer Panel"
        >
          <div className="iv-studio-panel">
            <div className="iv-studio-seg">
              <button
                type="button"
                className={primaryLeftView === "robot" ? "active" : ""}
                onClick={() => setPrimaryLeftView("robot")}
              >
                <Bot size={13} />
                <span>Cyra AI</span>
              </button>
              <button
                type="button"
                className={primaryLeftView === "webcam" ? "active" : ""}
                onClick={() => {
                  setPrimaryLeftView("webcam");
                  if (!cameraActive) startCamera();
                }}
              >
                <Camera size={13} />
                <span>Camera {cameraActive ? "●" : ""}</span>
              </button>
            </div>

            <div className="iv-studio-stage-box">
              {primaryLeftView === "robot" ? (
                <>
                  <CyraRobotAvatar isSpeaking={isAgentSpeaking} isListening={isListening} size={196} />
                  {cameraActive && (
                    <div
                      onClick={() => setPrimaryLeftView("webcam")}
                      title="Click to expand camera"
                      style={{
                        position: "absolute",
                        bottom: 8,
                        left: 8,
                        width: "72px",
                        height: "54px",
                        borderRadius: "8px",
                        border: "2px solid var(--ivs-success)",
                        overflow: "hidden",
                        background: "#000",
                        cursor: "pointer",
                        zIndex: 10,
                      }}
                    >
                      <video
                        ref={attachVideoSource}
                        data-candidate-camera="true"
                        autoPlay
                        playsInline
                        muted
                        style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" }}
                      />
                    </div>
                  )}
                </>
              ) : cameraActive ? (
                <video
                  ref={attachVideoSource}
                  data-candidate-camera="true"
                  autoPlay
                  playsInline
                  muted
                  style={{ width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" }}
                />
              ) : (
                <div
                  style={{
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    color: "#cbd5e1",
                    padding: "12px",
                    textAlign: "center",
                  }}
                >
                  <Camera size={26} />
                  <span style={{ fontSize: "0.78rem", fontWeight: 600 }}>Camera Off</span>
                  <button type="button" className="iv-studio-btn primary" onClick={startCamera}>
                    Enable Camera
                  </button>
                </div>
              )}
            </div>

            <div className="iv-studio-cyra-head">
              <div>
                <div className="iv-studio-cyra-name">Cyra</div>
                <div style={{ fontSize: "0.72rem", color: "var(--ivs-text-faint)" }}>
                  AI Technical Interviewer
                </div>
              </div>
              <span className="iv-studio-cyra-role" data-testid="cyra-status-pill">
                {interviewerState.label}
              </span>
            </div>

            <p className="iv-studio-cyra-msg">
              {isCodingDomain
                ? "Walk through your complexity and edge-case assumptions, then test your implementation in the sandbox."
                : isBehavioral
                ? "Structure your story clearly around Situation, Task, Action, and measurable Result."
                : isGithub
                ? "Explain architectural choices, component boundaries, and trade-offs in your repository."
                : "Explain functional requirements, bottlenecks, and trade-offs clearly as you reason."}
            </p>
          </div>

          {/* Mode-Specific Compact Guidance Card */}
          <div className="iv-studio-panel">
            {isCodingDomain ? (
              <>
                <div className="iv-studio-tips-title">
                  <Sparkles size={14} color="var(--ivs-accent)" />
                  <span>Cyra&apos;s Tips</span>
                </div>
                <ul className="iv-studio-tips-list">
                  <li>Clarify edge cases and empty/large input bounds</li>
                  <li>State time &amp; space complexity (Big-O)</li>
                  <li>Test public cases with Run before submitting</li>
                </ul>
              </>
            ) : isBehavioral ? (
              <>
                <div className="iv-studio-tips-title">
                  <Sparkles size={14} color="var(--ivs-accent)" />
                  <span>STAR Framework</span>
                </div>
                <ul className="iv-studio-tips-list">
                  <li><strong>S</strong>ituation — Context &amp; scope</li>
                  <li><strong>T</strong>ask — Your ownership</li>
                  <li><strong>A</strong>ction — Key decisions made</li>
                  <li><strong>R</strong>esult — Measurable outcome</li>
                </ul>
              </>
            ) : isGithub && (repoContext.repositories || []).length > 0 ? (
              <>
                <div className="iv-studio-tips-title">
                  <Layers size={14} color="var(--ivs-accent)" />
                  <span>Analyzed Repositories</span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {repoContext.repositories.map((repo, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: "8px 10px",
                        borderRadius: "9px",
                        background: "var(--ivs-surface-2)",
                        border: "1px solid var(--ivs-border)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--ivs-text)" }}>
                          {repo.name}
                        </div>
                        <div style={{ fontSize: "0.7rem", color: "var(--ivs-text-faint)" }}>
                          {repo.desc || "Connected repository"}
                        </div>
                      </div>
                      <ExternalLink size={12} color="var(--ivs-text-faint)" />
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="iv-studio-tips-title">
                  <Sparkles size={14} color="var(--ivs-accent)" />
                  <span>Architecture Focus</span>
                </div>
                <ul className="iv-studio-tips-list">
                  <li>Define requirements, scale &amp; latency SLAs</li>
                  <li>Explain data models, indexes &amp; caching</li>
                  <li>Address failure modes and trade-offs</li>
                </ul>
              </>
            )}
          </div>

          {/* Media Controls Card */}
          <div className="iv-studio-panel">
            <div className="iv-studio-media-bar">
              <button
                type="button"
                className="iv-studio-media-circle active"
                onClick={handleSpeakAgain || undefined}
                disabled={isAgentSpeaking || !handleSpeakAgain}
                title="Replay Question Audio"
                aria-label="Replay Question Audio"
              >
                <Volume2 size={17} />
              </button>

              {toggleMute && (
                <button
                  type="button"
                  className={`iv-studio-media-circle ${isMuted ? "danger" : ""}`}
                  onClick={toggleMute}
                  title={isMuted ? "Unmute Cyra Voice" : "Mute Cyra Voice"}
                  aria-label={isMuted ? "Unmute Cyra Voice" : "Mute Cyra Voice"}
                >
                  {isMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                </button>
              )}

              <button
                type="button"
                className={`iv-studio-media-circle ${isListening ? "danger" : "active"}`}
                onClick={toggleListening}
                title={isListening ? "Stop Microphone" : "Start Voice Input"}
                aria-label={isListening ? "Stop Microphone" : "Start Voice Input"}
              >
                {isListening ? <Mic size={17} /> : <MicOff size={17} />}
              </button>

              <button
                type="button"
                className={`iv-studio-media-circle ${cameraActive ? "active" : ""}`}
                onClick={() => {
                  if (cameraActive) {
                    stopCamera();
                    setPrimaryLeftView("robot");
                  } else {
                    startCamera();
                    setPrimaryLeftView("webcam");
                  }
                }}
                title={cameraActive ? "Turn Off Camera" : "Turn On Camera"}
                aria-label={cameraActive ? "Turn Off Camera" : "Turn On Camera"}
              >
                {cameraActive ? <Video size={17} /> : <VideoOff size={17} />}
              </button>

              <button
                type="button"
                className="iv-studio-media-circle"
                onClick={() => setShowSettingsModal(true)}
                title="Studio Settings"
                aria-label="Studio Settings"
              >
                <Sliders size={17} />
              </button>

              <button
                type="button"
                className="iv-studio-media-circle danger"
                onClick={handleCompleteInterview}
                title="End Session"
                aria-label="End Session"
              >
                <PhoneOff size={17} />
              </button>
            </div>
            {micStatus?.message && (
              <div style={{ marginTop: "8px", fontSize: "0.71rem", color: "var(--ivs-text-faint)", textAlign: "center" }}>
                {micStatus.message}
              </div>
            )}
          </div>
        </aside>

        {/* ─── CENTER PANEL: STAGE TIMELINE + QUESTION + MONACO / CONVERSATIONAL WORKSPACE ───── */}
        <section
          className={`iv-studio-col ${mobilePane !== "interview" ? "iv-studio-mobile-hidden" : ""}`}
          aria-label="Interview Workspace"
        >
          <InterviewStageTimeline
            currentCoreIndex={effectiveCoreIndex}
            totalCoreQuestions={effectiveTotalQuestions}
            isFollowUp={effectiveFollowUp}
            answeredCount={answeredCount}
            stageLabel={activeCategoryLabel}
          />

          {isCodingLayout ? (
            <>
              {/* Active Coding Question Specification Card inside Center Workspace */}
              <div className="iv-studio-panel" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "7px", flexWrap: "wrap" }}>
                    <span className="iv-studio-status-chip accent">
                      Question {effectiveCoreIndex} of {effectiveTotalQuestions}
                    </span>
                    <span className="iv-studio-status-chip success">{questionDifficulty}</span>
                    <span className="iv-studio-status-chip">{activeCategoryLabel}</span>
                  </div>
                  <div className="iv-studio-q-tabs" role="tablist" aria-label="Question Details" style={{ maxWidth: "330px" }}>
                    {["constraints", "examples", "followup"].map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={questionDetailTab === tab}
                        className={`iv-studio-q-tab ${questionDetailTab === tab ? "active" : ""}`}
                        onClick={() => setQuestionDetailTab(tab)}
                        style={{ whiteSpace: "nowrap" }}
                      >
                        {tab === "followup" ? "Follow-up" : tab}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h2 style={{ margin: "2px 0 6px", fontSize: "1.02rem", fontWeight: 800, color: "var(--ivs-text)" }}>
                    {questionTitle}
                  </h2>
                  <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--ivs-text-soft)", lineHeight: 1.55, whiteSpace: "pre-line" }}>
                    {questionText}
                  </p>
                </div>

                <div className="iv-studio-context-box" style={{ fontSize: "0.77rem" }}>
                  {questionDetailTab === "constraints" && (
                    <ul style={{ margin: 0, paddingLeft: "17px" }}>
                      {constraintsList.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  )}
                  {questionDetailTab === "examples" && (
                    <div>
                      {examplesList.length === 0 ? (
                        <span style={{ color: "var(--ivs-text-faint)" }}>No sample examples attached to this prompt.</span>
                      ) : (
                        examplesList.map((ex, i) => (
                          <div key={i} className="iv-studio-mono" style={{ marginBottom: "6px" }}>
                            <div><strong>Input:</strong> {typeof ex.input === "object" ? JSON.stringify(ex.input) : ex.input}</div>
                            <div><strong>Output:</strong> {typeof ex.output === "object" ? JSON.stringify(ex.output) : ex.output}</div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                  {questionDetailTab === "followup" && (
                    <ul style={{ margin: 0, paddingLeft: "17px" }}>
                      {followUpsList.map((fu, i) => (
                        <li key={i}>{fu}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="iv-studio-panel flush">
                {/* Workbench Tabs */}
                <div className="iv-studio-tabs-bar">
                  <div className="iv-studio-tabs-group" role="tablist" aria-label="Coding Workspace Tabs">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={centerTab === "editor"}
                      className={`iv-studio-tab ${centerTab === "editor" ? "active" : ""}`}
                      onClick={() => setCenterTab("editor")}
                    >
                      <Code2 size={14} />
                      <span>Code Editor</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={centerTab === "teach"}
                      className={`iv-studio-tab teach-accent ${centerTab === "teach" ? "active" : ""}`}
                      onClick={() => {
                        setCenterTab("teach");
                        if (!activeLesson) handleFetchTeachLesson();
                      }}
                    >
                      <Sparkles size={14} />
                      <span>Agent Lesson &amp; Breakdown</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={centerTab === "visualize"}
                      className={`iv-studio-tab ${centerTab === "visualize" ? "active" : ""}`}
                      onClick={() => setCenterTab("visualize")}
                    >
                      <Layers size={14} />
                      <span>Visualize</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={centerTab === "testcases"}
                      className={`iv-studio-tab ${centerTab === "testcases" ? "active" : ""}`}
                      onClick={() => setCenterTab("testcases")}
                    >
                      <Zap size={14} />
                      <span>Test Cases</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={centerTab === "submissions"}
                      className={`iv-studio-tab ${centerTab === "submissions" ? "active" : ""}`}
                      onClick={() => setCenterTab("submissions")}
                    >
                      <CheckCircle2 size={14} />
                      <span>Submissions ({submissionsHistory.length})</span>
                    </button>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    {!isCodingDomain && setShowCodeScratchpad && (
                      <button
                        type="button"
                        className="iv-studio-btn"
                        onClick={() => setShowCodeScratchpad(false)}
                      >
                        Close Scratchpad
                      </button>
                    )}
                    <button
                      type="button"
                      className="iv-studio-btn"
                      onClick={() => setShowSettingsModal(true)}
                      title="Editor & Voice Settings"
                    >
                      <Sliders size={14} />
                    </button>
                  </div>
                </div>

                {/* Tab Body */}
                {centerTab === "editor" && (
                  <>
                    <div className="iv-studio-editor-toolbar">
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span className="iv-studio-file-tab">
                          <FileText size={12} color="var(--ivs-accent)" />
                          <span>{domainMeta.file}</span>
                        </span>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <div className="iv-studio-select-pill">
                          <select
                            aria-label="Coding Language"
                            value={selectedDomainKey}
                            onChange={(e) => {
                              const nextKey = e.target.value;
                              proctoringController.trackEditorLanguageChange(selectedDomainKey, nextKey);
                              handleDomainChange(nextKey);
                            }}
                          >
                            <option value="dsa_py">Python 3</option>
                            <option value="dsa_js">JavaScript (Node)</option>
                            <option value="dsa_ts">TypeScript</option>
                            <option value="dsa_java">Java 17</option>
                            <option value="dsa_cpp">C++ 20</option>
                            <option value="db_sql">SQL</option>
                            <option value="backend_fastapi">FastAPI (Python)</option>
                            <option value="backend_node">Node.js API</option>
                            <option value="frontend_react">React / JS</option>
                          </select>
                        </div>

                        <button type="button" className="iv-studio-btn" onClick={handleCopyCodeClick} title="Copy code">
                          {copiedCode ? <Check size={13} color="var(--ivs-success)" /> : <Copy size={13} />}
                        </button>
                        <button type="button" className="iv-studio-btn" onClick={handleResetTemplate} title="Reset template">
                          <RotateCcw size={13} />
                        </button>
                        <button
                          type="button"
                          className="iv-studio-btn"
                          onClick={() => setEditorExpanded((v) => !v)}
                          title={editorExpanded ? "Compact editor height" : "Expand editor height"}
                        >
                          {editorExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                        </button>
                      </div>
                    </div>

                    <div
                      className={`iv-studio-monaco-wrap ${editorExpanded ? "expanded" : ""}`}
                      data-monaco-lang={domainMeta.monaco}
                      data-testid="monaco-editor-container"
                    >
                      <Editor
                        height="100%"
                        language={domainMeta.monaco}
                        theme={isDark ? "vs-dark" : "light"}
                        value={codeSnippet || ""}
                        onChange={(val) => {
                          setCodeSnippet(val ?? "");
                          setHasCodeEdited(true);
                          proctoringController.trackEditorCodeChange();
                        }}
                        onMount={(editor) => {
                          editor.onDidFocusEditorText?.(() => {
                            proctoringController.trackEditorFocus(true);
                          });
                          editor.onDidBlurEditorText?.(() => {
                            proctoringController.trackEditorFocus(false);
                          });
                          editor.onDidPaste?.((e) => {
                            const range = e?.range;
                            const lineCount = range ? Math.max(1, (range.endLineNumber || 1) - (range.startLineNumber || 1) + 1) : 1;
                            proctoringController.trackEditorPaste({ lines: lineCount });
                          });
                        }}
                        options={{
                          minimap: { enabled: false },
                          fontSize: 13.5,
                          lineNumbers: "on",
                          autoIndent: "full",
                          automaticLayout: true,
                          scrollBeyondLastLine: false,
                          wordWrap: "on",
                          padding: { top: 12, bottom: 12 },
                        }}
                      />
                    </div>

                    <div className="iv-studio-editor-footer">
                      <div className="iv-studio-editor-meta">
                        <span>{domainMeta.label}</span>
                        <span>{(codeSnippet || "").split("\n").length} lines</span>
                        {codeExecutionResults?.status && (
                          <strong style={{ color: "var(--ivs-text)" }}>{codeExecutionResults.status}</strong>
                        )}
                      </div>

                      <div className="iv-studio-editor-actions">
                        <button type="button" className="iv-studio-btn" onClick={handleResetTemplate}>
                          Reset
                        </button>
                        <button
                          type="button"
                          data-testid="dsa-run-btn"
                          className="iv-studio-btn"
                          onClick={() => {
                            proctoringController.trackEditorRun("initiated");
                            handleRunCode();
                          }}
                          disabled={isRunningCode || loading}
                        >
                          <Play size={13} />
                          <span>{isRunningCode ? "Running…" : "Run Code"}</span>
                        </button>
                        <button
                          type="button"
                          data-testid="dsa-submit-btn"
                          className="iv-studio-btn primary"
                          onClick={() => {
                            proctoringController.trackEditorSubmit("submitted");
                            handleSubmitCodeFromWorkbench();
                          }}
                          disabled={loading || isRunningCode}
                        >
                          {loading ? (
                            <>
                              <Loader2 size={13} className="animate-spin" />
                              <span>Evaluating…</span>
                            </>
                          ) : (
                            <>
                              <Send size={13} />
                              <span>Submit Solution to Cyra</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {centerTab === "teach" && (
                  <div style={{ padding: "20px", minHeight: "360px", display: "flex", flexDirection: "column", gap: "14px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                      <div>
                        <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 800, color: "var(--ivs-text)" }}>
                          Cyra Concept Masterclass &amp; Framework
                        </h3>
                        <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "var(--ivs-text-faint)" }}>
                          Guided breakdown for {questionTitle}
                        </p>
                      </div>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <button
                          type="button"
                          className="iv-studio-btn"
                          onClick={handleFetchTeachLesson}
                          disabled={isFetchingLesson}
                        >
                          <RotateCcw size={13} />
                          <span>{isFetchingLesson ? "Generating…" : "Re-explain"}</span>
                        </button>
                        <button type="button" className="iv-studio-btn primary" onClick={() => setCenterTab("editor")}>
                          <Code2 size={13} />
                          <span>Apply in Code Editor</span>
                        </button>
                      </div>
                    </div>

                    <div className="iv-studio-context-box">
                      {isFetchingLesson && !activeLesson ? (
                        <div style={{ textAlign: "center", padding: "32px 12px" }}>
                          <Loader2 size={24} className="animate-spin" color="var(--ivs-accent)" />
                          <div style={{ marginTop: "8px", fontWeight: 700 }}>
                            Synthesizing concept breakdown…
                          </div>
                        </div>
                      ) : (
                        <div
                          dangerouslySetInnerHTML={{
                            __html: renderMarkdownHtml(
                              activeLesson ||
                                "Click **Re-explain** to generate a step-by-step mental model, invariant checklist, and complexity analysis tailored to this problem."
                            ),
                          }}
                        />
                      )}
                    </div>
                  </div>
                )}

                {centerTab === "visualize" && (
                  <div style={{ padding: "20px", minHeight: "360px", display: "flex", flexDirection: "column", gap: "14px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <Terminal size={16} color="var(--ivs-accent)" />
                        <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 800 }}>Execution Trace &amp; Diagnostics</h3>
                      </div>
                      <button type="button" className="iv-studio-btn primary" onClick={handleRunCode} disabled={isRunningCode}>
                        <Play size={13} />
                        <span>{isRunningCode ? "Running…" : "Run Public Cases"}</span>
                      </button>
                    </div>

                    {executionOutput ? (
                      <pre
                        className="iv-studio-mono"
                        style={{
                          margin: 0,
                          padding: "14px",
                          borderRadius: "11px",
                          background: "var(--ivs-code-bg)",
                          border: "1px solid var(--ivs-code-border)",
                          color: "var(--ivs-code-text)",
                          fontSize: "0.78rem",
                          lineHeight: 1.55,
                          whiteSpace: "pre-wrap",
                          overflowX: "auto",
                        }}
                      >
                        {executionOutput}
                      </pre>
                    ) : (
                      <div className="iv-studio-context-box">
                        Run your code against the public test cases to inspect stdout, execution latency, memory usage, and per-case outputs.
                      </div>
                    )}
                  </div>
                )}

                {centerTab === "testcases" && (
                  <div style={{ padding: "20px", minHeight: "360px", display: "flex", flexDirection: "column", gap: "12px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "7px", fontWeight: 800 }}>
                        <FlaskConical size={16} color="var(--ivs-accent)" />
                        <span>Public Test Vectors ({testCasesList.length})</span>
                      </div>
                      <button type="button" className="iv-studio-btn primary" onClick={handleRunCode} disabled={isRunningCode}>
                        <Play size={13} />
                        <span>{isRunningCode ? "Running…" : "Run All"}</span>
                      </button>
                    </div>

                    <table className="iv-studio-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Input</th>
                          <th>Expected</th>
                          <th>Actual</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {testCasesList.map((tc) => (
                          <tr key={tc.id}>
                            <td><strong>{tc.id}</strong></td>
                            <td className="iv-studio-mono">{tc.input}</td>
                            <td className="iv-studio-mono">{tc.expected}</td>
                            <td className="iv-studio-mono">{tc.actual !== null ? tc.actual : "—"}</td>
                            <td>
                              {tc.status === "passed" ? (
                                <span style={{ color: "var(--ivs-success)", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: "4px" }}>
                                  <CheckCircle2 size={12} /> Passed
                                </span>
                              ) : tc.status === "failed" ? (
                                <span style={{ color: "var(--ivs-danger)", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: "4px" }}>
                                  <XCircle size={12} /> Failed
                                </span>
                              ) : (
                                <span>Not Run</span>
                              )}
                            </td>
                            <td>
                              <button type="button" className="iv-studio-btn" onClick={handleRunCode} disabled={isRunningCode}>
                                Run
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {centerTab === "submissions" && (
                  <div style={{ padding: "20px", minHeight: "360px", display: "flex", flexDirection: "column", gap: "12px" }}>
                    <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 800 }}>Session Runs &amp; Submissions</h3>
                    {submissionsHistory.length === 0 ? (
                      <div className="iv-studio-context-box">
                        No runs or submissions recorded yet in this session. Use <strong>Run Code</strong> or <strong>Submit Solution to Cyra</strong>.
                      </div>
                    ) : (
                      <table className="iv-studio-table">
                        <thead>
                          <tr>
                            <th>Type</th>
                            <th>Language</th>
                            <th>Status</th>
                            <th>Public</th>
                            <th>Hidden Suite</th>
                            <th>Runtime</th>
                          </tr>
                        </thead>
                        <tbody>
                          {submissionsHistory.map((item, idx) => (
                            <tr key={idx}>
                              <td><strong>{item.kind}</strong></td>
                              <td>{item.language}</td>
                              <td>{item.status}</td>
                              <td>{item.passedCount}/{item.totalCount}</td>
                              <td>{item.hiddenStatus || "—"}</td>
                              <td>{item.runtimeMs ? `${item.runtimeMs}ms` : "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>

              {/* Bottom Split Row: Public Test Cases + AI Evaluation & Feedback */}
              <div className="iv-studio-results-grid">
                <div className="iv-studio-panel">
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.86rem", fontWeight: 800 }}>
                      <FlaskConical size={15} color="var(--ivs-accent)" />
                      Test Cases
                    </span>
                    <span style={{ fontSize: "0.72rem", color: "var(--ivs-text-faint)", fontWeight: 600 }}>
                      {testCasesList.length} Public Cases
                    </span>
                  </div>

                  <div style={{ overflowX: "auto" }}>
                  <table className="iv-studio-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Input</th>
                        <th>Expected</th>
                        <th>Actual</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {testCasesList.map((tc) => {
                        const isPassed = tc.status === "passed";
                        const isFailed = tc.status === "failed";
                        return (
                          <tr key={tc.id}>
                            <td><strong>{tc.id}</strong></td>
                            <td className="iv-studio-mono" style={{ maxWidth: "90px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={tc.input}>
                              {tc.input}
                            </td>
                            <td className="iv-studio-mono" style={{ maxWidth: "75px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={tc.expected}>
                              {tc.expected}
                            </td>
                            <td
                              className="iv-studio-mono"
                              style={{
                                maxWidth: "65px",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                                color: tc.actual !== null ? (isPassed ? "var(--ivs-success)" : "var(--ivs-danger)") : "var(--ivs-text-faint)",
                              }}
                              title={tc.actual || ""}
                            >
                              {tc.actual !== null ? tc.actual : "—"}
                            </td>
                            <td>
                              {isRunningCode ? (
                                <span style={{ color: "var(--ivs-accent)", fontWeight: 700 }}>Running</span>
                              ) : isPassed ? (
                                <span style={{ color: "var(--ivs-success)", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: "4px" }}>
                                  <CheckCircle2 size={12} /> Passed
                                </span>
                              ) : isFailed ? (
                                <span style={{ color: "var(--ivs-danger)", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: "4px" }}>
                                  <XCircle size={12} /> Failed
                                </span>
                              ) : (
                                <span>Not Run</span>
                              )}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="iv-studio-btn"
                                style={{ padding: "3px 8px", fontSize: "0.7rem" }}
                                onClick={handleRunCode}
                                disabled={isRunningCode}
                              >
                                Run
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  </div>
                </div>

                <div className="iv-studio-panel" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "10px" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "10px", fontSize: "0.86rem", fontWeight: 800 }}>
                      <Sparkles size={15} color="var(--ivs-accent)" />
                      <span>AI Evaluation &amp; Feedback</span>
                    </div>

                    {codeExecutionResults ? (
                      <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
                        <div style={{ flex: 1 }}>
                          <div
                            style={{
                              fontSize: "0.82rem",
                              fontWeight: 700,
                              color: codeExecutionResults.status === "Accepted" ? "var(--ivs-success)" : "var(--ivs-danger)",
                              display: "flex",
                              alignItems: "center",
                              gap: "5px",
                            }}
                          >
                            {codeExecutionResults.status === "Accepted" ? (
                              <>
                                <CheckCircle2 size={14} /> Accepted ({codeExecutionResults.passedCount}/{codeExecutionResults.totalCount} Public)
                              </>
                            ) : (
                              <>
                                <XCircle size={14} /> {codeExecutionResults.status} ({codeExecutionResults.passedCount ?? 0}/{codeExecutionResults.totalCount ?? 0} Public)
                              </>
                            )}
                          </div>

                          <p style={{ margin: "6px 0 0", fontSize: "0.76rem", color: "var(--ivs-text-soft)", lineHeight: 1.45 }}>
                            {codeExecutionResults.cyra_feedback?.cyra_message ||
                              codeExecutionResults.errorMessage ||
                              codeExecutionResults.stdout ||
                              (codeExecutionResults.status === "Accepted"
                                ? "All public test cases passed in the isolated sandbox."
                                : "Review failing public cases or diagnostics before resubmitting.")}
                          </p>
                        </div>

                        <div className="iv-studio-score-ring">
                          <strong>{evalPassPct !== null ? `${evalPassPct}%` : "—"}</strong>
                          <span>Public</span>
                        </div>
                      </div>
                    ) : feedback ? (
                      <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--ivs-accent)", display: "flex", alignItems: "center", gap: "5px" }}>
                            <CheckCircle2 size={14} /> Evaluated Response
                          </div>
                          <p style={{ margin: "6px 0 0", fontSize: "0.76rem", color: "var(--ivs-text-soft)", lineHeight: 1.45 }}>
                            {feedback.assessment || feedback.summary || "Evaluation recorded."}
                          </p>
                        </div>
                        {feedbackScoreDisplay !== null && (
                          <div className="iv-studio-score-ring">
                            <strong>{feedbackScoreDisplay}</strong>
                            <span>/10</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--ivs-text-soft)", display: "flex", alignItems: "center", gap: "5px" }}>
                            <Clock size={14} /> Waiting for Execution
                          </div>
                          <p style={{ margin: "6px 0 0", fontSize: "0.76rem", color: "var(--ivs-text-faint)", lineHeight: 1.45 }}>
                            Implement your solution in Monaco and click <strong>Run Code</strong> to verify public tests, or <strong>Submit Solution to Cyra</strong> for full evaluation.
                          </p>
                        </div>
                        <div className="iv-studio-score-ring">
                          <strong>—</strong>
                          <span>Status</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                    <span className={`iv-studio-status-chip ${codeExecutionResults?.status === "Accepted" ? "success" : ""}`}>
                      {codeExecutionResults ? codeExecutionResults.status : "Not Executed"}
                    </span>
                    {codeExecutionResults?.hidden_summary?.status && (
                      <span className={`iv-studio-status-chip ${codeExecutionResults.hidden_summary.all_passed ? "success" : "warn"}`}>
                        Hidden Suite: {codeExecutionResults.hidden_summary.status}
                      </span>
                    )}
                    {codeExecutionResults?.runtimeMs > 0 && (
                      <span className="iv-studio-status-chip accent">{codeExecutionResults.runtimeMs}ms</span>
                    )}
                    {codeExecutionResults?.time_complexity && (
                      <span className="iv-studio-status-chip accent">{codeExecutionResults.time_complexity}</span>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* ── BEHAVIORAL / GITHUB / SYSTEM DESIGN RESPONSE WORKSPACE ─── */
            <div className="iv-studio-panel" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div className="iv-studio-prompt-head">
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span className="iv-studio-status-chip accent">
                    Question {effectiveCoreIndex} of {effectiveTotalQuestions}
                  </span>
                  <span className="iv-studio-status-chip success">{activeCategoryLabel}</span>
                  {effectiveFollowUp && <span className="iv-studio-status-chip warn">Follow-up</span>}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  {setShowCodeScratchpad && (
                    <button
                      type="button"
                      className="iv-studio-btn"
                      onClick={() => setShowCodeScratchpad(true)}
                    >
                      <Code2 size={13} />
                      <span>Open Code Scratchpad</span>
                    </button>
                  )}
                  {handleSpeakAgain && (
                    <button
                      type="button"
                      className="iv-studio-btn"
                      onClick={handleSpeakAgain}
                      disabled={isAgentSpeaking}
                    >
                      <Volume2 size={13} />
                      <span>{isAgentSpeaking ? "Speaking…" : "Speak Again"}</span>
                    </button>
                  )}
                </div>
              </div>

              <h2 className="iv-studio-prompt-title" data-testid="behavioral-question-prompt">
                {questionText}
              </h2>

              {isGithub ? (
                <div className="iv-studio-context-box">
                  <div style={{ fontWeight: 700, color: "var(--ivs-text)", marginBottom: "6px" }}>
                    Repository Context
                  </div>
                  <div><strong>Tech Stack:</strong> {repoContext.tech_stack}</div>
                  <div><strong>Key Features:</strong> {repoContext.key_features}</div>
                  <div><strong>Architecture:</strong> {repoContext.architecture}</div>
                </div>
              ) : (
                <div className="iv-studio-context-box">
                  <div style={{ fontWeight: 700, color: "var(--ivs-text)", marginBottom: "6px" }}>
                    Response Guidance
                  </div>
                  <ul style={{ margin: 0, paddingLeft: "18px" }}>
                    {suggestedPoints.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {timerAlert && (
                <div className="iv-studio-alert-bar warn" style={{ margin: 0 }}>
                  <span>Question time elapsed. You can submit your response, reset timer, or continue.</span>
                  <div style={{ display: "flex", gap: "8px" }}>
                    {onRetryCurrentQuestion && (
                      <button type="button" className="iv-studio-btn" onClick={onRetryCurrentQuestion}>
                        Retry Timer
                      </button>
                    )}
                    {onSkipUnansweredQuestion && (
                      <button type="button" className="iv-studio-btn primary" onClick={onSkipUnansweredQuestion}>
                        Next Question
                      </button>
                    )}
                  </div>
                </div>
              )}

              {feedback && !dismissFeedback && (
                <div className="iv-studio-context-box" style={{ borderColor: "var(--ivs-accent-border)" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "6px" }}>
                    <strong style={{ color: "var(--ivs-accent)" }}>
                      Cyra Evaluation {feedbackScoreDisplay !== null ? `(${feedbackScoreDisplay}/10)` : ""}
                    </strong>
                    <button type="button" className="iv-studio-btn" onClick={() => setDismissFeedback(true)}>
                      <X size={12} />
                    </button>
                  </div>
                  <div>{feedback.assessment || feedback.summary || "Response evaluated."}</div>
                  {isPostAnswerTeaching && pendingNextQuestion && onProceedToNextQuestion && (
                    <div style={{ marginTop: "10px", display: "flex", justifyContent: "flex-end" }}>
                      <button type="button" className="iv-studio-btn primary" onClick={onProceedToNextQuestion}>
                        Proceed to Next Question →
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`iv-studio-btn ${responseTab === "text" ? "primary" : ""}`}
                  onClick={() => setResponseTab("text")}
                >
                  <FileText size={14} />
                  <span>Text Response</span>
                </button>
                <button
                  type="button"
                  className={`iv-studio-btn ${responseTab === "voice" || isListening ? "primary" : ""}`}
                  onClick={() => {
                    setResponseTab("voice");
                    toggleListening();
                  }}
                >
                  <Mic size={14} />
                  <span>Voice Response {isListening ? "(Listening…)" : ""}</span>
                </button>
              </div>

              <textarea
                value={candidateAnswer}
                onChange={(e) => setCandidateAnswer(e.target.value)}
                placeholder={
                  isGithub
                    ? "Explain your repository architecture, module responsibilities, and engineering trade-offs…"
                    : "Structure your answer clearly (Situation, Task, Action, Result) or explain your architectural approach…"
                }
                className="iv-studio-textarea"
                aria-label="Candidate Response"
              />

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="iv-studio-btn"
                  onClick={() => setCandidateAnswer("")}
                  disabled={!candidateAnswer || loading}
                >
                  Clear
                </button>

                <button
                  type="button"
                  data-testid="submit-answer-btn"
                  className="iv-studio-btn primary"
                  onClick={() => handleAnswerSubmit(candidateAnswer)}
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Evaluating…</span>
                    </>
                  ) : (
                    <>
                      <span>Submit Answer</span>
                      <Send size={14} />
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* ─── RIGHT PANEL: INTERVIEW INTELLIGENCE (PROCTORING + SESSION + CYRA CHAT) ─ */}
        <aside
          className={`iv-studio-col right-col ${
            mobilePane !== "proctoring" && mobilePane !== "chat" ? "iv-studio-mobile-hidden" : ""
          }`}
          aria-label="Interview Intelligence and Cyra Chat"
        >
          {/* Tablet Section Filter */}
          <div className="iv-right-panel-tabs" role="tablist" aria-label="Right Panel Sections">
            {[
              { id: "all", label: "All" },
              { id: "chat", label: "Chat with Cyra" },
              { id: "proctoring", label: "Proctoring" },
              { id: "session", label: "Session Intel" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                className={`iv-studio-mobile-tab ${tabletRightTab === t.id ? "active" : ""}`}
                onClick={() => setTabletRightTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div
            className={`${tabletRightTab !== "all" && tabletRightTab !== "proctoring" ? "iv-intel-section-hidden" : ""} ${
              mobilePane === "chat" ? "iv-studio-mobile-hidden" : ""
            }`}
          >
            <ProctoringMonitorPanel
              sessionId={session?.session_id || session?.id || null}
              proctoringStatus={proctoringStatus || {}}
              cameraActive={cameraActive}
              isFullscreen={isFullscreen}
              onStartCamera={startCamera}
              onToggleFullscreen={toggleFullscreen}
              onPausePractice={onPausePractice}
              onResumePractice={onResumePractice}
              isCodingLayout={isCodingLayout}
            />
          </div>

          <div
            className={`${tabletRightTab !== "all" && tabletRightTab !== "session" ? "iv-intel-section-hidden" : ""} ${
              mobilePane === "chat" ? "iv-studio-mobile-hidden" : ""
            }`}
          >
            <SessionIntelligencePanel
              session={session}
              currentCoreIndex={effectiveCoreIndex}
              totalCoreQuestions={effectiveTotalQuestions}
              isFollowUp={effectiveFollowUp}
              activeCategoryLabel={activeCategoryLabel}
              answeredCount={answeredCount}
              hasDraftAnswer={Boolean((candidateAnswer || "").trim() || hasCodeEdited)}
              hasFeedback={Boolean(feedback)}
              loading={loading}
              timeLeft={timeLeft}
              isTimerPaused={isTimerPaused}
              isCodingDomain={isCodingDomain}
              codingLangLabel={domainMeta.label}
              spokenLanguageLabel={getLanguageConfig(selectedLanguage).label}
            />
          </div>

          <div
            className={`${tabletRightTab !== "all" && tabletRightTab !== "chat" ? "iv-intel-section-hidden" : ""} ${
              mobilePane === "proctoring" ? "iv-studio-mobile-hidden" : ""
            }`}
          >
            <CyraChatPanel
              sessionId={session?.session_id || session?.id || null}
              questionText={questionText}
              interviewMode={interviewMode || mode}
              interviewStage={
                effectiveFollowUp
                  ? `${activeCategoryLabel} · Follow-up Probe`
                  : `${activeCategoryLabel} · Question ${effectiveCoreIndex} of ${effectiveTotalQuestions}`
              }
              programmingLanguage={isCodingLayout ? domainMeta.label : ""}
              role={role}
              selectedLanguage={selectedLanguage}
              candidateAnswer={candidateAnswer}
              codeSnippet={codeSnippet}
              executionOutput={executionOutput}
              feedbackSummary={feedback?.assessment || feedback?.summary || ""}
              isCodingLayout={isCodingLayout}
              renderMarkdownHtml={renderMarkdownHtml}
              onSelectTeachLesson={(reply) => {
                setActiveLesson(reply);
                if (isCodingLayout) setCenterTab("teach");
              }}
              speakText={speakText}
              hintsList={hintsList}
            />
          </div>
        </aside>
      </main>

      {showSettingsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Studio Settings"
          onClick={() => setShowSettingsModal(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(7, 11, 20, 0.72)",
            backdropFilter: "blur(6px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
        >
          <div
            className="iv-studio-panel"
            style={{ width: "100%", maxWidth: "420px", display: "flex", flexDirection: "column", gap: "14px" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <strong style={{ fontSize: "1rem", color: "var(--ivs-text)" }}>Studio Settings</strong>
              <button type="button" className="iv-studio-btn" onClick={() => setShowSettingsModal(false)}>
                <X size={14} />
              </button>
            </div>
            {onChangeSpeechRate && (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--ivs-text-soft)" }} htmlFor="ivs-speech-rate">
                  Cyra Speech Speed ({Number(speechRate || 1).toFixed(2)}x)
                </label>
                <input
                  id="ivs-speech-rate"
                  type="range"
                  min="0.7"
                  max="1.35"
                  step="0.05"
                  value={speechRate || 1.0}
                  onChange={(e) => onChangeSpeechRate(parseFloat(e.target.value))}
                />
              </div>
            )}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--ivs-text-soft)" }}>Appearance Theme</span>
              <ThemeSelector />
            </div>
            <button type="button" className="iv-studio-btn primary" onClick={() => setShowSettingsModal(false)}>
              Done
            </button>
          </div>
        </div>
      )}

      {renderQuestionHistoryModal && renderQuestionHistoryModal()}
    </div>
  );
}
