import React, { useState, useEffect, useRef, useMemo } from "react";
import { marked } from "marked";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Bot,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Lightbulb,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  Volume2,
} from "lucide-react";
import AnswerCoachingPanel from "./AnswerCoachingPanel";
import { chatWithCyra } from "../services/careerService";

const INTERVIEW_STAGES = [
  { id: 1, label: "Warm-up" },
  { id: 2, label: "Technical" },
  { id: 3, label: "Deep Dive" },
  { id: 4, label: "Wrap-up" },
];

const STAR_STEPS = [
  { title: "Overview", detail: "Frame the context and stakes in 1–2 concise sentences." },
  { title: "Situation & Task", detail: "Clarify your specific ownership, constraints, and goal." },
  { title: "Action", detail: "Detail your concrete technical decisions, trade-offs, and execution." },
  { title: "Result", detail: "Quantify the measurable outcome and what you learned." },
];

const TECHNICAL_STEPS = [
  { title: "Overview", detail: "Define the core mechanism and why it matters in production." },
  { title: "Architecture & Flow", detail: "Explain how components interact step by step." },
  { title: "Trade-offs & Tools", detail: "Compare alternatives, latency/memory, or scaling limits." },
  { title: "Failure Handling", detail: "Cover edge cases, monitoring, and validation." },
];

