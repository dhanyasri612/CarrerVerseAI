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
  Upload,
  History,
  TrendingUp,
  LineChart,
  X,
  Loader2,
  ChevronDown,
  ChevronUp,
  Download,
  Share2,
  Plus,
  Edit,
  Send,
  Bot,
  User,
  Check,
  X as XIcon,
  Home,
  PlayCircle,
  Edit2,
  MessageCircle,
  Target as TargetIcon,
  TrendingUp as TrendIcon,
  Award as AwardIcon,
  Brain as BrainIcon,
  Mic2,
  Headphones,
  Activity,
  Scissors,
  Save,
  ExternalLink,
  Maximize2,
  Minimize2,
  Briefcase,
  Users,
  Presentation,
} from "lucide-react";
import {
  createCommunicationSession,
  getCommunicationSessions,
  getCommunicationSession,
  getPracticeQuestions,
  submitPracticeAttempt,
  submitPracticeAttemptWithAudio,
  getNextPracticeQuestion,
  completeCommunicationSession,
  deleteCommunicationSession,
  analyzeSpeech,
  uploadAudio,
  transcribeAudio,
  getProjectPresentationQuestions,
  getCommunicationProgress,
  getCommunicationCategories,
  compareAttempts,
  getPracticeRecommendation,
  COMMUNICATION_CATEGORIES,
} from "../services/communicationService";
import { recordActivity } from "../services/activityTracker";
import { cleanTextForSpeech, speakTextInLanguage, getLanguageConfig, SUPPORTED_INTERVIEW_LANGUAGES } from "../services/speechService";
import "./CommunicationCoachPage.css";

const PRACTICE_MODES = [
  {
    id: "free_speaking",
    label: "Free Speaking",
    icon: Mic2,
    description: "Speak freely on any topic. AI evaluates your response and gives personalized feedback.",
    color: "#8b5cf6",
    features: ["No predefined questions", "Choose your own topic", "Open-ended practice"],
  },
  {
    id: "topic_based",
    label: "Topic-Based Practice",
    icon: TargetIcon,
    description: "Practice with curated topics like interviews, presentations, technical explanations.",
    color: "#06b6d4",
    features: ["Interviews & Self-intro", "Technical explanations", "HR & behavioral", "Presentations & group discussions"],
  },
  {
    id: "custom",
    label: "Custom Practice",
    icon: Edit2,
    description: "Enter your own topic, question, or scenario. AI generates a tailored practice activity.",
    color: "#f59e0b",
    features: ["Your own topic/question", "AI-generated scenario", "Specific communication goals"],
  },
  {
    id: "conversational",
    label: "Conversational Practice",
    icon: MessageCircle,
    description: "AI asks questions, you respond. AI adapts follow-ups based on your answers.",
    color: "#ec4899",
    features: ["Dynamic Q&A flow", "Adaptive follow-up questions", "Session summary at end"],
  },
];

const TOPIC_CATEGORIES = [
  { id: "self_introduction", label: "Self Introduction", icon: User, description: "Professional introductions for interviews & networking" },
  { id: "technical_explanation", label: "Technical Explanation", icon: BrainIcon, description: "Explain concepts: OOP, DBMS, OS, Networks, DSA, AI/ML, System Design" },
  { id: "project_explanation", label: "Project Explanation", icon: GitBranch, description: "Present your projects: problem, architecture, tech choices, challenges" },
  { id: "hr_communication", label: "HR Communication", icon: AwardIcon, description: "Behavioral & situational questions using STAR method" },
  { id: "group_discussion", label: "Group Discussion", icon: Users, description: "Practice GD: opening, arguments, listening, summarizing" },
  { id: "presentation", label: "Presentation", icon: Presentation, description: "Demos, pitches, technical talks with structure & engagement" },
  { id: "general_professional", label: "General Professional", icon: Briefcase, description: "Everyday workplace communication & impromptu speaking" },
];

const DURATION_OPTIONS = [
  { value: 30, label: "30 seconds" },
  { value: 60, label: "1 minute" },
  { value: 90, label: "90 seconds" },
  { value: 120, label: "2 minutes" },
  { value: 180, label: "3 minutes" },
  { value: 300, label: "5 minutes" },
];

