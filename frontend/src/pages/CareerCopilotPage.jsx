import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowUpRight,
  Globe,
  Loader2,
  Menu,
  PanelRight,
  RotateCcw,
  Send,
  Sparkles,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import {
  deleteCopilotConversation,
  getApiError,
  getCopilotConversation,
  listCopilotConversations,
  sendCopilotChat,
  sendCopilotConversationMessage,
} from "../services/copilotService";
import { COPILOT_LANGUAGES, getCopilotCopy } from "../i18n/copilotTranslations";
import CyraMarkdownMessage from "../components/github/CyraMarkdownMessage";
import CopilotSidebar from "../components/copilot/CopilotSidebar";
import CopilotContextPanel from "../components/copilot/CopilotContextPanel";
import "../styles/careerCopilot.css";

const ACTION_ROUTES = {
  generate_dsa_set: "/dsa-practice/adaptive",
  recommend_roadmap_update: "/career-roadmap",
  create_revision_session: "/ai/teaching",
  start_interview: "/ai/interview",
  analyze_github_project: "/ai/teaching/repositories",
  generate_job_prep_plan: "/ai/intelligence",
};

export default function CareerCopilotPage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const navigate = useNavigate();

  const [language, setLanguage] = useState("en");
  const copy = useMemo(() => getCopilotCopy(language), [language]);

  const [conversations, setConversations] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState(null);

  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingConversation, setLoadingConversation] = useState(false);

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [sendError, setSendError] = useState(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1200 : true
  );

  const bottomRef = useRef(null);

  const loadConversationsList = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const data = await listCopilotConversations(40, 0);
      setConversations(Array.isArray(data) ? data : []);
    } catch (err) {
      setListError(getApiError(err, "Unable to load conversation history."));
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadConversationsList();
  }, [loadConversationsList]);

  useEffect(() => {
    if (bottomRef.current && typeof bottomRef.current.scrollIntoView === "function") {
      bottomRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages, sending]);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth <= 1120) {
        setContextOpen(false);
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const handleSelectConversation = useCallback(async (conversationId) => {
    if (!conversationId || sendingRef.current) return;
    setActiveConversationId(conversationId);
    setLoadingConversation(true);
    setSendError(null);
    setLastFailedPrompt(null);
    try {
      const detail = await getCopilotConversation(conversationId);
      setMessages(Array.isArray(detail?.messages) ? detail.messages : []);
      if (detail?.language && COPILOT_LANGUAGES.some((l) => l.code === detail.language)) {
        setLanguage(detail.language);
      }
    } catch (err) {
      setSendError(getApiError(err, "Could not load conversation messages."));
    } finally {
      setLoadingConversation(false);
    }
  }, []);

  const handleNewChat = useCallback(() => {
    if (sendingRef.current) return;
    setActiveConversationId(null);
    setMessages([]);
    setSendError(null);
    setLastFailedPrompt(null);
    setInput("");
  }, []);

  const handleDeleteConversation = useCallback(
    async (conversationId) => {
      if (!conversationId) return;
      setDeletingId(conversationId);
      setSendError(null);
      try {
        await deleteCopilotConversation(conversationId);
        setConversations((prev) => prev.filter((c) => c.id !== conversationId));
        if (activeConversationId === conversationId) {
          setActiveConversationId(null);
          setMessages([]);
        }
      } catch (err) {
        setSendError(getApiError(err, "Could not delete conversation."));
      } finally {
        setDeletingId(null);
      }
    },
    [activeConversationId]
  );

  const submitMessage = useCallback(
    async (rawText, { isRetry = false } = {}) => {
      const trimmed = String(rawText || "").trim();
      if (!trimmed || sendingRef.current) return;

      sendingRef.current = true;
      setSending(true);
      setSendError(null);
      setLastFailedPrompt(null);

      const optimisticId = `temp-user-${Date.now()}`;
      if (!isRetry) {
        setInput("");
      }
      setMessages((prev) => [
        ...prev,
        {
          id: optimisticId,
          role: "user",
          content: trimmed,
          created_at: new Date().toISOString(),
        },
      ]);

      try {
        const res = activeConversationId
          ? await sendCopilotConversationMessage(activeConversationId, {
              message: trimmed,
              language,
            })
          : await sendCopilotChat({
              message: trimmed,
              language,
            });

        const nextConvId = res.conversation_id || activeConversationId;
        setActiveConversationId(nextConvId);

        const assistantTurn = {
          id: res.message_id || `assistant-${Date.now()}`,
          conversation_id: nextConvId,
          role: "assistant",
          content: res.assistant_message,
          intent: res.intent,
          relevant_sources: res.relevant_sources || [],
          evidence_references: res.evidence_references || [],
          context_used: res.context_used || {},
          limitations: res.limitations || [],
          suggested_actions: res.suggested_actions || [],
          created_at: new Date().toISOString(),
        };

        setMessages((prev) => [...prev, assistantTurn]);

        // Refresh sidebar summary list without blocking message display
        listCopilotConversations(40, 0)
          .then((list) => {
            if (Array.isArray(list)) setConversations(list);
          })
          .catch(() => {});
      } catch (err) {
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        setSendError(getApiError(err, "Unable to get a response from CareerVerse Copilot."));
        setLastFailedPrompt(trimmed);
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [activeConversationId, language]
  );

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitMessage(input);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitMessage(input);
    }
  };

  const latestAssistantMeta = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === "assistant") {
        return messages[i];
      }
    }
    return null;
  }, [messages]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const moduleLabel = (key) => copy.moduleNames?.[key] || key;

  return (
    <div className="cvc-root" data-testid="career-copilot-page">
      <div
        className={`cvc-drawer-overlay ${mobileSidebarOpen ? "open" : ""}`}
        onClick={() => setMobileSidebarOpen(false)}
      />

      <CopilotSidebar
        copy={copy}
        conversations={conversations}
        loadingList={loadingList}
        activeConversationId={activeConversationId}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onDeleteConversation={handleDeleteConversation}
        deletingId={deletingId}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <section className="cvc-main" aria-label="CareerVerse Copilot Chat">
        <div className="cvc-workspace-bar">
          <div className="cvc-workspace-left">
            <button
              type="button"
              className="cvc-icon-btn cvc-mobile-only"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open conversations"
              data-testid="copilot-mobile-sidebar-btn"
            >
              <Menu size={14} />
            </button>
            <Sparkles size={16} color="var(--cv-accent)" aria-hidden="true" />
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: "0.88rem",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {activeConversation?.title || copy.brandTitle}
              </div>
              <div style={{ fontSize: "0.72rem", color: "var(--cv-text-muted)" }}>
                {activeConversation ? copy.liveSessionLabel : copy.brandSubtitle}
              </div>
            </div>
          </div>

          <div className="cvc-workspace-right">
            <label
              style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
              aria-label="Copilot Language"
            >
              <Globe size={14} color="var(--cv-text-muted)" aria-hidden="true" />
              <select
                className="cvc-lang-select"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                data-testid="copilot-language-select"
                aria-label="Select response language"
              >
                {COPILOT_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              className="cvc-icon-btn"
              onClick={() => setContextOpen((v) => !v)}
              data-testid="copilot-context-toggle"
            >
              <PanelRight size={14} />
              <span>{contextOpen ? copy.hideContext : copy.showContext}</span>
            </button>
          </div>
        </div>

        <div className="cvc-messages-scroll" data-testid="copilot-messages-scroll">
          {listError && (
            <div style={{ maxWidth: 820, margin: "0 auto 14px" }}>
              <div className="cvc-error-banner" role="alert">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <AlertCircle size={15} />
                  {listError}
                </span>
                <button type="button" className="cvc-icon-btn" onClick={loadConversationsList}>
                  <RotateCcw size={13} />
                  {copy.retry}
                </button>
              </div>
            </div>
          )}

          {loadingConversation ? (
            <div
              style={{
                maxWidth: 820,
                margin: "48px auto",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
                color: "var(--cv-text-muted)",
              }}
            >
              <Loader2 size={18} className="spin" />
              <span>{copy.loadingConversation}</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="cvc-welcome" data-testid="copilot-welcome">
              <div className="cvc-welcome-hero">
                <div style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--cv-accent)", fontSize: "0.78rem", fontWeight: 700 }}>
                  <Sparkles size={15} />
                  <span>{copy.brandTitle}</span>
                </div>
                <h1 className="cvc-welcome-title">{copy.welcomeHeading}</h1>
                <p className="cvc-welcome-desc">{copy.welcomeBody}</p>
              </div>

              <div>
                <div className="cvc-suggestions-label">{copy.suggestedHeading}</div>
                <div className="cvc-suggestions-grid">
                  {copy.suggestedQuestions.map((question, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="cvc-suggestion-card"
                      disabled={sending}
                      onClick={() => submitMessage(question)}
                      data-testid={`copilot-suggestion-${idx}`}
                    >
                      <span>{question}</span>
                      <ArrowUpRight size={15} color="var(--cv-accent)" style={{ flexShrink: 0 }} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="cvc-messages-inner">
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                const refs = Array.isArray(msg.evidence_references) ? msg.evidence_references : [];
                const lims = Array.isArray(msg.limitations) ? msg.limitations : [];
                const actions = Array.isArray(msg.suggested_actions) ? msg.suggested_actions : [];

                return (
                  <div
                    key={msg.id}
                    className={`cvc-msg-row ${isUser ? "user" : "assistant"}`}
                    data-testid={`copilot-msg-${msg.role}`}
                  >
                    <div className={`cvc-bubble ${isUser ? "user" : "assistant"}`}>
                      {isUser ? (
                        <div style={{ whiteSpace: "pre-wrap" }}>{msg.content}</div>
                      ) : (
                        <>
                          <CyraMarkdownMessage content={msg.content} isDark={isDark} />

                          {refs.length > 0 && (
                            <div className="cvc-evidence-list" data-testid="copilot-evidence-list">
                              {refs.map((ref, rIdx) => {
                                const tier = ref.verification_tier || "self_reported";
                                return (
                                  <div key={rIdx} className="cvc-evidence-card">
                                    <div className="cvc-evidence-top">
                                      <span className="cvc-evidence-source">
                                        {copy.sourcePrefix}: {moduleLabel(ref.source_module)} – {ref.title}
                                      </span>
                                      <span className={`cvc-tier-badge ${tier}`}>
                                        {copy.tierLabels[tier] || tier}
                                      </span>
                                    </div>
                                    {ref.summary && (
                                      <div className="cvc-evidence-summary">{ref.summary}</div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {lims.length > 0 && (
                            <div className="cvc-limitations-box" data-testid="copilot-limitations-box">
                              <strong>{copy.missingWarnings}:</strong> {lims.join(" · ")}
                            </div>
                          )}

                          {actions.length > 0 && (
                            <div className="cvc-actions-row">
                              {actions.map((act, aIdx) => {
                                const targetRoute = ACTION_ROUTES[act.action_type];
                                return (
                                  <button
                                    key={aIdx}
                                    type="button"
                                    className="cvc-action-chip"
                                    title={act.description}
                                    onClick={() => {
                                      if (targetRoute) {
                                        navigate(targetRoute);
                                      } else {
                                        setInput(act.title);
                                      }
                                    }}
                                  >
                                    <span>{act.title}</span>
                                    <ArrowUpRight size={12} />
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              {sending && (
                <div className="cvc-msg-row assistant" data-testid="copilot-loading-indicator">
                  <div className="cvc-bubble assistant" style={{ display: "inline-flex", alignItems: "center", gap: 8, width: "auto" }}>
                    <Loader2 size={15} className="spin" color="var(--cv-accent)" />
                    <span style={{ fontSize: "0.84rem", color: "var(--cv-text-muted)" }}>
                      {copy.sending}
                    </span>
                  </div>
                </div>
              )}

              <div ref={bottomRef} style={{ height: 4 }} />
            </div>
          )}
        </div>

        <div className="cvc-composer-wrap">
          <div className="cvc-composer-inner">
            {sendError && (
              <div className="cvc-error-banner" role="alert" data-testid="copilot-error-banner">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <AlertCircle size={15} />
                  {sendError}
                </span>
                {lastFailedPrompt && (
                  <button
                    type="button"
                    className="cvc-icon-btn"
                    onClick={() => submitMessage(lastFailedPrompt, { isRetry: true })}
                    disabled={sending}
                    data-testid="copilot-retry-btn"
                  >
                    <RotateCcw size={13} />
                    {copy.retry}
                  </button>
                )}
              </div>
            )}

            <form className="cvc-composer-form" onSubmit={handleFormSubmit}>
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={copy.inputPlaceholder}
                disabled={sending}
                aria-label={copy.inputPlaceholder}
                data-testid="copilot-input"
              />
              <button
                type="submit"
                className="cvc-send-btn"
                disabled={sending || !input.trim()}
                data-testid="copilot-send-btn"
              >
                {sending ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
                <span>{sending ? copy.sending : copy.send}</span>
              </button>
            </form>
          </div>
        </div>
      </section>

      <CopilotContextPanel
        open={contextOpen}
        onClose={() => setContextOpen(false)}
        copy={copy}
        latestAssistantMeta={latestAssistantMeta}
      />
    </div>
  );
}
