import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Bot,
  Code2,
  Compass,
  Loader2,
  MessageSquarePlus,
  PanelRightClose,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import CyraMarkdownMessage from "../github/CyraMarkdownMessage";
import { ErrorState } from "../AsyncState";
import {
  getApiError,
  getMentorHistory,
  sendMentorMessage,
} from "../../services/projectBuilderService";

const MENTOR_MODES = [
  { value: "guidance", label: "Guidance" },
  { value: "debug", label: "Debug" },
  { value: "architecture", label: "Architecture" },
  { value: "technology", label: "Tech Stack" },
];

const PROGRESSIVE_CHIPS = [
  { depth: "detailed", label: "Explain in detail", prompt: "Explain the reasoning and underlying mechanics in greater detail." },
  { depth: "example", label: "Show practical example", prompt: "Show a concrete practical example applied to this project." },
  { depth: "code", label: "Show code", prompt: "Show a focused illustrative code snippet for this step." },
  { depth: "alternatives", label: "Explain alternatives", prompt: "Compare realistic engineering alternatives and when to pick each." },
  { depth: "tradeoffs", label: "Explain trade-offs", prompt: "Explain the reliability, latency, and complexity trade-offs here." },
  { depth: "next_step", label: "Continue to next step", prompt: "What is the exact next step I should implement and verify?" },
];

