import React, { useState } from "react";
import { Loader2, Send, X } from "lucide-react";
import { chatWithCyra } from "../../services/careerService";
import CyraMascot from "../CyraMascot";

export default function CyraAssistantDrawer({ isOpen, onClose, candidateName = "there" }) {
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      text: `Hi ${candidateName}! I'm Cyra, your AI career companion. Ask me about your skill gaps, interview preparation, or learning roadmap.`,
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  if (!isOpen) return null;

  const handleSend = async (e) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;

    const userMsg = { role: "user", text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSending(true);

    try {
      const res = await chatWithCyra({
        message: trimmed,
        context: "dashboard_career_companion",
      });
      const reply =
        res?.reply ||
        res?.response ||
        res?.message ||
        "I have noted your question. Visit Career Intelligence or Mock Interviews for deeper analysis.";
      setMessages((prev) => [...prev, { role: "assistant", text: reply }]);
    } catch (_err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Unable to reach Cyra right now. Please check your connection and try again.",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="cvd-drawer-backdrop" onClick={onClose} role="dialog" aria-label="Chat with Cyra">
      <div className="cvd-drawer" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            padding: "16px 18px",
            borderBottom: "1px solid var(--cvd-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <CyraMascot size={38} isSpeaking={sending} />
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.94rem" }}>Meet Cyra</div>
              <div style={{ fontSize: "0.74rem", color: "var(--cvd-text-muted)" }}>
                AI Career Companion
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Cyra Assistant"
            style={{
              background: "transparent",
              border: "1px solid var(--cvd-border-strong)",
              borderRadius: "8px",
              width: 32,
              height: 32,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--cvd-text)",
              cursor: "pointer",
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "16px", display: "flex", flexDirection: "column", gap: "10px" }}>
          {messages.map((m, idx) => (
            <div
              key={idx}
              style={{
                alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                maxWidth: "85%",
                padding: "10px 13px",
                borderRadius: "12px",
                fontSize: "0.84rem",
                lineHeight: 1.5,
                background: m.role === "user" ? "linear-gradient(135deg, #2563eb, #7c3aed)" : "var(--cvd-surface-subtle)",
                color: m.role === "user" ? "#ffffff" : "var(--cvd-text)",
                border: m.role === "user" ? "none" : "1px solid var(--cvd-border)",
              }}
            >
              {m.text}
            </div>
          ))}
          {sending && (
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", color: "var(--cvd-text-muted)" }}>
              <Loader2 size={14} className="animate-spin" /> Cyra is thinking…
            </div>
          )}
        </div>

        <form
          onSubmit={handleSend}
          style={{
            padding: "12px 14px",
            borderTop: "1px solid var(--cvd-border)",
            display: "flex",
            gap: "8px",
          }}
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Cyra about skills, roles, or interviews…"
            style={{
              flex: 1,
              height: "38px",
              padding: "0 12px",
              borderRadius: "8px",
              border: "1px solid var(--cvd-border-strong)",
              background: "var(--cvd-surface-subtle)",
              color: "var(--cvd-text)",
              fontSize: "0.84rem",
            }}
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            style={{
              height: "38px",
              padding: "0 14px",
              borderRadius: "8px",
              border: "none",
              background: "linear-gradient(90deg, #2563eb, #7c3aed)",
              color: "#ffffff",
              fontWeight: 700,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
            }}
          >
            <Send size={14} />
          </button>
        </form>
      </div>
    </div>
  );
}
