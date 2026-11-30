import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  GraduationCap,
  Layers,
  Lightbulb,
  MessageSquare,
  Play,
  Search,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import {
  chatWithTeachingMentor,
  getResumeTeachingModule,
  getResumeTeachingWorkspace,
  saveResumeTeachingProgress,
} from "../services/careerService";
import { getApiError } from "../services/api";
import { useTheme } from "../context/ThemeContext";
import { ErrorState, LoadingState } from "../components/AsyncState";
import { getSkillGapTokens } from "../utils/skillGapHelpers";

export default function ResumeSkillLearningPage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const T = useMemo(() => getSkillGapTokens(isDark), [isDark]);
  const [searchParams, setSearchParams] = useSearchParams();

  const [workspace, setWorkspace] = useState(null);
  const [selectedSkill, setSelectedSkill] = useState(() => searchParams.get("skill") || "");
  const [moduleData, setModuleData] = useState(null);
  const [currentPageNum, setCurrentPageNum] = useState(1);

  const [loadingWs, setLoadingWs] = useState(true);
  const [loadingMod, setLoadingMod] = useState(false);
  const [error, setError] = useState("");

  const [skillSearch, setSkillSearch] = useState("");
  const [collapsedCats, setCollapsedCats] = useState({});
  const [copiedKey, setCopiedKey] = useState("");
  const [quizAnswers, setQuizAnswers] = useState({});
  const [showHints, setShowHints] = useState({});

  // Compact AI Teaching Assistant
  const [aiOpen, setAiOpen] = useState(false);
  const [aiInput, setAiInput] = useState("");
  const [aiMessages, setAiMessages] = useState([]);
  const [aiBusy, setAiBusy] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setLoadingWs(true);
    setError("");
    try {
      const ws = await getResumeTeachingWorkspace();
      setWorkspace(ws);
      const skills = Array.isArray(ws?.skills) ? ws.skills : [];
      setSelectedSkill((prev) => {
        if (prev && skills.some((s) => s.name.toLowerCase() === prev.toLowerCase())) return prev;
        return skills[0]?.name || "Python";
      });
    } catch (err) {
      setError(getApiError(err, "Unable to load Resume Teaching Room."));
    } finally {
      setLoadingWs(false);
    }
  }, []);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const loadModule = useCallback(async (sk) => {
    if (!sk) return;
    setLoadingMod(true);
    try {
      const mod = await getResumeTeachingModule(sk);
      setModuleData(mod);
      setCurrentPageNum(1);
    } catch (err) {
      setError(getApiError(err, `Unable to load teaching module for ${sk}.`));
    } finally {
      setLoadingMod(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSkill) {
      loadModule(selectedSkill);
    }
  }, [selectedSkill, loadModule]);

  const handleSelectSkill = (skName) => {
    setSelectedSkill(skName);
    setSearchParams({ skill: skName }, { replace: true });
    setQuizAnswers({});
    setShowHints({});
  };

  const handleGoToPage = async (pageNum) => {
    setCurrentPageNum(pageNum);
    if (selectedSkill) {
      try {
        const updated = await saveResumeTeachingProgress({
          skill: selectedSkill,
          page_number: pageNum,
        });
        setModuleData(updated);
      } catch {
        // ignore transient save error
      }
    }
  };

  const handleAttemptQuiz = async (kc, optionIdx) => {
    setQuizAnswers((prev) => ({ ...prev, [kc.id]: optionIdx }));
    const isCorrect = optionIdx === kc.correct_index;
    try {
      const updated = await saveResumeTeachingProgress({
        skill: selectedSkill,
        page_number: currentPageNum,
        mark_page_completed: isCorrect,
        exercise_id: kc.id,
        exercise_correct: isCorrect,
      });
      setModuleData(updated);
      const ws = await getResumeTeachingWorkspace();
      setWorkspace(ws);
    } catch {
      // ignore
    }
  };

  const handleMarkSkillCompleted = async () => {
    try {
      const updated = await saveResumeTeachingProgress({
        skill: selectedSkill,
        page_number: currentPageNum,
        mark_page_completed: true,
        mark_skill_completed: true,
      });
      setModuleData(updated);
      const ws = await getResumeTeachingWorkspace();
      setWorkspace(ws);
    } catch {
      // ignore
    }
  };

  const handleCopy = (text, key) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1600);
  };

  const handleAskAi = async (e) => {
    e?.preventDefault();
    const msg = aiInput.trim();
    if (!msg || aiBusy) return;
    const userTurn = { role: "user", content: msg };
    const nextHistory = [...aiMessages, userTurn];
    setAiMessages(nextHistory);
    setAiInput("");
    setAiBusy(true);
    try {
      const res = await chatWithTeachingMentor({
        mode: "resume",
        target_id: selectedSkill,
        lesson_id: currentPage?.title || selectedSkill,
        message: `[Resume Skill=${selectedSkill}, Page=${currentPage?.title || ""}, Level=${moduleData?.learning_level || ""}] ${msg}`,
        chat_history: aiMessages.map((m) => ({ role: m.role, content: m.content })),
      });
      const reply = res?.reply || res?.response || res?.message || `Focus on how ${selectedSkill} applies to ${currentPage?.title}.`;
      setAiMessages([...nextHistory, { role: "assistant", content: reply }]);
    } catch {
      setAiMessages([
        ...nextHistory,
        {
          role: "assistant",
          content: `For **${selectedSkill}** (${currentPage?.title || "this lesson"}), focus on explaining how it works and one real example from your projects.`,
        },
      ]);
    } finally {
      setAiBusy(false);
    }
  };

  const groupedSkills = useMemo(() => {
    const list = Array.isArray(workspace?.skills) ? workspace.skills : [];
    const q = skillSearch.trim().toLowerCase();
    const filtered = q ? list.filter((s) => `${s.name} ${s.category}`.toLowerCase().includes(q)) : list;
    const groups = new Map();
    for (const sk of filtered) {
      const cat = sk.category || "Other";
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(sk);
    }
    return Array.from(groups.entries());
  }, [workspace, skillSearch]);

  const pages = Array.isArray(moduleData?.pages) ? moduleData.pages : [];
  const currentPage = pages.find((p) => p.page_number === currentPageNum) || pages[0] || null;
  const prevPage = currentPageNum > 1 ? pages.find((p) => p.page_number === currentPageNum - 1) : null;
  const nextPage = currentPageNum < pages.length ? pages.find((p) => p.page_number === currentPageNum + 1) : null;

  if (loadingWs && !workspace) {
    return <LoadingState label="Extracting skills from your resume…" />;
  }
  if (error && !workspace) {
    return <ErrorState message={error} onRetry={loadWorkspace} />;
  }

  const overallPct = workspace?.overall_progress_pct || 0;

  return (
    <div
      data-testid="resume-teaching-room"
      style={{
        width: "100%",
        padding: "24px 32px 72px",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: "22px",
        color: T.text,
      }}
    >
      {/* ── 2. PAGE HEADER ─────────────────────────────────────────────────── */}
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "16px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: "12px",
              background: T.accentBg,
              color: T.accent,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <GraduationCap size={22} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: "1.75rem", fontWeight: 800, letterSpacing: "-0.02em" }}>
              Teaching <span style={{ color: T.accent }}>Room</span>
            </h1>
            <p style={{ margin: "3px 0 0", fontSize: "0.9rem", color: T.textMuted }}>
              Learn every skill in your resume, step by step with personalized guidance.
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <span
            data-testid="resume-status-badge"
            style={{
              padding: "6px 12px",
              borderRadius: "10px",
              background: "rgba(16, 185, 129, 0.14)",
              color: "#10b981",
              fontSize: "0.8rem",
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <CheckCircle2 size={14} /> {workspace?.resume_status || "Resume Analyzed"}
          </span>

          <div
            style={{
              padding: "8px 14px",
              borderRadius: "12px",
              border: `1px solid ${T.border}`,
              background: T.surface,
              minWidth: 230,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "0.78rem", marginBottom: 5 }}>
              <span style={{ color: T.textMuted, fontWeight: 600 }}>Overall Learning Progress</span>
              <strong style={{ color: T.text }}>{overallPct}%</strong>
            </div>
            <div style={{ height: 6, borderRadius: 999, background: isDark ? "rgba(148,163,184,0.16)" : "#e2e8f0", overflow: "hidden" }}>
              <div style={{ width: `${overallPct}%`, height: "100%", background: T.gradientBtn, borderRadius: 999 }} />
            </div>
          </div>
        </div>
      </header>

      {/* ── 1. TWO-PANEL TEACHING ENVIRONMENT ──────────────────────────────── */}
      <div
        className="cv-teaching-split-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(260px, 27%) minmax(0, 1fr)",
          gap: "24px",
          alignItems: "start",
        }}
      >
        {/* 3. LEFT PANEL – RESUME SKILLS */}
        <aside
          data-testid="resume-skills-panel"
          style={{
            padding: "18px",
            borderRadius: "16px",
            border: `1px solid ${T.border}`,
            background: T.surface,
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <FileText size={18} color={T.accent} />
            <div>
              <h2 style={{ margin: 0, fontSize: "1.02rem", fontWeight: 800 }}>Resume Skills</h2>
              <div style={{ fontSize: "0.76rem", color: T.textMuted }}>
                {workspace?.total_skills || 0} skills extracted from your resume
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 12px",
              borderRadius: "10px",
              border: `1px solid ${T.borderStrong}`,
              background: T.surfaceSubtle,
            }}
          >
            <Search size={14} color={T.textMuted} />
            <input
              type="text"
              data-testid="resume-skills-search"
              value={skillSearch}
              onChange={(e) => setSkillSearch(e.target.value)}
              placeholder="Search skills…"
              style={{ border: "none", outline: "none", background: "transparent", color: T.text, fontSize: "0.84rem", width: "100%" }}
            />
            {skillSearch && (
              <button type="button" onClick={() => setSkillSearch("")} style={{ border: "none", background: "transparent", color: T.textMuted, cursor: "pointer" }}>
                <X size={13} />
              </button>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "12px", maxHeight: "72vh", overflowY: "auto", paddingRight: 2 }}>
            {groupedSkills.map(([catName, items]) => {
              const isCollapsed = Boolean(collapsedCats[catName]);
              return (
                <div key={catName} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => setCollapsedCats((p) => ({ ...p, [catName]: !p[catName] }))}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      border: "none",
                      background: "transparent",
                      color: T.textSoft,
                      fontSize: "0.78rem",
                      fontWeight: 800,
                      cursor: "pointer",
                      padding: "4px 2px",
                    }}
                  >
                    <span>{catName} ({items.length})</span>
                    {isCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                  </button>

                  {!isCollapsed &&
                    items.map((sk) => {
                      const isActive = selectedSkill.toLowerCase() === sk.name.toLowerCase();
                      const statusColor =
                        sk.status === "Completed"
                          ? "#10b981"
                          : sk.status === "In Progress"
                          ? T.accent
                          : sk.status === "Assessment Needed"
                          ? "#f59e0b"
                          : T.textMuted;
                      return (
                        <button
                          key={sk.name}
                          type="button"
                          data-testid={`resume-skill-item-${sk.slug}`}
                          onClick={() => handleSelectSkill(sk.name)}
                          style={{
                            width: "100%",
                            padding: "11px 12px",
                            borderRadius: "11px",
                            border: isActive ? `1.5px solid ${T.accent}` : `1px solid ${T.border}`,
                            background: isActive ? T.accentBg : T.surfaceSubtle,
                            color: T.text,
                            textAlign: "left",
                            cursor: "pointer",
                            display: "flex",
                            flexDirection: "column",
                            gap: 6,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                            <strong style={{ fontSize: "0.9rem" }}>{sk.name}</strong>
                            <span style={{ fontSize: "0.74rem", fontWeight: 700, color: statusColor }}>
                              {sk.progress_pct}%
                            </span>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "0.73rem", color: T.textMuted }}>
                            <span>{sk.completed_topics} of {sk.total_topics} topics</span>
                            <span style={{ color: statusColor, fontWeight: 600 }}>{sk.status}</span>
                          </div>
                          <div style={{ height: 4, borderRadius: 999, background: isDark ? "rgba(148,163,184,0.16)" : "#e2e8f0", overflow: "hidden" }}>
                            <div style={{ width: `${sk.progress_pct}%`, height: "100%", background: statusColor }} />
                          </div>
                        </button>
                      );
                    })}
                </div>
              );
            })}
          </div>
        </aside>

        {/* 4. RIGHT PANEL – TEACHING WORKSPACE */}
        <main
          data-testid="teaching-workspace-panel"
          style={{
            padding: "26px 30px",
            borderRadius: "16px",
            border: `1px solid ${T.border}`,
            background: T.surface,
            display: "flex",
            flexDirection: "column",
            gap: "22px",
          }}
        >
          {loadingMod && !moduleData ? (
            <LoadingState label={`Preparing personalized ${selectedSkill} module…`} />
          ) : moduleData && currentPage ? (
            <>
              {/* Workspace Top Header */}
              <div style={{ display: "flex", flexDirection: "column", gap: "14px", paddingBottom: "16px", borderBottom: `1px solid ${T.border}` }}>
                <div style={{ fontSize: "0.8rem", color: T.textMuted }}>
                  Teaching Room &nbsp;›&nbsp; <strong style={{ color: T.textSoft }}>{moduleData.skill}</strong>
                </div>

                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 14 }}>
                  <div>
                    <h2 data-testid="teaching-skill-heading" style={{ margin: 0, fontSize: "1.55rem", fontWeight: 800 }}>
                      {moduleData.skill}
                    </h2>
                    <p style={{ margin: "4px 0 0", fontSize: "0.9rem", color: T.textMuted }}>
                      {moduleData.objective}
                    </p>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span style={{ padding: "5px 11px", borderRadius: 999, background: T.accentBg, color: T.accent, fontSize: "0.78rem", fontWeight: 700 }}>
                      {moduleData.learning_level}
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 11px", borderRadius: 999, border: `1px solid ${T.border}`, fontSize: "0.78rem", color: T.textSoft }}>
                      <Clock size={13} /> Est. {moduleData.estimated_time}
                    </span>
                  </div>
                </div>

                {/* Page Tabs */}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {pages.map((p) => {
                    const isCurr = p.page_number === currentPageNum;
                    return (
                      <button
                        key={p.page_number}
                        type="button"
                        data-testid={`teaching-page-tab-${p.page_number}`}
                        onClick={() => handleGoToPage(p.page_number)}
                        style={{
                          padding: "7px 13px",
                          borderRadius: 999,
                          border: `1px solid ${isCurr ? T.accent : T.border}`,
                          background: isCurr ? T.gradientBtn : "transparent",
                          color: isCurr ? "#ffffff" : T.textSoft,
                          fontSize: "0.8rem",
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <span>{p.page_number}. {p.tab_label}</span>
                        {p.completed && <Check size={12} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* PAGE 1: INTRODUCTION */}
              {currentPage.type === "introduction" && (
                <div data-testid="teaching-intro-page" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <Play size={18} color={T.accent} />
                    <div>
                      <h3 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 800 }}>{currentPage.title}</h3>
                      <div style={{ fontSize: "0.86rem", color: T.textMuted, marginTop: 2 }}>{currentPage.subtitle}</div>
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.5fr) minmax(220px, 0.7fr)", gap: "18px" }} className="cv-teaching-intro-grid">
                    <div style={{ padding: "20px", borderRadius: "14px", border: `1px solid ${T.border}`, background: T.surfaceSubtle, display: "flex", flexDirection: "column", gap: 12 }}>
                      <h4 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800 }}>What is {moduleData.skill}?</h4>
                      <p style={{ margin: 0, fontSize: "0.92rem", color: T.textSoft, lineHeight: 1.6 }}>
                        {currentPage.what_is_it}
                      </p>
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {(currentPage.bullets || []).map((b, i) => (
                          <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: "0.88rem", color: T.textSoft }}>
                            <Check size={15} color="#10b981" style={{ marginTop: 3, flexShrink: 0 }} />
                            <span>{b}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div style={{ padding: "18px", borderRadius: "14px", border: `1px solid ${T.border}`, background: T.surfaceSubtle }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 800, fontSize: "0.9rem", marginBottom: 12 }}>
                        <BookOpen size={15} color={T.accent} /> In this lesson
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                        {(currentPage.in_this_lesson || []).map((item, i) => (
                          <div key={i} style={{ fontSize: "0.84rem", color: i === 0 ? T.accent : T.textMuted, fontWeight: i === 0 ? 700 : 500 }}>
                            • {item}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "14px" }}>
                    <div style={{ padding: "16px", borderRadius: "12px", border: `1px solid ${T.border}`, background: T.surfaceSubtle }}>
                      <div style={{ fontWeight: 800, fontSize: "0.9rem", marginBottom: 6 }}>Why use {moduleData.skill}?</div>
                      <div style={{ fontSize: "0.84rem", color: T.textMuted, lineHeight: 1.5 }}>{currentPage.why_use_it}</div>
                    </div>
                    <div style={{ padding: "16px", borderRadius: "12px", border: `1px solid ${T.border}`, background: T.surfaceSubtle }}>
                      <div style={{ fontWeight: 800, fontSize: "0.9rem", marginBottom: 6 }}>Real-world applications</div>
                      <div style={{ fontSize: "0.84rem", color: T.textMuted, lineHeight: 1.5 }}>{currentPage.real_world_applications}</div>
                    </div>
                    <div style={{ padding: "16px", borderRadius: "12px", border: `1px solid ${T.border}`, background: T.surfaceSubtle }}>
                      <div style={{ fontWeight: 800, fontSize: "0.9rem", marginBottom: 6 }}>Prerequisites</div>
                      <div style={{ fontSize: "0.84rem", color: T.textMuted, lineHeight: 1.5 }}>{currentPage.prerequisites}</div>
                    </div>
                  </div>

                  <div style={{ padding: "16px 18px", borderRadius: "12px", border: `1px solid ${T.borderStrong}`, background: T.accentBg, display: "flex", alignItems: "flex-start", gap: 12 }}>
                    <Lightbulb size={18} color="#f59e0b" style={{ marginTop: 2, flexShrink: 0 }} />
                    <div>
                      <div style={{ fontWeight: 800, fontSize: "0.9rem" }}>Key takeaway</div>
                      <div style={{ fontSize: "0.86rem", color: T.textSoft, marginTop: 3 }}>{currentPage.key_takeaway}</div>
                    </div>
                  </div>
                </div>
              )}

              {/* PAGES 2..N-1: CORE CONCEPTS */}
              {currentPage.type === "concept" && (
                <div data-testid="teaching-concept-page" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: "1.3rem", fontWeight: 800 }}>{currentPage.title}</h3>
                    <p style={{ margin: "6px 0 0", fontSize: "0.94rem", color: T.textSoft, lineHeight: 1.6 }}>
                      {currentPage.explanation}
                    </p>
                  </div>

                  <div style={{ paddingLeft: 14, borderLeft: `3px solid ${T.accent}` }}>
                    <div style={{ fontWeight: 800, fontSize: "0.92rem", marginBottom: 4 }}>How it works</div>
                    <div style={{ fontSize: "0.9rem", color: T.textMuted, lineHeight: 1.6 }}>{currentPage.how_it_works}</div>
                  </div>

                  {/* Syntax & Practical Example */}
                  <div style={{ borderRadius: "12px", border: `1px solid ${T.borderStrong}`, overflow: "hidden" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 14px", background: isDark ? "#1e293b" : "#f1f5f9", fontSize: "0.8rem", fontWeight: 700 }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Code2 size={14} color={T.accent} /> {currentPage.language || "code"} — Syntax & Practical Example
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(`${currentPage.syntax}\n\n${currentPage.example}`, "concept")}
                        style={{ display: "inline-flex", alignItems: "center", gap: 5, border: "none", background: "transparent", color: T.accent, fontSize: "0.8rem", fontWeight: 700, cursor: "pointer" }}
                      >
                        <Copy size={13} /> {copiedKey === "concept" ? "Copied!" : "Copy"}
                      </button>
                    </div>
                    <pre style={{ margin: 0, padding: "14px 16px", background: "#020617", color: "#e2e8f0", fontSize: "0.85rem", lineHeight: 1.55, overflowX: "auto" }}>
                      <code>{`${currentPage.syntax}\n\n// Example:\n${currentPage.example}`}</code>
                    </pre>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "14px" }}>
                    <div style={{ padding: "16px", borderRadius: "12px", border: `1px solid ${T.border}`, background: T.surfaceSubtle }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 800, fontSize: "0.88rem", color: "#f87171", marginBottom: 8 }}>
                        <AlertTriangle size={15} /> Common Mistakes
                      </div>
                      {(currentPage.common_mistakes || []).map((m, i) => (
                        <div key={i} style={{ fontSize: "0.84rem", color: T.textSoft, marginTop: 4 }}>• {m}</div>
                      ))}
                    </div>

                    <div style={{ padding: "16px", borderRadius: "12px", border: `1px solid ${T.border}`, background: T.surfaceSubtle }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 800, fontSize: "0.88rem", color: "#10b981", marginBottom: 8 }}>
                        <CheckCircle2 size={15} /> Important Points
                      </div>
                      {(currentPage.key_points || []).map((kp, i) => (
                        <div key={i} style={{ fontSize: "0.84rem", color: T.textSoft, marginTop: 4 }}>• {kp}</div>
                      ))}
                    </div>
                  </div>

                  {/* Interactive Knowledge Check */}
                  {currentPage.knowledge_check && (
                    <div style={{ padding: "18px", borderRadius: "14px", border: `1px solid ${T.border}`, background: T.surfaceSubtle }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                        <strong style={{ fontSize: "0.94rem" }}>Knowledge Check: {currentPage.knowledge_check.question}</strong>
                        <button
                          type="button"
                          onClick={() => setShowHints((p) => ({ ...p, [currentPage.knowledge_check.id]: !p[currentPage.knowledge_check.id] }))}
                          style={{ border: "none", background: "transparent", color: T.accent, fontSize: "0.78rem", fontWeight: 700, cursor: "pointer" }}
                        >
                          Hint
                        </button>
                      </div>
                      {showHints[currentPage.knowledge_check.id] && (
                        <div style={{ fontSize: "0.82rem", color: T.textMuted, marginBottom: 10 }}>
                          Hint: {currentPage.knowledge_check.hint}
                        </div>
                      )}
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {currentPage.knowledge_check.options.map((opt, oIdx) => {
                          const chosen = quizAnswers[currentPage.knowledge_check.id];
                          const isPicked = chosen === oIdx;
                          const isRight = oIdx === currentPage.knowledge_check.correct_index;
                          return (
                            <button
                              key={oIdx}
                              type="button"
                              data-testid={`teaching-quiz-opt-${oIdx}`}
                              onClick={() => handleAttemptQuiz(currentPage.knowledge_check, oIdx)}
                              style={{
                                padding: "9px 12px",
                                borderRadius: "9px",
                                border: `1px solid ${isPicked ? (isRight ? "#10b981" : "#ef4444") : T.border}`,
                                background: isPicked ? (isRight ? "rgba(16,185,129,0.12)" : "rgba(239,68,68,0.12)") : T.surface,
                                color: T.text,
                                fontSize: "0.86rem",
                                textAlign: "left",
                                cursor: "pointer",
                              }}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* FINAL PAGE: RECOMMENDED RESOURCES */}
              {currentPage.type === "resources" && (
                <div data-testid="teaching-resources-page" style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: "1.3rem", fontWeight: 800 }}>{currentPage.title}</h3>
                    <p style={{ margin: "4px 0 0", fontSize: "0.9rem", color: T.textMuted }}>{currentPage.subtitle}</p>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "14px" }}>
                    {[...(currentPage.documentation || []), ...(currentPage.learning_resources || [])].map((res, i) => (
                      <a
                        key={i}
                        href={res.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          padding: "16px",
                          borderRadius: "12px",
                          border: `1px solid ${T.border}`,
                          background: T.surfaceSubtle,
                          color: T.text,
                          textDecoration: "none",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <strong style={{ fontSize: "0.92rem" }}>{res.platform} — {res.title}</strong>
                          <ExternalLink size={14} color={T.accent} style={{ flexShrink: 0 }} />
                        </div>
                        <div style={{ fontSize: "0.8rem", color: T.textMuted, lineHeight: 1.45 }}>
                          {res.why_useful}
                        </div>
                      </a>
                    ))}
                  </div>

                  {(moduleData.completed_pages?.length || 0) >= 2 && moduleData.status !== "Completed" && (
                    <div>
                      <button
                        type="button"
                        data-testid="mark-resume-skill-completed-btn"
                        onClick={handleMarkSkillCompleted}
                        style={{
                          padding: "10px 18px",
                          borderRadius: "10px",
                          border: "none",
                          background: "#10b981",
                          color: "#ffffff",
                          fontSize: "0.86rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        Mark {moduleData.skill} Module Completed
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* 7. PAGINATION & NAVIGATION */}
              <footer
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                  paddingTop: "16px",
                  borderTop: `1px solid ${T.border}`,
                }}
              >
                <button
                  type="button"
                  data-testid="teaching-prev-page-btn"
                  disabled={!prevPage}
                  onClick={() => prevPage && handleGoToPage(prevPage.page_number)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "10px 16px",
                    borderRadius: "10px",
                    border: `1px solid ${T.borderStrong}`,
                    background: "transparent",
                    color: prevPage ? T.text : T.textMuted,
                    fontSize: "0.84rem",
                    fontWeight: 700,
                    cursor: prevPage ? "pointer" : "not-allowed",
                  }}
                >
                  <ArrowLeft size={14} /> Previous
                </button>

                <span data-testid="teaching-page-indicator" style={{ fontSize: "0.84rem", color: T.textMuted, fontWeight: 700 }}>
                  Page {currentPageNum} of {pages.length}
                </span>

                <button
                  type="button"
                  data-testid="teaching-next-page-btn"
                  disabled={!nextPage}
                  onClick={() => nextPage && handleGoToPage(nextPage.page_number)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "10px 18px",
                    borderRadius: "10px",
                    border: "none",
                    background: nextPage ? T.gradientBtn : T.borderStrong,
                    color: "#ffffff",
                    fontSize: "0.84rem",
                    fontWeight: 700,
                    cursor: nextPage ? "pointer" : "not-allowed",
                  }}
                >
                  {nextPage ? `Next: ${nextPage.tab_label}` : "End of Module"} <ArrowRight size={14} />
                </button>
              </footer>
            </>
          ) : null}
        </main>
      </div>

      {/* 9. COMPACT COLLAPSIBLE AI TEACHING ASSISTANT */}
      <div style={{ position: "fixed", right: 24, bottom: 24, zIndex: 55 }}>
        {!aiOpen ? (
          <button
            type="button"
            data-testid="teaching-ai-launcher"
            onClick={() => setAiOpen(true)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "11px 18px",
              borderRadius: 999,
              border: "none",
              background: T.gradientBtn,
              color: "#ffffff",
              fontSize: "0.86rem",
              fontWeight: 700,
              boxShadow: "0 10px 28px rgba(99, 102, 241, 0.35)",
              cursor: "pointer",
            }}
          >
            <Sparkles size={16} /> Ask AI
          </button>
        ) : (
          <div
            data-testid="teaching-ai-panel"
            style={{
              width: "360px",
              maxWidth: "calc(100vw - 32px)",
              borderRadius: "16px",
              border: `1px solid ${T.borderStrong}`,
              background: T.surface,
              boxShadow: "0 18px 48px rgba(2, 6, 23, 0.55)",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
          >
            <div style={{ padding: "12px 16px", background: T.gradientBtn, color: "#fff", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: "0.9rem" }}>AI Learning Assistant</div>
                <div style={{ fontSize: "0.72rem", opacity: 0.9 }}>
                  {selectedSkill} · {currentPage?.title || "Teaching Room"}
                </div>
              </div>
              <button type="button" onClick={() => setAiOpen(false)} style={{ border: "none", background: "transparent", color: "#fff", cursor: "pointer" }}>
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: "14px", maxHeight: "260px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
              {aiMessages.length === 0 ? (
                <div style={{ fontSize: "0.82rem", color: T.textMuted, lineHeight: 1.5 }}>
                  Ask me to simplify <strong>{currentPage?.title}</strong>, explain code line-by-line, or give an interview question.
                </div>
              ) : (
                aiMessages.map((m, i) => (
                  <div
                    key={i}
                    style={{
                      alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                      maxWidth: "88%",
                      padding: "9px 12px",
                      borderRadius: "10px",
                      background: m.role === "user" ? T.accentBg : T.surfaceSubtle,
                      border: `1px solid ${T.border}`,
                      fontSize: "0.82rem",
                      color: T.text,
                      lineHeight: 1.45,
                    }}
                  >
                    {m.content}
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleAskAi} style={{ display: "flex", gap: 8, padding: "10px 12px", borderTop: `1px solid ${T.border}` }}>
              <input
                type="text"
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                placeholder={`Ask about ${selectedSkill}…`}
                style={{ flex: 1, padding: "8px 10px", borderRadius: "8px", border: `1px solid ${T.borderStrong}`, background: T.surfaceSubtle, color: T.text, fontSize: "0.82rem" }}
              />
              <button type="submit" disabled={aiBusy} style={{ padding: "8px 12px", borderRadius: "8px", border: "none", background: T.gradientBtn, color: "#fff", cursor: "pointer" }}>
                <Send size={14} />
              </button>
            </form>
          </div>
        )}
      </div>

      <style>{`
        @media (max-width: 960px) {
          .cv-teaching-split-grid,
          .cv-teaching-intro-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