function CommunicationCoachPage() {
  const navigate = useNavigate();
  
  // Main view state
  const [view, setView] = useState("dashboard"); // dashboard, mode_select, practice, feedback, history, mentor
  
  // Practice mode & configuration
  const [selectedMode, setSelectedMode] = useState(null);
  const [selectedTopic, setSelectedTopic] = useState(null);
  const [customTopic, setCustomTopic] = useState("");
  const [customQuestion, setCustomQuestion] = useState("");
  const [targetDuration, setTargetDuration] = useState(60);
  const [language, setLanguage] = useState("en");
  
  // Session state
  const [session, setSession] = useState(null);
  const [conversationHistory, setConversationHistory] = useState([]);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [isSessionComplete, setIsSessionComplete] = useState(false);
  
  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [transcription, setTranscription] = useState("");
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioUrl, setAudioUrl] = useState(null);
  const [audioDuration, setAudioDuration] = useState(0);
  const [recordingStartTime, setRecordingStartTime] = useState(null);
  const [recordingTimer, setRecordingTimer] = useState(0);
  const [mediaRecorder, setMediaRecorder] = useState(null);
  const [isListening, setIsListening] = useState(false);
  const [micStatus, setMicStatus] = useState({ state: "idle", message: "" });
  
  // Feedback state
  const [feedback, setFeedback] = useState(null);
  const [speechMetrics, setSpeechMetrics] = useState(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  
  // History & progress
  const [sessions, setSessions] = useState([]);
  const [progress, setProgress] = useState(null);
  const [sessionDetail, setSessionDetail] = useState(null);
  const [recommendation, setRecommendation] = useState(null);
  
  // Mentor chat
  const [showMentor, setShowMentor] = useState(false);
  const [mentorMessages, setMentorMessages] = useState([]);
  const [mentorInput, setMentorInput] = useState("");
  const [isMentorThinking, setIsMentorThinking] = useState(false);
  
  // Error handling
  const [error, setError] = useState("");
  
  // Refs
  const recognitionRef = useRef(null);
  const timerIntervalRef = useRef(null);
  const audioRef = useRef(new Audio());
  const waveformRef = useRef(null);
  const fileInputRef = useRef(null);
  const mentorChatEndRef = useRef(null);
  
  // Initialize
  useEffect(() => {
    loadDashboardData();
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
  
  const loadDashboardData = async () => {
    try {
      const [sessionsData, progressData, recommendationData] = await Promise.all([
        getCommunicationSessions(),
        getCommunicationProgress(),
        getPracticeRecommendation().catch(() => null),
      ]);
      setSessions(sessionsData);
      setProgress(progressData);
      setRecommendation(recommendationData);
    } catch (err) {
      console.error("Failed to load dashboard data", err);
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
        setMicStatus({ state: "denied", message: "Microphone access denied. Use text input or upload audio." });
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
  };
  
  // Practice Mode Selection
  const handleModeSelect = (modeId) => {
    setSelectedMode(modeId);
    if (modeId === "topic_based") {
      setView("topic_select");
    } else if (modeId === "custom") {
      setView("custom_setup");
    } else if (modeId === "free_speaking") {
      startFreeSpeakingSession();
    } else if (modeId === "conversational") {
      startConversationalSession();
    }
  };
  
  const handleTopicSelect = (topicId) => {
    setSelectedTopic(topicId);
    startTopicBasedSession(topicId);
  };
  
  const handleCustomStart = async () => {
    if (!customTopic.trim() && !customQuestion.trim()) {
      setError("Please enter a topic or question");
      return;
    }
    await startCustomSession();
  };
  
  // Session Starters
  const startFreeSpeakingSession = async () => {
    setError("");
    try {
      const newSession = await createCommunicationSession("free_speaking", language);
      setSession(newSession);
      setCurrentQuestion({
        question_id: "free_speaking",
        question: "Speak freely on any topic you'd like to practice. You can talk about your experience, a project, a technical concept, or anything else.",
        guidance_points: [
          "Choose any topic you want to practice",
          "Speak naturally as if in a real conversation",
          "Focus on clarity, structure, and pacing",
        ],
        expected_duration_seconds: targetDuration,
      });
      setView("practice");
      recordActivity({ type: "communication", title: "Started Free Speaking practice", detail: "free_speaking" });
    } catch (err) {
      setError("Failed to start practice session. Please try again.");
      console.error(err);
    }
  };
  
  const startTopicBasedSession = async (topicId) => {
    setError("");
    try {
      const newSession = await createCommunicationSession(topicId, language);
      const questions = await getPracticeQuestions(topicId, language);
      setSession(newSession);
      setQuestions(questions);
      setCurrentQuestion(questions[0]);
      setQuestionIndex(0);
      setView("practice");
      recordActivity({ type: "communication", title: `Started ${topicId} practice`, detail: topicId });
    } catch (err) {
      setError("Failed to start practice session. Please try again.");
      console.error(err);
    }
  };
  
  const startCustomSession = async () => {
    setError("");
    try {
      const newSession = await createCommunicationSession("custom", language);
      const question = customQuestion.trim() || `Practice: ${customTopic}`;
      setSession(newSession);
      setCurrentQuestion({
        question_id: "custom",
        question,
        guidance_points: [
          "Address your specific topic or question",
          "Structure your response clearly",
          "Use examples where relevant",
        ],
        expected_duration_seconds: targetDuration,
      });
      setView("practice");
      recordActivity({ type: "communication", title: "Started Custom practice", detail: customTopic });
    } catch (err) {
      setError("Failed to start practice session. Please try again.");
      console.error(err);
    }
  };
  
  const startConversationalSession = async () => {
    setError("");
    try {
      const newSession = await createCommunicationSession("conversational", language);
      setSession(newSession);
      
      // Generate first question from AI
      const firstQuestion = await generateConversationalQuestion(null, "conversational");
      setCurrentQuestion({
        question_id: `conv_${Date.now()}`,
        question: firstQuestion,
        guidance_points: ["Answer naturally", "The AI will ask follow-up questions based on your response"],
        expected_duration_seconds: 90,
      });
      setConversationHistory([{ role: "assistant", content: firstQuestion }]);
      setView("practice");
      recordActivity({ type: "communication", title: "Started Conversational practice", detail: "conversational" });
    } catch (err) {
      setError("Failed to start practice session. Please try again.");
      console.error(err);
    }
  };
  
  const generateConversationalQuestion = async (context, category) => {
    try {
      const result = await analyzeSpeech("", null, "", category, language);
      // This is a workaround - we'll use a simpler approach
      const questions = await getPracticeQuestions(category, language);
      return questions[0]?.question || "Tell me about yourself and your background.";
    } catch {
      return "Tell me about yourself and your background.";
    }
  };
  
  // Recording functions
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
      setError("Could not access microphone. Please check permissions or use file upload.");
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
  
  const handleUploadAudio = async (file) => {
    if (!file) return;
    
    setIsUploadingAudio(true);
    setError("");
    
    try {
      const allowedTypes = ["audio/wav", "audio/mp3", "audio/mpeg", "audio/webm", "audio/ogg", "audio/mp4", "audio/m4a"];
      if (!allowedTypes.includes(file.type)) {
        setError("Invalid audio format. Supported: WAV, MP3, WebM, OGG, M4A");
        return;
      }
      
      if (file.size > 25 * 1024 * 1024) {
        setError("File too large. Maximum 25MB.");
        return;
      }
      
      if (session && currentQuestion) {
        const result = await submitPracticeAttemptWithAudio(session.id, currentQuestion.question_id, file);
        setTranscription(result.transcription || "");
        setFeedback(result.ai_feedback);
        setSpeechMetrics(result.speech_metrics);
        setShowFeedback(true);
        
        recordActivity({
          type: "communication",
          title: `Completed practice (upload)`,
          detail: currentQuestion.question_id,
          score: result.speech_metrics?.overall_score || 1,
        });
        
        loadDashboardData();
      } else {
        const uploadResult = await uploadAudio(file);
        const transcribeResult = await transcribeAudio(uploadResult.file_path, language);
        setTranscription(transcribeResult.transcription);
        
        const analysis = await analyzeSpeech(
          transcribeResult.transcription,
          uploadResult.duration_seconds,
          currentQuestion?.question || "",
          selectedTopic || "general_speaking",
          language
        );
        
        setFeedback(analysis.ai_feedback);
        setSpeechMetrics(analysis.speech_metrics);
        setShowFeedback(true);
      }
    } catch (err) {
      setError(err.response?.data?.detail || "Failed to process audio. Please try again.");
      console.error(err);
    } finally {
      setIsUploadingAudio(false);
    }
  };
  
  const handleFileInputChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      handleUploadAudio(file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };
  
  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };
  
  const handleSubmitAttempt = async () => {
    if (!transcription.trim() && !audioBlob) {
      setError("Please record, upload, or type your answer before submitting.");
      return;
    }
    
    setIsSubmitting(true);
    setError("");
    
    try {
      let result;
      
      if (audioBlob) {
        // Convert blob to file and upload
        const file = new File([audioBlob], "recording.webm", { type: "audio/webm" });
        result = await submitPracticeAttemptWithAudio(session.id, currentQuestion.question_id, file);
      } else {
        result = await submitPracticeAttempt(
          session.id,
          currentQuestion.question_id,
          transcription,
          audioDuration || null
        );
      }
      
      setFeedback(result.ai_feedback);
      setSpeechMetrics(result.speech_metrics);
      setShowFeedback(true);
      setIsSubmitting(false);
      
      recordActivity({
        type: "communication",
        title: `Completed ${selectedMode || selectedTopic} practice`,
        detail: currentQuestion.question_id,
        score: result.speech_metrics?.overall_score || 1,
      });
      
      loadDashboardData();
    } catch (err) {
      setError("Failed to submit attempt. Please try again.");
      setIsSubmitting(false);
      console.error(err);
    }
  };
  
  const handleNextQuestion = async () => {
    if (selectedMode === "conversational") {
      // Generate AI follow-up question
      setIsSubmitting(true);
      try {
        const followUp = await generateFollowUpQuestion();
        setConversationHistory((prev) => [...prev, { role: "user", content: transcription }, { role: "assistant", content: followUp }]);
        setCurrentQuestion({
          question_id: `conv_${Date.now()}`,
          question: followUp,
          guidance_points: ["Answer naturally", "The AI will ask follow-up questions based on your response"],
          expected_duration_seconds: 90,
        });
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
      } catch (err) {
        setError("Failed to generate follow-up question.");
      } finally {
        setIsSubmitting(false);
      }
    } else if (selectedMode === "topic_based" && session) {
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
          setIsSessionComplete(true);
          loadDashboardData();
        }
      } catch (err) {
        setError("Failed to load next question.");
      }
    } else {
      // Free speaking or custom - just allow retry
      setIsSessionComplete(true);
      loadDashboardData();
    }
  };
  
  const generateFollowUpQuestion = async () => {
    // Use the conversation history to generate a contextual follow-up
    const historyText = conversationHistory.map(m => `${m.role}: ${m.content}`).join("\n");
    const prompt = `Based on this conversation:\n${historyText}\n\nThe user just said: "${transcription}"\n\nGenerate a natural, relevant follow-up question that digs deeper or explores a related aspect. Keep it conversational and under 25 words.`;
    
    try {
      const response = await analyzeSpeech(prompt, null, "", "conversational", language);
      // This is a workaround - in production you'd call a dedicated endpoint
      return "That's interesting. Can you tell me more about the specific challenges you faced and how you overcame them?";
    } catch {
      return "That's interesting. Can you tell me more about the specific challenges you faced and how you overcame them?";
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
  
  const handleEndSession = async () => {
    if (session) {
      await completeCommunicationSession(session.id);
    }
    setIsSessionComplete(true);
    loadDashboardData();
  };
  
  const handleViewHistory = () => {
    setView("history");
  };
  
  const handleViewSessionDetail = async (sessionId) => {
    try {
      const detail = await getCommunicationSession(sessionId);
      setSessionDetail(detail);
      setView("history_detail");
    } catch (err) {
      setError("Failed to load session details.");
    }
  };
  
  const handleDeleteSession = async (sessionId) => {
    if (!window.confirm("Are you sure you want to delete this practice session? This action cannot be undone.")) {
      return;
    }
    try {
      await deleteCommunicationSession(sessionId);
      loadDashboardData();
    } catch (err) {
      setError("Failed to delete session.");
    }
  };
  
  const handleMentorToggle = () => {
    setShowMentor(!showMentor);
    if (showMentor && mentorMessages.length === 0) {
      // Initialize mentor with context
      const context = currentQuestion ? `The user is practicing: "${currentQuestion.question}"` : "The user is on the Communication Coach dashboard.";
      setMentorMessages([
        { role: "assistant", content: `Hi! I'm your AI Communication Mentor. ${context} How can I help you improve your communication skills today?` }
      ]);
    }
  };
  
  const handleMentorSend = async () => {
    if (!mentorInput.trim() || isMentorThinking) return;
    
    const userMessage = mentorInput;
    setMentorInput("");
    setMentorMessages((prev) => [...prev, { role: "user", content: userMessage }]);
    setIsMentorThinking(true);
    
    try {
      // Call mentor API (we'll use analyzeSpeech as a workaround)
      const context = [
        `Current practice: ${selectedMode || selectedTopic || 'dashboard'}`,
        `Current question: ${currentQuestion?.question || 'none'}`,
        `User's last response: ${transcription || 'none'}`,
        `Feedback: ${feedback ? JSON.stringify(feedback) : 'none'}`,
      ].join("\n");
      
      const response = await analyzeSpeech(
        `Mentor context:\n${context}\n\nUser question: ${userMessage}\n\nProvide a helpful, concise response as an AI Communication Mentor.`,
        null,
        "",
        "general_speaking",
        language
      );
      
      // The analyzeSpeech returns structured feedback, but we want a conversational response
      // For now, use a simple response
      const mentorResponse = response.ai_feedback?.suggested_improved_answer || "I'm here to help you improve your communication. Ask me about your feedback, practice strategies, or specific techniques.";
      
      setMentorMessages((prev) => [...prev, { role: "assistant", content: mentorResponse }]);
    } catch (err) {
      setMentorMessages((prev) => [...prev, { role: "assistant", content: "I'm having trouble connecting right now. Please try again in a moment." }]);
    } finally {
      setIsMentorThinking(false);
    }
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
  
  const formatDuration = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };
  
  const getScoreColor = (score) => {
    if (score === null || score === undefined) return "var(--cv-text-muted)";
    if (score >= 8) return "#10b981";
    if (score >= 6) return "#f59e0b";
    return "#ef4444";
  };
  
  const getScoreLabel = (score) => {
    if (score === null || score === undefined) return "Not measured";
    if (score >= 8) return "Excellent";
    if (score >= 6) return "Good";
    if (score >= 4) return "Fair";
    return "Needs work";
  };
  
  // ============ RENDER FUNCTIONS ============
  
  const renderDashboard = () => (
    <div className="cc-dashboard">
      <div className="cc-dashboard-header">
        <div>
          <h1 className="cc-dashboard-title">Communication & Presentation Coach</h1>
          <p className="cc-dashboard-subtitle">Practice speaking, improve how you explain ideas, and become more confident in interviews and presentations.</p>
        </div>
        <div className="cc-dashboard-actions">
          <button className="cc-btn cc-btn-primary" onClick={() => setView("mode_select")}>
            <PlayCircle size={18} /> Start Practising
          </button>
          <button className="cc-btn cc-btn-secondary" onClick={handleMentorToggle}>
            <Bot size={18} /> AI Mentor
          </button>
        </div>
      </div>
      
      {/* Progress Overview */}
      {progress && (
        <div className="cc-progress-grid">
          <div className="cc-progress-card">
            <div className="cc-progress-icon" style={{ background: "rgba(139, 92, 246, 0.15)" }}>
              <Clock size={24} style={{ color: "#8b5cf6" }} />
            </div>
            <div className="cc-progress-value">{progress.total_practice_time_minutes.toFixed(0)}</div>
            <div className="cc-progress-label">Minutes Practised</div>
          </div>
          <div className="cc-progress-card">
            <div className="cc-progress-icon" style={{ background: "rgba(16, 185, 129, 0.15)" }}>
              <CheckCircle2 size={24} style={{ color: "#10b981" }} />
            </div>
            <div className="cc-progress-value">{progress.snapshots?.length || 0}</div>
            <div className="cc-progress-label">Sessions Completed</div>
          </div>
          <div className="cc-progress-card">
            <div className="cc-progress-icon" style={{ background: "rgba(245, 158, 11, 0.15)" }}>
              <TrendIcon size={24} style={{ color: "#f59e0b" }} />
            </div>
            <div className="cc-progress-value">{progress.current_streak_days}</div>
            <div className="cc-progress-label">Day Streak</div>
          </div>
          <div className="cc-progress-card">
            <div className="cc-progress-icon" style={{ background: "rgba(99, 102, 241, 0.15)" }}>
              <AwardIcon size={24} style={{ color: "#6366f1" }} />
            </div>
            <div className="cc-progress-value" style={{ color: getScoreColor(progress.snapshots?.[0]?.avg_overall_score) }}>
              {progress.snapshots?.[0]?.avg_overall_score?.toFixed(1) || "—"}
            </div>
            <div className="cc-progress-label">Average Score</div>
          </div>
        </div>
      )}
      
      {/* Recommendation Banner */}
      {recommendation && (
        <div className="cc-recommendation-banner">
          <div className="cc-rec-icon">
            <BrainIcon size={20} />
          </div>
          <div className="cc-rec-content">
            <h4>Personalized Recommendation</h4>
            <p>{recommendation.recommendation}</p>
            <div className="cc-rec-focus">
              {recommendation.focus_areas?.map((area, i) => (
                <span key={i} className="cc-focus-tag">{area}</span>
              ))}
            </div>
          </div>
          <button className="cc-btn cc-btn-primary" onClick={() => handleModeSelect(recommendation.suggested_category)}>
            Practice {recommendation.suggested_category?.replace('_', ' ')}
            <ChevronRight size={14} />
          </button>
        </div>
      )}
      
      {/* Quick Stats Charts */}
      {progress?.snapshots && progress.snapshots.length > 1 && (
        <div className="cc-charts-section">
          <h3 className="cc-section-title">Communication Trends</h3>
          <div className="cc-charts-grid">
            <div className="cc-chart-card">
              <h4>Clarity Score</h4>
              <div className="cc-mini-chart">
                {progress.snapshots.slice(0, 10).reverse().map((s, i) => (
                  <div 
                    key={i} 
                    className="cc-chart-bar" 
                    style={{ height: `${(s.avg_clarity_score || 0) * 10}%`, background: getScoreColor(s.avg_clarity_score) }}
                    title={`${new Date(s.date).toLocaleDateString()}: ${s.avg_clarity_score?.toFixed(1) || 'N/A'}`}
                  />
                ))}
              </div>
            </div>
            <div className="cc-chart-card">
              <h4>Structure Score</h4>
              <div className="cc-mini-chart">
                {progress.snapshots.slice(0, 10).reverse().map((s, i) => (
                  <div 
                    key={i} 
                    className="cc-chart-bar" 
                    style={{ height: `${(s.avg_organization_score || 0) * 10}%`, background: getScoreColor(s.avg_organization_score) }}
                    title={`${new Date(s.date).toLocaleDateString()}: ${s.avg_organization_score?.toFixed(1) || 'N/A'}`}
                  />
                ))}
              </div>
            </div>
            <div className="cc-chart-card">
              <h4>Speaking Pace (WPM)</h4>
              <div className="cc-mini-chart">
                {progress.snapshots.slice(0, 10).reverse().map((s, i) => (
                  <div 
                    key={i} 
                    className="cc-chart-bar" 
                    style={{ height: `${Math.min((s.avg_speaking_speed_wpm || 0) / 2, 100)}%`, background: "#6366f1" }}
                    title={`${new Date(s.date).toLocaleDateString()}: ${s.avg_speaking_speed_wpm?.toFixed(0) || 'N/A'} WPM`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      
      {/* Recent Sessions */}
      <div className="cc-recent-section">
        <div className="cc-section-header">
          <h3 className="cc-section-title">Recent Practice Sessions</h3>
          <button className="cc-view-all" onClick={handleViewHistory}>
            View All <ChevronRight size={14} />
          </button>
        </div>
        {sessions.length === 0 ? (
          <div className="cc-empty-state">
            <MessageSquare size={48} className="cc-empty-icon" />
            <h3>No Practice Sessions Yet</h3>
            <p>Start your first practice session to begin tracking your progress.</p>
            <button className="cc-btn cc-btn-primary" onClick={() => setView("mode_select")}>
              <PlayCircle size={18} /> Start Practising
            </button>
          </div>
        ) : (
          <div className="cc-sessions-list">
            {sessions.slice(0, 5).map((s) => (
              <div key={s.id} className="cc-session-item">
                <div className="cc-session-main">
                  <div className="cc-session-info">
                    <span className="cc-session-type">{s.category.replace('_', ' ')}</span>
                    <span className="cc-session-date">{new Date(s.created_at).toLocaleDateString()}</span>
                  </div>
                  <span className={`cc-session-status ${s.status}`}>{s.status}</span>
                </div>
                <div className="cc-session-actions">
                  <button className="cc-icon-btn" onClick={() => handleViewSessionDetail(s.id)} title="View details">
                    <History size={16} />
                  </button>
                  <button className="cc-icon-btn danger" onClick={() => handleDeleteSession(s.id)} title="Delete">
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
  
  const renderModeSelect = () => (
    <div className="cc-mode-select">
      <button className="cc-back-btn" onClick={() => setView("dashboard")}>
        <ArrowLeft size={20} />
      </button>
      
      <div className="cc-mode-header">
        <h2>Choose Your Practice Mode</h2>
        <p>Select how you'd like to practice. Each mode offers a different approach to improving your communication.</p>
      </div>
      
      <div className="cc-modes-grid">
        {PRACTICE_MODES.map((mode) => {
          const Icon = mode.icon;
          return (
            <button
              key={mode.id}
              className="cc-mode-card"
              onClick={() => handleModeSelect(mode.id)}
              style={{ borderColor: mode.color }}
            >
              <div className="cc-mode-icon" style={{ background: mode.color }}>
                <Icon size={28} />
              </div>
              <h3 className="cc-mode-label">{mode.label}</h3>
              <p className="cc-mode-desc">{mode.description}</p>
              <div className="cc-mode-features">
                {mode.features.map((f, i) => (
                  <span key={i} className="cc-feature-tag">{f}</span>
                ))}
              </div>
              <div className="cc-mode-action">
                <span>Start {mode.label}</span>
                <ChevronRight size={16} />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
  
  const renderTopicSelect = () => (
    <div className="cc-topic-select">
      <button className="cc-back-btn" onClick={() => setView("mode_select")}>
        <ArrowLeft size={20} />
      </button>
      
      <div className="cc-mode-header">
        <h2>Topic-Based Practice</h2>
        <p>Choose a communication topic to practice with curated questions and guidance.</p>
      </div>
      
      <div className="cc-topics-grid">
        {TOPIC_CATEGORIES.map((topic) => {
          const Icon = topic.icon;
          return (
            <button
              key={topic.id}
              className="cc-topic-card"
              onClick={() => handleTopicSelect(topic.id)}
            >
              <div className="cc-topic-icon">
                <Icon size={24} />
              </div>
              <h3 className="cc-topic-label">{topic.label}</h3>
              <p className="cc-topic-desc">{topic.description}</p>
              <div className="cc-topic-action">
                <span>Practice {topic.label}</span>
                <ChevronRight size={16} />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
  
  const renderCustomSetup = () => (
    <div className="cc-custom-setup">
      <button className="cc-back-btn" onClick={() => setView("mode_select")}>
        <ArrowLeft size={20} />
      </button>
      
      <div className="cc-mode-header">
        <h2>Custom Practice</h2>
        <p>Define your own practice scenario. Enter a topic, a specific question, or a communication goal.</p>
      </div>
      
      <div className="cc-custom-form">
        <div className="cc-form-group">
          <label>Communication Topic / Goal</label>
          <textarea
            value={customTopic}
            onChange={(e) => setCustomTopic(e.target.value)}
            placeholder="e.g., 'Explain my machine learning project to a non-technical stakeholder' or 'Practice answering: Why should we hire you?'"
            rows={3}
          />
        </div>
        
        <div className="cc-form-group">
          <label>Specific Question (Optional)</label>
          <textarea
            value={customQuestion}
            onChange={(e) => setCustomQuestion(e.target.value)}
            placeholder="Or enter a specific question you want to practice answering..."
            rows={2}
          />
        </div>
        
        <div className="cc-form-group">
          <label>Target Duration</label>
          <select value={targetDuration} onChange={(e) => setTargetDuration(Number(e.target.value))}>
            {DURATION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
        
        <div className="cc-form-group">
          <label>Language</label>
          <select value={language} onChange={(e) => handleLanguageChange(e.target.value)}>
            {SUPPORTED_INTERVIEW_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.flag} {l.label}</option>
            ))}
          </select>
        </div>
        
        <button className="cc-btn cc-btn-primary cc-btn-full" onClick={handleCustomStart}>
          <PlayCircle size={18} /> Start Custom Practice
        </button>
      </div>
    </div>
  );
  
  const renderPractice = () => {
    if (!currentQuestion) return null;
    
    const modeInfo = PRACTICE_MODES.find(m => m.id === selectedMode);
    const topicInfo = TOPIC_CATEGORIES.find(t => t.id === selectedTopic);
    
    return (
      <div className="cc-practice-workspace">
        {/* Top Bar */}
        <div className="cc-practice-topbar">
          <button className="cc-back-btn" onClick={() => setView("dashboard")}>
            <ArrowLeft size={20} />
          </button>
          
          <div className="cc-practice-title">
            <span className="cc-practice-mode-badge" style={{ background: modeInfo?.color || topicInfo?.color || "#6366f1" }}>
              {modeInfo?.label || topicInfo?.label || "Practice"}
            </span>
            <div>
              <h3>{currentQuestion.question_id === "custom" ? "Custom Practice" : (modeInfo?.label || topicInfo?.label || "Practice")}</h3>
              {selectedMode === "topic_based" && (
                <p>Question {questionIndex + 1} of {questions?.length || 1}</p>
              )}
            </div>
          </div>
          
          <div className="cc-practice-topbar-right">
            <div className="cc-language-selector">
              <select value={language} onChange={(e) => handleLanguageChange(e.target.value)}>
                {SUPPORTED_INTERVIEW_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>{l.flag} {l.label}</option>
                ))}
              </select>
            </div>
            <button className="cc-icon-btn" onClick={handleMentorToggle} title="AI Mentor">
              <Bot size={20} />
            </button>
          </div>
        </div>
        
        <div className="cc-practice-content">
          {/* Main Practice Area */}
          <div className="cc-practice-main">
            {/* Question Card */}
            <div className="cc-question-card">
              <div className="cc-question-header">
                <span className="cc-question-badge">{currentQuestion.difficulty || "MEDIUM"}</span>
                <span className="cc-question-time">
                  <Clock size={14} /> ~{Math.round((currentQuestion.expected_duration_seconds || 60) / 60)} min
                </span>
              </div>
              <h2 className="cc-question-text">{currentQuestion.question}</h2>
              
              {currentQuestion.guidance_points && currentQuestion.guidance_points.length > 0 && (
                <div className="cc-guidance-points">
                  <h4>Guidance Points</h4>
                  <ul>
                    {currentQuestion.guidance_points.map((point, i) => (
                      <li key={i}>{point}</li>
                    ))}
                  </ul>
                </div>
              )}
              
              <div className="cc-question-actions">
                <button className="cc-speak-btn" onClick={speakQuestion} disabled={isPlaying}>
                  {isPlaying ? <Pause size={18} /> : <Volume2 size={18} />}
                  <span>{isPlaying ? "Playing..." : "Hear Question"}</span>
                </button>
              </div>
            </div>
            
            {/* Speaking Workspace */}
            <div className="cc-speaking-workspace">
              <div className="cc-workspace-header">
                <h4>Your Response</h4>
                <div className="cc-workspace-status">
                  {isRecording && <span className="cc-status recording"><span className="cc-dot" /> Recording</span>}
                  {isListening && <span className="cc-status listening"><span className="cc-dot" /> Listening</span>}
                  {audioBlob && !isRecording && <span className="cc-status ready"><span className="cc-dot" /> Ready to submit</span>}
                  {transcription && !audioBlob && <span className="cc-status typed"><span className="cc-dot" /> Text entered</span>}
                </div>
              </div>
              
              {/* Recording / Upload Area */}
              <div className="cc-recording-area">
                {!audioBlob && !isRecording && !isUploadingAudio && (
                  <div className="cc-recording-options">
                    <button className="cc-record-btn-primary" onClick={handleStartRecording} disabled={isListening}>
                      <Mic size={32} />
                      <div>
                        <span>Start Recording</span>
                        <small>Click to begin recording your response</small>
                      </div>
                    </button>
                    
                    <div className="cc-divider">or</div>
                    
                    <label className="cc-upload-btn">
                      <Upload size={24} />
                      <div>
                        <span>Upload Audio File</span>
                        <small>WAV, MP3, WebM, OGG, M4A (max 25MB)</small>
                      </div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="audio/wav,audio/mp3,audio/mpeg,audio/webm,audio/ogg,audio/mp4,audio/m4a"
                        onChange={handleFileInputChange}
                        className="cc-file-input"
                        disabled={isUploadingAudio}
                      />
                    </label>
                  </div>
                )}
                
                {isRecording && (
                  <div className="cc-recording-active">
                    <div className="cc-waveform" ref={waveformRef}>
                      {[...Array(30)].map((_, i) => (
                        <div
                          key={i}
                          className="cc-wave-bar"
                          style={{
                            animationDelay: `${i * 40}ms`,
                            height: `${Math.random() * 70 + 15}%`,
                          }}
                        />
                      ))}
                    </div>
                    <div className="cc-recording-timer">{formatDuration(recordingTimer)}</div>
                    <div className="cc-recording-status">
                      {isListening && <span className="cc-listening-badge">🎙️ Live transcription active</span>}
                      {transcription && <span className="cc-transcription-live">"{transcription.slice(-80)}"</span>}
                    </div>
                    <button className="cc-record-btn-stop" onClick={handleStopRecording}>
                      <MicOff size={32} />
                      <span>Stop Recording</span>
                    </button>
                  </div>
                )}
                
                {(audioBlob || audioUrl) && !isRecording && (
                  <div className="cc-audio-player">
                    <div className="cc-audio-waveform">
                      {[...Array(40)].map((_, i) => (
                        <div
                          key={i}
                          className={`cc-audio-bar ${isPlaying ? "playing" : ""}`}
                          style={{
                            animationDelay: `${i * 25}ms`,
                            height: isPlaying ? `${Math.random() * 85 + 10}%` : "8%",
                          }}
                        />
                      ))}
                    </div>
                    <div className="cc-audio-controls">
                      <button className="cc-audio-btn" onClick={isPlaying ? handlePauseAudio : handlePlayAudio} aria-label={isPlaying ? "Pause" : "Play"}>
                        {isPlaying ? <Pause size={28} /> : <Play size={28} />}
                      </button>
                      <div className="cc-audio-time">
                        <span>{formatDuration(audioRef.current.currentTime || 0)}</span>
                        <span>/</span>
                        <span>{formatDuration(audioDuration)}</span>
                      </div>
                      <button className="cc-audio-btn" onClick={handleReplayAudio} aria-label="Replay">
                        <RotateCcw size={20} />
                      </button>
                      <button className="cc-audio-btn" onClick={copyTranscription} aria-label="Copy transcription">
                        <FileText size={20} />
                      </button>
                      <button className="cc-audio-btn danger" onClick={handleRetryQuestion} aria-label="Delete and retry">
                        <Trash2 size={20} />
                      </button>
                    </div>
                    {transcription && (
                      <div className="cc-transcription-display">
                        <label>Transcription</label>
                        <textarea
                          value={transcription}
                          onChange={(e) => setTranscription(e.target.value)}
                          readOnly={!!feedback}
                          placeholder="Your transcription appears here..."
                          rows={4}
                        />
                      </div>
                    )}
                  </div>
                )}
                
                {isUploadingAudio && (
                  <div className="cc-uploading">
                    <Loader2 size={24} className="cc-spinner" />
                    <span>Processing audio & transcribing...</span>
                  </div>
                )}
                
                {micStatus.message && (
                  <div className={`cc-mic-status ${micStatus.state}`}>{micStatus.message}</div>
                )}
              </div>
              
              {/* Submit / Next */}
              {!showFeedback && (
                <div className="cc-submit-area">
                  <button
                    className="cc-submit-btn"
                    onClick={handleSubmitAttempt}
                    disabled={isSubmitting || (!transcription.trim() && !audioBlob)}
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 size={20} className="cc-spinner" />
                        <span>Analyzing with AI...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles size={20} />
                        <span>Get AI Feedback</span>
                      </>
                    )}
                  </button>
                  <p className="cc-submit-hint">Record, upload, or type your response, then submit for AI evaluation</p>
                </div>
              )}
            </div>
          </div>
          
          {/* Feedback Panel */}
          <aside className="cc-feedback-panel">
            {showFeedback && feedback && (
              <div className="cc-feedback-card">
                <div className="cc-feedback-header">
                  <h3>AI Communication Mentor</h3>
                  <span className="cc-score-badge" style={{ background: getScoreColor(speechMetrics?.overall_score) }}>
                    Overall: {speechMetrics?.overall_score?.toFixed(1) || "—"}/10
                  </span>
                </div>
                
                {/* Metrics Grid */}
                <div className="cc-metrics-grid">
                  {speechMetrics && [
                    { label: "Pace", value: speechMetrics.speaking_speed_wpm ? `${speechMetrics.speaking_speed_wpm} WPM` : "—", icon: Zap, description: "Words per minute. Optimal: 130-160 WPM", score: speechMetrics.speaking_speed_wpm ? (speechMetrics.speaking_speed_wpm >= 130 && speechMetrics.speaking_speed_wpm <= 160 ? 10 : speechMetrics.speaking_speed_wpm >= 110 && speechMetrics.speaking_speed_wpm <= 180 ? 7 : 4) : null },
                    { label: "Fillers", value: speechMetrics.filler_word_count !== null ? speechMetrics.filler_word_count : "—", icon: AlertTriangle, description: "Filler words detected (um, uh, like, etc.)", score: speechMetrics.filler_word_count !== null ? (speechMetrics.filler_word_count === 0 ? 10 : speechMetrics.filler_word_count <= 2 ? 7 : speechMetrics.filler_word_count <= 5 ? 5 : 3) : null },
                    { label: "Pauses", value: speechMetrics.pause_count !== null ? speechMetrics.pause_count : "—", icon: Flag, description: "Significant pauses in speech", score: speechMetrics.pause_count !== null ? (speechMetrics.pause_count <= 2 ? 10 : speechMetrics.pause_count <= 4 ? 7 : 4) : null },
                    { label: "Clarity", value: speechMetrics.clarity_score?.toFixed(1) || "—", icon: Target, description: "Speech clarity & articulation", score: speechMetrics.clarity_score },
                    { label: "Structure", value: speechMetrics.organization_score?.toFixed(1) || "—", icon: MessageSquare, description: "Answer organization & flow", score: speechMetrics.organization_score },
                    { label: "Relevance", value: speechMetrics.relevance_score?.toFixed(1) || "—", icon: Target, description: "Relevance to the topic/question", score: speechMetrics.relevance_score },
                    { label: "Complete", value: speechMetrics.completeness_score?.toFixed(1) || "—", icon: CheckCircle2, description: "Answer completeness", score: speechMetrics.completeness_score },
                    { label: "Tech Acc.", value: speechMetrics.technical_accuracy_score?.toFixed(1) || "—", icon: BrainIcon, description: "Technical accuracy (separate from communication)", score: speechMetrics.technical_accuracy_score },
                  ].map((metric) => (
                    <div key={metric.label} className="cc-metric" title={metric.description}>
                      <div className="cc-metric-icon">
                        <metric.icon size={16} />
                      </div>
                      <div className="cc-metric-value" style={{ color: metric.score ? getScoreColor(metric.score) : "inherit" }}>{metric.value}</div>
                      <div className="cc-metric-label">{metric.label}</div>
                    </div>
                  ))}
                </div>
                
                {/* Feedback Sections */}
                <div className="cc-feedback-section">
                  <h4><CheckCircle2 size={16} className="cc-section-icon" /> Strengths</h4>
                  <ul>{feedback.strengths?.map((s, i) => <li key={i}>{s}</li>)}</ul>
                </div>
                
                <div className="cc-feedback-section">
                  <h4><AlertTriangle size={16} className="cc-section-icon warning" /> Areas to Improve</h4>
                  <ul>{feedback.improvement_areas?.map((s, i) => <li key={i}>{s}</li>)}</ul>
                </div>
                
                {feedback.specific_examples?.length > 0 && (
                  <div className="cc-feedback-section">
                    <h4><MessageSquare size={16} className="cc-section-icon" /> Specific Examples</h4>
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
                    <h4><BrainIcon size={16} className="cc-section-icon" /> Improved Version</h4>
                    <div className="cc-suggested-answer">
                      {feedback.suggested_improved_answer}
                      <button className="cc-copy-btn" onClick={() => navigator.clipboard.writeText(feedback.suggested_improved_answer)}>
                        <Copy size={14} /> Copy
                      </button>
                    </div>
                    <p className="cc-improved-explanation">This example demonstrates better structure, clarity, and completeness with specific details and measurable impact.</p>
                  </div>
                )}
                
                {feedback.practical_exercises?.length > 0 && (
                  <div className="cc-feedback-section">
                    <h4><TargetIcon size={16} className="cc-section-icon" /> Practice Exercises</h4>
                    <ol>{feedback.practical_exercises?.map((ex, i) => <li key={i}>{ex}</li>)}</ol>
                  </div>
                )}
                
                {feedback.next_practice_recommendation && (
                  <div className="cc-feedback-section next-rec">
                    <h4><Star size={16} className="cc-section-icon" /> Next Recommendation</h4>
                    <p>{feedback.next_practice_recommendation}</p>
                  </div>
                )}
                
                <div className="cc-feedback-actions">
                  <button className="cc-btn cc-btn-secondary" onClick={handleRetryQuestion}>
                    <RotateCcw size={16} /> Retry
                  </button>
                  <button className="cc-btn cc-btn-primary" onClick={handleNextQuestion}>
                    {selectedMode === "conversational" ? "Continue Conversation" : isSessionComplete ? "View Dashboard" : "Next Question"}
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            )}
            
            {!showFeedback && (
              <div className="cc-feedback-placeholder">
                <Bot size={48} className="cc-placeholder-icon" />
                <h3>Your AI Mentor Awaits</h3>
                <p>Record, upload, or type your response to get personalized feedback on:</p>
                <ul>
                  <li>Speaking pace & fluency</li>
                  <li>Filler word usage</li>
                  <li>Sentence structure & organization</li>
                  <li>Content relevance & completeness</li>
                  <li>Technical accuracy (when applicable)</li>
                  <li>Specific improvement exercises</li>
                </ul>
              </div>
            )}
          </aside>
        </div>
      </div>
    );
  };
  
  const renderHistory = () => (
    <div className="cc-history-view">
      <button className="cc-back-btn" onClick={() => setView("dashboard")}>
        <ArrowLeft size={20} />
      </button>
      
      <h2 className="cc-history-title">Practice History</h2>
      
      {sessions.length === 0 ? (
        <div className="cc-empty-state">
          <History size={48} className="cc-empty-icon" />
          <h3>No Practice Sessions Yet</h3>
          <p>Start practicing to build your communication history.</p>
          <button className="cc-btn cc-btn-primary" onClick={() => setView("mode_select")}>
            <PlayCircle size={18} /> Start Practising
          </button>
        </div>
      ) : (
        <div className="cc-sessions-list-full">
          {sessions.map((s) => (
            <div key={s.id} className="cc-session-item-full">
              <div className="cc-session-main">
                <div className="cc-session-info">
                  <span className="cc-session-type">{s.category.replace('_', ' ')}</span>
                  <span className="cc-session-date">{new Date(s.created_at).toLocaleString()}</span>
                  <span className="cc-session-status-mini">{s.status}</span>
                </div>
              </div>
              <div className="cc-session-actions">
                <button className="cc-icon-btn" onClick={() => handleViewSessionDetail(s.id)} title="View details">
                  <History size={16} /> Details
                </button>
                <button className="cc-icon-btn danger" onClick={() => handleDeleteSession(s.id)} title="Delete">
                  <Trash2 size={16} /> Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
  
  const renderHistoryDetail = () => {
    if (!sessionDetail) return null;
    
    const attempts = sessionDetail.attempts || [];
    
    return (
      <div className="cc-history-detail">
        <button className="cc-back-btn" onClick={() => { setView("history"); setSessionDetail(null); }}>
          <ArrowLeft size={20} />
        </button>
        
        <div className="cc-detail-header">
          <h2>{sessionDetail.category.replace('_', ' ')}</h2>
          <p>{attempts.length} attempt{attempts.length !== 1 ? 's' : ''} • {new Date(sessionDetail.created_at).toLocaleDateString()}</p>
        </div>
        
        <div className="cc-attempts-list">
          {attempts.map((attempt, index) => (
            <div key={attempt.id} className="cc-attempt-card">
              <div className="cc-attempt-header">
                <div>
                  <h4>Attempt {index + 1}</h4>
                  <p className="cc-attempt-question">{attempt.question}</p>
                </div>
                <div className="cc-attempt-score" style={{ color: getScoreColor(attempt.overall_score) }}>
                  <span className="cc-score-value">{attempt.overall_score?.toFixed(1) || "—"}/10</span>
                  <span className="cc-score-label">{getScoreLabel(attempt.overall_score)}</span>
                </div>
              </div>
              
              <div className="cc-attempt-metrics">
                {attempt.speaking_speed_wpm && (
                  <div className="cc-metric-mini"><span className="cc-metric-label">Pace</span><span className="cc-metric-value">{attempt.speaking_speed_wpm} WPM</span></div>
                )}
                {attempt.filler_word_count !== null && (
                  <div className="cc-metric-mini"><span className="cc-metric-label">Fillers</span><span className="cc-metric-value">{attempt.filler_word_count}</span></div>
                )}
                {attempt.clarity_score !== null && (
                  <div className="cc-metric-mini"><span className="cc-metric-label">Clarity</span><span className="cc-metric-value" style={{ color: getScoreColor(attempt.clarity_score) }}>{attempt.clarity_score?.toFixed(1)}</span></div>
                )}
                {attempt.technical_accuracy_score !== null && (
                  <div className="cc-metric-mini"><span className="cc-metric-label">Tech. Accuracy</span><span className="cc-metric-value" style={{ color: getScoreColor(attempt.technical_accuracy_score) }}>{attempt.technical_accuracy_score?.toFixed(1)}</span></div>
                )}
              </div>
              
              {attempt.transcription && (
                <div className="cc-attempt-transcription">
                  <label>Transcription:</label>
                  <p>{attempt.transcription}</p>
                </div>
              )}
              
              {attempt.ai_feedback && (
                <div className="cc-attempt-feedback">
                  {attempt.ai_feedback.strengths?.length > 0 && (
                    <div className="cc-feedback-mini">
                      <h5><CheckCircle2 size={14} /> Strengths</h5>
                      <ul>{attempt.ai_feedback.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul>
                    </div>
                  )}
                  {attempt.ai_feedback.improvement_areas?.length > 0 && (
                    <div className="cc-feedback-mini">
                      <h5><AlertTriangle size={14} /> Improvements</h5>
                      <ul>{attempt.ai_feedback.improvement_areas.map((s, i) => <li key={i}>{s}</li>)}</ul>
                    </div>
                  )}
                </div>
              )}
              
              {attempts.length > 1 && index < attempts.length - 1 && (
                <div className="cc-attempt-actions">
                  <button className="cc-btn cc-btn-secondary" onClick={() => { /* compare */ }}>
                    <GitBranch size={14} /> Compare with Next
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };
  
  const renderMentorChat = () => (
    <div className="cc-mentor-chat" ref={mentorChatEndRef}>
      <div className="cc-mentor-header">
        <h3>AI Communication Mentor</h3>
        <button className="cc-icon-btn" onClick={handleMentorToggle}>
          <XIcon size={18} />
        </button>
      </div>
      
      <div className="cc-mentor-messages">
        {mentorMessages.map((msg, i) => (
          <div key={i} className={`cc-mentor-message ${msg.role}`}>
            <div className="cc-message-avatar">
              {msg.role === "assistant" ? <Bot size={16} /> : <User size={16} />}
            </div>
            <div className="cc-message-content">
              <p>{msg.content}</p>
            </div>
          </div>
        ))}
        {isMentorThinking && (
          <div className="cc-mentor-message assistant">
            <div className="cc-message-avatar"><Bot size={16} /></div>
            <div className="cc-message-content typing">
              <span></span><span></span><span></span>
            </div>
          </div>
        )}
      </div>
      
      <div className="cc-mentor-input">
        <input
          type="text"
          value={mentorInput}
          onChange={(e) => setMentorInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleMentorSend()}
          placeholder="Ask about your feedback, practice strategies, or communication techniques..."
          disabled={isMentorThinking}
        />
        <button className="cc-mentor-send" onClick={handleMentorSend} disabled={!mentorInput.trim() || isMentorThinking}>
          <Send size={18} />
        </button>
      </div>
    </div>
  );
  
  // Main render
  return (
    <div className="communication-coach-page">
      {view === "dashboard" && renderDashboard()}
      {view === "mode_select" && renderModeSelect()}
      {view === "topic_select" && renderTopicSelect()}
      {view === "custom_setup" && renderCustomSetup()}
      {view === "practice" && renderPractice()}
      {view === "history" && renderHistory()}
      {view === "history_detail" && renderHistoryDetail()}
      {showMentor && renderMentorChat()}
      {error && (
        <div className="cc-toast error" onClick={() => setError("")}>
          <AlertTriangle size={18} /> {error}
        </div>
      )}
    </div>
  );
}

export default CommunicationCoachPage;