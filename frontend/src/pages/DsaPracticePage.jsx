import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Editor from "@monaco-editor/react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  Layers,
  Lightbulb,
  Lock,
  Play,
  Send,
  Sparkles,
  Target,
  Terminal,
  X,
} from "lucide-react";
import {
  askDsaCyraTutor,
  getDsaTeachingWorkspace,
  runDsaSandboxCode,
  saveDsaTopicNotes,
  updateDsaTopicProgress,
} from "../services/careerService";
import { getApiError } from "../services/api";
import { useTheme } from "../context/ThemeContext";
import {
  ALL_DSA_TOPICS,
  DSA_CATEGORIES,
  getDsaTopicLesson,
} from "../data/dsaCurriculumData";
import DsaTopicVisualizer from "../components/dsa/DsaTopicVisualizer";
import CyraMarkdownMessage from "../components/github/CyraMarkdownMessage";
import "./DsaPracticePage.css";

export const SUPPORTED_LANGUAGES = [
  { id: "python", label: "Python 3", ext: ".py" },
  { id: "javascript", label: "JavaScript (Node 20)", ext: ".js" },
  { id: "typescript", label: "TypeScript", ext: ".ts" },
  { id: "java", label: "Java 17", ext: ".java" },
  { id: "cpp", label: "C++ (Clang 16)", ext: ".cpp" },
  { id: "golang", label: "Go 1.22", ext: ".go" },
];

export const getDefaultStarterCode = (problem, lang) => {
  if (problem?.starter_code?.[lang]) {
    return problem.starter_code[lang];
  }
  const title = problem?.title || "Solution";
  switch (lang) {
    case "javascript":
      return `/**\n * ${title}\n */\nfunction solution(input) {\n  // Implement your algorithm here\n  return input;\n}\n`;
    case "typescript":
      return `function solution(input: any): any {\n  // Implement your algorithm here\n  return input;\n}\n`;
    case "java":
      return `class Solution {\n  public int solve(int[] nums) {\n    // Implement your algorithm here\n    return 0;\n  }\n}\n`;
    case "cpp":
      return `#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n  // Implement your algorithm here\n  return 0;\n}\n`;
    case "golang":
      return `package main\nimport "fmt"\nfunc main() {\n  fmt.Println("ready")\n}\n`;
    default:
      return `# ${title}\ndef solve(data):\n    # Write your solution here\n    return data\n`;
  }
};

