import React, { useState, useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Clock,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Play,
  RotateCcw,
  Terminal,
  FileText,
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  Send,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ExternalLink,
  GitBranch,
  Layers,
  Code2,
  MessageSquare,
  Check,
  Award,
  Zap,
  Camera,
  Bot,
  Globe,
  Loader2,
  AlertTriangle,
  X,
  Volume2,
  VolumeX,
  Database,
  Server,
  BookOpen,
  Info,
  ListFilter,
  CheckCheck,
} from "lucide-react";
import CyraRobotAvatar from "./CyraRobotAvatar";
import { chatWithCyra } from "../services/careerService";
import { proctoringController } from "../services/proctoringController";
import { marked } from "marked";
import "../pages/InterviewPage.css";

const renderMarkdown = (text) => {
  if (!text) return "";
  try {
    return marked.parse(String(text), { gfm: true, breaks: true });
  } catch (_e) {
    return String(text);
  }
};

const formatTime = (seconds) => {
  if (isNaN(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

export default function LiveInterviewStudio({
  role = "Software Engineer (SDE)",
  candidateName = "Dhanyasri K",
  candidateAvatar = "",
  timeLeft = 3600,
  isFullscreen = false,
  toggleFullscreen = () => {},
  handleCompleteInterview = () => {},
  handleResetToSetup = () => {},
  selectedLanguage = "en",
  setSelectedLanguage = () => {},
  supportedLanguages = [],
  handleLanguageChange = null,
  handleSpeakAgain = null,
  voiceStatus = null,
  micStatus = null,
  isGeneratingQuestion = false,
  currentQuestion = null,
  session = null,
  currentQIndex = 1,
  coreQuestionNumber: propCoreQuestionNumber = null,
  totalCoreQuestions: propTotalCoreQuestions = null,
  isFollowUp: propIsFollowUp = null,
  parsedQ = null,
  selectedDomainKey = "dsa_py",
  handleDomainChange = () => {},
  codeSnippet = "",
  setCodeSnippet = () => {},
  codeLines = [],
  handleRunCode = () => {},
  handleResetTemplate = () => {},
  isRunningCode = false,
  executionOutput = null,
  showTerminal = false,
  setShowTerminal = () => {},
  isAgentSpeaking = false,
  spokenSubtitle = "",
  speakText = () => {},
  speechRate = 1.0,
  onChangeSpeechRate = () => {},
  cameraActive = false,
  startCamera = () => {},
  stopCamera = () => {},
  videoRef = null,
  showHints = true,
  setShowHints = () => {},
  showCaptions = true,
  setShowCaptions = () => {},
  setShowSettingsModal = () => {},
  activeQuestionTab = "constraints",
  setActiveQuestionTab = () => {},
  candidateNotes = "",
  setCandidateNotes = () => {},
  candidateAnswer = "",
  setCandidateAnswer = () => {},
  handleAnswerSubmit = () => {},
  handleSubmitAnswer = null,
  handleNextQuestion = () => {},
  loading = false,
  isListening = false,
  toggleListening = () => {},
  feedback = null,
  dismissFeedback = false,
  setDismissFeedback = () => {},
  renderQuestionHistoryModal = () => null,
  codeExecutionResults = null,
  handleSubmitCodeFromWorkbench = () => {},
  mode = "dsa",
  interviewMode = "dsa",
  connectedResources = null,
  proctoringStatus = null,
  onAcknowledgeWarning = null,
  error = null,
  setError = () => {},
}) {
  // Authoritative category detection from session or props
  const activeMode = (session?.interview_mode || mode || interviewMode || "dsa").toLowerCase();
  const isComprehensive =
    activeMode.includes("comprehensive") ||
    activeMode.includes("all_in_one") ||
    activeMode.includes("mastery");

  // Question metadata extraction
  const qObj = typeof currentQuestion === "object" && currentQuestion !== null ? currentQuestion : {};
  const questionTitle = qObj.title || qObj.topic || (parsedQ?.title) || "Technical Evaluation";
  const questionText = qObj.question || qObj.text || (typeof currentQuestion === "string" ? currentQuestion : parsedQ?.description) || "";
  const difficulty = qObj.difficulty || "Medium";
  const questionCategory = (qObj.category || activeMode).toLowerCase();

  // Comprehensive 7-Stage dynamic tracking
  const comprehensiveStage = qObj.stage_name || session?.comprehensive_stage || qObj.competency_phase || "Resume & Experience";
  const stageNumber = qObj.stage_id || session?.current_stage_id || qObj.stage_index || 1;

  // Socratic Adaptive state and educational guidance from Cyra Vance
  const lastTranscriptEntry = session?.transcript?.length ? session.transcript[session.transcript.length - 1] : null;
  const educationalGuidance = lastTranscriptEntry?.evaluation?.educational_guidance;
  const activeProbingConcept = qObj.probing_concept || session?.probing_concept;
  const activeFollowUpDepth = qObj.follow_up_depth || session?.follow_up_depth || (qObj.is_follow_up ? 1 : 0);
  const activeProficiencyTier = qObj.difficulty_tier || session?.difficulty_tier || "mid";

  // Category layout determination (conditional rendering)
  // In Comprehensive mode, the workspace dynamically adapts to the current stage!
  const isDsaLayout =
    activeMode === "dsa" ||
    activeMode.includes("coding") ||
    activeMode.includes("algo") ||
    (isComprehensive && (comprehensiveStage.toLowerCase().includes("leetcode") || comprehensiveStage.toLowerCase().includes("hackerrank") || comprehensiveStage.toLowerCase().includes("coding")));

  const isGithubLayout =
    activeMode === "github" ||
    activeMode.includes("repo") ||
    (isComprehensive && comprehensiveStage.toLowerCase().includes("github"));

  const isResumeLayout =
    activeMode === "resume" ||
    (isComprehensive && (comprehensiveStage.toLowerCase().includes("resume") || comprehensiveStage.toLowerCase().includes("experience")));

  const isBehavioralLayout =
    activeMode === "behavioral" ||
    activeMode.includes("star") ||
    activeMode.includes("hr") ||
    (isComprehensive && (comprehensiveStage.toLowerCase().includes("star") || comprehensiveStage.toLowerCase().includes("behavioral")));

  const isProjectLayout =
    activeMode === "project" ||
    (isComprehensive && comprehensiveStage.toLowerCase().includes("project"));

  const isTechnicalSpecializedLayout =
    !isDsaLayout && !isGithubLayout && !isResumeLayout && !isBehavioralLayout && !isProjectLayout;

  // Display track title
  const getCategoryTitle = () => {
    switch (activeMode) {
      case "dsa":
        return "DSA & Algorithmic Problem Solving";
      case "frontend":
        return "Frontend Engineering & UI Architecture";
      case "backend":
        return "Backend Engineering & Distributed APIs";
      case "database":
      case "sql":
        return "Database Architecture, SQL & Transactions";
      case "github":
        return "GitHub Architecture & Codebase Review";
      case "resume":
        return "Resume Deep Dive & Technical Experience";
      case "behavioral":
        return "Behavioral & STAR Leadership Round";
      case "system_design":
        return "System Design & Distributed Scalability";
      case "comprehensive":
      case "all_in_one":
      case "mastery":
        return "Comprehensive Full-Stack Onsite (All-in-One)";
      default:
        return "Technical Interview Round";
    }
  };

  // Track progress numbers
  const effectiveCoreIndex =
    session?.core_question_number ||
    qObj.core_question_index ||
    propCoreQuestionNumber ||
    currentQIndex ||
    1;
  const effectiveTotalQuestions =
    session?.total_core_questions ||
    qObj.total_core_questions ||
    propTotalCoreQuestions ||
    5;
  const isFollowUp = Boolean(
    session?.is_follow_up || qObj.is_follow_up || propIsFollowUp
  );

  // Tab & workbench state
  const [workbenchTab, setWorkbenchTab] = useState("editor"); // "editor" | "testcases" | "terminal"
  const [starTab, setStarTab] = useState("situation"); // "situation" | "task" | "action" | "result"
  const [showHintsDrawer, setShowHintsDrawer] = useState(false);
  const [hintMessages, setHintMessages] = useState([]);
  const [requestingHint, setRequestingHint] = useState(false);

  // Test cases state
  const [testCasesList, setTestCasesList] = useState([]);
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
        }))
      );
    } else {
      setTestCasesList([
        { id: 1, input: "Test Case 1", expected: "Expected Output 1", actual: null, status: "pending" },
        { id: 2, input: "Edge Case", expected: "Expected Output 2", actual: null, status: "pending" },
      ]);
    }
  }, [currentQuestion]);

  // Synchronize test results from execution judge
  useEffect(() => {
    if (codeExecutionResults && codeExecutionResults.results) {
      setTestCasesList((prev) =>
        prev.map((tc, idx) => {
          const res = codeExecutionResults.results[idx];
          if (!res) return tc;
          return {
            ...tc,
            actual: res.actual,
            status: res.passed ? "passed" : "failed",
            error: res.error,
          };
        })
      );
    }
  }, [codeExecutionResults]);

  // Handle requesting a Socratic hint from Cyra
  const handleRequestHint = async () => {
    if (requestingHint) return;
    setRequestingHint(true);
    try {
      const res = await chatWithCyra(
        `I am working on question: "${questionText}". Please provide a subtle Socratic hint guiding my intuition without giving away the direct code solution.`,
        session?.session_id
      );
      if (res && res.response) {
        setHintMessages((prev) => [...prev, { text: res.response, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }]);
      }
    } catch (_e) {
      setHintMessages((prev) => [
        ...prev,
        {
          text: "Consider the key invariant of the problem: what data structure enables constant-time lookups while iterating, or how can you prune subproblems?",
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } finally {
      setRequestingHint(false);
      setShowHintsDrawer(true);
    }
  };

  // Submit Answer wrapper
  const onTriggerSubmit = () => {
    if (isDsaLayout && codeSnippet) {
      if (handleSubmitCodeFromWorkbench) {
        handleSubmitCodeFromWorkbench(codeSnippet);
        return;
      }
    }
    const finalAnswer = candidateAnswer || codeSnippet || "";
    if (handleSubmitAnswer) {
      handleSubmitAnswer(finalAnswer);
    } else if (handleAnswerSubmit) {
      handleAnswerSubmit(finalAnswer);
    }
  };

  return (
    <div className="interview-page-wrapper studio-dark-theme" data-page-type="software" data-theme="dark" data-studio="live">
      {/* ── TOP NAV HEADER ──────────────────────────────────────────────── */}
      <header className="interview-header">
        <div className="interview-header-brand">
          <button
            type="button"
            onClick={handleResetToSetup}
            className="interview-back-btn"
            title="Return to track selection"
          >
            <ArrowLeft size={15} />
            <span>Tracks</span>
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: "8px",
                background: "var(--cv-accent, #6366f1)",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 2px 8px rgba(99, 102, 241, 0.25)",
              }}
            >
              <Bot size={18} />
            </span>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <h2
                  className="studio-heading"
                  style={{
                    fontSize: "1.08rem",
                    fontWeight: 700,
                    color: "#f8fafc",
                    margin: 0,
                    letterSpacing: "-0.01em",
                  }}
                >
                  {getCategoryTitle()}
                </h2>
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    color: "var(--cv-accent, #6366f1)",
                    background: "var(--cv-accent-soft, rgba(99, 102, 241, 0.12))",
                    border: "1px solid var(--cv-accent-border, rgba(99, 102, 241, 0.25))",
                    padding: "2px 8px",
                    borderRadius: "12px",
                  }}
                >
                  {isFollowUp ? "Follow-Up Deep Dive" : `Question ${effectiveCoreIndex} of ${effectiveTotalQuestions}`}
                </span>
              </div>
              <div className="studio-subtext" style={{ fontSize: "0.76rem", color: "#94a3b8", marginTop: "2px" }}>
                {role} • Dr. Cyra Vance Technical Assessment
              </div>
            </div>
          </div>
        </div>

        {/* Header Right: Language, Timer, Proctoring Pill, End Button */}
        <div className="interview-header-controls">
          {/* Spoken Language Selector */}
          <div className="interview-evidence-pill" style={{ padding: "4px 10px" }}>
            <Globe size={14} color="var(--cv-accent, #6366f1)" />
            <select
              value={selectedLanguage}
              onChange={(e) =>
                handleLanguageChange
                  ? handleLanguageChange(e.target.value)
                  : setSelectedLanguage(e.target.value)
              }
              style={{
                background: "#161a24",
                border: "none",
                fontSize: "0.82rem",
                fontWeight: 700,
                color: "#f8fafc",
                cursor: "pointer",
                outline: "none",
              }}
              title="Select Interview & Speech Language"
            >
              {(supportedLanguages && supportedLanguages.length > 0 ? supportedLanguages : [
                { code: "en", label: "English" },
                { code: "ta", label: "Tamil" },
                { code: "hi", label: "Hindi" },
              ]).map((l) => (
                <option key={l.code} value={l.code} style={{ background: "#161a24", color: "#f8fafc" }}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          {/* Countdown Timer */}
          <div className="interview-timer-badge">
            <Clock size={15} color="var(--cv-accent, #6366f1)" />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span
                style={{
                  fontSize: "0.92rem",
                  fontWeight: 800,
                  color: "#f8fafc",
                  fontVariantNumeric: "tabular-nums",
                  lineHeight: 1.1,
                }}
              >
                {formatTime(timeLeft)}
              </span>
              <span style={{ fontSize: "0.62rem", color: "#94a3b8", fontWeight: 600 }}>
                Remaining
              </span>
            </div>
          </div>

          {/* Proctoring Status Pill */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "5px 10px",
              borderRadius: "6px",
              fontSize: "0.75rem",
              fontWeight: 700,
              background: proctoringStatus?.warning ? "rgba(239, 68, 68, 0.12)" : "rgba(16, 185, 129, 0.12)",
              color: proctoringStatus?.warning ? "#ef4444" : "#10b981",
              border: `1px solid ${proctoringStatus?.warning ? "rgba(239, 68, 68, 0.25)" : "rgba(16, 185, 129, 0.25)"}`,
            }}
          >
            <ShieldCheck size={14} />
            <span>{proctoringStatus?.warning ? "Integrity Alert" : "Proctor Active"}</span>
          </div>

          {/* End Interview Button */}
          <button
            type="button"
            onClick={handleCompleteInterview}
            style={{
              background: "rgba(239, 68, 68, 0.12)",
              border: "1px solid rgba(239, 68, 68, 0.25)",
              borderRadius: "6px",
              padding: "6px 12px",
              color: "#ef4444",
              fontSize: "0.8rem",
              fontWeight: 700,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <PhoneOff size={14} />
            <span>End Round</span>
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="interview-back-btn"
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </header>

      {/* ── PROCTORING WARNING BANNER ───────────────────────────────────── */}
      {proctoringStatus?.warning && (
        <div
          role="alert"
          style={{
            margin: "0 28px 16px 28px",
            padding: "12px 18px",
            borderRadius: "10px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "rgba(239, 68, 68, 0.1)",
            border: "1px solid rgba(239, 68, 68, 0.35)",
            color: "#ef4444",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <AlertTriangle size={18} />
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.85rem" }}>
                Integrity Alert: {proctoringStatus.warning.message || "Attention required"}
              </div>
              <div style={{ fontSize: "0.74rem", opacity: 0.9 }}>
                Please maintain focus on the active interview window and keep your face visible in camera.
              </div>
            </div>
          </div>
          {onAcknowledgeWarning && (
            <button
              type="button"
              onClick={onAcknowledgeWarning}
              style={{
                background: "#ef4444",
                color: "#ffffff",
                border: "none",
                borderRadius: "6px",
                padding: "6px 12px",
                fontSize: "0.78rem",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Acknowledge
            </button>
          )}
        </div>
      )}

      {/* ── 2-AREA TASTESKILL LAYOUT ────────────────────────────────────── */}
      <div className="interview-studio-layout">
        {/* ═════════════════════════════════════════════════════════════════ */}
        {/* AREA 1 (LEFT / ~72%): PRIMARY WORKSPACE                           */}
        {/* ═════════════════════════════════════════════════════════════════ */}
        <div style={{ display: "flex", flexDirection: "column", gap: "18px", minWidth: 0 }}>
          {/* Comprehensive 7-Stage Dynamic Ribbon */}
          {isComprehensive && (
            <div
              style={{
                background: "var(--cv-surface, #1e212b)",
                border: "1px solid var(--cv-border, #2d313f)",
                borderRadius: "10px",
                padding: "12px 16px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span
                  style={{
                    background: "var(--cv-accent, #6366f1)",
                    color: "#ffffff",
                    padding: "3px 8px",
                    borderRadius: "6px",
                    fontSize: "0.75rem",
                    fontWeight: 800,
                  }}
                >
                  Stage {stageNumber} / 7
                </span>
                <span style={{ fontWeight: 700, fontSize: "0.88rem", color: "#f8fafc" }}>
                  {comprehensiveStage}
                </span>
              </div>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {[
                  "1. Resume",
                  "2. LeetCode",
                  "3. HackerRank",
                  "4. GitHub",
                  "5. Projects",
                  "6. Technical",
                  "7. STAR",
                ].map((st, sIdx) => {
                  const isCurrent = sIdx + 1 === stageNumber;
                  const isPast = sIdx + 1 < stageNumber;
                  return (
                    <span
                      key={sIdx}
                      style={{
                        fontSize: "0.7rem",
                        fontWeight: isCurrent ? 800 : 600,
                        padding: "3px 8px",
                        borderRadius: "4px",
                        background: isCurrent
                          ? "var(--cv-accent, #6366f1)"
                          : isPast
                          ? "rgba(16, 185, 129, 0.18)"
                          : "rgba(255, 255, 255, 0.08)",
                        color: isCurrent
                          ? "#ffffff"
                          : isPast
                          ? "#10b981"
                          : "#cbd5e1",
                        border: isCurrent
                          ? "1px solid var(--cv-accent, #6366f1)"
                          : "1px solid rgba(255, 255, 255, 0.12)",
                      }}
                    >
                      {st}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* ACTIVE QUESTION SPECIFICATION CARD */}
          <div
            className="interview-studio-card"
            style={{
              padding: "20px 24px",
              background: "var(--cv-surface, #1e212b)",
              border: "1px solid var(--cv-border, #2d313f)",
              borderRadius: "12px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "12px",
                flexWrap: "wrap",
                gap: "8px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    padding: "3px 8px",
                    borderRadius: "4px",
                    background: "var(--cv-accent-soft, rgba(99, 102, 241, 0.12))",
                    color: "var(--cv-accent, #6366f1)",
                    border: "1px solid var(--cv-accent-border, rgba(99, 102, 241, 0.25))",
                  }}
                >
                  {questionCategory}
                </span>
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    padding: "3px 8px",
                    borderRadius: "4px",
                    background:
                      difficulty.toLowerCase() === "hard"
                        ? "rgba(239, 68, 68, 0.12)"
                        : difficulty.toLowerCase() === "medium"
                        ? "rgba(245, 158, 11, 0.12)"
                        : "rgba(16, 185, 129, 0.12)",
                    color:
                      difficulty.toLowerCase() === "hard"
                        ? "#ef4444"
                        : difficulty.toLowerCase() === "medium"
                        ? "#f59e0b"
                        : "#10b981",
                  }}
                >
                  {difficulty}
                </span>
                {isFollowUp && (
                  <span
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      padding: "3px 8px",
                      borderRadius: "4px",
                      background: "rgba(245, 158, 11, 0.15)",
                      color: "#f59e0b",
                      border: "1px solid rgba(245, 158, 11, 0.3)",
                    }}
                  >
                    Follow-up {activeFollowUpDepth}/2
                  </span>
                )}
                {activeProbingConcept && (
                  <span
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      padding: "3px 8px",
                      borderRadius: "4px",
                      background: "rgba(99, 102, 241, 0.15)",
                      color: "#818cf8",
                      border: "1px solid rgba(99, 102, 241, 0.3)",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                    title="Targeted Socratic concept being evaluated"
                  >
                    <span>🎯 Probing:</span>
                    <span>{activeProbingConcept}</span>
                  </span>
                )}
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    textTransform: "capitalize",
                    padding: "3px 8px",
                    borderRadius: "4px",
                    background: "rgba(148, 163, 184, 0.12)",
                    color: "#cbd5e1",
                    border: "1px solid rgba(148, 163, 184, 0.25)",
                  }}
                  title="Dynamic candidate proficiency tier"
                >
                  Proficiency: {activeProficiencyTier}
                </span>
              </div>

              {/* Socratic Hint Trigger */}
              <button
                type="button"
                onClick={handleRequestHint}
                disabled={requestingHint}
                style={{
                  background: "transparent",
                  border: "1px solid var(--cv-border, #2d313f)",
                  borderRadius: "6px",
                  padding: "4px 10px",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  color: "var(--cv-accent, #6366f1)",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                }}
              >
                <Sparkles size={13} />
                <span>{requestingHint ? "Thinking…" : "Get Socratic Hint"}</span>
              </button>
            </div>

            {/* Educational Guidance from Cyra Vance if Candidate Struggled on Prior Turn */}
            {educationalGuidance && (
              <div
                style={{
                  marginBottom: "16px",
                  padding: "12px 16px",
                  borderRadius: "8px",
                  background: "rgba(99, 102, 241, 0.1)",
                  border: "1px solid rgba(99, 102, 241, 0.3)",
                  color: "#e2e8f0",
                  fontSize: "0.86rem",
                  lineHeight: "1.5",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 700, color: "#818cf8", marginBottom: "4px" }}>
                  <Sparkles size={14} />
                  <span>Dr. Cyra Vance's Socratic Synthesis</span>
                </div>
                <div>{educationalGuidance}</div>
              </div>
            )}

            {/* Question Text - Explicit High Contrast Pure White */}
            <div
              className="interview-question-content studio-question-body"
              style={{
                fontSize: "1.08rem",
                lineHeight: "1.7",
                fontWeight: 600,
                color: "#f8fafc",
                marginBottom: "16px",
              }}
              dangerouslySetInnerHTML={{
                __html: renderMarkdown(questionText || "Loading question from Cyra…"),
              }}
            />

            {/* Evidence Citation Tag */}
            {qObj.evidence_source || qObj.grounding_summary ? (
              <div className="studio-evidence-strip">
                <Zap size={14} color="#818cf8" />
                <span style={{ fontWeight: 700, color: "#f8fafc" }}>Grounding Evidence:</span>
                <span style={{ color: "#cbd5e1" }}>{qObj.evidence_source || qObj.grounding_summary}</span>
              </div>
            ) : null}

            {/* Constraints & Invariants Accordion / Tabs if available */}
            {qObj.constraints && qObj.constraints.length > 0 && (
              <div style={{ marginTop: "14px", borderTop: "1px solid rgba(255, 255, 255, 0.1)", paddingTop: "12px" }}>
                <div className="studio-subtext" style={{ fontSize: "0.78rem", fontWeight: 700, color: "#94a3b8", marginBottom: "8px" }}>
                  Constraints &amp; Invariants:
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                  {qObj.constraints.map((c, cIdx) => (
                    <span
                      key={cIdx}
                      className="studio-invariant-tag"
                      style={{
                        fontFamily: "var(--font-mono, monospace)",
                        fontSize: "0.78rem",
                        background: "rgba(255, 255, 255, 0.06)",
                        border: "1px solid rgba(255, 255, 255, 0.15)",
                        padding: "3px 10px",
                        borderRadius: "6px",
                        color: "#e2e8f0",
                        fontWeight: 600,
                      }}
                    >
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Socratic Hint Drawer */}
          {showHintsDrawer && hintMessages.length > 0 && (
            <div
              style={{
                background: "rgba(99, 102, 241, 0.08)",
                border: "1px solid rgba(99, 102, 241, 0.25)",
                borderRadius: "10px",
                padding: "14px 18px",
                animation: "fadeIn 0.2s ease-in-out",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--cv-accent, #6366f1)", display: "flex", alignItems: "center", gap: "6px" }}>
                  <Sparkles size={14} /> Cyra's Socratic Guidance
                </span>
                <button
                  type="button"
                  onClick={() => setShowHintsDrawer(false)}
                  style={{ background: "transparent", border: "none", color: "var(--cv-muted, #9ca3af)", cursor: "pointer" }}
                >
                  <X size={14} />
                </button>
              </div>
              {hintMessages.map((hint, hIdx) => (
                <div key={hIdx} style={{ fontSize: "0.82rem", color: "var(--cv-text, #f3f4f6)", lineHeight: "1.5" }}>
                  {hint.text}
                </div>
              ))}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════ */}
          {/* CATEGORY WORKSPACE: CONDITIONAL RENDERING                         */}
          {/* ═══════════════════════════════════════════════════════════════ */}

          {/* ── 1. DSA & CODING WORKBENCH (Monaco / Code Editor + Test Cases) ─ */}
          {isDsaLayout && (
            <div
              className="interview-studio-card"
              style={{
                display: "flex",
                flexDirection: "column",
                background: "var(--cv-surface, #1e212b)",
                border: "1px solid var(--cv-border, #2d313f)",
                borderRadius: "12px",
                overflow: "hidden",
              }}
            >
              {/* Code Editor Header Bar */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "10px 16px",
                  background: "var(--cv-bg-subtle, #14171f)",
                  borderBottom: "1px solid var(--cv-border, #2d313f)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <Code2 size={16} color="var(--cv-accent, #6366f1)" />
                  <span style={{ fontWeight: 700, fontSize: "0.82rem", color: "#f8fafc" }}>
                    Code Solution
                  </span>

                  {/* Language Selector */}
                  <select
                    value={selectedDomainKey}
                    onChange={(e) => handleDomainChange(e.target.value)}
                    style={{
                      background: "#161a24",
                      border: "1px solid #2e384d",
                      color: "#f8fafc",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      borderRadius: "6px",
                      padding: "3px 8px",
                      cursor: "pointer",
                      outline: "none",
                    }}
                  >
                    <option value="dsa_py">Python 3</option>
                    <option value="dsa_js">JavaScript (Node.js)</option>
                    <option value="dsa_ts">TypeScript</option>
                    <option value="dsa_cpp">C++ 20</option>
                    <option value="dsa_java">Java 17</option>
                  </select>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <button
                    type="button"
                    onClick={handleResetTemplate}
                    style={{
                      background: "transparent",
                      border: "1px solid var(--cv-border, #2d313f)",
                      borderRadius: "6px",
                      padding: "4px 10px",
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      color: "var(--cv-muted, #9ca3af)",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                    }}
                    title="Reset to boilerplate code"
                  >
                    <RotateCcw size={12} />
                    <span>Reset</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRunCode}
                    disabled={isRunningCode}
                    style={{
                      background: "rgba(16, 185, 129, 0.15)",
                      border: "1px solid rgba(16, 185, 129, 0.3)",
                      borderRadius: "6px",
                      padding: "5px 12px",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      color: "#10b981",
                      cursor: isRunningCode ? "not-allowed" : "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    {isRunningCode ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                    <span>{isRunningCode ? "Executing…" : "Run Code"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onTriggerSubmit}
                    disabled={loading || isRunningCode}
                    style={{
                      background: "var(--cv-accent, #6366f1)",
                      border: "none",
                      borderRadius: "6px",
                      padding: "5px 14px",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      color: "#ffffff",
                      cursor: loading ? "not-allowed" : "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    {loading ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                    <span>Submit Solution</span>
                  </button>
                </div>
              </div>

              {/* Code Editor Body */}
              <div style={{ position: "relative", minHeight: "340px", background: "#0d1117" }}>
                <textarea
                  value={codeSnippet}
                  onChange={(e) => setCodeSnippet(e.target.value)}
                  placeholder="# Write your algorithmic solution here..."
                  spellCheck="false"
                  style={{
                    width: "100%",
                    minHeight: "340px",
                    padding: "16px",
                    background: "transparent",
                    color: "#e6edf3",
                    fontFamily: "var(--font-mono, 'JetBrains Mono', 'Fira Code', Menlo, monospace)",
                    fontSize: "0.88rem",
                    lineHeight: "1.55",
                    border: "none",
                    outline: "none",
                    resize: "vertical",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              {/* Execution Output & Test Cases Bar */}
              <div
                style={{
                  background: "var(--cv-bg-subtle, #14171f)",
                  borderTop: "1px solid var(--cv-border, #2d313f)",
                  padding: "12px 16px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      onClick={() => setWorkbenchTab("testcases")}
                      style={{
                        background: workbenchTab === "testcases" ? "var(--cv-surface, #1e212b)" : "transparent",
                        border: workbenchTab === "testcases" ? "1px solid var(--cv-border, #2d313f)" : "none",
                        color: workbenchTab === "testcases" ? "var(--cv-text, #f3f4f6)" : "var(--cv-muted, #9ca3af)",
                        borderRadius: "4px",
                        padding: "3px 8px",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      Test Cases ({testCasesList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkbenchTab("terminal")}
                      style={{
                        background: workbenchTab === "terminal" ? "var(--cv-surface, #1e212b)" : "transparent",
                        border: workbenchTab === "terminal" ? "1px solid var(--cv-border, #2d313f)" : "none",
                        color: workbenchTab === "terminal" ? "var(--cv-text, #f3f4f6)" : "var(--cv-muted, #9ca3af)",
                        borderRadius: "4px",
                        padding: "3px 8px",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      Compiler Diagnostics
                    </button>
                  </div>
                </div>

                {workbenchTab === "testcases" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {testCasesList.map((tc) => (
                      <div
                        key={tc.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "6px 10px",
                          borderRadius: "6px",
                          background: "var(--cv-surface, #1e212b)",
                          border: "1px solid var(--cv-border, #2d313f)",
                          fontSize: "0.78rem",
                        }}
                      >
                        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                          <span style={{ fontWeight: 700, color: "var(--cv-muted, #9ca3af)" }}>Case {tc.id}:</span>
                          <span style={{ fontFamily: "monospace", color: "var(--cv-text, #f3f4f6)" }}>Input: {tc.input}</span>
                          <span style={{ color: "var(--cv-muted, #9ca3af)" }}>→</span>
                          <span style={{ fontFamily: "monospace", color: "var(--cv-text, #f3f4f6)" }}>Expected: {tc.expected}</span>
                        </div>
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: "0.72rem",
                            padding: "2px 8px",
                            borderRadius: "4px",
                            background:
                              tc.status === "passed"
                                ? "rgba(16, 185, 129, 0.15)"
                                : tc.status === "failed"
                                ? "rgba(239, 68, 68, 0.15)"
                                : "rgba(255, 255, 255, 0.05)",
                            color:
                              tc.status === "passed"
                                ? "#10b981"
                                : tc.status === "failed"
                                ? "#ef4444"
                                : "var(--cv-muted, #9ca3af)",
                          }}
                        >
                          {tc.status === "passed" ? "✓ Passed" : tc.status === "failed" ? "✗ Failed" : "Pending"}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <pre
                    style={{
                      margin: 0,
                      padding: "10px",
                      background: "#0d1117",
                      borderRadius: "6px",
                      fontFamily: "monospace",
                      fontSize: "0.78rem",
                      color: executionOutput ? "#e6edf3" : "var(--cv-muted, #9ca3af)",
                      overflowX: "auto",
                      maxHeight: "140px",
                    }}
                  >
                    {typeof executionOutput === "object"
                      ? JSON.stringify(executionOutput, null, 2)
                      : executionOutput || "No compiler output yet. Click 'Run Code' to execute."}
                  </pre>
                )}
              </div>
            </div>
          )}

          {/* ── 2. GITHUB ARCHITECTURE WORKBENCH ─────────────────────────── */}
          {isGithubLayout && (
            <div
              className="interview-studio-card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "14px",
                padding: "20px 24px",
                background: "var(--cv-surface, #1e212b)",
                border: "1px solid var(--cv-border, #2d313f)",
                borderRadius: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <GitBranch size={16} color="var(--cv-accent, #6366f1)" />
                  <span style={{ fontWeight: 700, fontSize: "0.92rem", color: "#f8fafc" }}>
                    Repository Architecture &amp; Code Critique
                  </span>
                </div>
                <span
                  style={{
                    fontSize: "0.74rem",
                    fontWeight: 700,
                    background: "rgba(249, 115, 22, 0.12)",
                    color: "#f97316",
                    border: "1px solid rgba(249, 115, 22, 0.25)",
                    padding: "3px 8px",
                    borderRadius: "6px",
                  }}
                >
                  Grounded in Candidate Repository
                </span>
              </div>

              {/* Response textarea */}
              <textarea
                value={candidateAnswer}
                onChange={(e) => setCandidateAnswer(e.target.value)}
                placeholder="Explain the architectural design, modular boundaries, trade-offs, and technical decisions made in this repository..."
                className="studio-textarea"
                style={{
                  width: "100%",
                  minHeight: "220px",
                  padding: "14px",
                  background: "#0d1117",
                  border: "1px solid #222838",
                  borderRadius: "8px",
                  color: "#f8fafc",
                  fontFamily: "var(--font-sans, inherit)",
                  fontSize: "0.95rem",
                  lineHeight: "1.6",
                  outline: "none",
                  resize: "vertical",
                  boxSizing: "border-box",
                }}
              />

              {/* Action Buttons */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <button
                  type="button"
                  onClick={toggleListening}
                  style={{
                    background: isListening ? "rgba(239, 68, 68, 0.15)" : "rgba(255, 255, 255, 0.05)",
                    border: `1px solid ${isListening ? "#ef4444" : "#2e384d"}`,
                    color: isListening ? "#ef4444" : "#f8fafc",
                    borderRadius: "6px",
                    padding: "6px 12px",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  {isListening ? <MicOff size={14} /> : <Mic size={14} />}
                  <span>{isListening ? "Stop Voice Transcription" : "Answer with Voice (STT)"}</span>
                </button>

                <button
                  type="button"
                  onClick={onTriggerSubmit}
                  disabled={loading}
                  style={{
                    background: "var(--cv-accent, #6366f1)",
                    border: "none",
                    borderRadius: "6px",
                    padding: "7px 18px",
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    color: "#ffffff",
                    cursor: loading ? "not-allowed" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  {loading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>Submit Architecture Answer</span>
                </button>
              </div>
            </div>
          )}

          {/* ── 3. RESUME EXPERIENCE WORKBENCH ───────────────────────────── */}
          {isResumeLayout && (
            <div
              className="interview-studio-card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "14px",
                padding: "20px 24px",
                background: "var(--cv-surface, #1e212b)",
                border: "1px solid var(--cv-border, #2d313f)",
                borderRadius: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <FileText size={16} color="var(--cv-accent, #6366f1)" />
                  <span style={{ fontWeight: 700, fontSize: "0.92rem", color: "#f8fafc" }}>
                    Resume Experience &amp; Technical Ownership
                  </span>
                </div>
                <span
                  style={{
                    fontSize: "0.74rem",
                    fontWeight: 700,
                    background: "rgba(20, 184, 166, 0.12)",
                    color: "#14b8a6",
                    border: "1px solid rgba(20, 184, 166, 0.25)",
                    padding: "3px 8px",
                    borderRadius: "6px",
                  }}
                >
                  Grounded in Candidate Resume
                </span>
              </div>

              <textarea
                value={candidateAnswer}
                onChange={(e) => setCandidateAnswer(e.target.value)}
                placeholder="Detail your personal contributions, architectural challenges overcome, team collaborations, and production impact from this role..."
                className="studio-textarea"
                style={{
                  width: "100%",
                  minHeight: "220px",
                  padding: "14px",
                  background: "#0d1117",
                  border: "1px solid #222838",
                  borderRadius: "8px",
                  color: "#f8fafc",
                  fontFamily: "var(--font-sans, inherit)",
                  fontSize: "0.95rem",
                  lineHeight: "1.6",
                  outline: "none",
                  resize: "vertical",
                  boxSizing: "border-box",
                }}
              />

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <button
                  type="button"
                  onClick={toggleListening}
                  style={{
                    background: isListening ? "rgba(239, 68, 68, 0.15)" : "rgba(255, 255, 255, 0.05)",
                    border: `1px solid ${isListening ? "#ef4444" : "#2e384d"}`,
                    color: isListening ? "#ef4444" : "#f8fafc",
                    borderRadius: "6px",
                    padding: "6px 12px",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  {isListening ? <MicOff size={14} /> : <Mic size={14} />}
                  <span>{isListening ? "Stop Voice Transcription" : "Answer with Voice (STT)"}</span>
                </button>

                <button
                  type="button"
                  onClick={onTriggerSubmit}
                  disabled={loading}
                  style={{
                    background: "var(--cv-accent, #6366f1)",
                    border: "none",
                    borderRadius: "6px",
                    padding: "7px 18px",
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    color: "#ffffff",
                    cursor: loading ? "not-allowed" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  {loading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>Submit Experience Answer</span>
                </button>
              </div>
            </div>
          )}

          {/* ── 4. BEHAVIORAL & STAR LEADERSHIP WORKBENCH ────────────────── */}
          {isBehavioralLayout && (
            <div
              className="interview-studio-card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "14px",
                padding: "20px 24px",
                background: "var(--cv-surface, #1e212b)",
                border: "1px solid var(--cv-border, #2d313f)",
                borderRadius: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <MessageSquare size={16} color="var(--cv-accent, #6366f1)" />
                  <span style={{ fontWeight: 700, fontSize: "0.92rem", color: "#f8fafc" }}>
                    STAR Framework Leadership Response
                  </span>
                </div>
                <div style={{ display: "flex", gap: "4px" }}>
                  {[
                    { id: "situation", label: "S: Situation" },
                    { id: "task", label: "T: Task" },
                    { id: "action", label: "A: Action" },
                    { id: "result", label: "R: Result" },
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStarTab(s.id)}
                      style={{
                        background: starTab === s.id ? "var(--cv-accent, #6366f1)" : "rgba(255, 255, 255, 0.08)",
                        color: starTab === s.id ? "#ffffff" : "#cbd5e1",
                        border: "1px solid rgba(255, 255, 255, 0.12)",
                        borderRadius: "4px",
                        padding: "3px 8px",
                        fontSize: "0.72rem",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* STAR Guidance helper text */}
              <div
                style={{
                  fontSize: "0.78rem",
                  color: "#cbd5e1",
                  background: "rgba(255, 255, 255, 0.05)",
                  padding: "8px 12px",
                  borderRadius: "6px",
                  borderLeft: "3px solid var(--cv-accent, #6366f1)",
                }}
              >
                {starTab === "situation" && "Situation: Describe the specific engineering challenge, team context, and constraints you faced."}
                {starTab === "task" && "Task: Detail your exact responsibilities and what target needed to be accomplished."}
                {starTab === "action" && "Action: Walk through the specific actions YOU took, including technical steps, disagreements handled, and decisions."}
                {starTab === "result" && "Result: Share the quantifiable business or technical outcome, metrics improved, and retrospective lessons learned."}
              </div>

              <textarea
                value={candidateAnswer}
                onChange={(e) => setCandidateAnswer(e.target.value)}
                placeholder="Structure your answer using the STAR framework: Situation, Task, Action, and Result..."
                className="studio-textarea"
                style={{
                  width: "100%",
                  minHeight: "220px",
                  padding: "14px",
                  background: "#0d1117",
                  border: "1px solid #222838",
                  borderRadius: "8px",
                  color: "#f8fafc",
                  fontFamily: "var(--font-sans, inherit)",
                  fontSize: "0.95rem",
                  lineHeight: "1.6",
                  outline: "none",
                  resize: "vertical",
                  boxSizing: "border-box",
                }}
              />

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <button
                  type="button"
                  onClick={toggleListening}
                  style={{
                    background: isListening ? "rgba(239, 68, 68, 0.15)" : "rgba(255, 255, 255, 0.05)",
                    border: `1px solid ${isListening ? "#ef4444" : "#2e384d"}`,
                    color: isListening ? "#ef4444" : "#f8fafc",
                    borderRadius: "6px",
                    padding: "6px 12px",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  {isListening ? <MicOff size={14} /> : <Mic size={14} />}
                  <span>{isListening ? "Stop Voice Transcription" : "Answer with Voice (STT)"}</span>
                </button>

                <button
                  type="button"
                  onClick={onTriggerSubmit}
                  disabled={loading}
                  style={{
                    background: "var(--cv-accent, #6366f1)",
                    border: "none",
                    borderRadius: "6px",
                    padding: "7px 18px",
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    color: "#ffffff",
                    cursor: loading ? "not-allowed" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  {loading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>Submit STAR Answer</span>
                </button>
              </div>
            </div>
          )}

          {/* ── 5. TECHNICAL SPECIALIZED (Frontend, Backend, DB, Systems) ── */}
          {isTechnicalSpecializedLayout && (
            <div
              className="interview-studio-card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "14px",
                padding: "20px 24px",
                background: "var(--cv-surface, #1e212b)",
                border: "1px solid var(--cv-border, #2d313f)",
                borderRadius: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Layers size={16} color="var(--cv-accent, #6366f1)" />
                  <span style={{ fontWeight: 700, fontSize: "0.92rem", color: "#f8fafc" }}>
                    {getCategoryTitle()} Technical Solution
                  </span>
                </div>
              </div>

              <textarea
                value={candidateAnswer}
                onChange={(e) => setCandidateAnswer(e.target.value)}
                placeholder="Write your technical explanation, architectural trade-offs, code/SQL snippets, or design solution..."
                className="studio-textarea"
                style={{
                  width: "100%",
                  minHeight: "240px",
                  padding: "14px",
                  background: "#0d1117",
                  border: "1px solid #222838",
                  borderRadius: "8px",
                  color: "#f8fafc",
                  fontFamily: "var(--font-sans, inherit)",
                  fontSize: "0.95rem",
                  lineHeight: "1.6",
                  outline: "none",
                  resize: "vertical",
                  boxSizing: "border-box",
                }}
              />

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <button
                  type="button"
                  onClick={toggleListening}
                  style={{
                    background: isListening ? "rgba(239, 68, 68, 0.15)" : "rgba(255, 255, 255, 0.05)",
                    border: `1px solid ${isListening ? "#ef4444" : "var(--cv-border, #2d313f)"}`,
                    color: isListening ? "#ef4444" : "var(--cv-text, #f3f4f6)",
                    borderRadius: "6px",
                    padding: "6px 12px",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  {isListening ? <MicOff size={14} /> : <Mic size={14} />}
                  <span>{isListening ? "Stop Voice Transcription" : "Answer with Voice (STT)"}</span>
                </button>

                <button
                  type="button"
                  onClick={onTriggerSubmit}
                  disabled={loading}
                  style={{
                    background: "var(--cv-accent, #6366f1)",
                    border: "none",
                    borderRadius: "6px",
                    padding: "7px 18px",
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    color: "#ffffff",
                    cursor: loading ? "not-allowed" : "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  {loading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>Submit Technical Answer</span>
                </button>
              </div>
            </div>
          )}

          {/* ── POST-SUBMISSION EVALUATION DRAWER ────────────────────────── */}
          {feedback && !dismissFeedback && (
            <div
              style={{
                background: "var(--cv-surface, #1e212b)",
                border: "1px solid var(--cv-border, #2d313f)",
                borderRadius: "12px",
                padding: "18px 22px",
                marginTop: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Award size={18} color="var(--cv-accent, #6366f1)" />
                  <span style={{ fontWeight: 800, fontSize: "0.95rem", color: "var(--cv-text, #f3f4f6)" }}>
                    Dr. Cyra Vance Evaluation
                  </span>
                  {feedback.is_empty_answer ? (
                    <span style={{ fontSize: "0.75rem", fontWeight: 700, background: "rgba(239, 68, 68, 0.15)", color: "#ef4444", padding: "2px 8px", borderRadius: "4px" }}>
                      Not Evaluated (Empty Answer)
                    </span>
                  ) : feedback.score !== undefined && feedback.score !== null ? (
                    <span style={{ fontSize: "0.75rem", fontWeight: 800, background: "rgba(16, 185, 129, 0.15)", color: "#10b981", padding: "2px 8px", borderRadius: "4px" }}>
                      Score: {feedback.score} / 10
                    </span>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={handleNextQuestion}
                  style={{
                    background: "var(--cv-accent, #6366f1)",
                    border: "none",
                    borderRadius: "6px",
                    padding: "6px 14px",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    color: "#ffffff",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <span>Next Question →</span>
                </button>
              </div>

              {/* Feedback Summary */}
              {feedback.summary && (
                <p style={{ fontSize: "0.85rem", color: "var(--cv-text, #f3f4f6)", lineHeight: "1.55", margin: "0 0 10px 0" }}>
                  {feedback.summary}
                </p>
              )}

              {/* Strengths & Improvements */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginTop: "10px" }}>
                {feedback.strengths && feedback.strengths.length > 0 && (
                  <div style={{ background: "rgba(16, 185, 129, 0.05)", border: "1px solid rgba(16, 185, 129, 0.2)", borderRadius: "8px", padding: "10px" }}>
                    <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#10b981", marginBottom: "6px" }}>
                      Key Strengths
                    </div>
                    <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "0.78rem", color: "var(--cv-text, #f3f4f6)" }}>
                      {feedback.strengths.map((s, idx) => (
                        <li key={idx} style={{ marginBottom: "3px" }}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {feedback.improvements && feedback.improvements.length > 0 && (
                  <div style={{ background: "rgba(245, 158, 11, 0.05)", border: "1px solid rgba(245, 158, 11, 0.2)", borderRadius: "8px", padding: "10px" }}>
                    <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#f59e0b", marginBottom: "6px" }}>
                      Areas for Deepening
                    </div>
                    <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "0.78rem", color: "var(--cv-text, #f3f4f6)" }}>
                      {feedback.improvements.map((im, idx) => (
                        <li key={idx} style={{ marginBottom: "3px" }}>{im}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ═════════════════════════════════════════════════════════════════ */}
        {/* AREA 2 (RIGHT / ~28%): INTERVIEWER & PROCTORING PANEL             */}
        {/* ═════════════════════════════════════════════════════════════════ */}
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* DR. CYRA VANCE INTERVIEWER CARD */}
          <div
            className="interview-studio-card"
            style={{
              padding: "18px",
              background: "var(--cv-surface, #1e212b)",
              border: "1px solid var(--cv-border, #2d313f)",
              borderRadius: "12px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
            }}
          >
            {/* Cyra Avatar Container */}
            <div style={{ position: "relative", marginBottom: "12px" }}>
              <CyraRobotAvatar
                isSpeaking={isAgentSpeaking}
                isListening={isListening}
                size={110}
              />
              <span
                style={{
                  position: "absolute",
                  bottom: "2px",
                  right: "6px",
                  width: 12,
                  height: 12,
                  borderRadius: "50%",
                  background: isAgentSpeaking ? "#10b981" : isListening ? "#ef4444" : "var(--cv-accent, #6366f1)",
                  border: "2px solid var(--cv-surface, #1e212b)",
                  boxShadow: "0 0 8px currentColor",
                }}
              />
            </div>

            <div style={{ fontWeight: 800, fontSize: "0.95rem", color: "#f8fafc" }}>
              Dr. Cyra Vance
            </div>
            <div style={{ fontSize: "0.74rem", color: "#94a3b8", marginBottom: "12px" }}>
              Lead AI Technical Interviewer &amp; Proctor
            </div>

            {/* Voice Status Pill */}
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "4px 10px",
                borderRadius: "20px",
                fontSize: "0.74rem",
                fontWeight: 700,
                background: isAgentSpeaking
                  ? "rgba(16, 185, 129, 0.15)"
                  : isListening
                  ? "rgba(239, 68, 68, 0.15)"
                  : "rgba(255, 255, 255, 0.08)",
                color: isAgentSpeaking ? "#10b981" : isListening ? "#ef4444" : "#cbd5e1",
                marginBottom: "12px",
              }}
            >
              {isAgentSpeaking ? <Volume2 size={13} /> : isListening ? <Mic size={13} /> : <Bot size={13} />}
              <span>{isAgentSpeaking ? "Speaking question…" : isListening ? "Listening to you…" : "Observing"}</span>
            </div>

            {/* Audio Controls */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                width: "100%",
                paddingTop: "10px",
                borderTop: "1px solid #262d3d",
              }}
            >
              <button
                type="button"
                onClick={handleSpeakAgain}
                style={{
                  background: "rgba(255, 255, 255, 0.05)",
                  border: "1px solid #2e384d",
                  borderRadius: "6px",
                  padding: "5px 10px",
                  fontSize: "0.74rem",
                  fontWeight: 600,
                  color: "#f8fafc",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
                title="Repeat active question"
              >
                <RotateCcw size={12} />
                <span>Repeat</span>
              </button>

              {/* Speech rate selector */}
              <div style={{ display: "flex", gap: "2px", background: "#11151f", padding: "2px", borderRadius: "6px" }}>
                {[0.8, 1.0, 1.2].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => onChangeSpeechRate(rate)}
                    style={{
                      background: speechRate === rate ? "var(--cv-accent, #6366f1)" : "transparent",
                      color: speechRate === rate ? "#ffffff" : "#94a3b8",
                      border: "none",
                      borderRadius: "4px",
                      padding: "3px 6px",
                      fontSize: "0.7rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>

            {/* Spoken subtitle / captions strip */}
            {isAgentSpeaking && spokenSubtitle && (
              <div
                style={{
                  marginTop: "10px",
                  padding: "8px 10px",
                  borderRadius: "6px",
                  background: "rgba(0, 0, 0, 0.35)",
                  fontSize: "0.74rem",
                  color: "#f8fafc",
                  lineHeight: "1.4",
                  fontStyle: "italic",
                }}
              >
                "{spokenSubtitle}"
              </div>
            )}
          </div>

          {/* CANDIDATE WEBCAM & PROCTORING FEED */}
          <div
            className="interview-studio-card"
            style={{
              padding: "14px",
              background: "var(--cv-surface, #1e212b)",
              border: "1px solid var(--cv-border, #2d313f)",
              borderRadius: "12px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <Camera size={15} color="var(--cv-accent, #6366f1)" />
                <span style={{ fontWeight: 700, fontSize: "0.82rem", color: "#f8fafc" }}>
                  Candidate Video Feed
                </span>
              </div>
              <button
                type="button"
                onClick={cameraActive ? stopCamera : startCamera}
                style={{
                  background: cameraActive ? "rgba(239, 68, 68, 0.12)" : "rgba(16, 185, 129, 0.12)",
                  color: cameraActive ? "#ef4444" : "#10b981",
                  border: "none",
                  borderRadius: "4px",
                  padding: "3px 8px",
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                {cameraActive ? <VideoOff size={12} /> : <Video size={12} />}
                <span>{cameraActive ? "Turn Off" : "Turn On"}</span>
              </button>
            </div>

            {/* Video element with attached ref */}
            <div
              style={{
                width: "100%",
                height: "170px",
                borderRadius: "8px",
                background: "#0d1117",
                overflow: "hidden",
                position: "relative",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  display: cameraActive ? "block" : "none",
                }}
              />
              {!cameraActive && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", color: "#94a3b8" }}>
                  <VideoOff size={24} />
                  <span style={{ fontSize: "0.75rem", fontWeight: 600 }}>Webcam Inactive</span>
                </div>
              )}
            </div>

            {/* Real-time Telemetry Pills */}
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: "10px", fontSize: "0.72rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "5px", color: "#10b981", fontWeight: 600 }}>
                <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#10b981" }} />
                <span>Face Tracking</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "5px", color: "#10b981", fontWeight: 600 }}>
                <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#10b981" }} />
                <span>Window Focus</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
