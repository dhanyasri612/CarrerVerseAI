/**
 * AdaptiveDsaRoom.jsx
 * CareerVerse Phase 2 – AI Adaptive DSA Practice Room
 *
 * Full-featured page integrating:
 *   • Personalized overview (topic mastery, weak/strong/unpractised)
 *   • Mode selector  (Learn Unsolved Concepts | Test My Mastery)
 *   • Problem workspace  (Monaco editor, run / submit, results)
 *   • Cyra DSA Tutor panel (collapsible, all action buttons)
 *   • Submission history
 * Design: cvd-* CSS variable system, matches DashboardReimagined.css
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Editor from "@monaco-editor/react";
import {
  AlertCircle,
  AlertTriangle,
  Beaker,
  BookOpen,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  Cpu,
  Flame,
  History,
  Info,
  Layers,
  Lightbulb,
  Loader2,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  X,
  XCircle,
  Zap,
} from "lucide-react";

import {
  getAdaptiveDsaOverview,
  generateAdaptiveDsaProblem,
  getAdaptiveDsaProblem,
  saveAdaptiveDraft,
  runAdaptiveCode,
  submitAdaptiveCode,
  askAdaptiveTutor,
} from "../services/careerService";
import { getApiError } from "../services/api";
import { useTheme } from "../context/ThemeContext";
import CyraMarkdownMessage from "../components/github/CyraMarkdownMessage";
import "./AdaptiveDsaRoom.css";

/* ─────────────────────────── constants ─────────────────────────── */

const LANGUAGES = [
  { id: "python",     label: "Python 3",           ext: ".py",   monacoLang: "python" },
  { id: "javascript", label: "JavaScript (Node 20)", ext: ".js", monacoLang: "javascript" },
  { id: "typescript", label: "TypeScript",          ext: ".ts",  monacoLang: "typescript" },
  { id: "java",       label: "Java 17",             ext: ".java", monacoLang: "java" },
  { id: "cpp",        label: "C++ (Clang 16)",      ext: ".cpp", monacoLang: "cpp" },
];

const TUTOR_ACTIONS = [
  { key: "explain_question",   label: "Explain Question",  icon: BookOpen,  color: "#6366f1" },
  { key: "explain_concept",    label: "Explain Concept",   icon: Brain,     color: "#7c3aed" },
  { key: "hint",               label: "Get a Hint",        icon: Lightbulb, color: "#f59e0b" },
  { key: "explain_algorithm",  label: "Explain Algorithm", icon: Layers,    color: "#0ea5e9" },
  { key: "review_code",        label: "Review My Code",    icon: Code2,     color: "#10b981" },
  { key: "complexity",         label: "Complexity Guide",  icon: Cpu,       color: "#64748b" },
  { key: "optimal_solution",   label: "Optimal Solution",  icon: Trophy,    color: "#ec4899", gated: true },
];

const DIFFICULTY_COLOR = {
  Easy:     { bg: "rgba(16,185,129,0.12)", text: "#059669", border: "rgba(16,185,129,0.3)" },
  Medium:   { bg: "rgba(245,158,11,0.12)", text: "#d97706", border: "rgba(245,158,11,0.3)" },
  Hard:     { bg: "rgba(239,68,68,0.12)",  text: "#dc2626", border: "rgba(239,68,68,0.3)" },
  Advanced: { bg: "rgba(124,58,237,0.12)", text: "#7c3aed", border: "rgba(124,58,237,0.3)" },
};

const LEVEL_COLOR = {
  mastered:    "#10b981",
  strong:      "#3b82f6",
  proficient:  "#6366f1",
  developing:  "#f59e0b",
  unpractised: "#94a3b8",
};

const DEFAULT_STARTERS = {
  python:     "# Write your solution here\ndef solve(nums):\n    pass\n",
  javascript: "// Write your solution here\nfunction solve(nums) {\n  \n}\n",
  typescript: "// Write your solution here\nfunction solve(nums: number[]): any {\n  \n}\n",
  java:       "// Write your solution here\npublic class Solution {\n    public Object solve(int[] nums) {\n        return null;\n    }\n}\n",
  cpp:        "// Write your solution here\n#include <bits/stdc++.h>\nusing namespace std;\nauto solve(vector<int>& nums) {\n    \n}\n",
};

/* ─────────────────────────── helpers ─────────────────────────── */

