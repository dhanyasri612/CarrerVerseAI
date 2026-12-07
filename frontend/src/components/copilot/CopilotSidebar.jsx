import React from "react";
import { MessageSquare, Plus, Search, Sparkles, Trash2, X } from "lucide-react";

export default function CopilotSidebar({
  copy,
  conversations,
  loadingList,
  activeConversationId,
  searchTerm,
  onSearchChange,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  deletingId,
  mobileOpen,
  onCloseMobile,
}) {
  const filtered = (conversations || []).filter((c) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return `${c.title || ""} ${c.last_intent || ""}`.toLowerCase().includes(q);
  });

  return (
    <aside
      className={`cvc-sidebar ${mobileOpen ? "open" : ""}`}
      aria-label="CareerVerse Copilot Conversations"
      data-testid="copilot-sidebar"
    >
      <div className="cvc-sidebar-head">
        <div className="cvc-brand-row">
          <div className="cvc-brand-title-wrap">
            <span className="cvc-brand-badge" aria-hidden="true">
              <Sparkles size={16} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="cvc-brand-title">{copy.brandTitle}</div>
              <div className="cvc-brand-sub">{copy.brandSubtitle}</div>
            </div>
          </div>

          <button
            type="button"
            className="cvc-icon-btn cvc-mobile-only"
            onClick={onCloseMobile}
            aria-label="Close conversations panel"
          >
            <X size={14} />
          </button>
        </div>

        <button
          type="button"
          className="cvc-new-chat-btn"
          data-testid="copilot-new-chat-btn"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
        >
          <Plus size={15} />
          <span>{copy.newChat}</span>
        </button>

        <div className="cvc-search-box">
          <Search size={13} color="var(--cv-text-faint)" aria-hidden="true" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={copy.searchConversations}
            aria-label={copy.searchConversations}
            data-testid="copilot-search-input"
          />
        </div>
      </div>

      <div className="cvc-conv-list">
        <div className="cvc-conv-section-label">{copy.recentChats}</div>

        {loadingList ? (
          <div style={{ padding: "10px 8px", fontSize: "0.78rem", color: "var(--cv-text-muted)" }}>
            {copy.loadingHistory}
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: "10px 8px", fontSize: "0.78rem", color: "var(--cv-text-muted)" }}>
            {searchTerm.trim() ? copy.noSearchMatches : copy.noConversations}
          </div>
        ) : (
          filtered.map((conv) => {
            const isActive = conv.id === activeConversationId;
            return (
              <div
                key={conv.id}
                className={`cvc-conv-item ${isActive ? "active" : ""}`}
                data-testid={`copilot-conv-${conv.id}`}
              >
                <button
                  type="button"
                  className="cvc-conv-select-btn"
                  onClick={() => {
                    onSelectConversation(conv.id);
                    onCloseMobile();
                  }}
                >
                  <div className="cvc-conv-title" title={conv.title}>
                    <MessageSquare
                      size={12}
                      style={{ display: "inline", marginRight: 5, verticalAlign: "middle" }}
                    />
                    {conv.title || copy.brandTitle}
                  </div>
                  <div className="cvc-conv-meta">
                    {conv.message_count || 0} msgs{conv.language ? ` · ${conv.language.toUpperCase()}` : ""}
                  </div>
                </button>
                <button
                  type="button"
                  className="cvc-conv-delete-btn"
                  aria-label={`${copy.deleteTitle}: ${conv.title}`}
                  title={copy.deleteTitle}
                  disabled={deletingId === conv.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteConversation(conv.id);
                  }}
                  data-testid={`copilot-delete-${conv.id}`}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