export default function ProjectMentorTab({
  project,
  activeSectionLabel = null,
  onToggleCollapse = null,
  onMentorInteraction,
  onCloseMobile,
  fullWorkspace = false,
  initialPrompt = "",
  onInitialPromptConsumed,
  className = "",
}) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState(null);

  const [mode, setMode] = useState("guidance");
  const [prompt, setPrompt] = useState("");
  const [showCodeBox, setShowCodeBox] = useState(false);
  const [codeSnippet, setCodeSnippet] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [sendError, setSendError] = useState(null);
  const [lastFailedPayload, setLastFailedPayload] = useState(null);
  const [projectStage, setProjectStage] = useState(null);
  const [studentLevel, setStudentLevel] = useState(null);
  const [nextStepSuggestions, setNextStepSuggestions] = useState([]);
  const feedEndRef = useRef(null);

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      setPrompt(initialPrompt);
      if (onInitialPromptConsumed) onInitialPromptConsumed();
    }
  }, [initialPrompt, onInitialPromptConsumed]);

  const contextMeta = useMemo(() => {
    const milestones = project?.milestones || [];
    const activeMilestone =
      milestones.find((m) => m.status === "in_progress") ||
      milestones.find((m) => m.status !== "completed") ||
      null;
    const allTasks = milestones.flatMap((m) => m.tasks || []);
    const nextPendingTask =
      allTasks.find((t) => t.status === "in_progress") ||
      allTasks.find((t) => t.status === "todo") ||
      null;
    const blockedCount = allTasks.filter((t) => t.status === "blocked").length;
    const pendingCount = allTasks.filter((t) => t.status !== "done").length;
    const doneCount = allTasks.filter((t) => t.status === "done").length;
    const progress = project?.progress || {};

    let inferredStage = projectStage;
    if (!inferredStage) {
      if (project?.status === "completed") inferredStage = "Portfolio preparation";
      else if (blockedCount > 0 || (project?.blockers || []).length > 0) inferredStage = "Debugging";
      else if (!project?.latest_plan) inferredStage = "Scope definition";
      else if (doneCount === 0) inferredStage = "Architecture design";
      else inferredStage = "Feature implementation";
    }

    return {
      planVersion: project?.latest_plan?.version || null,
      activeMilestone,
      nextPendingTask,
      pendingCount,
      doneCount,
      blockedCount,
      reviewsCount: progress.github_reviews_count || 0,
      inferredStage,
      level: studentLevel || project?.difficulty || "intermediate",
    };
  }, [project, projectStage, studentLevel]);

  const loadHistory = useCallback(
    async (convId = null) => {
      setLoadingHistory(true);
      setHistoryError(null);
      try {
        const data = await getMentorHistory(project.id, convId);
        const convList = Array.isArray(data?.conversations) ? data.conversations : [];
        const msgList = Array.isArray(data?.messages) ? data.messages : [];
        setConversations(convList);
        if (convId) {
          setMessages(msgList);
        } else if (convList.length > 0) {
          const latestId = convList[0].id;
          setActiveConvId(latestId);
          setMessages(msgList.filter((m) => m.conversation_id === latestId));
        } else {
          setActiveConvId(null);
          setMessages([]);
        }
      } catch (err) {
        setHistoryError(getApiError(err, "Unable to load mentor history."));
      } finally {
        setLoadingHistory(false);
      }
    },
    [project.id]
  );

  useEffect(() => {
    setProjectStage(null);
    setStudentLevel(null);
    setNextStepSuggestions([]);
    loadHistory(null);
  }, [loadHistory]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const submitMentorTurn = async (payloadOverride = null) => {
    if (sendingRef.current) return;
    const body = payloadOverride || {
      message: prompt.trim(),
      mode,
      response_depth: "concise",
      conversation_id: activeConvId || null,
      code_snippet: codeSnippet.trim() || null,
      error_message: errorMessage.trim() || null,
      language: "en",
    };
    if (!body.response_depth) body.response_depth = "concise";
    if (!body.message) return;

    sendingRef.current = true;
    setSending(true);
    setSendError(null);
    setLastFailedPayload(null);

    const tempId = `tmp-${Date.now()}`;
    if (!payloadOverride) setPrompt("");
    setMessages((prev) => [
      ...prev,
      {
        id: tempId,
        role: "user",
        mode: body.mode,
        content: body.message,
        created_at: new Date().toISOString(),
      },
    ]);

    try {
      const res = await sendMentorMessage(project.id, body);
      setActiveConvId(res.conversation_id);
      if (res.project_stage) setProjectStage(res.project_stage);
      if (res.student_level) setStudentLevel(res.student_level);
      if (Array.isArray(res.next_step_suggestions)) {
        setNextStepSuggestions(res.next_step_suggestions);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: res.message_id,
          conversation_id: res.conversation_id,
          role: "assistant",
          mode: res.mode,
          content: res.assistant_message,
          evidence_references: res.evidence_references || [],
          limitations: res.limitations || [],
          created_at: new Date().toISOString(),
        },
      ]);
      getMentorHistory(project.id, res.conversation_id)
        .then((hist) => {
          if (Array.isArray(hist?.conversations)) setConversations(hist.conversations);
        })
        .catch(() => {});
      if (onMentorInteraction) onMentorInteraction();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setSendError(getApiError(err, "Mentor request failed. Please retry."));
      setLastFailedPayload(body);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const quickActions = useMemo(
    () => [
      {
        label: activeSectionLabel
          ? `Explain "${activeSectionLabel}" concepts concisely`
          : "Explain project architecture concisely",
        mode: "architecture",
        prompt: activeSectionLabel
          ? `Give me a concise mental model for "${activeSectionLabel}" in ${project.title}. Why does it matter here?`
          : `Explain the architecture and key boundaries of ${project.title}.`,
      },
      {
        label: "Guide my next implementation task",
        mode: "guidance",
        prompt: contextMeta.nextPendingTask
          ? `Guide me step-by-step on implementing "${contextMeta.nextPendingTask.title}" without writing the full project.`
          : `What is the cleanest next implementation step for ${project.title}?`,
      },
      {
        label: "Compare stack trade-offs & pitfalls",
        mode: "technology",
        prompt: `Why does ${(project.tech_stack || []).join(", ") || "this stack"} fit ${project.title}, and what alternatives exist?`,
      },
      {
        label: "Debug a code or runtime issue",
        mode: "debug",
        openDebugDrawer: true,
        prompt: "Help me diagnose a bug in my current implementation step.",
      },
      {
        label: "Review testing & edge-case checklist",
        mode: "architecture",
        prompt: `Which edge cases and tests matter most before shipping ${project.title}?`,
      },
      {
        label: "Plan milestone & portfolio narrative",
        mode: "guidance",
        prompt: `With ${contextMeta.doneCount} tasks done and ${contextMeta.pendingCount} pending, what should I focus on next?`,
      },
    ],
    [project.title, project.tech_stack, contextMeta, activeSectionLabel]
  );

  const handleQuickAction = (action) => {
    setMode(action.mode);
    if (action.openDebugDrawer && !codeSnippet.trim() && !errorMessage.trim()) {
      setShowCodeBox(true);
      setPrompt(action.prompt);
      return;
    }
    submitMentorTurn({
      message: action.prompt,
      mode: action.mode,
      response_depth: "concise",
      conversation_id: activeConvId || null,
      code_snippet: codeSnippet.trim() || null,
      error_message: errorMessage.trim() || null,
      language: "en",
    });
  };

  const handleProgressiveExpand = (chip) => {
    submitMentorTurn({
      message: chip.prompt,
      mode,
      response_depth: chip.depth,
      conversation_id: activeConvId || null,
      code_snippet: codeSnippet.trim() || null,
      error_message: errorMessage.trim() || null,
      language: "en",
    });
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitMentorTurn(null);
    }
  };

  const wrapperClass = fullWorkspace
    ? `cvpb-mentor-full ${className}`
    : `cvpb-mentor-pane ${className}`;

  return (
    <aside className={wrapperClass} aria-label="AI Project Mentor" data-testid="pb-mentor-tab">
      {/* Header + Context Strip */}
      <div className="cvpb-mentor-head">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
            <Bot size={16} color="var(--pb-accent)" />
            <strong style={{ fontSize: "0.94rem" }}>AI Engineering Mentor</strong>
            <span className="cvpb-badge violet" data-testid="pb-mentor-stage-badge">
              Stage: {contextMeta.inferredStage}
            </span>
            <span className="cvpb-badge">Level: {contextMeta.level}</span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              className="cvpb-btn-secondary"
              style={{ padding: "4px 9px", fontSize: "0.75rem" }}
              onClick={() => {
                setActiveConvId(null);
                setMessages([]);
              }}
              data-testid="pb-mentor-new-thread"
            >
              <MessageSquarePlus size={13} /> New Thread
            </button>
            {onToggleCollapse && !fullWorkspace && (
              <button
                type="button"
                className="cvpb-btn-secondary"
                style={{ padding: "4px 7px" }}
                onClick={onToggleCollapse}
                title="Collapse Mentor Panel"
                aria-label="Collapse AI Engineering Mentor"
                data-testid="pb-mentor-collapse-btn"
              >
                <PanelRightClose size={14} />
              </button>
            )}
            {onCloseMobile && !fullWorkspace && (
              <button
                type="button"
                className="cvpb-btn-secondary cvpb-mobile-only"
                style={{ padding: "4px 7px" }}
                onClick={onCloseMobile}
                aria-label="Close Mentor Drawer"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Live Grounded Context Strip */}
        <div className="cvpb-mentor-context-strip">
          {activeSectionLabel && (
            <span className="cvpb-badge cyan" data-testid="pb-mentor-section-badge">
              Section: {activeSectionLabel}
            </span>
          )}
          {contextMeta.planVersion && (
            <span className="cvpb-badge info">Plan v{contextMeta.planVersion}</span>
          )}
          {contextMeta.activeMilestone && (
            <span className="cvpb-badge" title={contextMeta.activeMilestone.title}>
              Milestone: {contextMeta.activeMilestone.title.slice(0, 32)}
            </span>
          )}
          <span className="cvpb-badge">
            Tasks: {contextMeta.doneCount}/{contextMeta.doneCount + contextMeta.pendingCount}
          </span>
          {contextMeta.reviewsCount > 0 && (
            <span className="cvpb-badge success">
              GitHub Reviews: {contextMeta.reviewsCount}
            </span>
          )}
        </div>

        {/* Mode + Conversation Selector */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div className="cvpb-segmented" role="group" aria-label="Mentor Mode">
            {MENTOR_MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                className={`cvpb-seg-btn ${mode === m.value ? "active" : ""}`}
                style={{ fontSize: "0.73rem", padding: "3px 9px" }}
                onClick={() => setMode(m.value)}
                data-testid={`pb-mentor-mode-${m.value}`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {conversations.length > 0 && (
            <select
              className="cvpb-select"
              style={{ width: "auto", maxWidth: 210, padding: "4px 8px", fontSize: "0.74rem" }}
              value={activeConvId || ""}
              onChange={(e) => {
                const nextId = e.target.value || null;
                setActiveConvId(nextId);
                if (nextId) loadHistory(nextId);
                else setMessages([]);
              }}
              aria-label="Mentor Thread History"
            >
              <option value="">Active New Thread</option>
              {conversations.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.message_count})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Messages Feed */}
      <div className="cvpb-mentor-scroll">
        <div className={fullWorkspace ? "cvpb-mentor-reading-col" : undefined}>
          {historyError ? (
            <ErrorState message={historyError} onRetry={() => loadHistory(activeConvId)} />
          ) : loadingHistory ? (
            <div style={{ fontSize: "0.82rem", color: "var(--cv-text-muted)" }}>
              Loading project mentor context...
            </div>
          ) : messages.length === 0 ? (
            <div className="cvpb-mentor-welcome" data-testid="pb-mentor-welcome">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Compass size={16} color="var(--pb-accent)" />
                <strong style={{ fontSize: "0.94rem" }}>Engineering Mentor Ready — {project.title}</strong>
              </div>
              <div style={{ fontSize: "0.82rem", color: "var(--cv-text-muted)", lineHeight: 1.5 }}>
                Currently in <strong>{contextMeta.inferredStage}</strong> ({contextMeta.level} pace).
                {contextMeta.nextPendingTask
                  ? ` Next unblocked step: "${contextMeta.nextPendingTask.title}".`
                  : " Ask about architecture trade-offs, debugging errors, or your next milestone."}
              </div>

              <div className="cvpb-quick-actions" style={{ marginTop: 4 }}>
                {quickActions.map((act, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="cvpb-quick-btn"
                    onClick={() => handleQuickAction(act)}
                    data-testid={`pb-mentor-quick-${idx}`}
                  >
                    <span style={{ textAlign: "left" }}>{act.label}</span>
                    <ArrowUpRight size={13} style={{ flexShrink: 0 }} />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, mIdx) => {
              const ts = msg.created_at
                ? new Date(msg.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                : null;
              const isLatestAssistant =
                msg.role === "assistant" && mIdx === messages.length - 1 && !sending;
              return (
                <div
                  key={msg.id}
                  className={`cvpb-msg-bubble ${msg.role}`}
                  data-testid={`pb-mentor-msg-${msg.role}`}
                >
                  {msg.role === "user" ? (
                    <div>
                      <div style={{ whiteSpace: "pre-wrap" }}>{msg.content}</div>
                      {ts && (
                        <div style={{ fontSize: "0.65rem", opacity: 0.8, marginTop: 3, textAlign: "right" }}>
                          {ts}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div>
                      <CyraMarkdownMessage content={msg.content} isDark={isDark} />
                      {ts && (
                        <div style={{ fontSize: "0.65rem", color: "var(--cv-text-faint)", marginTop: 5 }}>
                          Mentor · {msg.mode} · {ts}
                        </div>
                      )}
                      {isLatestAssistant && (
                        <div className="cvpb-expand-chips" data-testid="pb-mentor-expand-chips">
                          {PROGRESSIVE_CHIPS.map((chip) => (
                            <button
                              key={chip.depth}
                              type="button"
                              className="cvpb-expand-chip"
                              onClick={() => handleProgressiveExpand(chip)}
                              data-testid={`pb-mentor-expand-${chip.depth}`}
                            >
                              {chip.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {nextStepSuggestions.length > 0 && !sending && (
            <div className="cvpb-next-steps-strip" data-testid="pb-mentor-next-steps">
              <div className="cvpb-field-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <Sparkles size={12} color="var(--pb-accent)" /> Grounded Next Steps
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {nextStepSuggestions.map((step, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="cvpb-btn-secondary"
                    style={{ fontSize: "0.75rem", padding: "5px 9px", whiteSpace: "normal", textAlign: "left" }}
                    onClick={() => setPrompt(`Help me execute this next step: ${step}`)}
                  >
                    {step}
                  </button>
                ))}
              </div>
            </div>
          )}

          {sending && (
            <div className="cvpb-msg-bubble assistant" data-testid="pb-mentor-loading">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "var(--cv-text-muted)", fontSize: "0.82rem" }}>
                <Loader2 size={14} className="spin" /> Reviewing project stage, tasks, and engineering context...
              </span>
            </div>
          )}
          <div ref={feedEndRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="cvpb-mentor-composer">
        <div className={fullWorkspace ? "cvpb-mentor-reading-col" : undefined} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {sendError && (
            <div
              className="cvpb-badge danger"
              style={{ padding: "8px 10px", borderRadius: 8, justifyContent: "space-between", width: "100%" }}
              role="alert"
              data-testid="pb-mentor-error"
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "normal" }}>
                <AlertCircle size={14} /> {sendError}
              </span>
              {lastFailedPayload && (
                <button
                  type="button"
                  className="cvpb-btn-secondary"
                  style={{ padding: "3px 8px", fontSize: "0.74rem" }}
                  onClick={() => submitMentorTurn(lastFailedPayload)}
                  data-testid="pb-mentor-retry"
                >
                  <RotateCcw size={12} /> Retry
                </button>
              )}
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <button
              type="button"
              className="cvpb-btn-secondary"
              style={{ fontSize: "0.74rem", padding: "4px 9px" }}
              onClick={() => setShowCodeBox((v) => !v)}
              data-testid="pb-mentor-toggle-code"
            >
              <Code2 size={13} /> {showCodeBox ? "Hide Code / Error Inputs" : "Attach Code or Error Traceback"}
            </button>
            {(codeSnippet.trim() || errorMessage.trim()) && (
              <span className="cvpb-badge violet">Debug context attached</span>
            )}
          </div>

          {showCodeBox && (
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              <textarea
                rows={3}
                className="cvpb-textarea cvpb-mono"
                value={codeSnippet}
                onChange={(e) => setCodeSnippet(e.target.value)}
                placeholder="Paste relevant code snippet..."
                data-testid="pb-mentor-code-input"
              />
              <textarea
                rows={2}
                className="cvpb-textarea cvpb-mono"
                value={errorMessage}
                onChange={(e) => setErrorMessage(e.target.value)}
                placeholder="Paste error message or stack trace..."
                data-testid="pb-mentor-error-input"
              />
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitMentorTurn(null);
            }}
            style={{ display: "flex", gap: 8, alignItems: "flex-end" }}
          >
            <textarea
              rows={fullWorkspace ? 3 : 2}
              className="cvpb-textarea"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Ask about ${project.title} (Enter to send)...`}
              disabled={sending}
              data-testid="pb-mentor-input"
            />
            <button
              type="submit"
              className="cvpb-btn-primary"
              disabled={sending || !prompt.trim()}
              data-testid="pb-mentor-send"
            >
              {sending ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
