import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Play,
  Pause,
  RotateCcw,
  Trash2,
  Save,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  Clock,
  Target,
  Award,
  Brain,
  MessageSquare,
  BarChart2,
  Settings,
  RefreshCw,
  Copy,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  FileText,
  GitBranch,
  Star,
  Zap,
  Flag,
  HelpCircle,
} from "lucide-react";
import {
  createCommunicationSession,
  getCommunicationSessions,
  getCommunicationSession,
  getPracticeQuestions,
  submitPracticeAttempt,
  getNextPracticeQuestion,
  completeCommunicationSession,
  analyzeSpeech,
  getProjectPresentationQuestions,
  getCommunicationProgress,
  getCommunicationCategories,
  COMMUNICATION_CATEGORIES,
} from "../services/communicationService";
import { recordActivity } from "../services/activityTracker";
import { cleanTextForSpeech, speakTextInLanguage, getLanguageConfig, SUPPORTED_INTERVIEW_LANGUAGES } from "../services/speechService";
import LayoutReimagined from "../components/LayoutReimagined";
import "./CommunicationCoachPage.css";

const CATEGORY_DETAILS = {
  self_introduction: {
    label: "Self Introduction",
    icon: "👤",
    color: "#8b5cf6",
    description: "Master your professional introduction for interviews and networking",
    skills: ["Concise storytelling", "Relevance to role", "Confidence projection"],
  },
  project_explanation: {
    label: "Project Explanation",
    icon: "📁",
    color: "#06b6d4",
    description: "Explain your projects clearly to any audience",
    skills: ["Technical clarity", "Problem-solution framing", "Audience adaptation"],
  },
  hr_communication: {
    label: "HR Communication",
    icon: "🤝",
    color: "#ec4899",
    description: "Ace behavioral interviews with STAR method mastery",
    skills: ["STAR framework", "Conflict resolution", "Growth mindset"],
  },
  technical_explanation: {
    label: "Technical Explanation",
    icon: "⚙️",
    color: "#f59e0b",
    description: "Explain complex concepts with structure and precision",
    skills: ["Concept breakdown", "Analogy usage", "Depth calibration"],
  },
  general_speaking: {
    label: "General Speaking",
    icon: "💬",
    color: "#10b981",
    description: "Build fluency for everyday professional communication",
    skills: ["Impromptu structure", "Filler reduction", "Pacing control"],
  },
  presentation_practice: {
    label: "Presentation Practice",
    icon: "🎤",
    color: "#6366f1",
    description: "Deliver compelling demos, pitches, and technical talks",
    skills: ["Narrative arc", "Audience engagement", "Time management"],
  },
};

