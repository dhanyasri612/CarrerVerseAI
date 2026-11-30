import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  ExternalLink,
  FileCode2,
  GitBranch,
  HelpCircle,
  Lightbulb,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Target,
  Volume2,
} from "lucide-react";
import CyraRobotAvatar from "./CyraRobotAvatar";
import { chatWithCyra } from "../services/careerService";

export default function GitHubInterview({
  role,
  session,
  currentQuestion,
  questionTitle,
  questionText,
  difficulty,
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
  selectedLanguage,
  candidateNotes,
  setCandidateNotes,
}) {
  const qObj = typeof currentQuestion === "object" && currentQuestion !== null ? currentQuestion : {};
  const repoCtx = qObj.repository_context || {};
  const relatedFiles = Array.isArray(qObj.related_files) ? qObj.related_files : [];
  const repoCitations = Array.isArray(qObj.repository_citations) ? qObj.repository_citations : [];
  const ghRepos = connectedResources?.github?.repositories || [];

  const [selectedFileIdx, setSelectedFileIdx] = useState(0);
  const [rightTab, setRightTab] = useState("assistant"); // "assistant" | "notes"
  const [cyraMessages, setCyraMessages] = useState([]);
  const [cyraInput, setCyraInput] = useState("");
  const [cyraBusy, setCyraBusy] = useState(false);

  const activeFile = relatedFiles[selectedFileIdx] || null;
  const activeFileName =
    typeof activeFile === "string"
      ? activeFile
      : activeFile?.path || activeFile?.name || activeFile?.filename || null;
  const activeFileCode =
    typeof activeFile === "object" && activeFile !== null
      ? activeFile.content || activeFile.snippet || activeFile.code || ""
      : "";

  const repoName =
    repoCtx.repository_name ||
    repoCtx.name ||
    (typeof repoCitations[0] === "object" ? repoCitations[0]?.name : repoCitations[0]) ||
    ghRepos[0]?.name ||
    "Connected Repository";
  const repoLang = repoCtx.language || ghRepos[0]?.language || null;
  const repoUrl = repoCtx.url || ghRepos[0]?.url || null;

  const transcriptEntries = Array.isArray(session?.transcript) ? session.transcript : [];
  const progressPct = Math.min(100, Math.round((effectiveCoreIndex / Math.max(1, effectiveTotalQuestions)) * 100));

  const askCyra = async (promptText) => {
    const msg = (promptText || cyraInput).trim();
    if (!msg || cyraBusy) return;
    if (!promptText) setCyraInput("");
    setCyraMessages((prev) => [...prev, { role: "you", text: msg }]);
    setCyraBusy(true);
    try {
      const res = await chatWithCyra({
        message: msg,
        current_question: questionText,
        role,
        candidate_code: activeFileCode || "",
        language: selectedLanguage,
        session_id: session?.session_id || session?.id || null,
      });
      setCyraMessages((prev) => [
        ...prev,
        { role: "cyra", text: res?.reply || res?.response || "Focus on module boundaries, error handling, and trade-offs." },
      ]);
    } catch {
      setCyraMessages((prev) => [...prev, { role: "cyra", text: "Unable to reach Cyra right now." }]);
    } finally {
      setCyraBusy(false);
    }
  };

  return (
    <div className="ivs-code-layout" data-testid="github-interview-workspace">
      {/* LEFT PANEL: REPOSITORY & SOURCE CODE */}
      <section className="ivs-code-panel" aria-label="Repository and source files">
        <div className="ivs-panel-header">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <GitBranch size={15} color="#34d399" />
            <span>{repoName}</span>
          </span>
          {repoLang && <span className="ivs-pill" style={{ padding: "0.15rem 0.5rem", fontSize: "0.7rem" }}>{repoLang}</span>}
        </div>

        <div className="ivs-panel-scroll">
          {repoUrl && (
            <a
              href={repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.78rem", color: "#a78bfa", textDecoration: "none" }}
            >
              <span>Open Repository</span>
              <ExternalLink size={12} />
            </a>
          )}

          <div>
            <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", marginBottom: 6 }}>
              Relevant Repository Files
            </div>
            {relatedFiles.length === 0 ? (
              <div style={{ fontSize: "0.8rem", color: "#94a3b8", padding: "0.6rem", borderRadius: 8, background: "rgba(9,13,28,0.65)", border: "1px solid rgba(148,163,184,0.12)" }}>
                No specific file snippet was attached to this question. Reference your real repository architecture in your explanation.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {relatedFiles.map((f, idx) => {
                  const name = typeof f === "string" ? f : f?.path || f?.name || `File ${idx + 1}`;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedFileIdx(idx)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "0.42rem 0.65rem",
                        borderRadius: 7,
                        border: "1px solid rgba(148,163,184,0.14)",
                        background: selectedFileIdx === idx ? "rgba(124,58,237,0.2)" : "rgba(9,13,28,0.65)",
                        color: selectedFileIdx === idx ? "#ede9fe" : "#cbd5e1",
                        fontSize: "0.78rem",
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      <FileCode2 size={13} />
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {activeFileName && (
            <div>
              <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#a78bfa", marginBottom: 4 }}>
                Source: {activeFileName}
              </div>
              <pre
                style={{
                  margin: 0,
                  padding: "0.7rem",
                  borderRadius: 8,
                  background: "#070a14",
                  border: "1px solid rgba(148,163,184,0.16)",
                  fontSize: "0.74rem",
                  lineHeight: 1.5,
                  color: "#e2e8f0",
                  overflowX: "auto",
                  maxHeight: 280,
                }}
              >
                {activeFileCode || "// File referenced in repository evidence."}
              </pre>
            </div>
          )}
        </div>
      </section>

      {/* CENTER PANEL: QUESTION + CONVERSATION + ANSWER COMPOSER */}
      <section className="ivs-code-panel" aria-label="Codebase review conversation">
        <div className="ivs-panel-header">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Code2 size={15} color="#a78bfa" />
            <span>{isFollowUp ? "Follow-up Review" : `Question ${effectiveCoreIndex} of ${effectiveTotalQuestions}`}</span>
          </span>
          <span className="ivs-pill" style={{ padding: "0.15rem 0.55rem", fontSize: "0.7rem" }}>{difficulty}</span>
        </div>

        <div className="ivs-panel-scroll">
          <div className="ivs-question-banner" style={{ padding: "0.95rem 1.1rem" }}>
            <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#c4b5fd" }}>{questionTitle}</div>
            <p className="ivs-q-prompt-text" style={{ fontSize: "1.02rem" }}>{questionText}</p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "0.65rem 0.85rem", borderRadius: 10, background: "rgba(9,13,28,0.65)", border: "1px solid rgba(148,163,184,0.12)" }}>
            <CyraRobotAvatar isSpeaking={isAgentSpeaking} isListening={isListening} isThinking={loading} size={54} />
            <div>
              <div style={{ fontSize: "0.84rem", fontWeight: 700, color: "#f8fafc" }}>Cyra • Codebase Reviewer</div>
              <div style={{ fontSize: "0.74rem", color: "#a78bfa" }}>
                {loading ? "Evaluating your response…" : isAgentSpeaking ? "Speaking…" : isListening ? "Listening…" : "Ready for your architectural walkthrough"}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {transcriptEntries.map((entry, idx) => {
              const qStr = typeof entry?.question === "object" ? entry?.question?.question : entry?.question;
              const aStr = entry?.candidate_answer || entry?.answer;
              return (
                <React.Fragment key={idx}>
                  {qStr && (
                    <div className="ivs-transcript-msg cyra">
                      <strong style={{ fontSize: "0.7rem", color: "#c4b5fd" }}>Cyra</strong>
                      <span>{qStr}</span>
                    </div>
                  )}
                  {aStr && (
                    <div className="ivs-transcript-msg candidate">
                      <strong style={{ fontSize: "0.7rem", color: "#93c5fd" }}>You</strong>
                      <span>{aStr}</span>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        <div className="ivs-answer-composer" style={{ margin: "0.65rem", borderRadius: 10 }}>
          <textarea
            rows={2}
            className="ivs-answer-textarea"
            aria-label="Type your codebase review answer"
            placeholder="Explain your repository architecture, trade-offs, or design choices…"
            value={candidateAnswer}
            onChange={(e) => setCandidateAnswer(e.target.value)}
          />
          <button
            type="button"
            className={`ivs-mic-btn ${isListening ? "recording" : ""}`}
            onClick={toggleListening}
            title={micStatus || "Speak answer"}
          >
            {isListening ? <MicOff size={16} /> : <Mic size={16} />}
          </button>
          <button
            type="button"
            className="ivs-send-btn"
            disabled={loading || !candidateAnswer.trim()}
            onClick={onTriggerSubmit}
          >
            <Send size={14} />
            <span>{loading ? "Sending…" : "Send"}</span>
          </button>
        </div>
      </section>

      {/* RIGHT PANEL: CYRA ASSISTANT & NOTES */}
      <aside className="ivs-code-panel" aria-label="Cyra assistant and notes">
        <div className="ivs-output-tabs" style={{ padding: "0.45rem 0.65rem" }}>
          <button
            type="button"
            className={`ivs-output-tab ${rightTab === "assistant" ? "active" : ""}`}
            onClick={() => setRightTab("assistant")}
          >
            Cyra Assistant
          </button>
          <button
            type="button"
            className={`ivs-output-tab ${rightTab === "notes" ? "active" : ""}`}
            onClick={() => setRightTab("notes")}
          >
            Notes
          </button>
        </div>

        {rightTab === "notes" ? (
          <div className="ivs-panel-scroll">
            <textarea
              value={candidateNotes}
              onChange={(e) => setCandidateNotes(e.target.value)}
              placeholder="Scratchpad notes for this codebase review…"
              style={{
                flex: 1,
                minHeight: 280,
                background: "#090d1a",
                border: "1px solid rgba(148,163,184,0.16)",
                borderRadius: 8,
                padding: "0.7rem",
                color: "#f8fafc",
                fontSize: "0.82rem",
                resize: "none",
              }}
            />
          </div>
        ) : (
          <>
            <div className="ivs-panel-scroll" style={{ gap: "0.65rem" }}>
              <div style={{ fontSize: "0.78rem", color: "#94a3b8", display: "flex", justifyContent: "space-between" }}>
                <span>Progress ({progressPct}%)</span>
                <span>{effectiveCoreIndex}/{effectiveTotalQuestions}{activeFollowUpDepth ? ` · F${activeFollowUpDepth}` : ""}</span>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {["Give me a hint", "Explain the question", "What does the interviewer expect?"].map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="ivs-ctrl-btn"
                    style={{ fontSize: "0.7rem", padding: "0.26rem 0.5rem" }}
                    onClick={() => askCyra(p)}
                  >
                    <Sparkles size={10} />
                    <span>{p}</span>
                  </button>
                ))}
              </div>

              {cyraMessages.map((m, i) => (
                <div key={i} className={`ivs-transcript-msg ${m.role === "cyra" ? "cyra" : "candidate"}`} style={{ fontSize: "0.79rem" }}>
                  <strong style={{ fontSize: "0.69rem" }}>{m.role === "cyra" ? "Cyra" : "You"}</strong>
                  <span>{m.text}</span>
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                askCyra();
              }}
              style={{ display: "flex", gap: "0.4rem", padding: "0.6rem 0.75rem", borderTop: "1px solid rgba(148,163,184,0.12)" }}
            >
              <input
                type="text"
                value={cyraInput}
                onChange={(e) => setCyraInput(e.target.value)}
                placeholder="Ask Cyra a question…"
                style={{
                  flex: 1,
                  background: "#090d1a",
                  border: "1px solid rgba(148,163,184,0.2)",
                  borderRadius: 8,
                  padding: "0.4rem 0.6rem",
                  color: "#f8fafc",
                  fontSize: "0.78rem",
                }}
              />
              <button type="submit" className="ivs-send-btn" style={{ height: 34, padding: "0 0.7rem" }} disabled={cyraBusy || !cyraInput.trim()}>
                <Send size={13} />
              </button>
            </form>
          </>
        )}
      </aside>
    </div>
  );
}
