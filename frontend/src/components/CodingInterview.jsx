import React, { useState, useMemo, useRef, useEffect } from "react";
import Editor from "@monaco-editor/react";
import { marked } from "marked";
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2,
  Copy,
  Eye,
  FlaskConical,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Terminal,
  User,
  XCircle,
} from "lucide-react";
import CyraRobotAvatar from "./CyraRobotAvatar";
import { chatWithCyra } from "../services/careerService";

const DSA_LANGUAGES = [
  { id: "dsa_py", label: "Python 3", monaco: "python", apiLang: "python" },
  { id: "dsa_js", label: "JavaScript (Node.js)", monaco: "javascript", apiLang: "javascript" },
  { id: "dsa_ts", label: "TypeScript", monaco: "typescript", apiLang: "typescript" },
  { id: "dsa_java", label: "Java 17", monaco: "java", apiLang: "java" },
  { id: "dsa_cpp", label: "C++ 20", monaco: "cpp", apiLang: "cpp" },
];

const FRONTEND_LANGUAGES = [
  { id: "frontend_react", label: "React / HTML / CSS", monaco: "javascript", apiLang: "javascript" },
  { id: "dsa_js", label: "JavaScript (Node.js)", monaco: "javascript", apiLang: "javascript" },
  { id: "dsa_ts", label: "TypeScript", monaco: "typescript", apiLang: "typescript" },
];

const SQL_LANGUAGES = [{ id: "db_sql", label: "SQL", monaco: "sql", apiLang: "sql" }];

function getMonacoLang(domainKey) {
  const map = {
    dsa_py: "python",
    dsa_java: "java",
    dsa_cpp: "cpp",
    dsa_js: "javascript",
    dsa_ts: "typescript",
    db_sql: "sql",
    backend_node: "javascript",
    backend_fastapi: "python",
    frontend_react: "javascript",
  };
  return map[domainKey] || "python";
}

function renderMarkdown(text) {
  if (!text) return "";
  try {
    return marked.parse(String(text), { gfm: true, breaks: true });
  } catch {
    return String(text);
  }
}

function extractFirstCodeBlock(text) {
  const m = String(text || "").match(/```(?:\w+)?\n([\s\S]*?)```/);
  return m ? m[1].trim() : null;
}