function useDebouncedCallback(fn, delay) {
  const timer = useRef(null);
  return useCallback((...args) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => fn(...args), delay);
  }, [fn, delay]);
}

function LevelPill({ level }) {
  return (
    <span
      className="adr-level-pill"
      style={{ color: LEVEL_COLOR[level] || "#94a3b8" }}
    >
      {level}
    </span>
  );
}

function DifficultyBadge({ diff }) {
  const c = DIFFICULTY_COLOR[diff] || DIFFICULTY_COLOR.Medium;
  return (
    <span
      className="adr-diff-badge"
      style={{ background: c.bg, color: c.text, border: `1px solid ${c.border}` }}
    >
      {diff}
    </span>
  );
}

function ConfidenceBar({ confidence, level }) {
  const pct = Math.round((confidence || 0) * 100);
  return (
    <div className="adr-conf-track">
      <div
        className="adr-conf-fill"
        style={{ width: `${pct}%`, background: LEVEL_COLOR[level] || "#6366f1" }}
      />
    </div>
  );
}

function VerdictBanner({ verdict, passedCount, totalCount }) {
  const isAccepted = verdict === "Accepted";
  const icon = isAccepted ? CheckCircle2 : verdict === "Compilation Error" ? AlertCircle : XCircle;
  const Icon = icon;
  return (
    <div className={`adr-verdict-banner ${isAccepted ? "adr-verdict-accept" : "adr-verdict-fail"}`}>
      <Icon size={18} />
      <span className="adr-verdict-label">{verdict}</span>
      {totalCount > 0 && (
        <span className="adr-verdict-cases">
          {passedCount} / {totalCount} test cases passed
        </span>
      )}
    </div>
  );
}

/* ─────────────────────────── Overview Section ─────────────────────────── */