const READY_FOR_NEXT_REGEX = /^(ok|okay|i understand|got it|next|next question|continue|ready|proceed|move on|let'?s continue)\b/i;

// Detect when candidate says they don't know the answer
const IDK_REGEX = /\b(i don'?t know|i dont know|idk|not sure|no idea|don'?t understand|not familiar|unfamiliar|never heard|please (explain|teach|help)|can you (explain|teach)|don'?t know|have no idea|clueless)\b/i;

// Detect "explain again" / "give another example" follow-up requests  
const FOLLOWUP_REGEX = /\b(explain again|once more|another example|more example|different example|not clear|still confused|don'?t get it|try again|more detail|elaborate|clarify|i'?m still|still don'?t|again please)\b/i;

function renderChatMd(text) {
  if (!text) return "";
  try {
    return marked.parse(String(text), { gfm: true, breaks: true });
  } catch {
    return String(text);
  }
}

function isMeaningfulAnswer(text) {
  const clean = String(text || "").trim();
  if (clean.length < 3) return false;
  if (/^[\W_]+$/.test(clean)) return false;
  return true;
}

export default function ConversationalInterview({
  role,
  session,
  currentQuestion,
  questionTitle,
  questionText,
  difficulty,
  questionCategory,
  activeMode,
  effectiveCoreIndex,
  effectiveTotalQuestions,
  isFollowUp,
  activeFollowUpDepth,
  connectedResources,
  isAgentSpeaking,
  isListening,
  toggleListening,
  micStatus,
  loading,
  candidateAnswer,
  setCandidateAnswer,
  onTriggerSubmit,
  autoLoadAnswerCoaching,
  selectedLanguage,
  isPostAnswerTeaching = false,
  pendingNextQuestion = null,
  onProceedToNextQuestion = () => {},
  onRetryCurrentQuestion = () => {},
  onSkipUnansweredQuestion = () => {},
  feedback = null,
  evaluationError = "",
  onRetryEvaluation = () => {},
  handleSpeakAgain = null,
  speakText = () => {},
  isTimeUp = false,
}) {
  const qObj = typeof currentQuestion === "object" && currentQuestion !== null ? currentQuestion : {};
  const transcriptEntries = Array.isArray(session?.transcript) ? session.transcript : [];
  const questionKey = qObj.question_id || questionText;

  // Track submission & prevent duplicate evaluation for the same question
  const [submittedAnswerForQ, setSubmittedAnswerForQ] = useState("");
  const [validationNotice, setValidationNotice] = useState("");
  const [suggestedAnswerOpen, setSuggestedAnswerOpen] = useState(false);

  // Progressive speech reveal while Cyra speaks
  const words = useMemo(() => String(questionText || "").split(/\s+/).filter(Boolean), [questionText]);
  const [revealedWordCount, setRevealedWordCount] = useState(words.length);

  useEffect(() => {
    if (!questionText) {
      setRevealedWordCount(0);
      return;
    }
    if (!isAgentSpeaking) {
      setRevealedWordCount(words.length);
      return;
    }
    setRevealedWordCount(Math.min(3, words.length));
    const timer = setInterval(() => {
      setRevealedWordCount((prev) => {
        if (prev >= words.length) {
          clearInterval(timer);
          return words.length;
        }
        return prev + 2;
      });
    }, 130);
    return () => clearInterval(timer);
  }, [questionText, isAgentSpeaking, words.length]);

  const progressiveQuestionText = isAgentSpeaking
    ? words.slice(0, revealedWordCount).join(" ") + (revealedWordCount < words.length ? "…" : "")
    : questionText;

  // Cyra Chat state (independent from Guidance tabs)
  const [cyraMessages, setCyraMessages] = useState([]);
  const [cyraInput, setCyraInput] = useState("");
  const [cyraBusy, setCyraBusy] = useState(false);
  const [expandedChatDetails, setExpandedChatDetails] = useState(new Set());
  const [advancingNext, setAdvancingNext] = useState(false);
  // Teaching mode: active when candidate says "I don't know" — blocks auto-advance until they confirm understanding
  const [teachingModeActive, setTeachingModeActive] = useState(false);
  const [teachingStepCount, setTeachingStepCount] = useState(0);
  const chatEndRef = useRef(null);

  // Reset per-question state cleanly on new question
  useEffect(() => {
    setSubmittedAnswerForQ("");
    setValidationNotice("");
    setSuggestedAnswerOpen(false);
    setAdvancingNext(false);
    setTeachingModeActive(false);
    setTeachingStepCount(0);
  }, [questionKey]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [cyraMessages.length, cyraBusy]);

  const lastTranscriptEntry = transcriptEntries.length > 0 ? transcriptEntries[transcriptEntries.length - 1] : null;
  const recordedAnswerForQ = submittedAnswerForQ || (isPostAnswerTeaching ? (lastTranscriptEntry?.candidate_answer || lastTranscriptEntry?.answer || "") : "");
  const hasSubmittedAnswer = Boolean(recordedAnswerForQ);

  // Explicit 10-state interview lifecycle
  const lifecycleState = useMemo(() => {
    if (advancingNext) return "NEXT_QUESTION_LOADING";
    if (loading) return "EVALUATING";
    if (isTimeUp && !hasSubmittedAnswer && !isPostAnswerTeaching && !feedback) return "UNANSWERED";
    if (isPostAnswerTeaching || feedback) {
      if (isAgentSpeaking) return "FEEDBACK_SPEAKING";
      if (cyraMessages.length > 0 || cyraBusy) return "CLARIFICATION_CHAT";
      return "FEEDBACK_READY";
    }
    if (hasSubmittedAnswer) return "ANSWER_SUBMITTED";
    if (candidateAnswer.trim().length > 0 || isListening) return "CANDIDATE_ANSWERING";
    return "QUESTION_ACTIVE";
  }, [
    advancingNext,
    loading,
    isTimeUp,
    hasSubmittedAnswer,
    isPostAnswerTeaching,
    feedback,
    isAgentSpeaking,
    cyraMessages.length,
    cyraBusy,
    candidateAnswer,
    isListening,
  ]);

  const orbClass =
    isAgentSpeaking || lifecycleState === "FEEDBACK_SPEAKING"
      ? "speaking"
      : lifecycleState === "EVALUATING" || lifecycleState === "NEXT_QUESTION_LOADING" || cyraBusy
      ? "thinking"
      : isListening
      ? "listening"
      : "";

  const statusLabelMap = {
    QUESTION_ACTIVE: isAgentSpeaking ? "Cyra is speaking" : "Ready for your answer",
    CANDIDATE_ANSWERING: isListening ? "Listening to candidate…" : "Composing answer…",
    ANSWER_SUBMITTED: "Answer submitted",
    EVALUATING: "Cyra is evaluating your answer…",
    FEEDBACK_SPEAKING: "Cyra is speaking feedback",
    FEEDBACK_READY: "Feedback ready",
    CLARIFICATION_CHAT: cyraBusy ? "Cyra is thinking…" : "Clarification conversation",
    READY_TO_ADVANCE: "Ready for next question",
    UNANSWERED: "Time expired • Unanswered",
    NEXT_QUESTION_LOADING: "Loading next question…",
  };

  // Guidance panel accordions
  const [historyOpen, setHistoryOpen] = useState(false);
  const [guidanceExpanded, setGuidanceExpanded] = useState(true);
  const [rightTab, setRightTab] = useState("guidance");
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [expandedStepIdx, setExpandedStepIdx] = useState(0);
  const [expandedConceptIdx, setExpandedConceptIdx] = useState(0);
  const [mistakesOpen, setMistakesOpen] = useState(false);

  const ratio = effectiveCoreIndex / Math.max(1, effectiveTotalQuestions);
  const activeStageStep =
    effectiveCoreIndex === 1 && !isFollowUp ? 1 : isFollowUp || ratio >= 0.55 ? (ratio >= 0.85 ? 4 : 3) : 2;

  // Profile Evidence (strictly verified)
  const evidenceItems = [];
  if (Array.isArray(qObj.repository_citations)) {
    qObj.repository_citations.forEach((c, idx) => {
      const label = typeof c === "string" ? c : c?.name || c?.repo_name || c?.title;
      if (label) {
        evidenceItems.push({
          id: `repo-${idx}`,
          source: "GitHub Repository",
          label,
          detail: typeof c === "object" ? c?.language || c?.description || "Verified Repository" : "Verified Repository",
          url: typeof c === "object" ? c?.url : null,
        });
      }
    });
  }
  if (Array.isArray(qObj.source_citations)) {
    qObj.source_citations.forEach((c, idx) => {
      const label = typeof c === "string" ? c : c?.title || c?.label || c?.source;
      if (label) {
        evidenceItems.push({
          id: `src-${idx}`,
          source: c?.type || "Candidate Profile",
          label,
          detail: typeof c === "object" ? c?.detail || "Verified Evidence" : "Verified Evidence",
          url: typeof c === "object" ? c?.url : null,
        });
      }
    });
  }
  if (evidenceItems.length === 0 && connectedResources) {
    if (connectedResources.resume_uploaded || connectedResources.has_resume) {
      evidenceItems.push({
        id: "res-1",
        source: "Resume",
        label: connectedResources.resume_filename || "Uploaded Candidate Resume",
        detail: "Verified Resume Record",
      });
    }
    if (connectedResources.github_connected || connectedResources.github_repos_count > 0) {
      evidenceItems.push({
        id: "gh-1",
        source: "GitHub",
        label: `GitHub (${connectedResources.github_repos_count || 0} repositories)`,
        detail: connectedResources.github_username ? `@${connectedResources.github_username}` : "Connected GitHub",
      });
    }
    if (connectedResources.leetcode_connected) {
      evidenceItems.push({
        id: "lc-1",
        source: "LeetCode",
        label: "Connected LeetCode Profile",
        detail: `${connectedResources.leetcode_solved || 0} solved problems`,
      });
    }
  }

  const isVerifiedSource = Boolean(qObj.source_url && qObj.verification_status === "verified");
  const sourceLabel = qObj.source_classification
    ? qObj.source_classification
    : activeMode === "resume"
    ? "Resume-Based Question"
    : activeMode === "github"
    ? "GitHub Repository-Based Question"
    : activeMode === "project"
    ? "Project-Based Question"
    : "AI-Generated Practice Question";

  const expectedConcepts =
    Array.isArray(qObj.expected_concepts) && qObj.expected_concepts.length > 0
      ? qObj.expected_concepts
      : [qObj.topic || questionTitle, ...(qObj.technology_role ? [qObj.technology_role] : [])].filter(Boolean);

  const isBehavioral =
    activeMode === "behavioral" ||
    questionCategory?.includes("behavior") ||
    questionCategory?.includes("hr") ||
    questionCategory?.includes("star");
  const structureSteps = isBehavioral ? STAR_STEPS : TECHNICAL_STEPS;

  // Submit initial answer (with duplicate-click & empty/meaningless validation guard)
  const handleMainAnswerSubmit = () => {
    if (loading || hasSubmittedAnswer || lifecycleState === "UNANSWERED") return;
    const trimmed = candidateAnswer.trim();
    if (!trimmed) {
      setValidationNotice("Please type or speak an answer before submitting.");
      return;
    }
    if (!isMeaningfulAnswer(trimmed)) {
      setValidationNotice("Your response looks too brief or blank. Please enter a meaningful technical or behavioral explanation.");
      return;
    }
    setValidationNotice("");
    setSubmittedAnswerForQ(trimmed);
    onTriggerSubmit();
  };

  // Right-side Cyra Chat send (supports clarification questions + NEXT command)
  const sendCyraChat = async (promptText) => {
    const msg = (promptText || cyraInput).trim();
    if (!msg || cyraBusy) return;
    if (!promptText) setCyraInput("");

    // Post-teaching: only advance when candidate explicitly confirms understanding
    // (blocked during active teaching — they must say something more specific than "ok" to exit)
    if (isPostAnswerTeaching && !teachingModeActive && READY_FOR_NEXT_REGEX.test(msg)) {
      setAdvancingNext(true);
      onProceedToNextQuestion();
      return;
    }

    // Detect "I don't know" → activate teaching mode
    const isIDK = IDK_REGEX.test(msg);
    // Detect "explain again / another example" → continue teaching mode
    const isFollowUpRequest = teachingModeActive && FOLLOWUP_REGEX.test(msg);
    // Detect understanding confirmation during teaching mode
    const isUnderstandingConfirm = teachingModeActive && READY_FOR_NEXT_REGEX.test(msg) && teachingStepCount > 0;

    if (isIDK && !teachingModeActive) {
      setTeachingModeActive(true);
      setTeachingStepCount(0);
    }

    if (isUnderstandingConfirm) {
      // They understood — exit teaching mode but don't auto-advance yet
      setTeachingModeActive(false);
      setCyraMessages((prev) => [
        ...prev,
        { id: Date.now(), role: "candidate", text: msg },
        {
          id: Date.now() + 1,
          role: "cyra",
          text: "Great! I'm glad that makes sense. Feel free to ask any follow-up questions, or click **Continue to Next Question** when you're ready to move on. 🎯",
          isSystem: true,
        },
      ]);
      return;
    }

    const teachingNow = isIDK || isFollowUpRequest || (teachingModeActive && !isUnderstandingConfirm);

    setCyraMessages((prev) => [...prev, { id: Date.now(), role: "candidate", text: msg }]);
    setCyraBusy(true);
    if (teachingNow) setTeachingStepCount((n) => n + 1);
    try {
      const res = await chatWithCyra({
        message: msg,
        current_question: questionText,
        candidate_answer: recordedAnswerForQ || candidateAnswer || "",
        evaluation_summary: feedback?.summary || feedback?.feedback || "",
        role,
        language: selectedLanguage,
        session_id: session?.session_id || session?.id || null,
        teaching_mode: teachingNow,
        teaching_step: teachingNow ? teachingStepCount + 1 : 0,
      });
      const reply =
        res?.reply ||
        res?.response ||
        "Focus on explaining the core mechanism clearly, comparing trade-offs, and giving a concrete example.";
      setCyraMessages((prev) => [...prev, { id: Date.now() + 1, role: "cyra", text: reply }]);
      if (isPostAnswerTeaching) {
        speakText(reply, selectedLanguage);
      }
    } catch {
      setCyraMessages((prev) => [
        ...prev,
        { id: Date.now() + 1, role: "cyra", text: "Unable to reach Cyra right now. Please try again." },
      ]);
    } finally {
      setCyraBusy(false);
    }
  };

  const isAnswerComposerLocked =
    loading ||
    hasSubmittedAnswer ||
    lifecycleState === "UNANSWERED" ||
    lifecycleState === "FEEDBACK_READY" ||
    lifecycleState === "FEEDBACK_SPEAKING" ||
    lifecycleState === "CLARIFICATION_CHAT";

  return (
    <div
      className="ivs-conv-layout"
      style={rightCollapsed ? { gridTemplateColumns: "minmax(0, 1fr) 48px" } : undefined}
      data-testid="conversational-interview-workspace"
      data-lifecycle-state={lifecycleState}
    >
      {/* ── CENTRAL WORKSPACE ───────────────────────────────────────────── */}
      <main className="ivs-conv-main">
        {/* Progress & 4-Stage Stepper */}
        <div className="ivs-progress-bar">
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <span className="ivs-pill stage" data-testid="ivs-question-progress">
              Q {effectiveCoreIndex}/{effectiveTotalQuestions}
              {isFollowUp ? ` · Follow-up${activeFollowUpDepth ? ` ${activeFollowUpDepth}` : ""}` : ""}
            </span>
            <span className="ivs-pill">{questionTitle}</span>
            {difficulty && <span className="ivs-pill">{difficulty}</span>}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
            {INTERVIEW_STAGES.map((st) => {
              const active = st.id === activeStageStep;
              const done = st.id < activeStageStep;
              return (
                <span
                  key={st.id}
                  className={`ivs-stage-step ${active ? "active" : ""} ${done ? "done" : ""}`}
                >
                  <span className="ivs-stage-num">{st.id}</span>
                  <span>{st.label}</span>
                </span>
              );
            })}
          </div>
        </div>

        {/* Central AI Orb + Complete Question Card */}
        <section className="ivs-interviewer-stage" aria-label="AI Interviewer Stage">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.9rem" }}>
              <div className={`ivs-ai-orb-wrap ${orbClass}`} aria-hidden="true">
                <div className="ivs-ai-orb-ring" />
                <div className="ivs-ai-orb" />
              </div>
              <div>
                <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#f8fafc" }}>Cyra • AI Interviewer</div>
                <div
                  data-testid="ivs-interviewer-status"
                  className={`ivs-status-label ${lifecycleState === "EVALUATING" ? "evaluating" : ""}`}
                >
                  {statusLabelMap[lifecycleState]}
                </div>
                <div className={`ivs-waveform ${isAgentSpeaking || isListening ? "active" : ""}`} style={{ marginTop: 6, height: 18 }}>
                  {Array.from({ length: 14 }).map((_, i) => (
                    <span key={i} className="ivs-wave-bar" />
                  ))}
                </div>
              </div>
            </div>

            {handleSpeakAgain && (
              <button type="button" className="ivs-ctrl-btn" onClick={handleSpeakAgain} title="Replay question audio">
                <Volume2 size={14} />
                <span>Replay</span>
              </button>
            )}
          </div>

          <div className="ivs-question-card">
            <p
              style={{ margin: 0, fontSize: "1.06rem", lineHeight: 1.54, fontWeight: 600, color: "#f8fafc" }}
              data-testid="ivs-current-question"
            >
              {progressiveQuestionText || "Preparing your interview question…"}
            </p>
          </div>
        </section>

        {/* CASE B: UNANSWERED TIMER EXPIRY (NO FABRICATED EVALUATION) */}
        {lifecycleState === "UNANSWERED" && (
          <section data-testid="ivs-unanswered-card" className="ivs-unanswered-card">
            <div style={{ display: "flex", alignItems: "center", gap: "0.7rem" }}>
              <AlertCircle size={22} color="#fbbf24" />
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "#f8fafc" }}>
                  Time expired — no answer was submitted.
                </div>
                <div style={{ fontSize: "0.82rem", color: "#cbd5e1", marginTop: 3 }}>
                  Recorded as unanswered. You can try again, ask Cyra to teach you this topic, or continue to the next question.
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
              <button type="button" className="ivs-ctrl-btn" onClick={onRetryCurrentQuestion}>
                <RotateCcw size={13} />
                <span>Try Again</span>
              </button>
              <button
                type="button"
                className="ivs-ctrl-btn"
                style={{ borderColor: "#a78bfa", color: "#a78bfa" }}
                onClick={() => {
                  setTeachingModeActive(true);
                  setTeachingStepCount(0);
                  sendCyraChat("I don't know the answer to this question. Please teach me this topic from scratch.");
                }}
              >
                <Sparkles size={13} />
                <span>Ask Cyra to Explain</span>
              </button>
              <button type="button" className="ivs-send-btn" style={{ height: 38 }} onClick={onSkipUnansweredQuestion}>
                <span>Continue to Next Question</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </section>
        )}

        {/* CASE A: EVALUATING / ERROR / PERSONALIZED FEEDBACK CARD */}
        {lifecycleState === "EVALUATING" && (
          <section data-testid="ivs-evaluating-card" className="ivs-evaluating-card">
            <div className="ivs-evaluating-spinner" />
            <span>Cyra is evaluating your answer…</span>
          </section>
        )}

        {evaluationError && hasSubmittedAnswer && !feedback && !loading && (
          <section className="ivs-error-card">
            <span style={{ fontSize: "0.86rem", color: "#fecaca" }}>{evaluationError}</span>
            <button type="button" className="ivs-ctrl-btn" onClick={onRetryEvaluation}>
              <RotateCcw size={13} />
              <span>Retry Evaluation</span>
            </button>
          </section>
        )}

        {(isPostAnswerTeaching || feedback) && (
          <section data-testid="ivs-teaching-feedback-card" className="ivs-feedback-card">
            <div className="ivs-feedback-header">
              <span className="ivs-feedback-title">
                <Sparkles size={16} color="#a78bfa" />
                <span>Evaluation &amp; Personalized Feedback</span>
                {typeof feedback?.score === "number" && (
                  <span className="ivs-score-badge">{feedback.score}/10</span>
                )}
              </span>

              <button
                type="button"
                data-testid="ivs-continue-next-btn"
                className="ivs-send-btn ivs-continue-btn"
                onClick={() => {
                  setAdvancingNext(true);
                  onProceedToNextQuestion();
                }}
              >
                <span>Continue to Next Question</span>
                <ArrowRight size={14} />
              </button>
            </div>

            {recordedAnswerForQ && (
              <div className="ivs-submitted-answer-preview">
                <strong style={{ color: "#93c5fd" }}>Your Submitted Answer:</strong> {recordedAnswerForQ}
              </div>
            )}

            <div className="ivs-feedback-grid">
              <div className="ivs-feedback-section good">
                <strong>✓ What you did right</strong>
                {Array.isArray(feedback?.strengths) && feedback.strengths.length > 0 ? (
                  <ul>
                    {feedback.strengths.map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                ) : (
                  <p>{feedback?.summary || feedback?.feedback || "Your response addressed the core prompt."}</p>
                )}
              </div>

              <div className="ivs-feedback-section warn">
                <strong>⚠ What was missing or wrong</strong>
                {Array.isArray(feedback?.missing_elements) && feedback.missing_elements.length > 0 ? (
                  <ul>
                    {feedback.missing_elements.map((m, i) => <li key={i}>{m}</li>)}
                  </ul>
                ) : Array.isArray(feedback?.improvements) && feedback.improvements.length > 0 ? (
                  <ul>
                    {feedback.improvements.map((m, i) => <li key={i}>{m}</li>)}
                  </ul>
                ) : (
                  <p>Deepen concrete trade-offs, edge cases, and measurable outcomes.</p>
                )}
              </div>
            </div>

            <div className="ivs-feedback-section improve">
              <strong style={{ color: "#c4b5fd" }}>↑ How to improve:</strong>{" "}
              {feedback?.suggested_improvement ||
                feedback?.improvement_suggestion ||
                "Structure your answer clearly: define the mechanism, compare trade-offs, and cite a real example."}
            </div>

            {(feedback?.ideal_answer || feedback?.model_answer) && (
              <div>
                <button
                  type="button"
                  className="ivs-ctrl-btn"
                  style={{ fontSize: "0.78rem" }}
                  onClick={() => setSuggestedAnswerOpen((v) => !v)}
                >
                  <Lightbulb size={13} color="#a78bfa" />
                  <span>{suggestedAnswerOpen ? "Hide Suggested Answer" : "View Suggested Answer"}</span>
                </button>
                {suggestedAnswerOpen && (
                  <div
                    className="ivs-chat-bubble cyra"
                    style={{ marginTop: 8, fontSize: "0.86rem" }}
                    dangerouslySetInnerHTML={{ __html: renderChatMd(feedback.ideal_answer || feedback.model_answer) }}
                  />
                )}
              </div>
            )}
          </section>
        )}

        {/* Candidate Answer Area (Locked after submission / expiry) */}
        <section className="ivs-answer-composer" aria-label="Candidate answer input">
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
            {validationNotice && (
              <span style={{ fontSize: "0.76rem", color: "#fcd34d" }}>{validationNotice}</span>
            )}
            <textarea
              rows={2}
              className="ivs-answer-textarea"
              aria-label="Type your answer"
              disabled={isAnswerComposerLocked}
              placeholder={
                isAnswerComposerLocked
                  ? "Answer locked for this question. Ask Cyra in the chat panel or click Continue to Next Question."
                  : "Type your answer here or use your microphone…"
              }
              value={candidateAnswer}
              onChange={(e) => {
                setValidationNotice("");
                setCandidateAnswer(e.target.value);
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  handleMainAnswerSubmit();
                }
              }}
            />
          </div>
          {isListening && (
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#fca5a5", alignSelf: "center" }}>
              Recording…
            </span>
          )}
          <button
            type="button"
            className={`ivs-mic-btn ${isListening ? "recording" : ""}`}
            disabled={isAnswerComposerLocked}
            onClick={toggleListening}
            aria-label={isListening ? "Stop recording" : "Start microphone recording"}
            title={micStatus || (isListening ? "Stop recording" : "Speak answer")}
          >
            {isListening ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
          <button
            type="button"
            className="ivs-send-btn"
            disabled={isAnswerComposerLocked || !candidateAnswer.trim()}
            onClick={handleMainAnswerSubmit}
          >
            <Send size={15} />
            <span>{loading ? "Evaluating…" : "Submit Answer"}</span>
          </button>
        </section>

        {/* Collapsible Session Transcript */}
        <section className="ivs-transcript-section">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            className="ivs-transcript-toggle"
          >
            <span>Session Transcript ({transcriptEntries.length} completed turns)</span>
            {historyOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {historyOpen && (
            <div style={{ padding: "0.25rem 0.95rem 0.8rem", maxHeight: 190, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
              {transcriptEntries.length === 0 ? (
                <div style={{ fontSize: "0.78rem", color: "#94a3b8" }}>No completed turns yet.</div>
              ) : (
                transcriptEntries.map((entry, idx) => {
                  const qStr = typeof entry?.question === "object" ? entry?.question?.question : entry?.question;
                  const aStr = entry?.candidate_answer || entry?.answer;
                  return (
                    <React.Fragment key={idx}>
                      {qStr && (
                        <div className="ivs-transcript-msg cyra" style={{ fontSize: "0.78rem" }}>
                          <strong style={{ fontSize: "0.69rem", color: "#c4b5fd" }}>Cyra</strong>
                          <span>{qStr}</span>
                        </div>
                      )}
                      {aStr && (
                        <div className="ivs-transcript-msg candidate" style={{ fontSize: "0.78rem" }}>
                          <strong style={{ fontSize: "0.69rem", color: "#93c5fd" }}>You</strong>
                          <span>{aStr}</span>
                        </div>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </div>
          )}
        </section>
      </main>

      {/* ── RIGHT WORKSPACE: GUIDANCE TABS + SEPARATE CYRA AI CHAT ────── */}
      <aside className="ivs-conv-aside" aria-label="Cyra Guidance and Chat">
        {/* Top Compact Guidance Card (Collapsible) */}
        <div className="ivs-aside-card" style={{ padding: rightCollapsed ? "0.6rem 0.5rem" : "0.7rem 0.9rem" }}>
          <div className="ivs-aside-title">
            {!rightCollapsed && (
              <button
                type="button"
                onClick={() => setGuidanceExpanded((v) => !v)}
                className="ivs-guidance-toggle-btn"
              >
                <Sparkles size={14} color="#a78bfa" />
                <span>Question Guidance</span>
                {guidanceExpanded ? <ChevronUp size={14} color="#94a3b8" /> : <ChevronDown size={14} color="#94a3b8" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setRightCollapsed((v) => !v)}
              style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", padding: 2 }}
              aria-label={rightCollapsed ? "Expand right panel" : "Collapse right panel"}
            >
              <ChevronRight size={15} style={rightCollapsed ? { transform: "rotate(180deg)" } : undefined} />
            </button>
          </div>

          {!rightCollapsed && guidanceExpanded && (
            <>
              <div className="ivs-guidance-tabs">
                {[
                  { id: "guidance", label: "Guidance" },
                  { id: "concepts", label: "Key Concepts" },
                  { id: "evidence", label: "Profile Evidence" },
                  { id: "sources", label: "Question Source" },
                ].map((tb) => (
                  <button
                    key={tb.id}
                    type="button"
                    className={`ivs-guidance-tab ${rightTab === tb.id ? "active" : ""}`}
                    onClick={() => setRightTab(tb.id)}
                  >
                    {tb.label}
                  </button>
                ))}
              </div>

              <div className="ivs-guidance-content">
                {rightTab === "guidance" && (
                  <div data-testid="ivs-tab-guidance" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <ul style={{ margin: 0, paddingLeft: "1.05rem", fontSize: "0.79rem", color: "#cbd5e1", display: "flex", flexDirection: "column", gap: 2 }}>
                      <li>Frame the problem before naming tools.</li>
                      <li>Discuss trade-offs, bottlenecks, and edge cases.</li>
                    </ul>
                    {structureSteps.map((st, idx) => {
                      const open = expandedStepIdx === idx;
                      return (
                        <div key={st.title} className="ivs-guidance-accordion">
                          <button
                            type="button"
                            onClick={() => setExpandedStepIdx(open ? -1 : idx)}
                            className="ivs-guidance-accordion-btn"
                          >
                            <span>{idx + 1}. {st.title}</span>
                            {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          </button>
                          {open && (
                            <div style={{ padding: "0 0.6rem 0.45rem", fontSize: "0.76rem", color: "#94a3b8" }}>{st.detail}</div>
                          )}
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setMistakesOpen((v) => !v)}
                      className="ivs-ctrl-btn"
                      style={{ justifyContent: "space-between", width: "100%", fontSize: "0.74rem" }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <AlertTriangle size={12} color="#fbbf24" />
                        <span>Common Mistakes</span>
                      </span>
                      {mistakesOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </button>
                    {mistakesOpen && (
                      <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.76rem", color: "#94a3b8" }}>
                        <li>Listing buzzwords without explaining how components interact.</li>
                        <li>Ignoring failure recovery or measurable outcomes.</li>
                      </ul>
                    )}
                    {autoLoadAnswerCoaching && (
                      <AnswerCoachingPanel
                        sessionId={session?.session_id || session?.id}
                        currentQuestion={currentQuestion}
                        role={role}
                        language={selectedLanguage}
                        compact
                      />
                    )}
                  </div>
                )}

                {rightTab === "concepts" && (
                  <div data-testid="ivs-tab-concepts" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {expectedConcepts.map((c, idx) => {
                      const name = typeof c === "string" ? c : c?.name || "Core Concept";
                      const open = expandedConceptIdx === idx;
                      return (
                        <div key={idx} className="ivs-guidance-accordion">
                          <button
                            type="button"
                            onClick={() => setExpandedConceptIdx(open ? -1 : idx)}
                            className="ivs-guidance-accordion-btn"
                          >
                            <span>{name}</span>
                            {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          </button>
                          {open && (
                            <div style={{ padding: "0 0.6rem 0.45rem", fontSize: "0.76rem", color: "#94a3b8" }}>
                              Explain the mechanism, practical use case, and trade-offs of {name}.
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {rightTab === "evidence" && (
                  <div data-testid="ivs-tab-evidence" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {evidenceItems.length === 0 ? (
                      <div style={{ fontSize: "0.79rem", color: "#94a3b8" }}>
                        General interview question — no external profile evidence attached.
                      </div>
                    ) : (
                      evidenceItems.map((ev) => (
                        <div key={ev.id} className="ivs-evidence-compact-card">
                          <div style={{ fontSize: "0.68rem", fontWeight: 700, color: "#a78bfa", textTransform: "uppercase" }}>{ev.source}</div>
                          <div style={{ fontWeight: 600, color: "#f8fafc" }}>{ev.label}</div>
                          <div style={{ color: "#94a3b8" }}>{ev.detail}</div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {rightTab === "sources" && (
                  <div data-testid="ivs-tab-sources" style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: "0.78rem" }}>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, color: isVerifiedSource ? "#34d399" : "#fcd34d" }}>
                      {isVerifiedSource ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
                      <span>{sourceLabel}</span>
                    </div>
                    {!isVerifiedSource && (
                      <div style={{ color: "#94a3b8" }}>Source not independently verified – AI-generated practice question.</div>
                    )}
                    {qObj.company && <div><strong>Company:</strong> {qObj.company}</div>}
                    <div><strong>Role / Track:</strong> {role || activeMode}</div>
                    {qObj.source_url && (
                      <a href={qObj.source_url} target="_blank" rel="noopener noreferrer" style={{ color: "#a78bfa", display: "inline-flex", alignItems: "center", gap: 4 }}>
                        Open Original Source <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* ── Dedicated Modern ChatGPT/Claude-Style Cyra AI Chat Panel ── */}
        {!rightCollapsed && (
          <section className="ivs-chat-card" aria-label="Cyra AI Tutor Chat" data-testid="ivs-cyra-chat-panel">
            <div className="ivs-chat-header">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Bot size={16} color="#a78bfa" />
                <span>Cyra AI Tutor</span>
                <span className="ivs-chat-live-dot" />
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {isAgentSpeaking && (
                  <span className="ivs-chat-status-pill speaking">
                    <Volume2 size={12} /> Speaking
                  </span>
                )}
                {cyraBusy && (
                  <span className="ivs-chat-status-pill thinking">
                    <Sparkles size={12} /> Thinking…
                  </span>
                )}
              </div>
            </div>

            <div className="ivs-chat-messages" data-testid="ivs-chat-messages">
              {/* Teaching mode active banner */}
              {teachingModeActive && (
                <div style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  padding: "0.55rem 0.9rem",
                  background: "linear-gradient(90deg, #2d1b6e55, #1e1b4b44)",
                  borderLeft: "3px solid #a78bfa",
                  borderRadius: "0.5rem",
                  margin: "0.4rem 0",
                  fontSize: "0.8rem",
                  color: "#c4b5fd",
                  flexShrink: 0,
                }}>
                  <Sparkles size={13} />
                  <span>
                    <strong>Teaching Mode</strong> — Cyra is explaining this topic step by step.
                    Say <em>"I understand"</em> or <em>"Got it"</em> when you're ready to move on.
                  </span>
                </div>
              )}
              {cyraMessages.length === 0 ? (
                <div className="ivs-chat-welcome">
                  <div className="ivs-chat-row cyra">
                    <div className="ivs-chat-meta">
                      <span className="ivs-chat-avatar cyra">C</span>
                      <span className="ivs-chat-name">Cyra</span>
                    </div>
                    <div className="ivs-chat-bubble cyra">
                      Ask me to explain the question in simple terms, give an example, or review your feedback.
                    </div>
                  </div>
                  <div className="ivs-chat-quick-actions">
                    {[
                      "Explain in simple words",
                      "Give me an example",
                      "I don't know — please teach me",
                      "What should I have answered?",
                    ].map((q) => (
                      <button
                        key={q}
                        type="button"
                        className="ivs-quick-ask-btn"
                        onClick={() => sendCyraChat(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                cyraMessages.map((m) => {
                  const isLong = m.text.length > 400;
                  const isDetOpen = expandedChatDetails.has(m.id);
                  const shownText = isLong && !isDetOpen ? `${m.text.slice(0, 380).trim()}…` : m.text;
                  return (
                    <div key={m.id} className={`ivs-chat-row ${m.role}`}>
                      <div className="ivs-chat-meta">
                        {m.role === "cyra" ? (
                          <>
                            <span className="ivs-chat-avatar cyra">C</span>
                            <span className="ivs-chat-name">Cyra</span>
                          </>
                        ) : (
                          <>
                            <span className="ivs-chat-name you">You</span>
                            <span className="ivs-chat-avatar candidate"><User size={11} /></span>
                          </>
                        )}
                      </div>
                      <div className={`ivs-chat-bubble ${m.role}`}>
                        {m.role === "cyra" ? (
                          <div className="ivs-chat-md-content" dangerouslySetInnerHTML={{ __html: renderChatMd(shownText) }} />
                        ) : (
                          <span>{m.text}</span>
                        )}
                        {isLong && m.role === "cyra" && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedChatDetails((prev) => {
                                const next = new Set(prev);
                                if (next.has(m.id)) next.delete(m.id);
                                else next.add(m.id);
                                return next;
                              })
                            }
                            className="ivs-chat-expand-btn"
                          >
                            {isDetOpen ? "▲ Show less" : "▼ Show detailed explanation"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              {/* After at least one teaching exchange, show follow-up quick-ask buttons */}
              {teachingModeActive && teachingStepCount > 0 && !cyraBusy && cyraMessages.length > 0 && (
                <div className="ivs-chat-quick-actions" style={{ marginTop: "0.5rem" }}>
                  {["Give another example", "Explain again differently", "Show me the ideal answer"].map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="ivs-quick-ask-btn"
                      onClick={() => sendCyraChat(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

              {cyraBusy && (
                <div className="ivs-chat-row cyra" data-testid="ivs-chat-thinking">
                  <div className="ivs-chat-meta">
                    <span className="ivs-chat-avatar cyra">C</span>
                    <span className="ivs-chat-name">Cyra</span>
                  </div>
                  <div className="ivs-chat-bubble cyra">
                    <div className="ivs-typing-indicator">
                      <span className="ivs-typing-dot" />
                      <span className="ivs-typing-dot" />
                      <span className="ivs-typing-dot" />
                    </div>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              className="ivs-chat-composer"
              onSubmit={(e) => {
                e.preventDefault();
                sendCyraChat();
              }}
            >
              <input
                type="text"
                className="ivs-chat-input"
                aria-label="Ask Cyra in chat"
                value={cyraInput}
                onChange={(e) => setCyraInput(e.target.value)}
                placeholder={
                  teachingModeActive
                    ? "Ask a follow-up, or say \"I understand\" to exit teaching mode…"
                    : isPostAnswerTeaching
                    ? "Ask about feedback or type NEXT…"
                    : "Ask Cyra a question…"
                }
              />
              <button
                type="submit"
                className="ivs-send-btn ivs-chat-send-btn"
                disabled={cyraBusy || !cyraInput.trim()}
                aria-label="Send chat message"
              >
                <Send size={14} />
              </button>
            </form>
          </section>
        )}
      </aside>
    </div>
  );
}