export default function DsaPracticePage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const [searchParams, setSearchParams] = useSearchParams();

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

  // Core workspace state
  const [workspace, setWorkspace] = useState(null);
  const [expandedCats, setExpandedCats] = useState({ foundations: true, linear: true });
  const [selectedTopicId, setSelectedTopicId] = useState(() => searchParams.get("topic") || "arrays");
  const [activeTab, setActiveTab] = useState("learn");
  const [learningLevel, setLearningLevel] = useState("Intermediate");

  // Code snippet & editor state
  const [codeLang, setCodeLang] = useState("python");
  const [copiedKey, setCopiedKey] = useState("");
  const [practiceLang, setPracticeLang] = useState("python");
  const [practiceCode, setPracticeCode] = useState("");
  const [showPracticeHint, setShowPracticeHint] = useState(false);
  const [runResult, setRunResult] = useState(null);
  const [runBusy, setRunBusy] = useState(false);

  // Notes state
  const [noteText, setNoteText] = useState("");
  const [savedConcepts, setSavedConcepts] = useState([]);
  const [bookmarkedSnippets, setBookmarkedSnippets] = useState([]);
  const [notesSaving, setNotesSaving] = useState(false);
  const [notesSavedMsg, setNotesSavedMsg] = useState("");

  // Cyra AI DSA Tutor drawer
  const [cyraOpen, setCyraOpen] = useState(false);
  const [cyraMessages, setCyraMessages] = useState([
    {
      role: "assistant",
      content:
        "Hi! I am **Cyra**, your DSA Tutor. Ask me to explain the current concept simply, trace code line by line, or give you a hint without spoiling the answer.",
    },
  ]);
  const [cyraInput, setCyraInput] = useState("");
  const [cyraBusy, setCyraBusy] = useState(false);

  const loadWorkspace = useCallback(async () => {
    try {
      const res = await getDsaTeachingWorkspace();
      setWorkspace(res);
      if (res?.progress?.learning_level) {
        setLearningLevel(res.progress.learning_level);
      }
    } catch {
      // keep local curriculum usable even if workspace call fails
    }
  }, []);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const selectedTopicIdx = useMemo(
    () => Math.max(0, ALL_DSA_TOPICS.findIndex((t) => t.id === selectedTopicId)),
    [selectedTopicId]
  );
  const selectedTopic = ALL_DSA_TOPICS[selectedTopicIdx] || ALL_DSA_TOPICS[2];
  const lesson = useMemo(() => getDsaTopicLesson(selectedTopic), [selectedTopic]);

  const progress = workspace?.progress || {};
  const completedTopics = progress.completed_topics || [];
  const inProgressTopics = progress.in_progress_topics || [];
  const practicePassedTopics = progress.practice_passed_topics || [];
  const examplesReviewedTopics = progress.examples_reviewed_topics || [];
  const solvedProblems = progress.solved_problems || [];

  // Recommend next topic based on prerequisites & completion
  const recommendedNextTopic = useMemo(() => {
    return (
      ALL_DSA_TOPICS.find(
        (t) =>
          !completedTopics.includes(t.id) &&
          (t.prerequisites || []).every((pre) => completedTopics.includes(pre))
      ) || ALL_DSA_TOPICS[0]
    );
  }, [completedTopics]);

  // Sync notes & practice starter code when topic changes
  useEffect(() => {
    const topicNotes = progress?.notes_by_topic?.[selectedTopic.id] || {};
    setNoteText(topicNotes.note_text || "");
    setSavedConcepts(topicNotes.saved_concepts || []);
    setBookmarkedSnippets(topicNotes.bookmarked_snippets || []);
    setNotesSavedMsg("");

    const starter =
      lesson.practice?.starter?.[practiceLang] ||
      getDefaultStarterCode(lesson.practice, practiceLang);
    setPracticeCode(starter);
    setRunResult(null);
    setShowPracticeHint(false);
  }, [selectedTopic.id, lesson.practice, practiceLang, progress?.notes_by_topic]);

  // Record topic visit (marks In Progress, never Completed!)
  const handleSelectTopic = async (topicObj, isLocked) => {
    if (isLocked) return;
    setSelectedTopicId(topicObj.id);
    setSearchParams({ topic: topicObj.id });
    setExpandedCats((prev) => ({ ...prev, [topicObj.categoryId]: true }));
    try {
      const updated = await updateDsaTopicProgress({
        topic_id: topicObj.id,
        action: "visit",
        learning_level: learningLevel,
      });
      setWorkspace((prev) => (prev ? { ...prev, progress: updated } : prev));
    } catch {
      // ignore
    }
  };

  const handleSaveNotes = async (nextConcepts = savedConcepts, nextSnippets = bookmarkedSnippets) => {
    setNotesSaving(true);
    setNotesSavedMsg("");
    try {
      const updated = await saveDsaTopicNotes({
        topic_id: selectedTopic.id,
        note_text: noteText,
        saved_concepts: nextConcepts,
        bookmarked_snippets: nextSnippets,
      });
      setWorkspace((prev) => (prev ? { ...prev, progress: updated } : prev));
      setNotesSavedMsg("Saved to your account.");
    } catch (err) {
      setNotesSavedMsg(getApiError(err, "Could not save notes right now."));
    } finally {
      setNotesSaving(false);
    }
  };

  const handleBookmarkCurrentCode = async () => {
    const snippet = lesson.code?.[codeLang] || "";
    if (!snippet) return;
    const item = {
      title: `${lesson.title} (${codeLang})`,
      language: codeLang,
      code: snippet,
    };
    const next = [item, ...bookmarkedSnippets.filter((b) => b.title !== item.title)].slice(0, 8);
    setBookmarkedSnippets(next);
    await handleSaveNotes(savedConcepts, next);
  };

  const handleRunOrSubmit = async (mode = "run") => {
    setRunBusy(true);
    try {
      const res = await runDsaSandboxCode({
        topic_id: selectedTopic.id,
        problem_title: lesson.practice?.title || selectedTopic.title,
        language: practiceLang,
        source_code: practiceCode,
        test_cases: lesson.practice?.testCases || [],
        mode,
      });
      setRunResult(res);
      if (res.progress) {
        setWorkspace((prev) => (prev ? { ...prev, progress: res.progress } : prev));
      }
    } catch (err) {
      setRunResult({
        sandbox_executed: false,
        passed: false,
        message: getApiError(err, "Execution request failed."),
        results: [],
      });
    } finally {
      setRunBusy(false);
    }
  };

  const handleAskCyra = async (customPrompt = null) => {
    const q = (customPrompt ?? cyraInput).trim();
    if (!q || cyraBusy) return;
    if (!customPrompt) setCyraInput("");
    setCyraOpen(true);
    const nextMsgs = [...cyraMessages, { role: "user", content: q }];
    setCyraMessages(nextMsgs);
    setCyraBusy(true);
    try {
      const res = await askDsaCyraTutor({
        topic_title: selectedTopic.title,
        category: selectedTopic.categoryTitle,
        level: learningLevel,
        message: q,
        current_code: activeTab === "practice" ? practiceCode : lesson.code?.[codeLang] || "",
        chat_history: nextMsgs.slice(-6),
      });
      setCyraMessages((prev) => [
        ...prev,
        { role: "assistant", content: res?.reply || "Let's walk through this step by step." },
      ]);
    } catch (err) {
      setCyraMessages((prev) => [
        ...prev,
        { role: "assistant", content: `**Error:** ${getApiError(err, "Cyra is unavailable.")}` },
      ]);
    } finally {
      setCyraBusy(false);
    }
  };

  // Topic-specific problems from verified backend catalog
  const topicProblems = useMemo(() => {
    const all = workspace?.catalog_problems || [];
    const key = selectedTopic.title.toLowerCase().split(" ")[0];
    const matched = all.filter(
      (p) =>
        String(p.topic || "").toLowerCase().includes(key) ||
        String(p.concept || "").toLowerCase().includes(key) ||
        String(p.title || "").toLowerCase().includes(key)
    );
    return (matched.length > 0 ? matched : all).slice(0, 12);
  }, [workspace?.catalog_problems, selectedTopic.title]);

  const totalTopicsCount = ALL_DSA_TOPICS.length;
  const completedCount = completedTopics.length;
  const overallPct = Math.round((completedCount / Math.max(totalTopicsCount, 1)) * 100);

  // Per-topic 4-step checklist progress
  const topicChecklist = [
    { label: "Learn the concept", done: inProgressTopics.includes(selectedTopic.id) || completedTopics.includes(selectedTopic.id) },
    { label: "Review code examples", done: examplesReviewedTopics.includes(selectedTopic.id) || completedTopics.includes(selectedTopic.id) },
    { label: "Pass practice problem", done: practicePassedTopics.includes(selectedTopic.id) },
    { label: "Solve topic problem", done: topicProblems.some((p) => solvedProblems.includes(p.id)) },
  ];
  const topicPct = Math.round(
    (topicChecklist.filter((c) => c.done).length / topicChecklist.length) * 100
  );

  const prevTopic = selectedTopicIdx > 0 ? ALL_DSA_TOPICS[selectedTopicIdx - 1] : null;
  const nextTopic = selectedTopicIdx < ALL_DSA_TOPICS.length - 1 ? ALL_DSA_TOPICS[selectedTopicIdx + 1] : null;

  return (
    <div className="cv-dsa-root" style={{ backgroundColor: palette.bg, color: palette.text }}>
      {/* TOP HEADER */}
      <header
        className="cv-dsa-header"
        style={{
          backgroundColor: palette.panel,
          borderBottom: `1px solid ${palette.border}`,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Layers size={20} style={{ color: "#8b5cf6" }} />
            <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>DSA Teaching</h1>
          </div>
          <p style={{ fontSize: 12.5, color: palette.muted, margin: "3px 0 0" }}>
            Build strong problem-solving skills with a structured, hands-on DSA journey.
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
          <div
            style={{
              display: "inline-flex",
              padding: 3,
              borderRadius: 8,
              backgroundColor: palette.panelAlt,
              border: `1px solid ${palette.border}`,
              fontSize: 11.5,
            }}
          >
            {["Beginner", "Intermediate", "Advanced"].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLearningLevel(lvl)}
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
                  fontWeight: 500,
                  backgroundColor: learningLevel === lvl ? palette.accent : "transparent",
                  color: learningLevel === lvl ? "#ffffff" : palette.muted,
                }}
              >
                {lvl}
              </button>
            ))}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "6px 12px",
              borderRadius: 10,
              backgroundColor: palette.panelAlt,
              border: `1px solid ${palette.border}`,
            }}
          >
            <div>
              <div style={{ fontSize: 11, color: palette.muted }}>DSA Progress</div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{overallPct}%</div>
            </div>
            <div style={{ width: 110 }}>
              <div style={{ fontSize: 11, color: palette.muted, marginBottom: 4 }}>
                {completedCount} / {totalTopicsCount} Topics
              </div>
              <div style={{ height: 6, borderRadius: 99, backgroundColor: palette.bg, overflow: "hidden" }}>
                <div style={{ width: `${overallPct}%`, height: "100%", backgroundColor: "#8b5cf6" }} />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setCyraOpen((o) => !o)}
            className="cv-dsa-pill"
            style={{ backgroundColor: palette.accent, color: "#ffffff" }}
          >
            <Bot size={14} />
            <span>Ask Cyra</span>
          </button>
        </div>
      </header>

      {/* THREE-COLUMN WORKSPACE */}
      <div className="cv-dsa-grid">
        {/* LEFT PANEL: DSA LEARNING PATH */}
        <aside
          className="cv-dsa-left"
          style={{
            backgroundColor: palette.panel,
            border: `1px solid ${palette.border}`,
          }}
          aria-label="DSA Learning Path"
        >
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>DSA Learning Path</div>
            <div style={{ fontSize: 11.5, color: palette.muted, marginTop: 2 }}>
              Structured topics from basics to advanced.
            </div>
          </div>

          {recommendedNextTopic && (
            <button
              type="button"
              onClick={() => handleSelectTopic(recommendedNextTopic, false)}
              style={{
                width: "100%",
                textAlign: "left",
                padding: "8px 10px",
                borderRadius: 8,
                marginBottom: 12,
                backgroundColor: palette.accentSoft,
                border: "1px solid rgba(139,92,246,0.35)",
                fontSize: 11.5,
              }}
            >
              <div style={{ color: "#a78bfa", fontWeight: 600 }}>Recommended Next</div>
              <div style={{ fontWeight: 600, marginTop: 2 }}>{recommendedNextTopic.title}</div>
            </button>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {DSA_CATEGORIES.map((cat) => {
              const isOpen = !!expandedCats[cat.id];
              return (
                <div key={cat.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCats((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))
                    }
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "8px 10px",
                      borderRadius: 8,
                      backgroundColor: palette.panelAlt,
                      fontSize: 12.5,
                      fontWeight: 600,
                    }}
                  >
                    <span>{cat.title}</span>
                    {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>

                  {isOpen && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 4, paddingLeft: 4 }}>
                      {cat.topics.map((t) => {
                        const topicWithCat = { ...t, categoryId: cat.id, categoryTitle: cat.title };
                        const isDone = completedTopics.includes(t.id);
                        const isInProg = inProgressTopics.includes(t.id);
                        const isLocked =
                          (t.prerequisites || []).length > 0 &&
                          !isDone &&
                          !isInProg &&
                          t.id !== selectedTopic.id &&
                          false; // Keep unlocked for exploration; show prerequisite badge cleanly
                        const isActive = t.id === selectedTopic.id;

                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => handleSelectTopic(topicWithCat, isLocked)}
                            style={{
                              width: "100%",
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              padding: "7px 10px",
                              borderRadius: 7,
                              textAlign: "left",
                              fontSize: 12.5,
                              backgroundColor: isActive ? palette.accentSoft : "transparent",
                              border: isActive
                                ? "1px solid rgba(139,92,246,0.4)"
                                : "1px solid transparent",
                              color: isActive ? (isDark ? "#e9d5ff" : "#5b21b6") : palette.text,
                            }}
                          >
                            {isDone ? (
                              <CheckCircle2 size={14} style={{ color: "#10b981", flexShrink: 0 }} />
                            ) : isLocked ? (
                              <Lock size={14} style={{ color: palette.muted, flexShrink: 0 }} />
                            ) : isInProg || isActive ? (
                              <Play size={13} style={{ color: "#a78bfa", flexShrink: 0 }} />
                            ) : (
                              <Circle size={13} style={{ color: palette.muted, flexShrink: 0 }} />
                            )}
                            <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {t.title}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* CENTER PANEL: MAIN TEACHING WORKSPACE */}
        <main
          className="cv-dsa-center"
          style={{
            backgroundColor: palette.panel,
            border: `1px solid ${palette.border}`,
          }}
        >
          {/* Breadcrumb + Mode Tabs */}
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ fontSize: 12, color: palette.muted }}>
              DSA Teaching › {selectedTopic.categoryTitle} ›{" "}
              <strong style={{ color: palette.text }}>{selectedTopic.title}</strong>
            </div>
            <span
              style={{
                fontSize: 11.5,
                padding: "3px 9px",
                borderRadius: 99,
                backgroundColor: palette.panelAlt,
                border: `1px solid ${palette.border}`,
                color: palette.muted,
              }}
            >
              Topic {selectedTopicIdx + 1} of {totalTopicsCount}
            </span>
          </div>

          <div className="cv-dsa-tabs" style={{ borderBottom: `1px solid ${palette.border}`, paddingBottom: 10 }}>
            {[
              { id: "learn", label: "Learn", icon: BookOpen },
              { id: "practice", label: "Practice", icon: Code2 },
              { id: "problems", label: "Problems", icon: Target },
              { id: "notes", label: "Notes", icon: FileText },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="cv-dsa-pill"
                  style={{
                    backgroundColor: active ? palette.accent : palette.panelAlt,
                    color: active ? "#ffffff" : palette.muted,
                    border: `1px solid ${active ? palette.accent : palette.border}`,
                  }}
                >
                  <Icon size={14} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: LEARN */}
          {activeTab === "learn" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {/* A. Introduction */}
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>{lesson.title}</h2>
                <p style={{ fontSize: 13.5, lineHeight: 1.65, marginTop: 8 }}>{lesson.what}</p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginTop: 10 }}>
                  <div className="cv-dsa-card" style={{ backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, fontSize: 12.5 }}>
                    <strong style={{ color: "#a78bfa" }}>Why it matters</strong>
                    <p style={{ margin: "4px 0 0", color: palette.muted, lineHeight: 1.5 }}>{lesson.why}</p>
                  </div>
                  <div className="cv-dsa-card" style={{ backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, fontSize: 12.5 }}>
                    <strong style={{ color: "#a78bfa" }}>Where it is used</strong>
                    <p style={{ margin: "4px 0 0", color: palette.muted, lineHeight: 1.5 }}>{lesson.where}</p>
                  </div>
                </div>
              </div>

              {/* B. Learning Objectives */}
              <div className="cv-dsa-card" style={{ backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}` }}>
                <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 8 }}>What you&apos;ll learn</div>
                <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 5, fontSize: 13 }}>
                  {lesson.objectives.map((obj, i) => (
                    <li key={i}>{obj}</li>
                  ))}
                </ul>
              </div>

              {/* C. Concept Explanation */}
              <div>
                <h3 style={{ fontSize: 15, fontWeight: 600, margin: "0 0 6px" }}>
                  Concept Explanation ({learningLevel})
                </h3>
                <p style={{ fontSize: 13.5, lineHeight: 1.65, margin: 0 }}>
                  {lesson.explanations?.[learningLevel] || lesson.explanations?.Intermediate}
                </p>
              </div>

              {/* D. Topic-Specific Visual Explanation */}
              <div className="cv-dsa-card" style={{ backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}` }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
                  Interactive Visual Walkthrough — {lesson.title}
                </div>
                <DsaTopicVisualizer visualType={lesson.visualType} isDark={isDark} palette={palette} />
              </div>

              {/* E. Key Points */}
              <div className="cv-dsa-card" style={{ backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}` }}>
                <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}>Key Points</div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: "flex", flexDirection: "column", gap: 4 }}>
                  {lesson.keyPoints.map((kp, i) => (
                    <li key={i}>{kp}</li>
                  ))}
                </ul>
              </div>

              {/* F. Code Implementation */}
              <div className="cv-dsa-card" style={{ backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ display: "flex", gap: 6 }}>
                    {["python", "java", "cpp", "javascript"].map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => {
                          setCodeLang(lang);
                          updateDsaTopicProgress({ topic_id: selectedTopic.id, action: "examples_reviewed" }).catch(() => {});
                        }}
                        style={{
                          padding: "4px 10px",
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 500,
                          textTransform: "uppercase",
                          backgroundColor: codeLang === lang ? palette.accent : palette.bg,
                          color: codeLang === lang ? "#ffffff" : palette.muted,
                          border: `1px solid ${palette.border}`,
                        }}
                      >
                        {lang === "cpp" ? "C++" : lang}
                      </button>
                    ))}
                  </div>

                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(lesson.code?.[codeLang] || "");
                        setCopiedKey(codeLang);
                        setTimeout(() => setCopiedKey(""), 1500);
                      }}
                      className="cv-dsa-pill"
                      style={{ backgroundColor: palette.bg, border: `1px solid ${palette.border}`, fontSize: 11.5 }}
                    >
                      {copiedKey === codeLang ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedKey === codeLang ? "Copied" : "Copy"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleBookmarkCurrentCode}
                      className="cv-dsa-pill"
                      style={{ backgroundColor: palette.bg, border: `1px solid ${palette.border}`, fontSize: 11.5 }}
                    >
                      <Bookmark size={12} />
                      <span>Bookmark</span>
                    </button>
                  </div>
                </div>

                <pre style={{ margin: 0, padding: 12, borderRadius: 8, backgroundColor: palette.bg, fontFamily: "monospace", fontSize: 12.5, overflowX: "auto" }}>
                  <code>{lesson.code?.[codeLang]}</code>
                </pre>

                <div style={{ fontSize: 12.5 }}>
                  <strong>Line-by-line explanation:</strong>
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18, color: palette.muted }}>
                    {lesson.lineByLine.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 14, fontSize: 12, color: palette.muted }}>
                  <span><strong>Example:</strong> <code>{lesson.exampleIO}</code></span>
                  <span><strong>Time:</strong> {lesson.timeComplexity}</span>
                  <span><strong>Space:</strong> {lesson.spaceComplexity}</span>
                </div>
              </div>

              {/* G. Common Mistakes */}
              <div className="cv-dsa-card" style={{ backgroundColor: "rgba(245, 158, 11, 0.08)", border: "1px solid rgba(245, 158, 11, 0.3)" }}>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: "#fbbf24", marginBottom: 6 }}>
                  Common Beginner Mistakes
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5 }}>
                  {lesson.mistakes.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>

              {/* H. Previous / Next Navigation */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 8, borderTop: `1px solid ${palette.border}` }}>
                <button
                  type="button"
                  disabled={!prevTopic}
                  onClick={() => prevTopic && handleSelectTopic(prevTopic, false)}
                  className="cv-dsa-pill"
                  style={{ border: `1px solid ${palette.border}`, opacity: prevTopic ? 1 : 0.45 }}
                >
                  <ArrowLeft size={13} />
                  <span>Previous: {prevTopic?.title || "Start"}</span>
                </button>
                <span style={{ fontSize: 12, color: palette.muted }}>
                  Topic {selectedTopicIdx + 1} of {totalTopicsCount}
                </span>
                <button
                  type="button"
                  disabled={!nextTopic}
                  onClick={() => nextTopic && handleSelectTopic(nextTopic, false)}
                  className="cv-dsa-pill"
                  style={{ backgroundColor: palette.accent, color: "#ffffff", opacity: nextTopic ? 1 : 0.45 }}
                >
                  <span>Next: {nextTopic?.title || "End"}</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: PRACTICE */}
          {activeTab === "practice" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div>
                  <span style={{ fontSize: 11, fontWeight: 600, color: "#a78bfa" }}>
                    {lesson.practice?.difficulty || "Medium"}
                  </span>
                  <h2 style={{ fontSize: 17, fontWeight: 700, margin: "2px 0 0" }}>
                    {lesson.practice?.title}
                  </h2>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    padding: "3px 8px",
                    borderRadius: 6,
                    backgroundColor: palette.panelAlt,
                    border: `1px solid ${palette.border}`,
                    color: workspace?.sandbox_healthy ? "#34d399" : "#fbbf24",
                  }}
                >
                  {workspace?.sandbox_healthy ? "Sandbox Online" : "Sandbox Offline (Fail-Closed)"}
                </span>
              </div>

              <p style={{ fontSize: 13, lineHeight: 1.6, margin: 0 }}>{lesson.practice?.description}</p>
              <div style={{ fontSize: 12, color: palette.muted }}>
                <strong>Constraints:</strong> <code>{lesson.practice?.constraints}</code> •{" "}
                <strong>Example:</strong> <code>{lesson.practice?.examples?.[0]}</code>
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <select
                  value={practiceLang}
                  onChange={(e) => setPracticeLang(e.target.value)}
                  style={{
                    padding: "5px 10px",
                    borderRadius: 6,
                    backgroundColor: palette.panelAlt,
                    border: `1px solid ${palette.border}`,
                    color: palette.text,
                    fontSize: 12,
                  }}
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>{l.label}</option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowPracticeHint((h) => !h)}
                  className="cv-dsa-pill"
                  style={{ border: `1px solid ${palette.border}`, color: palette.muted }}
                >
                  <Lightbulb size={13} />
                  <span>{showPracticeHint ? "Hide Hint" : "Show Hint"}</span>
                </button>
              </div>

              {showPracticeHint && (
                <div style={{ padding: 10, borderRadius: 6, backgroundColor: palette.panelAlt, fontSize: 12, color: palette.muted }}>
                  Hint: {lesson.practice?.hint}
                </div>
              )}

              <div style={{ height: 300, borderRadius: 8, overflow: "hidden", border: `1px solid ${palette.border}` }}>
                <Editor
                  height="100%"
                  language={practiceLang === "golang" ? "go" : practiceLang}
                  theme={isDark ? "vs-dark" : "light"}
                  value={practiceCode}
                  onChange={(v) => setPracticeCode(v || "")}
                  options={{ minimap: { enabled: false }, fontSize: 13, automaticLayout: true }}
                />
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  disabled={runBusy}
                  onClick={() => handleRunOrSubmit("run")}
                  className="cv-dsa-pill"
                  style={{ border: `1px solid ${palette.border}`, backgroundColor: palette.panelAlt }}
                >
                  <Play size={13} />
                  <span>{runBusy ? "Running..." : "Run Code"}</span>
                </button>
                <button
                  type="button"
                  disabled={runBusy}
                  onClick={() => handleRunOrSubmit("submit")}
                  className="cv-dsa-pill"
                  style={{ backgroundColor: palette.accent, color: "#ffffff" }}
                >
                  <Terminal size={13} />
                  <span>Submit</span>
                </button>
              </div>

              {runResult && (
                <div
                  className="cv-dsa-card"
                  style={{
                    backgroundColor: runResult.passed ? "rgba(16,185,129,0.12)" : "rgba(245,158,11,0.1)",
                    border: `1px solid ${palette.border}`,
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>{runResult.message}</div>
                  {(runResult.results || []).map((r) => (
                    <div key={r.case} style={{ fontFamily: "monospace", fontSize: 11.5, marginTop: 4 }}>
                      Case {r.case}: {r.passed ? "PASS" : "FAIL"} — expected `{r.expected}`, got `{r.actual || r.runtime_error || r.compile_error}`
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PROBLEMS */}
          {activeTab === "problems" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ fontSize: 13, color: palette.muted }}>
                Verified {selectedTopic.title} problems from the platform catalog.
              </div>
              {topicProblems.length === 0 ? (
                <div className="cv-dsa-card" style={{ backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, fontSize: 12.5 }}>
                  No catalog problems linked yet. Sync LeetCode or HackerRank in your Profile to pull additional problems.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {topicProblems.map((p) => {
                    const solved = solvedProblems.includes(p.id);
                    return (
                      <div
                        key={p.id}
                        className="cv-dsa-card"
                        style={{
                          backgroundColor: palette.panelAlt,
                          border: `1px solid ${palette.border}`,
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13.5 }}>{p.title}</div>
                          <div style={{ fontSize: 11.5, color: palette.muted, marginTop: 2 }}>
                            {p.platform} • {p.difficulty} • {p.concept}
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <button
                            type="button"
                            onClick={() =>
                              updateDsaTopicProgress({
                                topic_id: selectedTopic.id,
                                action: "problem_solved",
                                problem_id: p.id,
                              }).then((u) => setWorkspace((prev) => (prev ? { ...prev, progress: u } : prev)))
                            }
                            className="cv-dsa-pill"
                            style={{
                              backgroundColor: solved ? "rgba(16,185,129,0.16)" : palette.bg,
                              color: solved ? "#34d399" : palette.muted,
                              border: `1px solid ${palette.border}`,
                              fontSize: 11.5,
                            }}
                          >
                            {solved ? "Solved" : "Mark Solved"}
                          </button>
                          {p.url && (
                            <a
                              href={p.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "#a78bfa" }}
                            >
                              <ExternalLink size={13} />
                              Open
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: NOTES */}
          {activeTab === "notes" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <h3 style={{ fontSize: 15, fontWeight: 600, margin: "0 0 6px" }}>
                  Personal Notes — {selectedTopic.title}
                </h3>
                <textarea
                  rows={6}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder={`Write your personal notes, edge cases, and key patterns for ${selectedTopic.title}...`}
                  style={{
                    width: "100%",
                    borderRadius: 8,
                    padding: 12,
                    fontSize: 13,
                    backgroundColor: palette.bg,
                    border: `1px solid ${palette.border}`,
                    color: palette.text,
                  }}
                />
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
                  <button
                    type="button"
                    disabled={notesSaving}
                    onClick={() => handleSaveNotes()}
                    className="cv-dsa-pill"
                    style={{ backgroundColor: palette.accent, color: "#ffffff" }}
                  >
                    {notesSaving ? "Saving..." : "Save Notes"}
                  </button>
                  {notesSavedMsg && <span style={{ fontSize: 12, color: "#34d399" }}>{notesSavedMsg}</span>}
                </div>
              </div>

              {bookmarkedSnippets.length > 0 && (
                <div>
                  <h4 style={{ fontSize: 13.5, fontWeight: 600, margin: "0 0 8px" }}>
                    Bookmarked Code Examples ({bookmarkedSnippets.length})
                  </h4>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {bookmarkedSnippets.map((b, i) => (
                      <div key={i} className="cv-dsa-card" style={{ backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}` }}>
                        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>{b.title}</div>
                        <pre style={{ margin: 0, fontSize: 11.5, fontFamily: "monospace", overflowX: "auto" }}>
                          <code>{b.code}</code>
                        </pre>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>

        {/* RIGHT PANEL: LEARNING ASSISTANCE */}
        <aside className="cv-dsa-right">
          {/* A. Topic Progress */}
          <div className="cv-dsa-card" style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 600 }}>
              <span>Your Progress in {selectedTopic.title}</span>
              <span style={{ color: "#a78bfa" }}>{topicPct}%</span>
            </div>
            <div style={{ height: 6, borderRadius: 99, backgroundColor: palette.panelAlt, margin: "8px 0 10px", overflow: "hidden" }}>
              <div style={{ width: `${topicPct}%`, height: "100%", backgroundColor: "#8b5cf6" }} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
              {topicChecklist.map((c, idx) => (
                <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {c.done ? (
                    <CheckCircle2 size={14} style={{ color: "#10b981" }} />
                  ) : (
                    <Circle size={14} style={{ color: palette.muted }} />
                  )}
                  <span style={{ color: c.done ? palette.text : palette.muted }}>{c.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* B. Real-World Applications */}
          <div className="cv-dsa-card" style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}` }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Real-world Applications</div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: palette.muted, display: "flex", flexDirection: "column", gap: 5 }}>
              {lesson.applications.map((app, i) => (
                <li key={i}>{app}</li>
              ))}
            </ul>
          </div>

          {/* C. Practice This Topic */}
          <div className="cv-dsa-card" style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}` }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Practice This Topic</div>
            <div style={{ fontSize: 12, color: palette.muted, marginBottom: 10 }}>
              {lesson.practice?.title} • ~15 mins
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("practice")}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: 8,
                backgroundColor: palette.accent,
                color: "#ffffff",
                fontWeight: 600,
                fontSize: 12.5,
              }}
            >
              Start Practice
            </button>
          </div>

          {/* D. Related Resources */}
          <div className="cv-dsa-card" style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}` }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Related Resources</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {(lesson.resources || []).map((res, i) => (
                <a
                  key={i}
                  href={res.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "6px 8px",
                    borderRadius: 6,
                    backgroundColor: palette.panelAlt,
                    fontSize: 12,
                    color: palette.text,
                    textDecoration: "none",
                  }}
                >
                  <span>{res.title}</span>
                  <ExternalLink size={12} style={{ color: palette.muted }} />
                </a>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* E. CYRA AI - DSA TUTOR DRAWER */}
      {cyraOpen && (
        <div
          style={{
            position: "fixed",
            right: 16,
            bottom: 16,
            width: 370,
            maxWidth: "calc(100vw - 32px)",
            height: 500,
            maxHeight: "78vh",
            borderRadius: 12,
            zIndex: 60,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            boxShadow: "0 16px 40px rgba(0,0,0,0.45)",
            backgroundColor: palette.panel,
            border: `1px solid ${palette.border}`,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "10px 14px",
              backgroundColor: palette.panelAlt,
              borderBottom: `1px solid ${palette.border}`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Sparkles size={15} style={{ color: "#a78bfa" }} />
              <span style={{ fontSize: 13, fontWeight: 600 }}>
                Cyra AI — {selectedTopic.title} ({learningLevel})
              </span>
            </div>
            <button type="button" onClick={() => setCyraOpen(false)}>
              <X size={15} />
            </button>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 5, padding: "8px 12px", borderBottom: `1px solid ${palette.border}` }}>
            {[
              "Explain this concept simply",
              "Give me a hint without the solution",
              "Explain time complexity",
              "Ask me an interview question",
            ].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handleAskCyra(p)}
                style={{
                  padding: "3px 8px",
                  borderRadius: 5,
                  fontSize: 11,
                  backgroundColor: palette.panelAlt,
                  border: `1px solid ${palette.border}`,
                }}
              >
                {p}
              </button>
            ))}
          </div>

          <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            {cyraMessages.map((m, idx) => (
              <div
                key={idx}
                style={{
                  padding: 10,
                  borderRadius: 8,
                  fontSize: 12.5,
                  backgroundColor: m.role === "user" ? palette.accentSoft : palette.panelAlt,
                  border: `1px solid ${palette.border}`,
                }}
              >
                {m.role === "user" ? (
                  m.content
                ) : (
                  <CyraMarkdownMessage content={m.content} isDark={isDark} palette={palette} />
                )}
              </div>
            ))}
            {cyraBusy && <div style={{ fontSize: 12, color: palette.muted }}>Cyra is thinking...</div>}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAskCyra();
            }}
            style={{ display: "flex", gap: 6, padding: 10, borderTop: `1px solid ${palette.border}` }}
          >
            <input
              type="text"
              value={cyraInput}
              onChange={(e) => setCyraInput(e.target.value)}
              placeholder={`Ask about ${selectedTopic.title}...`}
              style={{
                flex: 1,
                padding: "7px 10px",
                borderRadius: 6,
                fontSize: 12.5,
                backgroundColor: palette.bg,
                border: `1px solid ${palette.border}`,
                color: palette.text,
              }}
            />
            <button
              type="submit"
              disabled={!cyraInput.trim() || cyraBusy}
              style={{ padding: "7px 10px", borderRadius: 6, backgroundColor: palette.accent, color: "#fff" }}
            >
              <Send size={14} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
