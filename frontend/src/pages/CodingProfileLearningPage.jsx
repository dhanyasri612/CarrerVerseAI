import React, { useCallback, useEffect, useMemo, useState } from "react";
import Editor from "@monaco-editor/react";
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  ChevronRight,
  Code2,
  Copy,
  Database,
  ExternalLink,
  History,
  Layers,
  ListChecks,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Terminal,
  Upload,
  X,
} from "lucide-react";
import {
  askDsaStudioCyra,
  getDsaStudioDashboard,
  getDsaStudioProblemDetail,
  getDsaStudioProblems,
  runDsaStudioCode,
  saveDsaStudioRevision,
  submitDsaStudioCode,
  syncDsaStudioPlatforms,
} from "../services/careerService";
import { getApiError } from "../services/api";
import { useTheme } from "../context/ThemeContext";
import { ErrorState, LoadingState } from "../components/AsyncState";
import CyraMarkdownMessage from "../components/github/CyraMarkdownMessage";
import DsaImportHistoryModal from "../components/dsa/DsaImportHistoryModal";
import "./CodingProfileLearningPage.css";

const NAV_SECTIONS = [
  { id: "overview", label: "Overview", icon: Layers },
  { id: "solved", label: "Solved Problems", icon: CheckCircle2 },
  { id: "learn", label: "Learn & Solve", icon: Code2 },
  { id: "curriculum", label: "Topic Curriculum", icon: ListChecks },
  { id: "explorer", label: "Problem Explorer", icon: Database },
  { id: "history", label: "Revision History", icon: History },
];

const REVISION_MODES = [
  { key: "quick_revision", label: "1. Quick Revision" },
  { key: "optimal_solution", label: "2. Optimal Solution" },
  { key: "explain_approach", label: "3. Explain Approach" },
  { key: "alternatives", label: "4. Alternatives" },
  { key: "interview_challenge", label: "5. Follow-up" },
  { key: "similar_practice", label: "6. Variation" },
];

function getStarterFor(problem, langId) {
  const sc = problem?.starter_code || {};
  if (sc[langId]) return sc[langId];
  const title = problem?.title || "Solution";
  if (langId === "java") return `class Solution {\n    public Object solve(Object input) {\n        // ${title}\n        return input;\n    }\n}\n`;
  if (langId === "cpp") return `#include <iostream>\nusing namespace std;\n\nint main() {\n    // ${title}\n    return 0;\n}\n`;
  if (langId === "javascript" || langId === "typescript") return `function solve(input) {\n  // ${title}\n  return input;\n}\n`;
  return `# ${title}\ndef solve(data):\n    # Write your solution here\n    return data\n`;
}