function CommunicationCoachPage() {
  const navigate = useNavigate();
  const [view, setView] = useState("categories");
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [session, setSession] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [transcription, setTranscription] = useState("");
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioUrl, setAudioUrl] = useState(null);
  const [audioDuration, setAudioDuration] = useState(0);
  const [recordingStartTime, setRecordingStartTime] = useState(null);
  const [recordingTimer, setRecordingTimer] = useState(0);
  const [feedback, setFeedback] = useState(null);
  const [speechMetrics, setSpeechMetrics] = useState(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [language, setLanguage] = useState("en");
  const [mediaRecorder, setMediaRecorder] = useState(null);
  const [audioChunks, setAudioChunks] = useState([]);
  const [recognition, setRecognition] = useState(null);
  const [isListening, setIsListening] = useState(false);
  const [micStatus, setMicStatus] = useState({ state: "idle", message: "" });
  const [sessions, setSessions] = useState([]);
  const [progress, setProgress] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showProjectMode, setShowProjectMode] = useState(false);
  const [projectQuestions, setProjectQuestions] = useState([]);
  const [projectContext, setProjectContext] = useState(null);
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [selectedRepoId, setSelectedRepoId] = useState(null);
  const [focusAreas, setFocusAreas] = useState([]);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const recognitionRef = useRef(null);
  const timerIntervalRef = useRef(null);
  const audioRef = useRef(new Audio());
  const waveformRef = useRef(null);

  useEffect(() => {
    loadCategories();
    loadSessions();
    loadProgress();
    initSpeechRecognition();

    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch (_) {}
      }
      if (mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
      }
      audioRef.current.pause();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, []);

  const loadCategories = async () => {
    try {
      const cats = await getCommunicationCategories();
    } catch (err) {
      console.warn("Using fallback categories");
    }
  };

  const loadSessions = async () => {
    try {
      const data = await getCommunicationSessions();
      setSessions(data);
    } catch (err) {
      console.error("Failed to load sessions", err);
    }
  };

  const loadProgress = async () => {
    try {
      const data = await getCommunicationProgress();
      setProgress(data);
    } catch (err) {
      console.error("Failed to load progress", err);
    }
  };

  const initSpeechRecognition = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setMicStatus({ state: "unsupported", message: "Speech recognition not supported in this browser" });
      return;
    }
    const recog = new SpeechRecognition();
    recog.continuous = true;
    recog.interimResults = true;
    recog.lang = getLanguageConfig(language).bcp47;

    let finalTranscript = "";
    recog.onresult = (event) => {
      let interimTranscript = "";
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const item = event.results[i];
        const piece = item[0]?.transcript || "";
        if (item.isFinal) {
          finalTranscript += (finalTranscript ? " " : "") + piece.trim();
        } else {
          interimTranscript += piece;
        }
      }
      const fullText = (finalTranscript + (interimTranscript ? " " + interimTranscript : "")).trim();
      if (fullText) {
        setTranscription(fullText);
      }
    };

    recog.onerror = (e) => {
      const errType = e?.error || "unknown";
      if (errType === "not-allowed" || errType === "permission-denied") {
        setMicStatus({ state: "denied", message: "Microphone access denied. Use text input." });
      } else if (errType === "language-not-supported") {
        setMicStatus({ state: "unsupported", message: `Speech recognition for ${getLanguageConfig(language).label} not supported` });
      } else if (errType !== "no-speech") {
        setMicStatus({ state: "error", message: `Microphone issue (${errType})` });
      }
      setIsListening(false);
    };

    recog.onend = () => {
      setIsListening(false);
      setMicStatus((prev) => (prev.state === "listening" ? { state: "idle", message: "" } : prev));
    };

    recognitionRef.current = recog;
    setRecognition(recog);
  };

  const handleCategorySelect = async (categoryId) => {
    setError("");
    try {
      const newSession = await createCommunicationSession(categoryId, language);
      const qs = await getPracticeQuestions(categoryId, language);
      setSession(newSession);
      setQuestions(qs);
      setSelectedCategory(categoryId);
      setView("practice");
      setQuestionIndex(0);
      setCurrentQuestion(qs[0] || null);
      setTranscription("");
      setFeedback(null);
      setSpeechMetrics(null);
      setShowFeedback(false);
      recordActivity({ type: "communication", title: `Started ${CATEGORY_DETAILS[categoryId]?.label} practice`, detail: categoryId });
    } catch (err) {
      setError("Failed to start practice session. Please try again.");
      console.error(err);
    }
  };

  const handleStartRecording = async () => {
    if (isListening) {
      stopListening();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
      const chunks = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: "audio/webm" });
        setAudioBlob(blob);
        const url = URL.createObjectURL(blob);
        setAudioUrl(url);
        audioRef.current.src = url;
        stream.getTracks().forEach((t) => t.stop());
      };

      setMediaRecorder(recorder);
      setAudioChunks(chunks);
      recorder.start();
      setIsRecording(true);
      setRecordingStartTime(Date.now());
      setTranscription("");
      setMicStatus({ state: "recording", message: "Recording... Click to stop" });

      timerIntervalRef.current = setInterval(() => {
        setRecordingTimer((prev) => prev + 1);
      }, 1000);

      startListening();
    } catch (err) {
      setError("Could not access microphone. Please check permissions.");
      console.error(err);
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (_) {}
    }
    setIsListening(false);
  };

  const startListening = () => {
    if (recognitionRef.current) {
      recognitionRef.current.lang = getLanguageConfig(language).bcp47;
      try {
        recognitionRef.current.start();
        setIsListening(true);
        setMicStatus({ state: "listening", message: `Listening in ${getLanguageConfig(language).label}...` });
      } catch (err) {
        console.warn("Speech recognition start failed:", err);
      }
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorder && mediaRecorder.state === "recording") {
      mediaRecorder.stop();
      setIsRecording(false);
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      const duration = recordingStartTime ? (Date.now() - recordingStartTime) / 1000 : 0;
      setAudioDuration(duration);
      stopListening();
      setMicStatus({ state: "idle", message: "Recording complete. Play to review or submit." });
    }
  };

  const handlePlayAudio = () => {
    if (audioUrl) {
      audioRef.current.play();
      setIsPlaying(true);
      audioRef.current.onended = () => setIsPlaying(false);
    }
  };

  const handlePauseAudio = () => {
    audioRef.current.pause();
    setIsPlaying(false);
  };

  const handleReplayAudio = () => {
    if (audioUrl) {
      audioRef.current.currentTime = 0;
      audioRef.current.play();
      setIsPlaying(true);
    }
  };

  const handleSubmitAttempt = async () => {
    if (!transcription.trim() && !audioBlob) {
      setError("Please record or type your answer before submitting.");
      return;
    }

    setIsSubmitting(true);
    setError("");

    try {
      const result = await submitPracticeAttempt(
        session.id,
        currentQuestion.question_id,
        transcription,
        audioDuration || null
      );

      setFeedback(result.ai_feedback);
      setSpeechMetrics(result.speech_metrics);
      setShowFeedback(true);
      setIsSubmitting(false);

      recordActivity({
        type: "communication",
        title: `Completed ${CATEGORY_DETAILS[selectedCategory]?.label} question`,
        detail: currentQuestion.question_id,
        score: result.speech_metrics?.overall_score || 1,
      });
    } catch (err) {
      setError("Failed to submit attempt. Please try again.");
      setIsSubmitting(false);
      console.error(err);
    }
  };

  const handleNextQuestion = async () => {
    try {
      const result = await getNextPracticeQuestion(session.id);
      if (result.question) {
        setCurrentQuestion(result.question);
        setQuestionIndex((prev) => prev + 1);
        setTranscription("");
        setFeedback(null);
        setSpeechMetrics(null);
        setShowFeedback(false);
        setAudioBlob(null);
        if (audioUrl) {
          URL.revokeObjectURL(audioUrl);
          setAudioUrl(null);
        }
        setAudioDuration(0);
        setRecordingTimer(0);
      } else {
        await completeCommunicationSession(session.id);
        setSession({ ...session, status: "completed" });
        setView("complete");
        loadProgress();
        loadSessions();
      }
    } catch (err) {
      setError("Failed to load next question.");
      console.error(err);
    }
  };

  const handleRetryQuestion = () => {
    setTranscription("");
    setFeedback(null);
    setSpeechMetrics(null);
    setShowFeedback(false);
    setAudioBlob(null);
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
    }
    setAudioDuration(0);
    setRecordingTimer(0);
  };

  const handleLanguageChange = (newLang) => {
    setLanguage(newLang);
    if (recognitionRef.current) {
      recognitionRef.current.lang = getLanguageConfig(newLang).bcp47;
    }
  };

  const speakQuestion = () => {
    if (currentQuestion) {
      const cleanText = cleanTextForSpeech(currentQuestion.question);
      speakTextInLanguage(cleanText, language, { rate: 1.0 });
    }
  };

  const copyTranscription = () => {
    navigator.clipboard.writeText(transcription);
  };

  const getScoreColor = (score) => {
    if (score === null || score === undefined) return "#64748b";
    if (score >= 8) return "#10b981";
    if (score >= 6) return "#f59e0b";
    return "#ef4444";
  };

  const renderCategoriesView = () => (
    <div className="cc-categories-view">
      <div className="cc-header">
        <h1 className="cc-title">Communication & Presentation Coach</h1>
        <p className="cc-subtitle">Practice speaking, get AI feedback, and track your communication progress</p>
      </div>

      {progress && (
        <div className="cc-progress-summary">
          <div className="cc-progress-stat">
            <span className="cc-stat-value">{progress.total_practice_time_minutes.toFixed(0)}</span>
            <span className="cc-stat-label">Minutes Practiced</span>
          </div>
          <div className="cc-progress-stat">
            <span className="cc-stat-value">{progress.current_streak_days}</span>
            <span className="cc-stat-label">Day Streak</span>
          </div>
          <div className="cc-progress-stat">
            <span className="cc-stat-value">{progress.snapshots?.length || 0}</span>
            <span className="cc-stat-label">Sessions Completed</span>
          </div>
          <div className="cc-progress-stat">
            <span className="cc-stat-value">
              {progress.snapshots?.[0]?.avg_overall_score?.toFixed(1) || "—"}
            </span>
            <span className="cc-stat-label">Avg Score</span>
          </div>
        </div>
      )}

      <div className="cc-categories-grid">
        {COMMUNICATION_CATEGORIES.map((cat) => {
          const detail = CATEGORY_DETAILS[cat.id];
          return (
            <button
              key={cat.id}
              className="cc-category-card"
              onClick={() => handleCategorySelect(cat.id)}
              style={{ borderColor: detail.color }}
            >
              <div className="cc-category-icon" style={{ background: detail.color }}>{detail.icon}</div>
              <h3 className="cc-category-label">{detail.label}</h3>
              <p className="cc-category-desc">{detail.description}</p>
              <div className="cc-category-skills">
                {detail.skills.map((skill, i) => (
                  <span key={i} className="cc-skill-tag" style={{ borderColor: detail.color }}>
                    {skill}
                  </span>
                ))}
              </div>
              <div className="cc-category-meta">
                <span>{cat.questionCount} questions</span>
                <ChevronRight size={16} />
              </div>
            </button>
          );
        })}
      </div>

      <div className="cc-project-mode-section">
        <h3 className="cc-section-title">Project Presentation Practice</h3>
        <p className="cc-section-desc">Practice explaining your actual projects with tailored questions</p>
        <button
          className="cc-project-mode-btn"
          onClick={() => setShowProjectMode(true)}
        >
          <GitBranch size={20} /> Start Project Presentation
        </button>
      </div>

      <div className="cc-recent-sessions">
        <h3 className="cc-section-title">Recent Practice Sessions</h3>
        {sessions.length === 0 ? (
          <p className="cc-empty-state">No practice sessions yet. Choose a category above to start!</p>
        ) : (
          <div className="cc-sessions-list">
            {sessions.slice(0, 5).map((s) => {
              const detail = CATEGORY_DETAILS[s.category];
              return (
                <div key={s.id} className="cc-session-item" style={{ borderLeftColor: detail?.color }}>
                  <div className="cc-session-info">
                    <span className="cc-session-category" style={{ color: detail?.color }}>
                      {detail?.icon} {detail?.label}
                    </span>
                    <span className="cc-session-date">
                      {new Date(s.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <span className={`cc-session-status ${s.status}`}>{s.status}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  const renderPracticeView = () => {
    const detail = CATEGORY_DETAILS[selectedCategory];
    const progressPercent = questions.length > 0 ? ((questionIndex + 1) / questions.length) * 100 : 0;

    return (
      <div className="cc-practice-view">
        <div className="cc-practice-header">
          <button className="cc-back-btn" onClick={() => setView("categories")}>
            <ArrowLeft size={20} />
          </button>
          <div className="cc-practice-title">
            <span className="cc-practice-icon" style={{ background: detail.color }}>{detail.icon}</span>
            <div>
              <h2>{detail.label}</h2>
              <p>Question {questionIndex + 1} of {questions.length}</p>
            </div>
          </div>
          <div className="cc-practice-progress">
            <div className="cc-progress-bar">
              <div
                className="cc-progress-fill"
                style={{ width: `${progressPercent}%`, background: detail.color }}
              />
            </div>
            <span className="cc-progress-text">{Math.round(progressPercent)}%</span>
          </div>
        </div>

        <div className="cc-practice-content">
          <div className="cc-question-panel">
            <div className="cc-question-card">
              <div className="cc-question-header">
                <span className="cc-question-badge">{currentQuestion?.difficulty?.toUpperCase() || "MEDIUM"}</span>
                <span className="cc-question-time">
                  <Clock size={14} /> ~{Math.round((currentQuestion?.expected_duration_seconds || 60) / 60)} min
                </span>
              </div>
              <h3 className="cc-question-text">{currentQuestion?.question}</h3>

              <div className="cc-guidance-points">
                <h4>Guidance Points</h4>
                <ul>
                  {currentQuestion?.guidance_points?.map((point, i) => (
                    <li key={i}>{point}</li>
                  ))}
                </ul>
              </div>

              <div className="cc-question-actions">
                <button
                  className="cc-speak-btn"
                  onClick={speakQuestion}
                  disabled={isPlaying}
                >
                  {isPlaying ? <Pause size={18} /> : <Volume2 size={18} />}
                  <span>{isPlaying ? "Playing..." : "Hear Question"}</span>
                </button>
              </div>
            </div>

            <div className="cc-recording-panel">
              <div className="cc-recording-header">
                <h4>Your Response</h4>
                <div className="cc-language-selector">
                  <label>Language:</label>
                  <select value={language} onChange={(e) => handleLanguageChange(e.target.value)}>
                    {SUPPORTED_INTERVIEW_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.flag} {l.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!audioBlob && !isRecording && (
                <button
                  className="cc-record-btn primary"
                  onClick={handleStartRecording}
                  disabled={isListening}
                >
                  <Mic size={24} />
                  <span>Start Recording</span>
                  <kbd>Space</kbd>
                </button>
              )}

              {isRecording && (
                <div className="cc-recording-active">
                  <div className="cc-waveform" ref={waveformRef}>
                    {[...Array(20)].map((_, i) => (
                      <div
                        key={i}
                        className="cc-wave-bar"
                        style={{
                          animationDelay: `${i * 50}ms`,
                          height: `${Math.random() * 60 + 20}%`,
                        }}
                      />
                    ))}
                  </div>
                  <div className="cc-recording-timer">
                    {Math.floor(recordingTimer / 60)}:{String(recordingTimer % 60).padStart(2, "0")}
                  </div>
                  <div className="cc-recording-status">
                    {isListening && <span className="cc-listening-badge">🎙️ Listening...</span>}
                    {transcription && <span className="cc-transcription-preview">"{transcription.slice(-50)}"</span>}
                  </div>
                  <button
                    className="cc-record-btn stop"
                    onClick={handleStopRecording}
                  >
                    <MicOff size={24} />
                    <span>Stop Recording</span>
                  </button>
                </div>
              )}

              {audioBlob && !isRecording && (
                <div className="cc-audio-player">
                  <div className="cc-audio-visualizer">
                    <div className="cc-audio-wave">
                      {[...Array(30)].map((_, i) => (
                        <div
                          key={i}
                          className={`cc-audio-bar ${isPlaying ? "playing" : ""}`}
                          style={{
                            animationDelay: `${i * 30}ms`,
                            height: isPlaying ? `${Math.random() * 80 + 10}%` : "10%",
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="cc-audio-controls">
                    <button
                      className="cc-audio-btn"
                      onClick={isPlaying ? handlePauseAudio : handlePlayAudio}
                      aria-label={isPlaying ? "Pause" : "Play"}
                    >
                      {isPlaying ? <Pause size={24} /> : <Play size={24} />}
                    </button>
                    <div className="cc-audio-time">
                      <span>{Math.floor(audioRef.current.currentTime || 0)}:{String(Math.floor((audioRef.current.currentTime || 0) * 100) % 100).padStart(2, "0")}</span>
                      <span>/</span>
                      <span>{Math.floor(audioDuration)}:{String(Math.floor(audioDuration * 100) % 100).padStart(2, "0")}</span>
                    </div>
                    <button className="cc-audio-btn" onClick={handleReplayAudio} aria-label="Replay">
                      <RotateCcw size={18} />
                    </button>
                    <button className="cc-audio-btn" onClick={copyTranscription} aria-label="Copy transcription">
                      <FileText size={18} />
                    </button>
                    <button className="cc-audio-btn danger" onClick={handleRetryQuestion} aria-label="Retry">
                      <Trash2 size={18} />
                    </button>
                  </div>
                  {transcription && (
                    <div className="cc-transcription-display">
                      <label>Transcription:</label>
                      <textarea
                        value={transcription}
                        onChange={(e) => setTranscription(e.target.value)}
                        readOnly={!!feedback}
                        placeholder="Your transcription will appear here as you speak..."
                        rows={3}
                      />
                    </div>
                  )}
                  <div className="cc-submit-area">
                    <button
                      className="cc-submit-btn"
                      onClick={handleSubmitAttempt}
                      disabled={isSubmitting || (!transcription.trim() && !audioBlob)}
                    >
                      {isSubmitting ? (
                        <>
                          <div className="cc-spinner" />
                          <span>Analyzing...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles size={18} />
                          <span>Get AI Feedback</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {micStatus.message && (
                <div className={`cc-mic-status ${micStatus.state}`}>
                  {micStatus.message}
                </div>
              )}
            </div>
          </div>

          <aside className="cc-feedback-panel">
            {showFeedback && feedback && (
              <div className="cc-feedback-card">
                <div className="cc-feedback-header">
                  <h3>AI Communication Mentor</h3>
                  <span className="cc-score-badge" style={{ background: getScoreColor(speechMetrics?.overall_score) }}>
                    Overall: {speechMetrics?.overall_score?.toFixed(1) || "—"}/10
                  </span>
                </div>

                <div className="cc-metrics-grid">
                  {speechMetrics && [
                    { label: "Speed", value: speechMetrics.speaking_speed_wpm ? `${speechMetrics.speaking_speed_wpm} WPM` : "—", icon: Zap },
                    { label: "Fillers", value: speechMetrics.filler_word_count !== null ? speechMetrics.filler_word_count : "—", icon: AlertTriangle },
                    { label: "Pauses", value: speechMetrics.pause_count !== null ? speechMetrics.pause_count : "—", icon: Flag },
                    { label: "Words", value: speechMetrics.word_count || "—", icon: FileText },
                    { label: "Sentences", value: speechMetrics.sentence_count || "—", icon: MessageSquare },
                    { label: "Clarity", value: speechMetrics.clarity_score?.toFixed(1) || "—", icon: Target },
                  ].map((metric) => (
                    <div key={metric.label} className="cc-metric">
                      <div className="cc-metric-icon">
                        <metric.icon size={16} />
                      </div>
                      <div className="cc-metric-value">{metric.value}</div>
                      <div className="cc-metric-label">{metric.label}</div>
                    </div>
                  ))}
                </div>

                <div className="cc-feedback-section">
                  <h4>
                    <CheckCircle2 size={16} className="cc-section-icon" />
                    What You Did Well
                  </h4>
                  <ul>
                    {feedback.strengths?.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>

                <div className="cc-feedback-section">
                  <h4>
                    <AlertTriangle size={16} className="cc-section-icon warning" />
                    Areas for Improvement
                  </h4>
                  <ul>
                    {feedback.improvement_areas?.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>

                {feedback.specific_examples?.length > 0 && (
                  <div className="cc-feedback-section">
                    <h4>
                      <MessageSquare size={16} className="cc-section-icon" />
                      Specific Examples from Your Response
                    </h4>
                    {feedback.specific_examples?.map((ex, i) => (
                      <div key={i} className="cc-example">
                        <div className="cc-example-transcript">"{ex.transcript_excerpt}"</div>
                        <div className="cc-example-observation">{ex.observation}</div>
                      </div>
                    ))}
                  </div>
                )}

                {feedback.suggested_improved_answer && (
                  <div className="cc-feedback-section">
                    <h4>
                      <Brain size={16} className="cc-section-icon" />
                      Suggested Improved Answer
                    </h4>
                    <div className="cc-suggested-answer">
                      {feedback.suggested_improved_answer}
                      <button className="cc-copy-btn" onClick={() => navigator.clipboard.writeText(feedback.suggested_improved_answer)}>
                        <Copy size={14} /> Copy
                      </button>
                    </div>
                  </div>
                )}

                {feedback.practical_exercises?.length > 0 && (
                  <div className="cc-feedback-section">
                    <h4>
                      <Target size={16} className="cc-section-icon" />
                      Practice Exercises
                    </h4>
                    <ol>
                      {feedback.practical_exercises?.map((ex, i) => (
                        <li key={i}>{ex}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {feedback.next_practice_recommendation && (
                  <div className="cc-feedback-section next-rec">
                    <h4>
                      <Star size={16} className="cc-section-icon" />
                      Next Practice Recommendation
                    </h4>
                    <p>{feedback.next_practice_recommendation}</p>
                  </div>
                )}

                <div className="cc-feedback-actions">
                  <button className="cc-btn secondary" onClick={handleRetryQuestion}>
                    <RotateCcw size={16} /> Retry This Question
                  </button>
                  <button className="cc-btn primary" onClick={handleNextQuestion}>
                    Next Question <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            )}

            {!showFeedback && (
              <div className="cc-feedback-placeholder">
                <Brain size={48} className="cc-placeholder-icon" />
                <h3>Your AI Mentor Awaits</h3>
                <p>Record your response and submit to get personalized feedback on:</p>
                <ul>
                  <li>Speaking pace and clarity</li>
                  <li>Filler word usage</li>
                  <li>Sentence structure and organization</li>
                  <li>Content relevance and completeness</li>
                  <li>Specific improvement exercises</li>
                </ul>
              </div>
            )}
          </aside>
        </div>
      </div>
    );
  };

  const renderCompleteView = () => (
    <div className="cc-complete-view">
      <div className="cc-complete-card">
        <div className="cc-complete-icon">✨</div>
        <h2>Practice Session Complete!</h2>
        <p>Great work on completing your {CATEGORY_DETAILS[selectedCategory]?.label} practice.</p>
        <div className="cc-complete-stats">
          <div className="cc-stat">
            <span className="cc-stat-value">{questions.length}</span>
            <span className="cc-stat-label">Questions Attempted</span>
          </div>
          <div className="cc-stat">
            <span className="cc-stat-value">
              {session?.attempts?.length || questions.length}
            </span>
            <span className="cc-stat-label">Total Attempts</span>
          </div>
          <div className="cc-stat">
            <span className="cc-stat-value">
              {progress?.snapshots?.[0]?.avg_overall_score?.toFixed(1) || "—"}
            </span>
            <span className="cc-stat-label">Current Average</span>
          </div>
        </div>
        <div className="cc-complete-actions">
          <button className="cc-btn primary" onClick={() => setView("categories")}>
            <ArrowLeft size={16} /> Back to Categories
          </button>
          <button className="cc-btn secondary" onClick={() => handleCategorySelect(selectedCategory)}>
            <RotateCcw size={16} /> Practice Again
          </button>
        </div>
      </div>
    </div>
  );

  const renderProjectMode = () => (
    <div className="cc-project-mode">
      <div className="cc-modal-overlay" onClick={() => setShowProjectMode(false)} />
      <div className="cc-modal">
        <div className="cc-modal-header">
          <h2>Project Presentation Practice</h2>
          <button className="cc-modal-close" onClick={() => setShowProjectMode(false)}>
            <ChevronLeft size={20} />
          </button>
        </div>
        <div className="cc-modal-content">
          <p>Generate tailored questions based on your actual projects from GitHub or Project Builder.</p>
          <div className="cc-project-select">
            <label>Select Project Source:</label>
            <select
              value={selectedProjectId || selectedRepoId || ""}
              onChange={(e) => {
                const val = e.target.value;
                if (val.startsWith("proj_")) {
                  setSelectedProjectId(parseInt(val.replace("proj_", "")));
                  setSelectedRepoId(null);
                } else if (val.startsWith("repo_")) {
                  setSelectedRepoId(parseInt(val.replace("repo_", "")));
                  setSelectedProjectId(null);
                } else {
                  setSelectedProjectId(null);
                  setSelectedRepoId(null);
                }
              }}
            >
              <option value="">Choose a project...</option>
              <optgroup label="Project Builder Projects">
                {/* Would be populated from actual projects */}
              </optgroup>
              <optgroup label="GitHub Repositories">
                {/* Would be populated from actual repos */}
              </optgroup>
            </select>
          </div>
          <div className="cc-focus-areas">
            <label>Focus Areas:</label>
            <div className="cc-focus-tags">
              {[
                "problem_explanation",
                "architecture_explanation",
                "technology_choices",
                "implementation_details",
                "challenges_solutions",
                "technical_clarity",
              ].map((area) => (
                <label key={area} className="cc-focus-tag">
                  <input
                    type="checkbox"
                    checked={focusAreas.includes(area)}
                    onChange={(e) =>
                      setFocusAreas(e.target.checked
                        ? [...focusAreas, area]
                        : focusAreas.filter((a) => a !== area))
                    }
                  />
                  {area.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())}
                </label>
              ))}
            </div>
          </div>
          <div className="cc-modal-actions">
            <button className="cc-btn secondary" onClick={() => setShowProjectMode(false)}>
              Cancel
            </button>
            <button
              className="cc-btn primary"
              onClick={async () => {
                try {
                  const result = await getProjectPresentationQuestions(selectedProjectId, selectedRepoId, focusAreas, language);
                  setProjectQuestions(result.questions);
                  setProjectContext(result.project_context);
                  setShowProjectMode(false);
                  // Navigate to practice with project questions
                } catch (err) {
                  setError("Failed to generate project questions.");
                }
              }}
              disabled={!selectedProjectId && !selectedRepoId}
            >
              Generate Questions
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <LayoutReimagined>
      <div className="communication-coach-page">
        {view === "categories" && renderCategoriesView()}
        {view === "practice" && renderPracticeView()}
        {view === "complete" && renderCompleteView()}
        {showProjectMode && renderProjectMode()}
        {error && (
          <div className="cc-toast error" onClick={() => setError("")}>
            <AlertTriangle size={18} /> {error}
          </div>
        )}
      </div>
    </LayoutReimagined>
  );
}

export default CommunicationCoachPage;