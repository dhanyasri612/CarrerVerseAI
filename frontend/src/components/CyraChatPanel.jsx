import React, { useEffect, useRef, useState } from "react";
import { Loader2, MessageSquare, Send, Sparkles } from "lucide-react";
import CyraMascot from "./CyraMascot";
import * as careerService from "../services/careerService";

const QUICK_ACTIONS = [
  { id: "teach", label: "Teach me this", primary: true },
  { id: "hint", label: "Give me a hint" },
  { id: "explain_question", label: "Explain the question" },
  { id: "constraints", label: "Explain constraints" },
  { id: "approach", label: "Discuss my approach" },
  { id: "example", label: "Give me an example" },
  { id: "clarify", label: "Clarify a concept" },
];

const DEFAULT_WELCOME = {
  sender: "cyra",
  text: "Hello! I am Cyra, your AI interview assistant. Ask for progressive hints, constraints, examples, or concept clarifications without affecting your official score.",
};

export default function CyraChatPanel({
  sessionId = null,
  questionText = "",
  interviewMode = "dsa",
  interviewStage = "",
  programmingLanguage = "",
  role = "Software Engineer",
  selectedLanguage = "en",
  candidateAnswer = "",
  codeSnippet = "",
  executionOutput = "",
  feedbackSummary = "",
  isCodingLayout = false,
  renderMarkdownHtml = (t) => t,
  onSelectTeachLesson = () => {},
  speakText = null,
  hintsList = [],
}) {
  const storageKey = sessionId ? `cv_cyra_chat_${sessionId}` : null;

  const [messages, setMessages] = useState(() => {
    if (storageKey) {
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {}
    }
    return [DEFAULT_WELCOME];
  });
  const [input, setInput] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [onlineStatus, setOnlineStatus] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const threadRef = useRef(null);
  const loadedSessionRef = useRef(null);

  useEffect(() => {
    const onOnline = () => setOnlineStatus(true);
    const onOffline = () => setOnlineStatus(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // Load session-linked persisted chat history on mount / session switch
  useEffect(() => {
    if (!sessionId || loadedSessionRef.current === sessionId) return;
    loadedSessionRef.current = sessionId;

    if (!Object.prototype.hasOwnProperty.call(careerService, "getCyraChatHistory")) return;
    careerService
      .getCyraChatHistory(sessionId)
      .then((res) => {
        if (Array.isArray(res?.messages) && res.messages.length > 0) {
          setMessages(res.messages);
        }
      })
      .catch(() => {});
  }, [sessionId]);

  useEffect(() => {
    if (storageKey && messages.length > 0) {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)));
      } catch {}
    }
  }, [storageKey, messages]);

  useEffect(() => {
    if (threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
  }, [messages, isThinking]);

  const dispatchChatRequest = async (promptText, actionType) => {
    const nextMessages = [...messages, { sender: "user", text: promptText, action_type: actionType }];
    setMessages(nextMessages);
    setIsThinking(true);

    try {
      const resp = await careerService.chatWithCyra({
        message: promptText,
        current_question: questionText || "",
        candidate_answer: !isCodingLayout ? candidateAnswer || undefined : undefined,
        candidate_code: isCodingLayout ? codeSnippet || "" : "",
        execution_output: executionOutput || undefined,
        evaluation_summary: feedbackSummary || undefined,
        programming_language: isCodingLayout ? programmingLanguage || undefined : undefined,
        interview_mode: interviewMode,
        interview_stage: interviewStage,
        session_id: sessionId || undefined,
        teaching_mode: actionType === "teach",
        action_type: actionType,
        chat_history: nextMessages.slice(-6).map((m) => ({ sender: m.sender, text: m.text })),
        role,
        language: selectedLanguage,
      });

      const reply =
        resp?.reply ||
        resp?.response ||
        hintsList[0] ||
        "Break the problem into core invariants and analyze edge cases before implementing.";
      setMessages((prev) => [...prev, { sender: "cyra", text: reply, action_type: actionType }]);
      if (actionType === "teach") onSelectTeachLesson(reply);
      if (typeof speakText === "function") speakText(reply);
    } catch (_err) {
      const fallbackReply =
        actionType === "teach"
          ? "**Core Mental Model**: Break the problem down step by step, verify edge cases, and justify your trade-offs clearly."
          : hintsList[0] ||
            "Cyra chat could not reach the AI service right now. Double-check your constraints and try again shortly.";
      setMessages((prev) => [...prev, { sender: "cyra", text: fallbackReply, action_type: actionType }]);
      if (actionType === "teach") onSelectTeachLesson(fallbackReply);
    } finally {
      setIsThinking(false);
    }
  };

  const handleQuickAction = (actionType) => {
    if (isThinking) return;
    const prompts = {
      teach: "Please teach me the core concepts, intuition, and framework for answering this question.",
      hint: "Give me a progressive hint without revealing the complete solution.",
      explain_question: "Can you rephrase what this interview question is asking and what the interviewer looks for?",
      constraints: "Can you explain the constraints, edge cases, and boundary conditions here?",
      approach: "Can we discuss my current approach and its trade-offs without grading my final answer?",
      example: "Could you walk me through a concise example to illustrate the key idea?",
      clarify: "Can you clarify the key underlying concept or terminology needed for this question?",
    };
    dispatchChatRequest(prompts[actionType] || prompts.clarify, actionType);
  };

  const handleSubmit = (e) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isThinking) return;
    setInput("");
    dispatchChatRequest(trimmed, "chat");
  };

  return (
    <div className="iv-studio-panel iv-cyra-chat-card" data-testid="cyra-chat-panel">
      {/* Header */}
      <div className="iv-cyra-chat-header">
        <div style={{ display: "flex", alignItems: "center", gap: "9px" }}>
          <div className="iv-cyra-chat-avatar-badge" aria-hidden="true">
            <CyraMascot size={26} isSpeaking={isThinking} />
          </div>
          <div>
            <div style={{ fontSize: "0.88rem", fontWeight: 800, color: "var(--ivs-text)", display: "flex", alignItems: "center", gap: "6px" }}>
              <MessageSquare size={14} color="var(--ivs-accent)" />
              <span>Chat with Cyra</span>
            </div>
            <div style={{ fontSize: "0.69rem", color: "var(--ivs-text-faint)" }}>
              Separate AI study helper · Does not affect score
            </div>
          </div>
        </div>

        <span
          className={`iv-studio-status-chip ${isThinking ? "accent" : onlineStatus ? "success" : "warn"}`}
          data-testid="cyra-availability-indicator"
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background: isThinking
                ? "var(--ivs-accent)"
                : onlineStatus
                ? "var(--ivs-success)"
                : "var(--ivs-warning)",
            }}
          />
          {isThinking ? "Thinking…" : onlineStatus ? "Online" : "Offline"}
        </span>
      </div>

      {/* Scrollable Conversation History */}
      <div ref={threadRef} className="iv-studio-chat-thread" data-testid="cyra-chat-thread">
        {messages.map((msg, idx) => (
          <div key={idx} className={`iv-studio-chat-row ${msg.sender === "user" ? "user" : "cyra"}`}>
            {msg.sender === "cyra" && (
              <span className="iv-studio-chat-avatar" aria-hidden="true">
                <CyraMascot size={18} />
              </span>
            )}
            <div
              className={`iv-studio-chat-bubble ${msg.sender === "user" ? "user" : "cyra"}`}
              dangerouslySetInnerHTML={{ __html: renderMarkdownHtml(msg.text) }}
            />
          </div>
        ))}
        {isThinking && (
          <div className="iv-studio-chat-row cyra" data-testid="cyra-typing-indicator">
            <span className="iv-studio-chat-avatar" aria-hidden="true">
              <Loader2 size={13} className="animate-spin" />
            </span>
            <div className="iv-studio-chat-bubble cyra" style={{ fontStyle: "italic", color: "var(--ivs-text-faint)" }}>
              Cyra is formulating guidance…
            </div>
          </div>
        )}
      </div>

      {/* 7 Quick Actions */}
      <div className="iv-studio-chips" role="group" aria-label="Cyra quick actions">
        {QUICK_ACTIONS.map((qa) => (
          <button
            key={qa.id}
            type="button"
            disabled={isThinking}
            className={`iv-studio-chip ${qa.primary ? "primary" : ""}`}
            onClick={() => handleQuickAction(qa.id)}
            data-testid={`cyra-action-${qa.id}`}
          >
            {qa.primary && <Sparkles size={11} />}
            <span>{qa.label}</span>
          </button>
        ))}
      </div>

      {/* Input & Send */}
      <form onSubmit={handleSubmit} className="iv-studio-chat-form">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Cyra a question, hint, or concept…"
          className="iv-studio-chat-input"
          aria-label="Message Cyra"
        />
        <button
          type="submit"
          className="iv-studio-send-btn"
          disabled={isThinking || !input.trim()}
          aria-label="Send message"
          data-testid="cyra-chat-send-btn"
        >
          <Send size={13} />
        </button>
      </form>
    </div>
  );
}