function OverviewPanel({ overview, onSelectTopic }) {
  const {
    strong_topics = [],
    weak_topics = [],
    unpractised_topics = [],
    topic_mastery = [],
    mastery = {},
    recommended,
    recommended_next,
    recent_problems = [],
  } = overview || {};

  const masteryEntries = useMemo(() => {
    if (Array.isArray(topic_mastery) && topic_mastery.length > 0) {
      return topic_mastery.map((item) => [item.topic, item]);
    }
    return Object.entries(mastery || {});
  }, [topic_mastery, mastery]);

  const recObj = useMemo(() => {
    if (recommended?.topic) return recommended;
    if (recommended_next?.learn_unsolved) {
      // Backend may return an object { topic, level, ... } or a plain string
      const lu = recommended_next.learn_unsolved;
      return {
        topic: typeof lu === "object" ? lu.topic : lu,
        mode: "learn_unsolved",
        reason: "Targeted gap based on your verified problem-solving profile",
      };
    }
    if (recommended_next?.test_mastery) {
      const tm = recommended_next.test_mastery;
      return {
        topic: typeof tm === "object" ? tm.topic : tm,
        mode: "test_mastery",
        reason: "Challenge yourself with a harder variation of your strong topic",
      };
    }
    return null;
  }, [recommended, recommended_next]);

  return (
    <div className="adr-overview">
      {/* Stat row */}
      <div className="adr-stat-row">
        {[
          { label: "Topics Mastered",    value: strong_topics.length,      icon: Trophy,     color: "#10b981" },
          { label: "In Progress",         value: weak_topics.length,        icon: TrendingUp, color: "#f59e0b" },
          { label: "Not Yet Practiced",   value: unpractised_topics.length, icon: Target,     color: "#94a3b8" },
          { label: "Problems Generated",  value: overview?.total_generated ?? recent_problems.length ?? 0, icon: Zap, color: "#6366f1" },
        ].map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="adr-stat-card">
            <span className="adr-stat-icon" style={{ background: `${color}18`, color }}>
              <Icon size={16} />
            </span>
            <div>
              <div className="adr-stat-val">{value}</div>
              <div className="adr-stat-lbl">{label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Recommended next */}
      {recObj && (
        <div className="adr-recommended-card">
          <Sparkles size={16} className="adr-rec-icon" />
          <div className="adr-rec-body">
            <span className="adr-rec-label">Recommended Next</span>
            <strong className="adr-rec-topic">{recObj.topic}</strong>
            <span className="adr-rec-why">{recObj.reason}</span>
          </div>
          <button
            className="adr-rec-btn"
            onClick={() => onSelectTopic && onSelectTopic(recObj.topic, recObj.mode)}
          >
            Start <ChevronRight size={14} />
          </button>
        </div>
      )}

      {/* Topic mastery grid */}
      <div className="adr-mastery-grid">
        {masteryEntries.map(([topic, data]) => (
          <div
            key={topic}
            className="adr-mastery-item"
            onClick={() => onSelectTopic && onSelectTopic(topic, "learn_unsolved")}
            title={`Click to practice ${topic}`}
          >
            <div className="adr-mastery-header">
              <span className="adr-mastery-topic">{topic}</span>
              <LevelPill level={data.level} />
            </div>
            <ConfidenceBar confidence={data.confidence} level={data.level} />
            <div className="adr-mastery-footer">
              <span>{Math.round((data.confidence || 0) * 100)}% confidence</span>
              <span>{data.verified_problems ?? data.verified_solved_count ?? 0} solved</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─────────────────────────── Mode Selector ─────────────────────────── */

function ModeSelector({ mode, onModeChange }) {
  const modes = [
    {
      id: "learn_unsolved",
      title: "Learn Unsolved Concepts",
      desc: "Get problems from your weak or unpractised topics. Build from scratch with hints and guided teaching.",
      icon: BookOpen,
      gradient: "linear-gradient(135deg,#2563eb,#6366f1)",
    },
    {
      id: "test_mastery",
      title: "Test My Mastery",
      desc: "Generate harder variations of topics you have already solved. Prove you truly understand the pattern.",
      icon: ShieldCheck,
      gradient: "linear-gradient(135deg,#7c3aed,#ec4899)",
    },
  ];

  return (
    <div className="adr-mode-row">
      {modes.map((m) => {
        const Icon = m.icon;
        const active = mode === m.id;
        return (
          <button
            key={m.id}
            className={`adr-mode-card ${active ? "adr-mode-active" : ""}`}
            onClick={() => onModeChange(m.id)}
            style={active ? { "--mode-grad": m.gradient } : {}}
          >
            <span className="adr-mode-icon" style={{ background: active ? m.gradient : undefined }}>
              <Icon size={20} />
            </span>
            <div className="adr-mode-text">
              <strong>{m.title}</strong>
              <p>{m.desc}</p>
            </div>
            {active && <Check size={16} className="adr-mode-check" />}
          </button>
        );
      })}
    </div>
  );
}

/* ─────────────────────────── Topic Picker ─────────────────────────── */

function TopicPicker({ overview, onGenerate, generating }) {
  const [selTopic, setSelTopic] = useState("");
  const [selDiff, setSelDiff] = useState("");

  const topics = useMemo(() => {
    if (Array.isArray(overview?.topic_mastery) && overview.topic_mastery.length > 0) {
      return overview.topic_mastery.map((t) => t.topic).sort();
    }
    if (overview?.mastery) return Object.keys(overview.mastery).sort();
    return [];
  }, [overview]);

  return (
    <div className="adr-topic-picker">
      <div className="adr-topic-row">
        <div className="adr-select-wrap">
          <label className="adr-select-label">Topic (optional)</label>
          <select
            className="adr-select"
            value={selTopic}
            onChange={(e) => setSelTopic(e.target.value)}
          >
            <option value="">Auto-pick based on profile</option>
            {topics.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div className="adr-select-wrap">
          <label className="adr-select-label">Difficulty (optional)</label>
          <select
            className="adr-select"
            value={selDiff}
            onChange={(e) => setSelDiff(e.target.value)}
          >
            <option value="">Auto-pick based on mastery</option>
            {["Easy","Medium","Hard","Advanced"].map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <button
          className="adr-generate-btn"
          onClick={() => onGenerate(selTopic || null, selDiff || null)}
          disabled={generating}
        >
          {generating ? <Loader2 size={16} className="adr-spin" /> : <Sparkles size={16} />}
          {generating ? "Generating…" : "Generate Problem"}
        </button>
      </div>
      {generating && (
        <div className="adr-generating-notice">
          <Loader2 size={14} className="adr-spin" />
          Cyra is generating a personalized problem for you — running sandbox validation…
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────── Problem Statement ─────────────────────────── */

function ProblemStatement({ problem }) {
  const [showHints, setShowHints] = useState(false);
  const [revealedHints, setRevealedHints] = useState(0);
  const hints = problem.hints || [];

  return (
    <div className="adr-problem-statement">
      {/* Header */}
      <div className="adr-prob-header">
        <div className="adr-prob-meta">
          <DifficultyBadge diff={problem.difficulty} />
          <span className="adr-prob-topic">{problem.topic}</span>
          {problem.pattern && <span className="adr-prob-pattern">{problem.pattern}</span>}
        </div>
        {problem.is_ai_generated && (
          <span className="adr-ai-label">
            <Sparkles size={12} /> AI-Generated · Sandbox Validated
          </span>
        )}
      </div>
      <h2 className="adr-prob-title">{problem.title}</h2>
      <p className="adr-prob-desc">{problem.description}</p>

      {/* IO format */}
      {(problem.input_format || problem.output_format) && (
        <div className="adr-io-row">
          {problem.input_format && (
            <div className="adr-io-block">
              <div className="adr-io-label">Input Format</div>
              <p>{problem.input_format}</p>
            </div>
          )}
          {problem.output_format && (
            <div className="adr-io-block">
              <div className="adr-io-label">Output Format</div>
              <p>{problem.output_format}</p>
            </div>
          )}
        </div>
      )}

      {/* Constraints */}
      {problem.constraints?.length > 0 && (
        <div className="adr-constraints">
          <div className="adr-section-label">Constraints</div>
          <ul>
            {problem.constraints.map((c, i) => <li key={i}>{c}</li>)}
          </ul>
        </div>
      )}

      {/* Examples */}
      {problem.examples?.length > 0 && (
        <div className="adr-examples">
          <div className="adr-section-label">Examples</div>
          {problem.examples.map((ex, i) => (
            <div key={i} className="adr-example-block">
              <div className="adr-example-header">Example {i + 1}</div>
              <div className="adr-example-row">
                <span className="adr-ex-lbl">Input:</span>
                <code>{ex.input}</code>
              </div>
              <div className="adr-example-row">
                <span className="adr-ex-lbl">Output:</span>
                <code>{ex.output}</code>
              </div>
              {ex.explanation && <p className="adr-ex-explain">{ex.explanation}</p>}
            </div>
          ))}
        </div>
      )}

      {/* Complexity */}
      {(problem.time_complexity || problem.space_complexity) && (
        <div className="adr-complexity-row">
          {problem.time_complexity && (
            <span className="adr-cplx-chip"><Clock size={12} /> Time: {problem.time_complexity}</span>
          )}
          {problem.space_complexity && (
            <span className="adr-cplx-chip"><Cpu size={12} /> Space: {problem.space_complexity}</span>
          )}
        </div>
      )}

      {/* Progressive hints */}
      {hints.length > 0 && (
        <div className="adr-hints-section">
          <button
            className="adr-hints-toggle"
            onClick={() => setShowHints(!showHints)}
          >
            <Lightbulb size={14} />
            {showHints ? "Hide hints" : `Progressive Hints (${hints.length})`}
            {showHints ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
          {showHints && (
            <div className="adr-hints-list">
              {hints.slice(0, revealedHints + 1).map((h, i) => (
                <div key={i} className="adr-hint-item">
                  <span className="adr-hint-num">Hint {i + 1}</span>
                  <span>{h}</span>
                </div>
              ))}
              {revealedHints < hints.length - 1 && (
                <button
                  className="adr-reveal-btn"
                  onClick={() => setRevealedHints((r) => r + 1)}
                >
                  Reveal next hint →
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────── Code Editor ─────────────────────────── */

function CodeWorkspace({ problem, onRun, onSubmit, running, submitting }) {
  const { theme } = useTheme();
  const [language, setLanguage] = useState("python");
  const [codes, setCodes] = useState(() => {
    const init = {};
    LANGUAGES.forEach((l) => { init[l.id] = DEFAULT_STARTERS[l.id]; });
    return init;
  });
  const [runOutput, setRunOutput] = useState(null);
  const [submitResult, setSubmitResult] = useState(null);
  const [copyDone, setCopyDone] = useState(false);

  /* Restore saved drafts when problem loads */
  useEffect(() => {
    if (!problem?.saved_drafts) return;
    setCodes((prev) => ({ ...prev, ...problem.saved_drafts }));
    // Restore starter codes
    if (problem.starter_code) {
      setCodes((prev) => {
        const next = { ...prev };
        LANGUAGES.forEach((l) => {
          if (!prev[l.id] || prev[l.id] === DEFAULT_STARTERS[l.id]) {
            next[l.id] = problem.starter_code[l.id] || prev[l.id];
          }
        });
        return next;
      });
    }
  }, [problem?.id]);

  const currentCode = codes[language] || "";
  const monacoLang = LANGUAGES.find((l) => l.id === language)?.monacoLang || "python";

  const handleCode = (val) => {
    setCodes((prev) => ({ ...prev, [language]: val || "" }));
  };

  const handleRun = async () => {
    setRunOutput(null);
    setSubmitResult(null);
    const res = await onRun(language, currentCode);
    setRunOutput(res);
  };

  const handleSubmit = async () => {
    setRunOutput(null);
    setSubmitResult(null);
    const res = await onSubmit(language, currentCode);
    setSubmitResult(res);
  };

  const handleReset = () => {
    if (!window.confirm("Reset code to starter template?")) return;
    setCodes((prev) => ({
      ...prev,
      [language]: problem?.starter_code?.[language] || DEFAULT_STARTERS[language],
    }));
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(currentCode);
    setCopyDone(true);
    setTimeout(() => setCopyDone(false), 1500);
  };

  return (
    <div className="adr-workspace">
      {/* Toolbar */}
      <div className="adr-workspace-toolbar">
        <div className="adr-lang-row">
          {LANGUAGES.map((l) => (
            <button
              key={l.id}
              className={`adr-lang-btn ${language === l.id ? "adr-lang-active" : ""}`}
              onClick={() => setLanguage(l.id)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div className="adr-toolbar-actions">
          <button className="adr-icon-btn" title="Copy code" onClick={handleCopy}>
            {copyDone ? <Check size={14} /> : <Copy size={14} />}
          </button>
          <button className="adr-icon-btn" title="Reset code" onClick={handleReset}>
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      {/* Editor */}
      <div className="adr-editor-wrap">
        <Editor
          height="360px"
          language={monacoLang}
          theme={theme === "dark" ? "vs-dark" : "light"}
          value={currentCode}
          onChange={handleCode}
          options={{
            fontSize: 14,
            fontFamily: "JetBrains Mono, Fira Code, monospace",
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            lineNumbers: "on",
            renderLineHighlight: "line",
            automaticLayout: true,
            tabSize: 2,
          }}
        />
      </div>

      {/* Action row */}
      <div className="adr-action-row">
        <button
          className="adr-run-btn"
          onClick={handleRun}
          disabled={running || submitting}
        >
          {running ? <Loader2 size={15} className="adr-spin" /> : <Play size={15} />}
          {running ? "Running…" : "Run Tests"}
        </button>
        <button
          className="adr-submit-btn"
          onClick={handleSubmit}
          disabled={running || submitting}
        >
          {submitting ? <Loader2 size={15} className="adr-spin" /> : <Send size={15} />}
          {submitting ? "Submitting…" : "Submit"}
        </button>
      </div>

      {/* Run output */}
      {runOutput && (
        <div className="adr-run-output">
          <div className="adr-output-header">
            <Beaker size={14} /> Sample Test Results
          </div>
          {runOutput.results?.map((r, i) => (
            <div key={i} className={`adr-test-row ${r.passed ? "adr-test-pass" : "adr-test-fail"}`}>
              <span className="adr-test-num">Case {i + 1}</span>
              <span className={`adr-test-verdict ${r.passed ? "pass" : "fail"}`}>
                {r.passed ? <Check size={12}/> : <X size={12}/>}
                {r.passed ? "Passed" : "Failed"}
              </span>
              {!r.passed && r.actual_output && (
                <span className="adr-test-out">Got: <code>{r.actual_output}</code></span>
              )}
              {r.stderr && <span className="adr-test-err"><code>{r.stderr}</code></span>}
            </div>
          ))}
          {runOutput.message && <p className="adr-output-msg">{runOutput.message}</p>}
        </div>
      )}

      {/* Submit result */}
      {submitResult && <SubmitResultPanel result={submitResult} />}
    </div>
  );
}

/* ─────────────────────────── Submit Result Panel ─────────────────────────── */

function SubmitResultPanel({ result }) {
  const [open, setOpen] = useState(true);
  if (!result) return null;
  const { verdict, passed_count, total_count, runtime_ms, memory_kb, evaluation } = result;

  return (
    <div className="adr-submit-result">
      <div className="adr-submit-result-header" onClick={() => setOpen(!open)}>
        <VerdictBanner verdict={verdict} passedCount={passed_count} totalCount={total_count} />
        <button className="adr-icon-btn">
          {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {open && evaluation && (
        <div className="adr-eval-body">
          {/* Metrics */}
          <div className="adr-metrics-row">
            {runtime_ms != null && (
              <div className="adr-metric-chip">
                <Clock size={12} /> {runtime_ms}ms
              </div>
            )}
            {memory_kb != null && (
              <div className="adr-metric-chip">
                <Cpu size={12} /> {Math.round(memory_kb / 1024)}MB
              </div>
            )}
          </div>

          {/* Evaluation breakdown */}
          {evaluation.what_went_well && (
            <div className="adr-eval-section adr-eval-good">
              <strong>✅ What went well</strong>
              <p>{evaluation.what_went_well}</p>
            </div>
          )}
          {evaluation.needs_improvement && (
            <div className="adr-eval-section adr-eval-improve">
              <strong>⚡ Needs improvement</strong>
              <p>{evaluation.needs_improvement}</p>
            </div>
          )}
          {evaluation.algorithmic_assessment && (
            <div className="adr-eval-section adr-eval-algo">
              <strong>🧠 Algorithmic approach</strong>
              <p>{evaluation.algorithmic_assessment}</p>
            </div>
          )}
          {evaluation.recommended_next && (
            <div className="adr-eval-section adr-eval-next">
              <Sparkles size={13} />
              <strong>Next recommended:</strong> {evaluation.recommended_next}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────── Cyra Tutor Panel ─────────────────────────── */

function CyraTutorPanel({ problemId, language, currentCode, hasSubmitted, isDark }) {
  const [open, setOpen] = useState(true);
  const [messages, setMessages] = useState([
    {
      role: "cyra",
      content:
        "👋 Hi! I'm Cyra, your DSA Coach. Use the buttons below to get explanations, hints, or a code review. I'll guide you without giving away the answer too quickly!",
    },
  ]);
  const [loading, setLoading] = useState(false);
  const [customMsg, setCustomMsg] = useState("");
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [messages]);

  const callTutor = async (actionType, msg = "") => {
    if (!problemId) return;
    if (actionType === "optimal_solution" && !hasSubmitted) {
      setMessages((prev) => [
        ...prev,
        { role: "cyra", content: "⚠️ Please attempt a submission first before viewing the optimal solution." },
      ]);
      return;
    }
    setLoading(true);
    try {
      const res = await askAdaptiveTutor(problemId, {
        action_type: actionType,
        message: msg,
        code: currentCode,
        language,
      });
      const replyText = res?.reply || res?.response || res?.message || "Done!";
      setMessages((prev) => [
        ...prev,
        { role: "student", content: msg || actionType.replace(/_/g, " ") },
        { role: "cyra", content: replyText },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "cyra", content: `⚠️ ${getApiError(err)}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const sendCustom = async () => {
    if (!customMsg.trim()) return;
    const msg = customMsg.trim();
    setCustomMsg("");
    setMessages((prev) => [...prev, { role: "student", content: msg }]);
    setLoading(true);
    try {
      const res = await askAdaptiveTutor(problemId, {
        action_type: "custom",
        message: msg,
        code: currentCode,
        language,
      });
      const replyText = res?.reply || res?.response || res?.message || "Let me help!";
      setMessages((prev) => [
        ...prev,
        { role: "cyra", content: replyText },
      ]);
    } catch (err) {
      setMessages((prev) => [...prev, { role: "cyra", content: `⚠️ ${getApiError(err)}` }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`adr-tutor-panel ${open ? "adr-tutor-open" : "adr-tutor-collapsed"}`}>
      <div className="adr-tutor-header" onClick={() => setOpen(!open)}>
        <span className="adr-tutor-title">
          <Bot size={16} /> Cyra DSA Tutor
        </span>
        <button className="adr-icon-btn">
          {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {open && (
        <>
          {/* Quick action buttons */}
          <div className="adr-tutor-actions">
            {TUTOR_ACTIONS.map((a) => {
              const Icon = a.icon;
              return (
                <button
                  key={a.key}
                  className="adr-tutor-action-btn"
                  style={{ "--action-color": a.color }}
                  onClick={() => callTutor(a.key)}
                  disabled={loading}
                  title={a.gated && !hasSubmitted ? "Attempt a submission first" : a.label}
                >
                  <Icon size={13} />
                  {a.label}
                  {a.gated && !hasSubmitted && <span className="adr-lock">🔒</span>}
                </button>
              );
            })}
          </div>

          {/* Messages */}
          <div className="adr-tutor-messages">
            {messages.map((m, i) => (
              <div key={i} className={`adr-tutor-msg adr-tutor-msg-${m.role}`}>
                {m.role === "cyra" ? (
                  <CyraMarkdownMessage content={m.content} isDark={isDark} />
                ) : (
                  <span className="adr-student-bubble">{m.content}</span>
                )}
              </div>
            ))}
            {loading && (
              <div className="adr-tutor-msg adr-tutor-msg-cyra">
                <span className="adr-typing">
                  <Loader2 size={12} className="adr-spin" /> Cyra is thinking…
                </span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Custom input */}
          <div className="adr-tutor-input-row">
            <input
              className="adr-tutor-input"
              placeholder="Ask Cyra anything about this problem…"
              value={customMsg}
              onChange={(e) => setCustomMsg(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendCustom()}
              disabled={loading}
            />
            <button
              className="adr-tutor-send"
              onClick={sendCustom}
              disabled={loading || !customMsg.trim()}
            >
              <Send size={14} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/* ─────────────────────────── Submission History ─────────────────────────── */

function SubmissionHistory({ history }) {
  const [open, setOpen] = useState(false);
  if (!history?.length) return null;

  return (
    <div className="adr-history-section">
      <button className="adr-history-toggle" onClick={() => setOpen(!open)}>
        <History size={14} /> Submission History ({history.length})
        {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
      </button>
      {open && (
        <div className="adr-history-list">
          {history.map((h, i) => {
            const isAcc = h.verdict === "Accepted";
            return (
              <div key={i} className={`adr-history-item ${isAcc ? "adr-hist-pass" : "adr-hist-fail"}`}>
                <span className="adr-hist-verdict">{h.verdict}</span>
                <span className="adr-hist-cases">{h.passed_count}/{h.total_count} cases</span>
                <span className="adr-hist-lang">{h.language}</span>
                <span className="adr-hist-time">{new Date(h.created_at).toLocaleString()}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────── Main Page ─────────────────────────── */

export default function AdaptiveDsaRoom() {
  const { theme } = useTheme();

  /* ── State ── */
  const [tab, setTab] = useState("overview"); // overview | practice
  const [mode, setMode] = useState("learn_unsolved");
  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState(null);

  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState(null);

  const [problem, setProblem] = useState(null);
  const [history, setHistory] = useState([]);

  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);

  const [language, setLanguage] = useState("python");
  const [currentCode, setCurrentCode] = useState("");

  /* ── Load overview ── */
  useEffect(() => {
    setOverviewLoading(true);
    getAdaptiveDsaOverview()
      .then((data) => {
        setOverview(data);
        setOverviewLoading(false);
      })
      .catch((err) => {
        setOverviewError(getApiError(err));
        setOverviewLoading(false);
      });
  }, []);

  /* ── Generate problem ── */
  const handleGenerate = useCallback(async (topic = null, difficulty = null) => {
    setGenerating(true);
    setGenError(null);
    setProblem(null);
    setHistory([]);
    setHasSubmitted(false);
    try {
      const data = await generateAdaptiveDsaProblem({ mode, topic, difficulty });
      setProblem(data.problem || data);
      setTab("practice");
    } catch (err) {
      setGenError(getApiError(err));
    } finally {
      setGenerating(false);
    }
  }, [mode]);

  /* ── Select topic from overview ── */
  const handleSelectTopic = useCallback((topic, suggestedMode) => {
    setMode(suggestedMode || mode);
    setTab("practice");
    handleGenerate(topic, null);
  }, [mode, handleGenerate]);

  /* ── Run code (sample tests only) ── */
  const handleRun = useCallback(async (lang, code) => {
    if (!problem) return null;
    setRunning(true);
    try {
      const res = await runAdaptiveCode(problem.id, { language: lang, code });
      return res;
    } catch (err) {
      return { message: getApiError(err) };
    } finally {
      setRunning(false);
    }
  }, [problem]);

  /* ── Submit code (all tests) ── */
  const handleSubmit = useCallback(async (lang, code) => {
    if (!problem) return null;
    setSubmitting(true);
    try {
      const res = await submitAdaptiveCode(problem.id, {
        language: lang,
        code,
        hints_used: 0,
      });
      setHasSubmitted(true);
      setHistory((prev) => [res, ...prev]);
      // Refresh problem to get updated status
      const refreshed = await getAdaptiveDsaProblem(problem.id);
      setProblem(refreshed.problem || refreshed);
      return res;
    } catch (err) {
      return { verdict: "Error", message: getApiError(err) };
    } finally {
      setSubmitting(false);
    }
  }, [problem]);

  /* ── Empty state ── */
  const renderEmptyState = () => (
    <div className="adr-empty-state">
      <Brain size={48} className="adr-empty-icon" />
      <h3>Generate Your First Personalized Problem</h3>
      <p>
        Cyra analyzes your LeetCode &amp; HackerRank history, identifies gaps, and creates
        a unique validated problem tailored to you.
      </p>
      <button
        className="adr-generate-btn adr-generate-btn-lg"
        onClick={() => handleGenerate(null, null)}
        disabled={generating}
      >
        {generating ? <Loader2 size={16} className="adr-spin" /> : <Sparkles size={16} />}
        {generating ? "Generating…" : "Generate Problem"}
      </button>
    </div>
  );

  return (
    <div className={`adr-root cvd-shell`} data-theme={theme}>
      {/* Page header */}
      <div className="adr-page-header">
        <div className="adr-page-title">
          <Brain size={24} className="adr-page-icon" />
          <div>
            <h1>AI Adaptive DSA Practice</h1>
            <p>Personalized problems generated by Cyra, validated by sandbox</p>
          </div>
        </div>
        <div className="adr-page-actions">
          <button
            className={`adr-tab-btn ${tab === "overview" ? "adr-tab-active" : ""}`}
            onClick={() => setTab("overview")}
          >
            <TrendingUp size={14} /> My Profile
          </button>
          <button
            className={`adr-tab-btn ${tab === "practice" ? "adr-tab-active" : ""}`}
            onClick={() => setTab("practice")}
          >
            <Code2 size={14} /> Practice Room
          </button>
          {problem && (
            <button
              className="adr-new-btn"
              onClick={() => handleGenerate(null, null)}
              disabled={generating}
              title="Generate a new problem"
            >
              <RefreshCw size={14} />
              New Problem
            </button>
          )}
        </div>
      </div>

      {/* ── OVERVIEW TAB ── */}
      {tab === "overview" && (
        <div className="adr-tab-content">
          {overviewLoading ? (
            <div className="adr-loading">
              <Loader2 size={28} className="adr-spin" />
              <p>Loading your DSA profile…</p>
            </div>
          ) : overviewError ? (
            <div className="adr-error-box">
              <AlertTriangle size={18} /> {overviewError}
              <button onClick={() => window.location.reload()}>Retry</button>
            </div>
          ) : (
            <>
              <OverviewPanel overview={overview} onSelectTopic={handleSelectTopic} />
              {/* Quick generate */}
              <div className="adr-overview-cta">
                <div className="adr-cta-card">
                  <Sparkles size={20} />
                  <div>
                    <strong>Ready to practice?</strong>
                    <p>Switch to Practice Room and let Cyra generate your next challenge.</p>
                  </div>
                  <button
                    className="adr-cta-btn"
                    onClick={() => setTab("practice")}
                  >
                    Go to Practice Room →
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── PRACTICE TAB ── */}
      {tab === "practice" && (
        <div className="adr-practice-layout">
          {/* Left: mode + config + problem */}
          <div className="adr-practice-left">
            <ModeSelector mode={mode} onModeChange={setMode} />
            <TopicPicker overview={overview} onGenerate={handleGenerate} generating={generating} />

            {genError && (
              <div className="adr-error-box">
                <AlertCircle size={16} /> {genError}
              </div>
            )}

            {!problem && !generating && renderEmptyState()}

            {problem && (
              <>
                <ProblemStatement problem={problem} />
                <SubmissionHistory history={history} />
              </>
            )}
          </div>

          {/* Right: editor + tutor */}
          <div className="adr-practice-right">
            {problem ? (
              <>
                <CodeWorkspace
                  problem={problem}
                  onRun={handleRun}
                  onSubmit={handleSubmit}
                  running={running}
                  submitting={submitting}
                />
                <CyraTutorPanel
                  problemId={problem.id}
                  language={language}
                  currentCode={currentCode}
                  hasSubmitted={hasSubmitted}
                  isDark={theme === "dark"}
                />
              </>
            ) : (
              <div className="adr-editor-placeholder">
                <Code2 size={40} />
                <p>Your workspace will appear after a problem is generated.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