export default function CodingInterview({
  role,
  session,
  currentQuestion,
  questionTitle,
  questionText,
  difficulty,
  activeMode,
  selectedDomainKey,
  handleDomainChange,
  codeSnippet,
  setCodeSnippet,
  handleRunCode,
  handleResetTemplate,
  isRunningCode,
  executionOutput,
  codeExecutionResults,
  handleSubmitCodeFromWorkbench,
  testCasesList = [],
  effectiveCoreIndex,
  effectiveTotalQuestions,
  isAgentSpeaking,
  loading,
  selectedLanguage,
}) {
  const qObj = typeof currentQuestion === "object" && currentQuestion !== null ? currentQuestion : {};
  const topicLow = (qObj.topic || questionTitle || activeMode || "").toLowerCase();
  const isFrontendTask =
    activeMode === "frontend" ||
    topicLow.includes("react") ||
    topicLow.includes("html") ||
    topicLow.includes("css") ||
    topicLow.includes("frontend");
  const isSqlTask = activeMode === "database" || activeMode === "sql" || topicLow.includes("sql");

  const supportedLangOptions = isFrontendTask
    ? FRONTEND_LANGUAGES
    : isSqlTask
    ? SQL_LANGUAGES
    : DSA_LANGUAGES;

  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [editorFullscreen, setEditorFullscreen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState(null);
  const [outputTab, setOutputTab] = useState("testcases"); // "testcases" | "results" | "console" | "history" | "preview"
  const [outputHeight, setOutputHeight] = useState(210);
  const [submissionHistory, setSubmissionHistory] = useState([]);

  // Multi-file tabs for frontend tasks (preserving drafts)
  const [activeFileTab, setActiveFileTab] = useState("App.jsx");
  const [frontendFiles, setFrontendFiles] = useState({
    "index.html": '<div id="root"></div>\n',
    "styles.css": "body { font-family: system-ui, sans-serif; padding: 16px; background: #0f172a; color: #f8fafc; }\n",
    "script.js": "// Optional vanilla JS helper\n",
  });

  // Compact Cyra Coding Guidance tabs: "hints" | "approach" | "complexity" | "followups"
  const [guidanceOpen, setGuidanceOpen] = useState(true);
  const [cyraTab, setCyraTab] = useState("hints");
  const [revealedHintCount, setRevealedHintCount] = useState(1);
  const [cyraMessages, setCyraMessages] = useState([
    {
      id: "init-1",
      role: "cyra",
      text: "I'm ready to help with your code. Ask for a progressive hint, line-by-line review, or complexity analysis.",
    },
  ]);
  const [expandedMsgIds, setExpandedMsgIds] = useState(new Set());
  const [cyraInput, setCyraInput] = useState("");
  const [cyraBusy, setCyraBusy] = useState(false);
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [cyraMessages.length, cyraBusy]);

  const progressiveHints = useMemo(() => {
    if (Array.isArray(qObj.hints) && qObj.hints.length > 0) return qObj.hints;
    const topic = qObj.topic || questionTitle || "this problem";
    return [
      `Hint 1 (Direction): Identify the brute-force baseline for ${topic} and note what work is repeated.`,
      `Hint 2 (Algorithmic Idea): Consider which data structure (hash map, two pointers, stack, or heap) removes the inner scan.`,
      `Hint 3 (Detailed Approach): Track state in a single pass and verify boundary/empty inputs before coding.`,
    ];
  }, [qObj.hints, qObj.topic, questionTitle]);

  const editorRef = useRef(null);

  const examples = Array.isArray(qObj.examples) ? qObj.examples : [];
  const constraints = Array.isArray(qObj.constraints) ? qObj.constraints : [];
  const hints = Array.isArray(qObj.hints) ? qObj.hints : [];

  const currentLangObj =
    supportedLangOptions.find((o) => o.id === selectedDomainKey) || supportedLangOptions[0];

  const handleCopy = () => {
    const content = isFrontendTask && activeFileTab !== "App.jsx" ? frontendFiles[activeFileTab] : codeSnippet;
    navigator.clipboard?.writeText(content || "");
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const handleFormat = () => {
    editorRef.current?.getAction?.("editor.action.formatDocument")?.run?.();
  };

  const onRunClick = async () => {
    setOutputTab("results");
    await handleRunCode();
  };

  const onSubmitClick = async () => {
    setOutputTab("results");
    const ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setSubmissionHistory((prev) => [
      {
        id: prev.length + 1,
        time: ts,
        language: currentLangObj?.label || selectedDomainKey,
        status: "Submitted",
      },
      ...prev,
    ]);
    await handleSubmitCodeFromWorkbench(codeSnippet);
  };

  const askCyra = async (customMsg) => {
    const msg = (customMsg || cyraInput).trim();
    if (!msg || cyraBusy) return;
    if (!customMsg) setCyraInput("");
    setCyraMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "candidate", text: msg }]);
    setCyraBusy(true);
    try {
      const res = await chatWithCyra({
        message: msg,
        current_question: questionText,
        role,
        candidate_code: codeSnippet || "",
        execution_output: executionOutput || "",
        programming_language: currentLangObj?.label || selectedDomainKey,
        language: selectedLanguage,
        session_id: session?.session_id || session?.id || null,
      });
      const reply = res?.reply || res?.response || "Consider your edge cases and time/space complexity.";
      setCyraMessages((prev) => [...prev, { id: `c-${Date.now()}`, role: "cyra", text: reply }]);
    } catch {
      setCyraMessages((prev) => [
        ...prev,
        { id: `err-${Date.now()}`, role: "cyra", text: "Unable to reach Cyra right now. Please retry." },
      ]);
    } finally {
      setCyraBusy(false);
    }
  };

  const previewSrcDoc = useMemo(() => {
    if (!isFrontendTask) return "";
    return `<!doctype html><html><head><style>${frontendFiles["styles.css"] || ""}</style></head><body>${frontendFiles["index.html"] || ""}<pre style="white-space:pre-wrap;font-size:12px;opacity:.85">${(codeSnippet || "").replace(/</g, "&lt;")}</pre><script>${frontendFiles["script.js"] || ""}<\/script></body></html>`;
  }, [isFrontendTask, frontendFiles, codeSnippet]);

  const passedCount = testCasesList.filter((t) => t.status === "passed").length;
  const totalTC = testCasesList.length;
  const executionDiagError =
    codeExecutionResults?.compilation_error ||
    codeExecutionResults?.compile_error ||
    codeExecutionResults?.errorMessage ||
    codeExecutionResults?.error ||
    null;

  const layoutClass = `ivs-code-layout ${leftCollapsed ? "left-collapsed" : ""} ${rightCollapsed ? "right-collapsed" : ""}`;

  return (
    <div className={layoutClass} data-testid="coding-interview-workspace">
      {/* ── LEFT PANEL: PROBLEM STATEMENT ───────────────────────────────── */}
      <section className="ivs-code-panel" aria-label="Coding problem statement">
        <div className="ivs-panel-header">
          {!leftCollapsed && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
              <Code2 size={15} color="#a78bfa" />
              <span>Coding Problem</span>
            </span>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
            {!leftCollapsed && difficulty && (
              <span className="ivs-pill" style={{ padding: "0.18rem 0.55rem", fontSize: "0.7rem" }}>
                {difficulty}
              </span>
            )}
            <button
              type="button"
              onClick={() => setLeftCollapsed((v) => !v)}
              style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", padding: 2 }}
              aria-label={leftCollapsed ? "Expand problem statement" : "Collapse problem statement"}
              title={leftCollapsed ? "Expand problem statement" : "Collapse problem statement"}
            >
              {leftCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            </button>
          </div>
        </div>

        {!leftCollapsed && (
          <div className="ivs-panel-scroll">
            <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 750, color: "#f8fafc" }}>
              {questionTitle || "Coding Assessment"}
            </h2>
            <p style={{ margin: 0, fontSize: "0.86rem", lineHeight: 1.55, color: "#cbd5e1", whiteSpace: "pre-wrap" }}>
              {questionText}
            </p>

            {examples.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "#a78bfa", textTransform: "uppercase" }}>
                  Examples
                </div>
                {examples.map((ex, i) => (
                  <div
                    key={i}
                    style={{
                      background: "rgba(9, 13, 28, 0.85)",
                      border: "1px solid rgba(148,163,184,0.14)",
                      borderRadius: 8,
                      padding: "0.55rem 0.7rem",
                      fontFamily: "monospace",
                      fontSize: "0.77rem",
                      color: "#e2e8f0",
                    }}
                  >
                    <div><strong>Input:</strong> {typeof ex.input === "object" ? JSON.stringify(ex.input) : ex.input}</div>
                    <div><strong>Output:</strong> {typeof ex.output === "object" ? JSON.stringify(ex.output) : ex.output}</div>
                  </div>
                ))}
              </div>
            )}

            {constraints.length > 0 && (
              <div>
                <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "#a78bfa", textTransform: "uppercase", marginBottom: "0.35rem" }}>
                  Constraints
                </div>
                <ul style={{ margin: 0, paddingLeft: "1.15rem", fontSize: "0.8rem", color: "#cbd5e1", display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                  {constraints.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              </div>
            )}

            {hints.length > 0 && (
              <div>
                <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "#fbbf24", textTransform: "uppercase", marginBottom: "0.35rem" }}>
                  Problem Hints
                </div>
                <ul style={{ margin: 0, paddingLeft: "1.15rem", fontSize: "0.79rem", color: "#cbd5e1" }}>
                  {hints.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* ── CENTER PANEL: CODE EDITOR + RESIZABLE OUTPUT PANEL ──────────── */}
      <section
        className="ivs-code-panel"
        style={editorFullscreen ? { position: "fixed", inset: 12, zIndex: 60 } : undefined}
        aria-label="Code editor workspace"
      >
        <div className="ivs-editor-toolbar">
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#e2e8f0" }}>&lt;/&gt; Code Editor</span>
            <span className="ivs-pill" style={{ padding: "0.18rem 0.5rem", fontSize: "0.7rem" }}>
              {currentLangObj?.label}
            </span>
            {isFrontendTask && (
              <div style={{ display: "inline-flex", gap: "0.25rem", marginLeft: "0.5rem" }}>
                {["App.jsx", "index.html", "styles.css", "script.js"].map((fname) => (
                  <button
                    key={fname}
                    type="button"
                    className={`ivs-output-tab ${activeFileTab === fname ? "active" : ""}`}
                    onClick={() => setActiveFileTab(fname)}
                  >
                    {fname}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
            <select
              aria-label="Programming language"
              data-testid="dsa-language-select"
              value={selectedDomainKey}
              onChange={(e) => handleDomainChange(e.target.value)}
              style={{
                background: "#090d1a",
                color: "#f8fafc",
                border: "1px solid rgba(148,163,184,0.22)",
                borderRadius: 7,
                padding: "0.3rem 0.55rem",
                fontSize: "0.76rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {supportedLangOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button type="button" className="ivs-ctrl-btn" onClick={handleFormat} title="Format code">
              Format
            </button>
            <button type="button" className="ivs-ctrl-btn" onClick={handleCopy} title="Copy code">
              <Copy size={13} />
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>

            {confirmReset ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}>
                <button
                  type="button"
                  className="ivs-end-btn"
                  style={{ padding: "0.28rem 0.55rem", fontSize: "0.72rem" }}
                  onClick={() => {
                    handleResetTemplate();
                    setConfirmReset(false);
                  }}
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  className="ivs-ctrl-btn"
                  style={{ padding: "0.28rem 0.55rem", fontSize: "0.72rem" }}
                  onClick={() => setConfirmReset(false)}
                >
                  Cancel
                </button>
              </span>
            ) : (
              <button type="button" className="ivs-ctrl-btn" onClick={() => setConfirmReset(true)} title="Reset starter code">
                <RotateCcw size={13} />
              </button>
            )}

            <button
              type="button"
              className="ivs-ctrl-btn"
              onClick={() => setEditorFullscreen((v) => !v)}
              title={editorFullscreen ? "Exit editor fullscreen" : "Fullscreen editor"}
            >
              {editorFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
          </div>
        </div>

        {/* Monaco Editor */}
        <div style={{ flex: 1, minHeight: 240 }} data-monaco-lang={getMonacoLang(selectedDomainKey)}>
          <Editor
            height="100%"
            language={
              isFrontendTask && activeFileTab !== "App.jsx"
                ? activeFileTab.endsWith(".html")
                  ? "html"
                  : activeFileTab.endsWith(".css")
                  ? "css"
                  : "javascript"
                : getMonacoLang(selectedDomainKey)
            }
            theme="vs-dark"
            value={isFrontendTask && activeFileTab !== "App.jsx" ? frontendFiles[activeFileTab] : codeSnippet}
            onChange={(val) => {
              if (isFrontendTask && activeFileTab !== "App.jsx") {
                setFrontendFiles((prev) => ({ ...prev, [activeFileTab]: val ?? "" }));
              } else {
                setCodeSnippet(val ?? "");
              }
            }}
            onMount={(editor) => {
              editorRef.current = editor;
            }}
            options={{
              minimap: { enabled: false },
              fontSize: 13.5,
              lineNumbers: "on",
              autoIndent: "full",
              automaticLayout: true,
              scrollBeyondLastLine: false,
              wordWrap: "on",
            }}
          />
        </div>

        {/* Separate Run Code & Submit Actions */}
        <div className="ivs-editor-actions-bar">
          <div style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
            {codeExecutionResults?.status ? (
              <span>
                Status: <strong style={{ color: "#e2e8f0" }}>{codeExecutionResults.status}</strong>
              </span>
            ) : (
              <span>Run against sample test cases or Submit for full evaluation ({currentLangObj?.label}).</span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
            <button
              type="button"
              className="ivs-run-btn"
              data-testid="dsa-run-btn"
              disabled={isRunningCode || loading}
              onClick={onRunClick}
            >
              <Play size={13} />
              <span>{isRunningCode ? "Running…" : "Run Code"}</span>
            </button>
            <button
              type="button"
              className="ivs-submit-btn"
              data-testid="dsa-submit-btn"
              disabled={isRunningCode || loading}
              onClick={onSubmitClick}
            >
              <CheckCircle2 size={14} />
              <span>{loading ? "Submitting…" : "Submit"}</span>
            </button>
          </div>
        </div>

        {/* Resizable Bottom Test Case & Output Panel */}
        <div style={{ height: outputHeight, display: "flex", flexDirection: "column", background: "#090d1a" }}>
          <div className="ivs-output-tabs">
            <button
              type="button"
              className={`ivs-output-tab ${outputTab === "testcases" ? "active" : ""}`}
              onClick={() => setOutputTab("testcases")}
            >
              <FlaskConical size={12} style={{ marginRight: 4, verticalAlign: "-2px" }} />
              Test Cases ({totalTC})
            </button>
            <button
              type="button"
              className={`ivs-output-tab ${outputTab === "results" ? "active" : ""}`}
              onClick={() => setOutputTab("results")}
            >
              Test Results {codeExecutionResults ? `(${passedCount}/${totalTC})` : ""}
            </button>
            <button
              type="button"
              className={`ivs-output-tab ${outputTab === "console" ? "active" : ""}`}
              onClick={() => setOutputTab("console")}
            >
              <Terminal size={12} style={{ marginRight: 4, verticalAlign: "-2px" }} />
              Console
            </button>
            <button
              type="button"
              className={`ivs-output-tab ${outputTab === "history" ? "active" : ""}`}
              onClick={() => setOutputTab("history")}
            >
              Submission History ({submissionHistory.length})
            </button>
            {isFrontendTask && (
              <button
                type="button"
                className={`ivs-output-tab ${outputTab === "preview" ? "active" : ""}`}
                onClick={() => setOutputTab("preview")}
              >
                <Eye size={12} style={{ marginRight: 4, verticalAlign: "-2px" }} />
                Live Preview
              </button>
            )}
            <div style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
              <button
                type="button"
                className="ivs-output-tab"
                onClick={() => setOutputHeight((h) => (h > 220 ? 180 : 280))}
                title="Resize output panel"
              >
                {outputHeight > 220 ? "Compact" : "Expand"}
              </button>
            </div>
          </div>

          <div style={{ flex: 1, overflowY: "auto", padding: "0.7rem 0.9rem", fontSize: "0.8rem" }}>
            {outputTab === "testcases" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                {testCasesList.map((tc) => (
                  <div
                    key={tc.id}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "110px 1fr 1fr",
                      gap: "0.6rem",
                      padding: "0.45rem 0.65rem",
                      borderRadius: 7,
                      background: "rgba(15,23,42,0.7)",
                      border: "1px solid rgba(148,163,184,0.12)",
                      fontFamily: "monospace",
                      fontSize: "0.75rem",
                    }}
                  >
                    <span style={{ color: "#c4b5fd", fontWeight: 700 }}>Test Case {tc.id}</span>
                    <span>Input: {tc.input}</span>
                    <span>Expected: {tc.expected}</span>
                  </div>
                ))}
              </div>
            )}

            {outputTab === "results" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }} data-testid="dsa-test-results">
                {executionDiagError ? (
                  <div
                    data-testid="dsa-exec-error"
                    style={{
                      padding: "0.65rem 0.8rem",
                      borderRadius: 8,
                      background: "rgba(239,68,68,0.12)",
                      border: "1px solid rgba(239,68,68,0.35)",
                      color: "#fca5a5",
                      fontFamily: "monospace",
                      whiteSpace: "pre-wrap",
                      lineHeight: 1.5,
                    }}
                  >
                    <AlertCircle size={14} style={{ marginRight: 6, verticalAlign: "-2px" }} />
                    {executionDiagError}
                  </div>
                ) : null}

                {testCasesList.map((tc) => (
                  <div
                    key={tc.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.75rem",
                      padding: "0.45rem 0.65rem",
                      borderRadius: 7,
                      background: "rgba(15,23,42,0.7)",
                      border: `1px solid ${tc.status === "passed" ? "rgba(16,185,129,0.3)" : tc.status === "failed" ? "rgba(239,68,68,0.3)" : "rgba(148,163,184,0.12)"}`,
                      fontFamily: "monospace",
                      fontSize: "0.75rem",
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {tc.status === "passed" ? <CheckCircle2 size={14} color="#34d399" /> : tc.status === "failed" ? <XCircle size={14} color="#f87171" /> : null}
                      <strong>Case {tc.id}</strong>
                    </span>
                    <span style={{ color: "#94a3b8" }}>Input: {tc.input}</span>
                    <span style={{ color: tc.status === "passed" ? "#6ee7b7" : "#fca5a5" }}>
                      Output: {tc.actual ?? "—"}
                    </span>
                    <span style={{ color: "#cbd5e1" }}>Expected: {tc.expected}</span>
                    {tc.error && <span style={{ color: "#fca5a5", width: "100%" }}>Runtime Error: {tc.error}</span>}
                  </div>
                ))}
              </div>
            )}

            {outputTab === "console" && (
              <pre style={{ margin: 0, fontFamily: "monospace", fontSize: "0.76rem", color: "#cbd5e1", whiteSpace: "pre-wrap" }} data-testid="dsa-console-output">
                {executionOutput || "Run your code to view stdout/stderr output."}
              </pre>
            )}

            {outputTab === "history" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                {submissionHistory.length === 0 ? (
                  <span style={{ color: "#64748b" }}>No submissions yet in this session.</span>
                ) : (
                  submissionHistory.map((h) => (
                    <div key={h.id} style={{ display: "flex", justifyContent: "space-between", padding: "0.4rem 0.6rem", background: "rgba(15,23,42,0.65)", borderRadius: 6 }}>
                      <span>Submission #{h.id} ({h.language})</span>
                      <span style={{ color: "#a78bfa" }}>{h.status} · {h.time}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {outputTab === "preview" && isFrontendTask && (
              <iframe
                title="Live Frontend Preview"
                sandbox="allow-scripts"
                srcDoc={previewSrcDoc}
                style={{ width: "100%", height: "100%", border: "1px solid rgba(148,163,184,0.2)", borderRadius: 8, background: "#ffffff" }}
              />
            )}
          </div>
        </div>
      </section>

      {/* ── RIGHT PANEL: COLLAPSIBLE GUIDANCE + READABLE CYRA AI CHAT ────── */}
      <aside className="ivs-code-panel" aria-label="Cyra coding assistant" data-testid="dsa-cyra-panel">
        <div className="ivs-panel-header">
          <button
            type="button"
            onClick={() => setRightCollapsed((v) => !v)}
            style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", padding: 2 }}
            aria-label={rightCollapsed ? "Expand Cyra panel" : "Collapse Cyra panel"}
            title={rightCollapsed ? "Expand Cyra panel" : "Collapse Cyra panel"}
          >
            {rightCollapsed ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
          </button>

          {!rightCollapsed && (
            <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flex: 1, minWidth: 0 }}>
              <div style={{ width: 34, height: 34, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", borderRadius: "50%" }}>
                <CyraRobotAvatar isSpeaking={isAgentSpeaking} isThinking={cyraBusy || loading} size={32} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: "0.84rem", fontWeight: 700, color: "#f8fafc" }}>Cyra Coding Tutor</div>
                <div style={{ fontSize: "0.7rem", color: "#a78bfa", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {cyraBusy || loading ? "Analyzing…" : isAgentSpeaking ? "Speaking…" : `Q${effectiveCoreIndex}/${effectiveTotalQuestions} · ${currentLangObj?.label}`}
                </div>
              </div>
            </div>
          )}
        </div>

        {!rightCollapsed && (
          <>
            {/* Compact Collapsible Guidance Drawer */}
            <div style={{ borderBottom: "1px solid rgba(148,163,184,0.12)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.35rem 0.7rem", background: "rgba(10,14,28,0.85)" }}>
                <div style={{ display: "flex", gap: 4 }}>
                  {[
                    { id: "hints", label: "Hints" },
                    { id: "approach", label: "Approach" },
                    { id: "complexity", label: "Complexity" },
                    { id: "followups", label: "Prompts" },
                  ].map((tb) => (
                    <button
                      key={tb.id}
                      type="button"
                      className={`ivs-output-tab ${cyraTab === tb.id ? "active" : ""}`}
                      style={{ fontSize: "0.72rem", padding: "0.24rem 0.5rem" }}
                      onClick={() => {
                        setCyraTab(tb.id);
                        setGuidanceOpen(true);
                      }}
                    >
                      {tb.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setGuidanceOpen((v) => !v)}
                  style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", padding: 2 }}
                  aria-label="Toggle guidance drawer"
                >
                  {guidanceOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              </div>

              {guidanceOpen && (
                <div style={{ maxHeight: 145, overflowY: "auto", padding: "0.55rem 0.85rem", fontSize: "0.79rem", color: "#cbd5e1" }}>
                  {cyraTab === "hints" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <ol style={{ margin: 0, paddingLeft: "1.1rem", display: "flex", flexDirection: "column", gap: 4 }}>
                        {progressiveHints.slice(0, revealedHintCount).map((h, i) => (
                          <li key={i}>{h}</li>
                        ))}
                      </ol>
                      {revealedHintCount < progressiveHints.length && (
                        <button
                          type="button"
                          className="ivs-ctrl-btn"
                          style={{ fontSize: "0.72rem", alignSelf: "flex-start" }}
                          onClick={() => setRevealedHintCount((c) => Math.min(progressiveHints.length, c + 1))}
                        >
                          Reveal Hint {revealedHintCount + 1} of {progressiveHints.length}
                        </button>
                      )}
                    </div>
                  )}

                  {cyraTab === "approach" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <div>{qObj.approach || `Identify invariants and optimal data structures for ${questionTitle || "this problem"}.`}</div>
                      <button
                        type="button"
                        className="ivs-ctrl-btn"
                        style={{ fontSize: "0.72rem", alignSelf: "flex-start" }}
                        onClick={() => askCyra("Explain the algorithm for this problem step by step.")}
                      >
                        <Sparkles size={11} />
                        <span>Explain Algorithm</span>
                      </button>
                    </div>
                  )}

                  {cyraTab === "complexity" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <div>Ask Cyra to evaluate the Time &amp; Space Big-O of your current {currentLangObj?.label} draft.</div>
                      <button
                        type="button"
                        className="ivs-ctrl-btn"
                        style={{ fontSize: "0.72rem", alignSelf: "flex-start" }}
                        onClick={() => askCyra("Explain time and space complexity of my current code.")}
                      >
                        <Sparkles size={11} />
                        <span>Analyze Complexity</span>
                      </button>
                    </div>
                  )}

                  {cyraTab === "followups" && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
                      {[
                        "Explain the problem in simple words",
                        "Explain my code line by line",
                        "Why is my code failing?",
                        "Give me an example walkthrough",
                      ].map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          className="ivs-quick-ask-btn"
                          onClick={() => askCyra(prompt)}
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Dedicated Scrollable AI Chat Area (14-15px, Markdown, Copy Code) */}
            <div className="ivs-chat-messages" data-testid="dsa-chat-messages">
              {cyraMessages.map((m) => {
                const isLong = m.text.length > 380;
                const isOpen = expandedMsgIds.has(m.id);
                const shownText = isLong && !isOpen ? `${m.text.slice(0, 360).trim()}…` : m.text;
                const codeBlock = m.role === "cyra" ? extractFirstCodeBlock(m.text) : null;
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
                        <div className="ivs-chat-md-content" dangerouslySetInnerHTML={{ __html: renderMarkdown(shownText) }} />
                      ) : (
                        <span>{m.text}</span>
                      )}
                      {codeBlock && (
                        <button
                          type="button"
                          className="ivs-ctrl-btn"
                          style={{ marginTop: 6, fontSize: "0.72rem", padding: "0.24rem 0.55rem" }}
                          onClick={() => {
                            navigator.clipboard?.writeText(codeBlock);
                            setCopiedMsgId(m.id);
                            setTimeout(() => setCopiedMsgId(null), 1400);
                          }}
                        >
                          {copiedMsgId === m.id ? <Check size={12} color="#34d399" /> : <Copy size={12} />}
                          <span>{copiedMsgId === m.id ? "Copied Code" : "Copy Code"}</span>
                        </button>
                      )}
                      {isLong && m.role === "cyra" && (
                        <button
                          type="button"
                          className="ivs-chat-expand-btn"
                          style={{ display: "block" }}
                          onClick={() =>
                            setExpandedMsgIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(m.id)) next.delete(m.id);
                              else next.add(m.id);
                              return next;
                            })
                          }
                        >
                          {isOpen ? "▲ Show less" : "▼ Show detailed explanation"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {cyraBusy && (
                <div className="ivs-chat-row cyra" data-testid="dsa-chat-thinking">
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
                askCyra();
              }}
            >
              <input
                type="text"
                className="ivs-chat-input"
                aria-label="Ask Cyra about code"
                value={cyraInput}
                onChange={(e) => setCyraInput(e.target.value)}
                placeholder="Ask Cyra about code, bugs, or complexity…"
              />
              <button
                type="submit"
                className="ivs-send-btn ivs-chat-send-btn"
                disabled={cyraBusy || !cyraInput.trim()}
                aria-label="Send DSA chat message"
              >
                <Send size={14} />
              </button>
            </form>
          </>
        )}
      </aside>
    </div>
  );
}