export default function CodingProfileLearningPage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const palette = useMemo(
    () => ({
      bg: isDark ? "#0b0f1c" : "#f8fafc",
      panel: isDark ? "#111629" : "#ffffff",
      panelAlt: isDark ? "#161c33" : "#f1f5f9",
      border: isDark ? "#232a45" : "#e2e8f0",
      text: isDark ? "#f1f5f9" : "#0f172a",
      muted: isDark ? "#94a3b8" : "#64748b",
      accent: "#8b5cf6",
      accentSoft: isDark ? "rgba(139, 92, 246, 0.16)" : "rgba(139, 92, 246, 0.1)",
    }),
    [isDark]
  );

  // Overview & catalogue state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [overview, setOverview] = useState(null);
  const [syncing, setSyncing] = useState(false);

  // Navigation & server-side paginated query state
  const [section, setSection] = useState("overview");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [topicFilter, setTopicFilter] = useState("all");
  const [difficultyFilter, setDifficultyFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [revisionFilter, setRevisionFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("default");
  const [page, setPage] = useState(1);
  const [problemsRes, setProblemsRes] = useState({ total: 0, page: 1, total_pages: 1, items: [] });
  const [problemsLoading, setProblemsLoading] = useState(false);

  // Import Solved History Modal
  const [importOpen, setImportOpen] = useState(false);
  const [importPlatform, setImportPlatform] = useState("LeetCode");
  const [importText, setImportText] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState("");

  // IDE Workspace state
  const [activeProblem, setActiveProblem] = useState(null);
  const [problemLoading, setProblemLoading] = useState(false);
  const [editorLang, setEditorLang] = useState("python");
  const [codeMap, setCodeMap] = useState({});
  const [customInput, setCustomInput] = useState("");
  const [bottomOpen, setBottomOpen] = useState(true);
  const [execBusy, setExecBusy] = useState(false);
  const [execResult, setExecResult] = useState(null);
  const [hintStage, setHintStage] = useState(0);
  const [activeRevisionMode, setActiveRevisionMode] = useState("quick_revision");
  const [mobileTab, setMobileTab] = useState("problem"); // problem | editor | results | cyra

  // Resizable panels & Cyra AI
  const [leftWidth, setLeftWidth] = useState(370);
  const [cyraOpen, setCyraOpen] = useState(true);
  const [cyraWidth, setCyraWidth] = useState(320);
  const [cyraMessages, setCyraMessages] = useState([]);
  const [cyraInput, setCyraInput] = useState("");
  const [cyraBusy, setCyraBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await getDsaStudioDashboard();
      setOverview(res);
    } catch (err) {
      setError(getApiError(err, "Unable to load DSA Learning Studio."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Fetch server-side paginated problems whenever section or filters change
  const fetchProblems = useCallback(async () => {
    setProblemsLoading(true);
    try {
      const effectiveStatus =
        section === "solved"
          ? "solved"
          : section === "learn" && statusFilter === "all"
          ? "all"
          : statusFilter;

      const res = await getDsaStudioProblems({
        platform: platformFilter,
        topic: topicFilter,
        difficulty: difficultyFilter,
        status: effectiveStatus,
        revision_status: revisionFilter,
        search: searchQuery,
        sort_by: sortBy,
        page,
        page_size: 25,
      });
      setProblemsRes(res);
    } catch {
      // ignore
    } finally {
      setProblemsLoading(false);
    }
  }, [section, platformFilter, topicFilter, difficultyFilter, statusFilter, revisionFilter, searchQuery, sortBy, page]);

  useEffect(() => {
    if (["solved", "learn", "explorer"].includes(section)) {
      fetchProblems();
    }
  }, [section, fetchProblems]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await syncDsaStudioPlatforms();
      setOverview(res);
      fetchProblems();
    } catch (err) {
      setError(getApiError(err, "Sync failed."));
    } finally {
      setSyncing(false);
    }
  };

  const handleImportSolved = async () => {
    if (!importText.trim()) return;
    setImportBusy(true);
    setImportResult("");
    try {
      const res = await importDsaStudioSolved({ platform: importPlatform, raw_input: importText });
      setImportResult(`Imported & matched ${res.matched_imported} solved problems on ${importPlatform}.`);
      setImportText("");
      await loadOverview();
      fetchProblems();
    } catch (err) {
      setImportResult(getApiError(err, "Import failed."));
    } finally {
      setImportBusy(false);
    }
  };

  const openProblemWorkspace = async (row) => {
    setProblemLoading(true);
    setActiveProblem(row);
    setExecResult(null);
    setHintStage(0);
    setActiveRevisionMode("quick_revision");
    setMobileTab("problem");
    try {
      const detail = await getDsaStudioProblemDetail(row.id);
      const merged = { ...row, ...detail };
      setActiveProblem(merged);
      if (detail.saved_code) {
        const nextMap = {};
        Object.entries(detail.saved_code).forEach(([lang, code]) => {
          nextMap[`${row.id}:${lang}`] = code;
        });
        setCodeMap((prev) => ({ ...prev, ...nextMap }));
      }
      setCyraMessages([
        {
          role: "assistant",
          content: merged.solved
            ? `**Revision Coach — ${merged.title}** (${merged.topic}). Recall your approach, compare optimal complexity, or test a follow-up variation!`
            : `**Guided Teacher — ${merged.title}** (${merged.topic}, ${merged.difficulty}). Ask for Hint 1 or explain your initial idea to get started.`,
        },
      ]);
    } catch {
      // keep row fallback
    } finally {
      setProblemLoading(false);
    }
  };

  const supportedLangs = overview?.supported_languages || [
    { id: "python", label: "Python 3", monaco: "python" },
    { id: "java", label: "Java 17", monaco: "java" },
    { id: "cpp", label: "C++", monaco: "cpp" },
    { id: "javascript", label: "JavaScript", monaco: "javascript" },
    { id: "typescript", label: "TypeScript", monaco: "typescript" },
  ];

  const codeKey = activeProblem ? `${activeProblem.id}:${editorLang}` : "";
  const currentCode = activeProblem
    ? codeMap[codeKey] ?? getStarterFor(activeProblem, editorLang)
    : "";

  const handleRunOrSubmit = async (mode) => {
    if (!activeProblem) return;
    setExecBusy(true);
    setBottomOpen(true);
    try {
      const fn = mode === "submit" ? submitDsaStudioCode : runDsaStudioCode;
      const res = await fn({
        problem_id: activeProblem.id,
        language: editorLang,
        source_code: currentCode,
        custom_input: mode === "run" ? customInput : null,
      });
      setExecResult(res);
      if (mode === "submit" && res.passed) {
        setActiveProblem((prev) => (prev ? { ...prev, solved: true, status: "solved" } : prev));
        loadOverview();
      }
    } catch (err) {
      setExecResult({ sandbox_executed: false, passed: false, message: getApiError(err, "Execution failed.") });
    } finally {
      setExecBusy(false);
    }
  };

  const handleRevisionStep = async (stepKey) => {
    if (!activeProblem) return;
    setActiveRevisionMode(stepKey);
    try {
      const res = await saveDsaStudioRevision({ problem_id: activeProblem.id, step_key: stepKey, completed: true });
      setActiveProblem((prev) =>
        prev ? { ...prev, revision_status: res.revision_status, revision_steps: res.revision_steps } : prev
      );
    } catch {
      // ignore
    }
  };

  const handleAskCyra = async (customPrompt = null) => {
    const q = (customPrompt ?? cyraInput).trim();
    if (!q || !activeProblem || cyraBusy) return;
    if (!customPrompt) setCyraInput("");
    setCyraOpen(true);
    const nextMsgs = [...cyraMessages, { role: "user", content: q }];
    setCyraMessages(nextMsgs);
    setCyraBusy(true);
    try {
      const res = await askDsaStudioCyra({
        problem_title: activeProblem.title,
        platform: activeProblem.platform,
        topic: activeProblem.topic,
        difficulty: activeProblem.difficulty,
        is_solved: !!activeProblem.solved,
        revision_mode: activeProblem.solved ? activeRevisionMode : null,
        language: editorLang,
        code: currentCode,
        test_result_summary: execResult?.message || "",
        message: q,
        chat_history: nextMsgs.slice(-6),
      });
      setCyraMessages((prev) => [...prev, { role: "assistant", content: res?.reply || "Let's walk through this." }]);
    } catch (err) {
      setCyraMessages((prev) => [...prev, { role: "assistant", content: `**Error:** ${getApiError(err, "Cyra unavailable.")}` }]);
    } finally {
      setCyraBusy(false);
    }
  };

  const startResize = (which) => (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = which === "left" ? leftWidth : cyraWidth;
    const onMove = (ev) => {
      const delta = ev.clientX - startX;
      if (which === "left") setLeftWidth(Math.min(520, Math.max(280, startW + delta)));
      else setCyraWidth(Math.min(400, Math.max(260, startW - delta)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  if (loading) {
    return (
      <div style={{ padding: 28 }}>
        <LoadingState message="Loading DSA Learning Studio & syncing platform catalogues..." />
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: 28 }}>
        <ErrorState message={error} onRetry={loadOverview} />
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // VS CODE / LEETCODE PROBLEM WORKSPACE
  // -------------------------------------------------------------------------
  if (activeProblem) {
    const isSolved = !!activeProblem.solved;
    const hints = activeProblem.hints || [];
    const stagedHints = [
      hints[0] || `Conceptual clue: Identify the core ${activeProblem.topic} invariant.`,
      hints[1] || "Approach clue: Consider how a hash map, two pointers, or auxiliary structure avoids nested scans.",
      hints[2] || "Algorithm clue: Update your state in a single pass and guard boundary cases.",
    ];

    return (
      <div className="cv-studio-root" style={{ backgroundColor: palette.bg, color: palette.text }}>
        <header
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "8px 16px",
            backgroundColor: palette.panel,
            borderBottom: `1px solid ${palette.border}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <button
              type="button"
              onClick={() => setActiveProblem(null)}
              className="cv-studio-pill"
              style={{ border: `1px solid ${palette.border}`, backgroundColor: palette.panelAlt }}
            >
              <ArrowLeft size={14} />
              <span>Back</span>
            </button>
            <strong style={{ fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {activeProblem.title}
            </strong>
            <span
              style={{
                fontSize: 11,
                padding: "2px 8px",
                borderRadius: 99,
                backgroundColor: isSolved ? "rgba(16,185,129,0.15)" : palette.accentSoft,
                color: isSolved ? "#34d399" : "#a78bfa",
                fontWeight: 600,
              }}
            >
              {isSolved ? "Solved" : activeProblem.status === "unsolved" ? "Unsolved" : "Unknown Status"}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {activeProblem.url && (
              <a
                href={activeProblem.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "#a78bfa" }}
              >
                <ExternalLink size={13} />
                {activeProblem.platform}
              </a>
            )}
            <button
              type="button"
              onClick={() => setCyraOpen((o) => !o)}
              className="cv-studio-pill"
              style={{ backgroundColor: palette.accent, color: "#ffffff" }}
            >
              <Bot size={14} />
              <span>{cyraOpen ? "Hide Cyra" : "Cyra AI"}</span>
            </button>
          </div>
        </header>

        <div className="cv-studio-ide">
          {/* LEFT: PROBLEM PANEL */}
          <section
            style={{
              width: `${leftWidth}px`,
              flexShrink: 0,
              overflowY: "auto",
              padding: 16,
              backgroundColor: palette.panel,
              borderRight: `1px solid ${palette.border}`,
              display: mobileTab === "problem" || window.innerWidth > 1024 ? "flex" : "none",
              flexDirection: "column",
              gap: 14,
            }}
          >
            {problemLoading ? (
              <LoadingState message="Loading problem statement..." />
            ) : (
              <>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, fontSize: 11.5 }}>
                  <span style={{ padding: "2px 8px", borderRadius: 4, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}` }}>
                    {activeProblem.platform}
                  </span>
                  <span style={{ padding: "2px 8px", borderRadius: 4, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}` }}>
                    {activeProblem.difficulty}
                  </span>
                  <span style={{ padding: "2px 8px", borderRadius: 4, backgroundColor: palette.accentSoft, color: "#a78bfa" }}>
                    {activeProblem.topic}
                  </span>
                </div>

                {isSolved ? (
                  <div className="cv-studio-card" style={{ backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}` }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: "#34d399", marginBottom: 8 }}>
                      Revision Modes ({activeProblem.revision_status})
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                      {REVISION_MODES.map((rm) => {
                        const done = !!activeProblem.revision_steps?.[rm.key];
                        const active = activeRevisionMode === rm.key;
                        return (
                          <button
                            key={rm.key}
                            type="button"
                            onClick={() => {
                              handleRevisionStep(rm.key);
                              handleAskCyra(`Walk me through "${rm.label}" for ${activeProblem.title}.`);
                            }}
                            style={{
                              padding: "4px 8px",
                              borderRadius: 5,
                              fontSize: 11,
                              backgroundColor: active ? palette.accent : palette.bg,
                              color: active ? "#fff" : done ? "#34d399" : palette.muted,
                              border: `1px solid ${palette.border}`,
                            }}
                          >
                            {done ? "✓ " : ""}
                            {rm.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="cv-studio-card" style={{ backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}` }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: "#a78bfa", marginBottom: 8 }}>
                      Staged Hints
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: hintStage > 0 ? 8 : 0 }}>
                      {[1, 2, 3].map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setHintStage(lvl)}
                          style={{
                            padding: "4px 8px",
                            borderRadius: 5,
                            fontSize: 11,
                            backgroundColor: hintStage >= lvl ? palette.accent : palette.bg,
                            color: hintStage >= lvl ? "#fff" : palette.muted,
                            border: `1px solid ${palette.border}`,
                          }}
                        >
                          Hint {lvl}
                        </button>
                      ))}
                    </div>
                    {hintStage > 0 && (
                      <div style={{ fontSize: 12, color: palette.muted, lineHeight: 1.5 }}>
                        {stagedHints.slice(0, hintStage).map((h, i) => (
                          <div key={i} style={{ marginTop: 4 }}>
                            <strong>Stage {i + 1}:</strong> {h}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div style={{ fontSize: 13, lineHeight: 1.65 }}>
                  <CyraMarkdownMessage content={activeProblem.description || ""} isDark={isDark} palette={palette} />
                </div>

                {activeProblem.examples?.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <strong style={{ fontSize: 12.5 }}>Examples</strong>
                    {activeProblem.examples.map((ex, i) => (
                      <div key={i} style={{ padding: 10, borderRadius: 6, backgroundColor: palette.panelAlt, fontFamily: "monospace", fontSize: 11.5 }}>
                        <div>Input: {ex.input}</div>
                        <div>Output: {ex.output}</div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          <div onMouseDown={startResize("left")} className="cv-studio-resizer" />

          {/* CENTER: MONACO EDITOR + TEST CONSOLE */}
          <section style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                padding: "8px 12px",
                backgroundColor: palette.panel,
                borderBottom: `1px solid ${palette.border}`,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <select
                  value={editorLang}
                  onChange={(e) => setEditorLang(e.target.value)}
                  style={{ padding: "4px 10px", borderRadius: 6, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, color: palette.text, fontSize: 12 }}
                >
                  {supportedLangs.map((l) => (
                    <option key={l.id} value={l.id}>{l.label}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setCodeMap((p) => ({ ...p, [codeKey]: getStarterFor(activeProblem, editorLang) }))}
                  className="cv-studio-pill"
                  style={{ border: `1px solid ${palette.border}`, color: palette.muted }}
                >
                  <RotateCcw size={12} />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(currentCode)}
                  className="cv-studio-pill"
                  style={{ border: `1px solid ${palette.border}`, color: palette.muted }}
                >
                  <Copy size={12} />
                  <span>Copy</span>
                </button>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 11, color: overview?.sandbox_healthy ? "#34d399" : "#fbbf24" }}>
                  {overview?.sandbox_healthy ? "Sandbox Online" : "Sandbox Offline"}
                </span>
                <button
                  type="button"
                  disabled={execBusy}
                  onClick={() => handleRunOrSubmit("run")}
                  className="cv-studio-pill"
                  style={{ border: `1px solid ${palette.border}`, backgroundColor: palette.panelAlt }}
                >
                  <Play size={12} />
                  <span>{execBusy ? "Running..." : "Run Code"}</span>
                </button>
                <button
                  type="button"
                  disabled={execBusy}
                  onClick={() => handleRunOrSubmit("submit")}
                  className="cv-studio-pill"
                  style={{ backgroundColor: palette.accent, color: "#ffffff" }}
                >
                  <Terminal size={12} />
                  <span>Submit</span>
                </button>
              </div>
            </div>

            <div style={{ flex: 1, minHeight: 240 }}>
              <Editor
                height="100%"
                language={supportedLangs.find((l) => l.id === editorLang)?.monaco || "python"}
                theme={isDark ? "vs-dark" : "light"}
                value={currentCode}
                onChange={(v) => setCodeMap((p) => ({ ...p, [codeKey]: v ?? "" }))}
                options={{ minimap: { enabled: false }, fontSize: 13, automaticLayout: true }}
              />
            </div>

            {bottomOpen && (
              <div
                style={{
                  height: 165,
                  overflowY: "auto",
                  padding: 12,
                  backgroundColor: palette.panel,
                  borderTop: `1px solid ${palette.border}`,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: palette.muted }}>Custom Input:</span>
                  <input
                    type="text"
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    placeholder="Optional stdin..."
                    style={{ flex: 1, padding: "4px 8px", borderRadius: 5, fontSize: 11.5, fontFamily: "monospace", backgroundColor: palette.bg, border: `1px solid ${palette.border}`, color: palette.text }}
                  />
                </div>
                {execResult ? (
                  <div style={{ fontSize: 12 }}>
                    <div style={{ fontWeight: 600, color: execResult.passed ? "#34d399" : "#fbbf24" }}>
                      {execResult.message}
                    </div>
                    {(execResult.sample_results || []).map((r) => (
                      <div key={r.case} style={{ fontFamily: "monospace", fontSize: 11.5, marginTop: 4 }}>
                        Case {r.case}: {r.passed ? "PASS" : "FAIL"} | Output: `{r.actual || r.runtime_error || r.compile_error}`
                        {r.time_ms ? ` (${r.time_ms}ms)` : ""}
                      </div>
                    ))}
                    {execResult.hidden_summary && (
                      <div style={{ fontSize: 11.5, marginTop: 4, color: palette.muted }}>
                        Hidden Suite: {execResult.hidden_summary.passed} / {execResult.hidden_summary.total} passed
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: palette.muted }}>
                    Click Run Code to execute against sample tests or Submit for the full suite.
                  </div>
                )}
              </div>
            )}
          </section>

          {/* RIGHT: CYRA AI TUTOR */}
          {cyraOpen && (
            <>
              <div onMouseDown={startResize("right")} className="cv-studio-resizer" />
              <aside
                style={{
                  width: `${cyraWidth}px`,
                  flexShrink: 0,
                  display: "flex",
                  flexDirection: "column",
                  backgroundColor: palette.panel,
                  borderLeft: `1px solid ${palette.border}`,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderBottom: `1px solid ${palette.border}` }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <Sparkles size={14} style={{ color: "#a78bfa" }} />
                    <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                      Cyra — {isSolved ? "Revision Coach" : "Guided Tutor"}
                    </span>
                  </div>
                  <button type="button" onClick={() => setCyraOpen(false)}>
                    <X size={14} />
                  </button>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 5, padding: "8px 10px", borderBottom: `1px solid ${palette.border}` }}>
                  {(isSolved
                    ? ["Compare optimal vs brute-force", "Explain complexity", "Ask me a follow-up"]
                    : ["Explain simply", "Give me a hint", "Find the bug in my code"]
                  ).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleAskCyra(p)}
                      style={{ padding: "3px 8px", borderRadius: 5, fontSize: 11, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}` }}
                    >
                      {p}
                    </button>
                  ))}
                </div>

                <div style={{ flex: 1, overflowY: "auto", padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                  {cyraMessages.map((m, idx) => (
                    <div key={idx} style={{ padding: 9, borderRadius: 7, fontSize: 12, backgroundColor: m.role === "user" ? palette.accentSoft : palette.panelAlt, border: `1px solid ${palette.border}` }}>
                      {m.role === "user" ? m.content : <CyraMarkdownMessage content={m.content} isDark={isDark} palette={palette} />}
                    </div>
                  ))}
                  {cyraBusy && <div style={{ fontSize: 11.5, color: palette.muted }}>Cyra is thinking...</div>}
                </div>

                <form
                  onSubmit={(e) => { e.preventDefault(); handleAskCyra(); }}
                  style={{ display: "flex", gap: 6, padding: 10, borderTop: `1px solid ${palette.border}` }}
                >
                  <input
                    type="text"
                    value={cyraInput}
                    onChange={(e) => setCyraInput(e.target.value)}
                    placeholder="Ask Cyra..."
                    style={{ flex: 1, padding: "6px 10px", borderRadius: 6, fontSize: 12, backgroundColor: palette.bg, border: `1px solid ${palette.border}`, color: palette.text }}
                  />
                  <button type="submit" disabled={!cyraInput.trim() || cyraBusy} style={{ padding: "6px 10px", borderRadius: 6, backgroundColor: palette.accent, color: "#fff" }}>
                    <Send size={13} />
                  </button>
                </form>
              </aside>
            </>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // MAIN 6-SECTION DSA LEARNING STUDIO
  // -------------------------------------------------------------------------
  const lc = overview?.platforms?.leetcode || {};
  const hr = overview?.platforms?.hackerrank || {};
  const topics = overview?.topics || [];
  const syncLogs = overview?.sync_logs || [];
  const totalCatalogue = (lc.catalogue_count || 0) + (hr.catalogue_count || 0);
  const totalVerifiedSolved = (lc.verified_solved || 0) + (hr.verified_solved || 0);

  return (
    <div className="cv-studio-root" style={{ backgroundColor: palette.bg, color: palette.text, padding: "18px 24px 32px", gap: 18 }}>
      {/* Header */}
      <header style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Layers size={22} style={{ color: "#8b5cf6" }} />
            <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>DSA Learning Studio</h1>
          </div>
          <p style={{ fontSize: 13, color: palette.muted, margin: "4px 0 0" }}>
            {totalCatalogue.toLocaleString()} catalogue problems across LeetCode & HackerRank • {totalVerifiedSolved} verified solved
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="cv-studio-pill"
            style={{ border: `1px solid ${palette.border}`, backgroundColor: palette.panel }}
          >
            <Upload size={13} />
            <span>Import Solved History</span>
          </button>
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="cv-studio-pill"
            style={{ backgroundColor: palette.accent, color: "#ffffff" }}
          >
            <RefreshCw size={13} />
            <span>{syncing ? "Syncing Catalogues..." : "Sync Catalogues"}</span>
          </button>
        </div>
      </header>

      {/* 6-Section Top Navigation */}
      <nav style={{ display: "flex", flexWrap: "wrap", gap: 6, borderBottom: `1px solid ${palette.border}`, paddingBottom: 10 }}>
        {NAV_SECTIONS.map((nav) => {
          const Icon = nav.icon;
          const active = section === nav.id;
          return (
            <button
              key={nav.id}
              type="button"
              onClick={() => { setSection(nav.id); setPage(1); }}
              className="cv-studio-pill"
              style={{
                backgroundColor: active ? palette.accent : palette.panel,
                color: active ? "#ffffff" : palette.muted,
                border: `1px solid ${active ? palette.accent : palette.border}`,
              }}
            >
              <Icon size={14} />
              <span>{nav.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Import Solved History Modal */}
      <DsaImportHistoryModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          loadOverview();
          fetchProblems();
        }}
        palette={palette}
        platforms={overview?.platforms}
      />

      {/* 1. OVERVIEW */}
      {section === "overview" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 14 }}>
            {/* LeetCode Card */}
            <div className="cv-studio-card" style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}`, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 15 }}>LeetCode ({lc.username || "Not Connected"})</strong>
                <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 99, backgroundColor: palette.accentSoft, color: "#a78bfa" }}>
                  {lc.history_completeness === "full" ? "Full History" : "Partial History"}
                </span>
              </div>
              <div style={{ fontSize: 12.5, display: "flex", flexWrap: "wrap", gap: 14 }}>
                <span>Catalogue: <strong>{lc.catalogue_count?.toLocaleString()}</strong></span>
                <span>Reported Solved: <strong>{lc.reported_solved}</strong></span>
                <span>Verified Slugs: <strong style={{ color: "#34d399" }}>{lc.verified_solved}</strong></span>
                <span>Unknown: <strong style={{ color: "#fbbf24" }}>{lc.unknown_count?.toLocaleString()}</strong></span>
              </div>
              <div style={{ fontSize: 11.5, color: palette.muted }}>{lc.provenance}</div>
            </div>

            {/* HackerRank Card */}
            <div className="cv-studio-card" style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}`, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 15 }}>HackerRank ({hr.username || "Not Connected"})</strong>
                <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 99, backgroundColor: palette.accentSoft, color: "#a78bfa" }}>
                  {hr.history_completeness === "full" ? "Full History" : "Aggregate Stats Only"}
                </span>
              </div>
              <div style={{ fontSize: 12.5, display: "flex", flexWrap: "wrap", gap: 14 }}>
                <span>Catalogue: <strong>{hr.catalogue_count?.toLocaleString()}</strong></span>
                <span>Reported Solved: <strong>{hr.reported_solved}</strong></span>
                <span>Verified Slugs: <strong style={{ color: "#34d399" }}>{hr.verified_solved}</strong></span>
                <span>Unknown: <strong style={{ color: "#fbbf24" }}>{hr.unknown_count?.toLocaleString()}</strong></span>
              </div>
              <div style={{ fontSize: 11.5, color: palette.muted }}>{hr.provenance}</div>
            </div>
          </div>

          {/* Compact Topic Mastery Preview */}
          <div className="cv-studio-card" style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <strong style={{ fontSize: 14 }}>Topic Breakdown Across Full Catalogue</strong>
              <button type="button" onClick={() => setSection("curriculum")} style={{ fontSize: 12, color: "#a78bfa" }}>
                View Curriculum →
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
              {topics.slice(0, 8).map((t) => (
                <button
                  key={t.topic}
                  type="button"
                  onClick={() => { setTopicFilter(t.topic); setSection("explorer"); setPage(1); }}
                  style={{ textAlign: "left", padding: 10, borderRadius: 8, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}` }}
                >
                  <div style={{ fontWeight: 600, fontSize: 12.5 }}>{t.topic}</div>
                  <div style={{ fontSize: 11.5, color: palette.muted, marginTop: 3 }}>
                    {t.total} total • {t.solved} solved • {t.unknown > 0 ? `${t.unknown} unknown` : `${t.unsolved} unsolved`}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. SOLVED, 3. LEARN & SOLVE, 5. PROBLEM EXPLORER (SERVER-PAGINATED TABLE) */}
      {["solved", "learn", "explorer"].includes(section) && (
        <div className="cv-studio-card" style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}`, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 10px", borderRadius: 7, backgroundColor: palette.bg, border: `1px solid ${palette.border}` }}>
                <Search size={13} style={{ color: palette.muted }} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
                  placeholder="Search full catalogue..."
                  style={{ background: "transparent", border: "none", outline: "none", fontSize: 12, color: palette.text, width: 170 }}
                />
              </div>

              <select value={platformFilter} onChange={(e) => { setPlatformFilter(e.target.value); setPage(1); }} style={{ padding: "5px 8px", borderRadius: 6, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, color: palette.text, fontSize: 12 }}>
                <option value="all">All Platforms</option>
                <option value="LeetCode">LeetCode ({lc.catalogue_count || 0})</option>
                <option value="HackerRank">HackerRank ({hr.catalogue_count || 0})</option>
              </select>

              <select value={topicFilter} onChange={(e) => { setTopicFilter(e.target.value); setPage(1); }} style={{ padding: "5px 8px", borderRadius: 6, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, color: palette.text, fontSize: 12 }}>
                <option value="all">All Topics</option>
                {topics.map((t) => <option key={t.topic} value={t.topic}>{t.topic} ({t.total})</option>)}
              </select>

              <select value={difficultyFilter} onChange={(e) => { setDifficultyFilter(e.target.value); setPage(1); }} style={{ padding: "5px 8px", borderRadius: 6, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, color: palette.text, fontSize: 12 }}>
                <option value="all">All Difficulties</option>
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>

              {section !== "solved" && (
                <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} style={{ padding: "5px 8px", borderRadius: 6, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, color: palette.text, fontSize: 12 }}>
                  <option value="all">All Statuses</option>
                  <option value="solved">Solved</option>
                  <option value="unsolved">Unsolved (Full History)</option>
                  <option value="unknown">Unknown (Partial History)</option>
                </select>
              )}

              <select value={revisionFilter} onChange={(e) => { setRevisionFilter(e.target.value); setPage(1); }} style={{ padding: "5px 8px", borderRadius: 6, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, color: palette.text, fontSize: 12 }}>
                <option value="all">All Revision</option>
                <option value="Not Revised">Not Revised</option>
                <option value="Revising">Revising</option>
                <option value="Mastered">Mastered</option>
              </select>
            </div>

            <div style={{ fontSize: 12, color: palette.muted }}>
              {problemsRes.total?.toLocaleString()} matching problems • Page {problemsRes.page} of {problemsRes.total_pages}
            </div>
          </div>

          {problemsLoading ? (
            <LoadingState message="Querying catalogue..." />
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="cv-studio-table">
                <thead>
                  <tr style={{ borderBottom: `1px solid ${palette.border}`, color: palette.muted }}>
                    <th>Problem</th>
                    <th>Platform</th>
                    <th>Topic</th>
                    <th>Difficulty</th>
                    <th>Status</th>
                    <th>Revision</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(problemsRes.items || []).map((p) => (
                    <tr key={`${p.platform}-${p.id}`} style={{ borderBottom: `1px solid ${palette.border}` }}>
                      <td style={{ fontWeight: 600 }}>{p.title}</td>
                      <td>{p.platform}</td>
                      <td style={{ color: palette.muted }}>{p.topic}</td>
                      <td>{p.difficulty}</td>
                      <td style={{ color: p.solved ? "#34d399" : p.status === "unsolved" ? "#a78bfa" : "#fbbf24" }}>
                        {p.solved ? "Solved" : p.status === "unsolved" ? "Unsolved" : "Unknown"}
                      </td>
                      <td style={{ color: palette.muted }}>{p.revision_status}</td>
                      <td>
                        <button
                          type="button"
                          onClick={() => openProblemWorkspace(p)}
                          className="cv-studio-pill"
                          style={{
                            backgroundColor: p.solved ? "rgba(16,185,129,0.16)" : palette.accent,
                            color: p.solved ? "#34d399" : "#ffffff",
                            padding: "4px 10px",
                          }}
                        >
                          {p.solved ? "Revise" : "Open"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {problemsRes.total_pages > 1 && (
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="cv-studio-pill"
                style={{ border: `1px solid ${palette.border}`, opacity: page <= 1 ? 0.45 : 1 }}
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= problemsRes.total_pages}
                onClick={() => setPage((p) => Math.min(problemsRes.total_pages, p + 1))}
                className="cv-studio-pill"
                style={{ border: `1px solid ${palette.border}`, opacity: page >= problemsRes.total_pages ? 0.45 : 1 }}
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {/* 4. TOPIC CURRICULUM */}
      {section === "curriculum" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))", gap: 12 }}>
          {topics.map((t, idx) => (
            <button
              key={t.topic}
              type="button"
              onClick={() => { setTopicFilter(t.topic); setSection("explorer"); setPage(1); }}
              className="cv-studio-card"
              style={{ textAlign: "left", backgroundColor: palette.panel, border: `1px solid ${palette.border}`, display: "flex", flexDirection: "column", gap: 6 }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 13.5 }}>{idx + 1}. {t.topic}</strong>
                <ChevronRight size={14} style={{ color: palette.muted }} />
              </div>
              <div style={{ fontSize: 12, color: palette.muted }}>
                Total: {t.total} • Solved: {t.solved} • Revised: {t.revised}
              </div>
              <div style={{ fontSize: 11.5, color: palette.muted }}>
                E:{t.difficulty_dist.Easy} • M:{t.difficulty_dist.Medium} • H:{t.difficulty_dist.Hard}
                {t.unknown > 0 ? ` • Unknown: ${t.unknown}` : ` • Unsolved: ${t.unsolved}`}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* 6. REVISION & SYNC HISTORY */}
      {section === "history" && (
        <div className="cv-studio-card" style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}`, display: "flex", flexDirection: "column", gap: 10 }}>
          <strong style={{ fontSize: 15 }}>Platform Synchronization & Provenance History</strong>
          {syncLogs.map((l) => (
            <div key={l.id} style={{ padding: 10, borderRadius: 8, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, fontSize: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <strong>{l.platform} — {l.sync_status}</strong>
                <span style={{ color: palette.muted }}>{l.synced_at ? new Date(l.synced_at).toLocaleString() : ""}</span>
              </div>
              <div style={{ color: palette.muted, marginTop: 4 }}>
                Catalogue: {l.catalogue_count} • Verified Solved: {l.verified_solved_count} • Reported: {l.reported_solved_count}
              </div>
              <div style={{ fontSize: 11.5, color: palette.muted, marginTop: 2 }}>{l.provenance}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
