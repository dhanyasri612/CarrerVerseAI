import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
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
  Flag,
  Hammer,
  Lightbulb,
  Link2,
  Lock,
  MessageSquare,
  Play,
  Search,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import {
  chatWithTeachingMentor,
  completeSkillRoadmapStep,
  getSkillRoadmapCatalog,
  getSkillRoadmapWorkspace,
  toggleSkillRoadmapChecklist,
} from "../services/careerService";
import { getApiError } from "../services/api";
import { useTheme } from "../context/ThemeContext";
import { ErrorState, LoadingState } from "../components/AsyncState";
import { getSkillGapTokens, getStoredTargetRole } from "../utils/skillGapHelpers";

const WORKSPACE_SECTIONS = [
  { id: "intro", label: "1. Introduction" },
  { id: "concepts", label: "2. Core Concepts" },
  { id: "subtopics", label: "3. Easy Subtopics" },
  { id: "examples", label: "4. Practical Examples" },
  { id: "practice", label: "5. Hands-on Practice" },
  { id: "project", label: "6. Mini Project" },
  { id: "resources", label: "7. Resources" },
];

export default function LearningRoadmapPage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const T = useMemo(() => getSkillGapTokens(isDark), [isDark]);
  const [searchParams, setSearchParams] = useSearchParams();

  const targetRole = getStoredTargetRole(searchParams);

  const [catalog, setCatalog] = useState(null);
  const [category, setCategory] = useState(() => searchParams.get("category") || "Programming Languages");
  const [skill, setSkill] = useState(() => searchParams.get("skill") || "Java");
  const [skillSearch, setSkillSearch] = useState("");

  const [workspace, setWorkspace] = useState(null);
  const [selectedStepId, setSelectedStepId] = useState(null);
  const [activeSectionIdx, setActiveSectionIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  // Interactive learning state
  const [expandedSubtopics, setExpandedSubtopics] = useState(() => new Set([0]));
  const [copiedKey, setCopiedKey] = useState("");
  const [quizAnswers, setQuizAnswers] = useState({});
  const [showHints, setShowHints] = useState({});

  // Compact AI Learning Assistant
  const [aiOpen, setAiOpen] = useState(false);
  const [aiInput, setAiInput] = useState("");
  const [aiMessages, setAiMessages] = useState([]);
  const [aiBusy, setAiBusy] = useState(false);

  const loadCatalogAndRoadmap = useCallback(
    async (cat, sk) => {
      setLoading(true);
      setError("");
      try {
        const [catRes, wsRes] = await Promise.all([
          catalog ? Promise.resolve(catalog) : getSkillRoadmapCatalog(),
          getSkillRoadmapWorkspace({ category: cat, skill: sk, targetRole }),
        ]);
        if (catRes) setCatalog(catRes);
        setWorkspace(wsRes);
        setSelectedStepId((prev) => {
          if (prev && wsRes?.steps?.some((s) => s.step_id === prev)) return prev;
          return wsRes?.active_step_id || wsRes?.steps?.[0]?.step_id || "step-1";
        });
      } catch (err) {
        setError(getApiError(err, "Unable to load Learning Roadmap."));
      } finally {
        setLoading(false);
      }
    },
    [catalog, targetRole]
  );

  useEffect(() => {
    const paramSkill = searchParams.get("skill");
    const paramCategory = searchParams.get("category");
    if (paramSkill && paramSkill !== skill) {
      setSkill(paramSkill);
      setSelectedStepId(null);
      setActiveSectionIdx(0);
    }
    if (paramCategory && paramCategory !== category) {
      setCategory(paramCategory);
    } else if (paramSkill && !paramCategory && catalog?.skills_by_category) {
      const matchedEntry = Object.entries(catalog.skills_by_category).find(([, list]) =>
        (list || []).some((s) => s.toLowerCase() === paramSkill.toLowerCase())
      );
      if (matchedEntry && matchedEntry[0] !== category) {
        setCategory(matchedEntry[0]);
      }
    }
  }, [searchParams, catalog, skill, category]);

  useEffect(() => {
    loadCatalogAndRoadmap(category, skill);
  }, [category, skill, loadCatalogAndRoadmap]);

  const categories = useMemo(
    () => (Array.isArray(catalog?.categories) ? catalog.categories : ["Programming Languages"]),
    [catalog]
  );

  const skillsForCategory = useMemo(() => {
    const map = catalog?.skills_by_category || {};
    const base = Array.isArray(map[category]) && map[category].length > 0 ? [...map[category]] : [skill];
    if (skill && !base.some((s) => s.toLowerCase() === skill.toLowerCase())) {
      base.unshift(skill);
    }
    const q = skillSearch.trim().toLowerCase();
    if (!q) return base;
    const filtered = base.filter((s) => s.toLowerCase().includes(q));
    return filtered.length > 0 ? filtered : base;
  }, [catalog, category, skill, skillSearch]);

  // Cross-category skill search matches
  const searchMatches = useMemo(() => {
    const q = skillSearch.trim().toLowerCase();
    if (!q || !catalog?.skills_by_category) return [];
    const hits = [];
    for (const [catName, skList] of Object.entries(catalog.skills_by_category)) {
      for (const skName of skList || []) {
        if (skName.toLowerCase().includes(q)) {
          hits.push({ category: catName, skill: skName });
        }
      }
    }
    return hits.slice(0, 6);
  }, [skillSearch, catalog]);

  const handleCategoryChange = (nextCategory) => {
    setCategory(nextCategory);
    const nextSkills = catalog?.skills_by_category?.[nextCategory] || [];
    const nextSkill = nextSkills[0] || "Python";
    setSkill(nextSkill);
    setSelectedStepId(null);
    setActiveSectionIdx(0);
    setSearchParams({ role: targetRole, category: nextCategory, skill: nextSkill }, { replace: true });
  };

  const handleSkillChange = (nextSkill, overrideCategory = null) => {
    const targetCat = overrideCategory || category;
    if (overrideCategory) setCategory(overrideCategory);
    setSkill(nextSkill);
    setSkillSearch("");
    setSelectedStepId(null);
    setActiveSectionIdx(0);
    setSearchParams({ role: targetRole, category: targetCat, skill: nextSkill }, { replace: true });
  };

  const steps = useMemo(() => (Array.isArray(workspace?.steps) ? workspace.steps : []), [workspace]);
  const selectedStep = useMemo(
    () => steps.find((s) => s.step_id === selectedStepId) || steps[0] || null,
    [steps, selectedStepId]
  );

  const selectedIndex = steps.findIndex((s) => s.step_id === selectedStep?.step_id);
  const prevStep = selectedIndex > 0 ? steps[selectedIndex - 1] : null;
  const nextStep = selectedIndex >= 0 && selectedIndex + 1 < steps.length ? steps[selectedIndex + 1] : null;

  const planItems = Array.isArray(selectedStep?.learning_plan) ? selectedStep.learning_plan : [];
  const planCompletedCount = planItems.filter((i) => i.completed).length;
  const canMarkCompleted =
    selectedStep &&
    selectedStep.status !== "completed" &&
    selectedStep.status !== "locked" &&
    (planItems.length === 0 || planCompletedCount > 0);

  const jumpToSection = (idx) => {
    const clamped = Math.max(0, Math.min(WORKSPACE_SECTIONS.length - 1, idx));
    setActiveSectionIdx(clamped);
    const sec = WORKSPACE_SECTIONS[clamped];
    document.getElementById(`lr-section-${sec.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleContinueLearning = () => {
    const activeId = workspace?.active_step_id || steps[0]?.step_id;
    if (activeId) setSelectedStepId(activeId);
    jumpToSection(0);
  };

  const handleToggleChecklistItem = async (itemId) => {
    if (!selectedStep || selectedStep.status === "locked") return;
    setActionBusy(true);
    try {
      const updated = await toggleSkillRoadmapChecklist({
        category,
        skill,
        step_id: selectedStep.step_id,
        item_id: itemId,
        target_role: targetRole,
      });
      setWorkspace(updated);
    } catch {
      // ignore transient error
    } finally {
      setActionBusy(false);
    }
  };

  const handleMarkStepCompleted = async () => {
    if (!selectedStep || selectedStep.status === "locked" || !canMarkCompleted) return;
    setActionBusy(true);
    try {
      const updated = await completeSkillRoadmapStep({
        category,
        skill,
        step_id: selectedStep.step_id,
        target_role: targetRole,
      });
      setWorkspace(updated);
    } catch {
      // ignore
    } finally {
      setActionBusy(false);
    }
  };

  const handleCopyCode = (code, key) => {
    if (!code) return;
    navigator.clipboard?.writeText(code);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1800);
  };

  const handleSendAiQuestion = async (e) => {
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
        mode: "skill",
        target_id: skill,
        lesson_id: selectedStep?.title || skill,
        message: `[Context: Category=${category}, Skill=${skill}, Step=${selectedStep?.title || ""}] ${msg}`,
        chat_history: aiMessages.map((m) => ({ role: m.role, content: m.content })),
      });
      const reply = res?.reply || res?.response || res?.message || "Focus on the core concepts in this milestone and test your code with a small example.";
      setAiMessages([...nextHistory, { role: "assistant", content: reply }]);
    } catch {
      setAiMessages([
        ...nextHistory,
        {
          role: "assistant",
          content: `For **${selectedStep?.title || skill}** (${category}), review the Core Concepts and try the Practical Example above.`,
        },
      ]);
    } finally {
      setAiBusy(false);
    }
  };

  if (loading && !workspace) {
    return <LoadingState label={`Loading ${skill} learning platform…`} />;
  }
  if (error && !workspace) {
    return <ErrorState message={error} onRetry={() => loadCatalogAndRoadmap(category, skill)} />;
  }

  const overallPct = workspace?.overall_progress_pct || 0;
  const lc = selectedStep?.learning_content || {};
  const intro = lc.introduction || {};
  const coreConcepts = Array.isArray(lc.core_concepts) ? lc.core_concepts : [];
  const subtopics = Array.isArray(lc.subtopics) ? lc.subtopics : [];
  const practical = lc.practical_examples || {};
  const miniProject = lc.mini_project || {};

  return (
    <div
      data-testid="learning-roadmap-page"
      style={{
        width: "100%",
        padding: "24px 36px 80px",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: "24px",
        color: T.text,
      }}
    >
      {/* ── A. COMPACT PAGE HEADER ─────────────────────────────────────────── */}
      <header
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "14px",
          paddingBottom: "18px",
          borderBottom: `1px solid ${T.border}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: "0.84rem" }}>
            <Link
              to={`/skill-gap?role=${encodeURIComponent(targetRole)}`}
              data-testid="roadmap-back-overview"
              style={{ color: T.accent, fontWeight: 700, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 5 }}
            >
              <ArrowLeft size={14} /> Skill Gap Analysis
            </Link>
            <span style={{ color: T.textMuted }}>→</span>
            <strong style={{ color: T.textSoft }}>Learning Roadmap</strong>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span
              style={{
                padding: "4px 10px",
                borderRadius: 999,
                background: workspace?.skill_verified ? "rgba(16, 185, 129, 0.14)" : T.accentBg,
                color: workspace?.skill_verified ? "#10b981" : T.accent,
                fontSize: "0.76rem",
                fontWeight: 700,
              }}
            >
              {workspace?.skill_verified
                ? `Verified (${(workspace.skill_evidence_sources || []).slice(0, 2).join(", ")})`
                : `${category} · ${skill}`}
            </span>
            <Link
              to={`/skill-gap/explorer?role=${encodeURIComponent(targetRole)}`}
              style={{ color: T.textMuted, fontSize: "0.82rem", fontWeight: 600, textDecoration: "none" }}
            >
              Open Skill Explorer →
            </Link>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "20px" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: "1.85rem", fontWeight: 800, letterSpacing: "-0.02em" }}>
              Learning <span style={{ color: T.accent }}>Roadmap</span>
            </h1>
            <p style={{ margin: "4px 0 0", fontSize: "0.94rem", color: T.textMuted }}>
              Your personalized, step-by-step learning journey for <strong>{skill}</strong>.
            </p>
          </div>

          <div style={{ minWidth: 280, flex: "0 1 360px", display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "0.84rem" }}>
              <span style={{ color: T.textMuted, fontWeight: 600 }}>
                {workspace?.completed_steps || 0} / {workspace?.total_steps || 0} milestones completed
              </span>
              <strong data-testid="roadmap-progress-pct" style={{ color: T.text, fontSize: "0.96rem" }}>
                {overallPct}%
              </strong>
            </div>
            <div style={{ height: 8, borderRadius: 999, background: isDark ? "rgba(148,163,184,0.16)" : "#e2e8f0", overflow: "hidden" }}>
              <div style={{ width: `${overallPct}%`, height: "100%", background: T.gradientBtn, borderRadius: 999, transition: "width 0.25s ease" }} />
            </div>
          </div>
        </div>
      </header>

      {/* ── SKILL NAVIGATION BAR ───────────────────────────────────────────── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "9px 14px",
            borderRadius: "10px",
            border: `1px solid ${T.borderStrong}`,
            background: T.surface,
            flex: "1 1 220px",
          }}
        >
          <span style={{ fontSize: "0.8rem", fontWeight: 700, color: T.textMuted }}>Category</span>
          <select
            data-testid="roadmap-category-select"
            value={category}
            onChange={(e) => handleCategoryChange(e.target.value)}
            style={{ flex: 1, border: "none", outline: "none", background: "transparent", color: T.text, fontSize: "0.9rem", fontWeight: 700 }}
          >
            {categories.map((c) => (
              <option key={c} value={c} style={{ background: isDark ? "#0f172a" : "#ffffff" }}>{c}</option>
            ))}
          </select>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "9px 14px",
            borderRadius: "10px",
            border: `1px solid ${T.borderStrong}`,
            background: T.surface,
            flex: "1 1 200px",
          }}
        >
          <span style={{ fontSize: "0.8rem", fontWeight: 700, color: T.textMuted }}>Skill</span>
          <select
            data-testid="roadmap-skill-select"
            value={skill}
            onChange={(e) => handleSkillChange(e.target.value)}
            style={{ flex: 1, border: "none", outline: "none", background: "transparent", color: T.text, fontSize: "0.9rem", fontWeight: 700 }}
          >
            {skillsForCategory.map((sk) => (
              <option key={sk} value={sk} style={{ background: isDark ? "#0f172a" : "#ffffff" }}>{sk}</option>
            ))}
          </select>
        </div>

        <div style={{ position: "relative", flex: "1 1 220px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "9px 14px",
              borderRadius: "10px",
              border: `1px solid ${T.borderStrong}`,
              background: T.surface,
            }}
          >
            <Search size={15} color={T.textMuted} />
            <input
              type="text"
              data-testid="roadmap-skill-search"
              value={skillSearch}
              onChange={(e) => setSkillSearch(e.target.value)}
              placeholder="Search skills across categories…"
              style={{ border: "none", outline: "none", background: "transparent", color: T.text, fontSize: "0.88rem", width: "100%" }}
            />
            {skillSearch && (
              <button type="button" onClick={() => setSkillSearch("")} style={{ border: "none", background: "transparent", color: T.textMuted, cursor: "pointer" }}>
                <X size={14} />
              </button>
            )}
          </div>
          {searchMatches.length > 0 && (
            <div
              style={{
                position: "absolute",
                top: "calc(100% + 6px)",
                left: 0,
                right: 0,
                zIndex: 30,
                borderRadius: "12px",
                border: `1px solid ${T.borderStrong}`,
                background: T.surface,
                boxShadow: "0 14px 32px rgba(2, 6, 23, 0.35)",
                padding: 6,
              }}
            >
              {searchMatches.map((m) => (
                <button
                  key={`${m.category}-${m.skill}`}
                  type="button"
                  onClick={() => handleSkillChange(m.skill, m.category)}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    border: "none",
                    background: "transparent",
                    color: T.text,
                    textAlign: "left",
                    borderRadius: 8,
                    cursor: "pointer",
                    fontSize: "0.84rem",
                    display: "flex",
                    justifyContent: "space-between",
                  }}
                >
                  <strong>{m.skill}</strong>
                  <span style={{ color: T.textMuted, fontSize: "0.76rem" }}>{m.category}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="continue-learning-btn"
          onClick={handleContinueLearning}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            padding: "10px 18px",
            borderRadius: "10px",
            border: "none",
            background: T.gradientBtn,
            color: "#ffffff",
            fontSize: "0.86rem",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          <Play size={14} /> Continue Learning
        </button>
      </div>

      {/* Mobile Compact Progression Selector */}
      <div className="cv-roadmap-mobile-selector" style={{ display: "none" }}>
        <label style={{ display: "block", fontSize: "0.8rem", fontWeight: 700, color: T.textMuted, marginBottom: 6 }}>
          Current Milestone
        </label>
        <select
          value={selectedStep?.step_id || ""}
          onChange={(e) => setSelectedStepId(e.target.value)}
          style={{
            width: "100%",
            padding: "10px 12px",
            borderRadius: "10px",
            border: `1px solid ${T.borderStrong}`,
            background: T.surface,
            color: T.text,
            fontSize: "0.9rem",
            fontWeight: 700,
          }}
        >
          {steps.map((st) => (
            <option key={st.step_id} value={st.step_id}>
              Step {st.step_number}: {st.title} ({st.status.replace("_", " ")})
            </option>
          ))}
        </select>
      </div>

      {/* ── B & C. FULL-WIDTH LEARNING PLATFORM WORKSPACE ──────────────────── */}
      <div
        className="cv-roadmap-platform-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(290px, 340px) minmax(0, 1fr)",
          gap: "32px",
          alignItems: "start",
        }}
      >
        {/* B. LEFT: Connected Learning Progression Timeline */}
        <aside
          data-testid="roadmap-vertical-journey"
          className="cv-roadmap-desktop-timeline"
          style={{
            position: "sticky",
            top: "20px",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
          }}
        >
          <div style={{ fontSize: "0.78rem", fontWeight: 800, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>
            Learning Journey ({steps.length} Milestones)
          </div>

          {steps.map((st, idx) => {
            const isSelected = selectedStep?.step_id === st.step_id;
            const isCompleted = st.status === "completed";
            const isCurrent = st.status === "in_progress";
            const isLocked = st.status === "locked";
            const isFinal = idx === steps.length - 1;
            const nodeColor = isCompleted ? "#10b981" : isCurrent ? T.accent : isLocked ? T.textMuted : T.textSoft;

            return (
              <div key={st.step_id} style={{ position: "relative" }}>
                {idx < steps.length - 1 && (
                  <div
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      left: "25px",
                      top: "44px",
                      bottom: "-10px",
                      width: "2px",
                      background: isCompleted ? "rgba(16, 185, 129, 0.45)" : T.borderStrong,
                    }}
                  />
                )}

                <button
                  type="button"
                  data-testid={`roadmap-step-node-${st.step_id}`}
                  onClick={() => {
                    setSelectedStepId(st.step_id);
                    setActiveSectionIdx(0);
                  }}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "14px",
                    padding: "12px 14px",
                    borderRadius: "12px",
                    border: isSelected ? `1.5px solid ${T.accent}` : "1px solid transparent",
                    background: isSelected ? T.accentBg : "transparent",
                    textAlign: "left",
                    cursor: "pointer",
                    opacity: isLocked && !isSelected ? 0.65 : 1,
                  }}
                >
                  <div
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: "50%",
                      flexShrink: 0,
                      marginTop: 2,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.82rem",
                      fontWeight: 800,
                      background: isCompleted ? "rgba(16, 185, 129, 0.16)" : isCurrent ? "#7c3aed" : T.surface,
                      border: `2px solid ${nodeColor}`,
                      color: isCurrent ? "#ffffff" : nodeColor,
                      zIndex: 1,
                    }}
                  >
                    {isCompleted ? <Check size={15} /> : isFinal ? <Flag size={13} /> : isLocked ? <Lock size={13} /> : st.step_number}
                  </div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: "0.95rem", color: T.text }}>{st.title}</div>
                    <div style={{ fontSize: "0.8rem", color: T.textMuted, marginTop: 3, lineHeight: 1.4 }}>
                      {st.duration} · {st.difficulty} ·{" "}
                      <strong style={{ color: nodeColor, textTransform: "capitalize" }}>
                        {st.status.replace("_", " ")}
                      </strong>
                    </div>
                  </div>
                </button>
              </div>
            );
          })}
        </aside>

        {/* C. RIGHT: Spacious Editorial Learning Workspace */}
        {selectedStep && (
          <main
            data-testid="roadmap-learning-workspace"
            style={{
              padding: "30px 34px",
              borderRadius: "18px",
              border: `1px solid ${T.border}`,
              background: T.surface,
              display: "flex",
              flexDirection: "column",
              gap: "30px",
            }}
          >
            {/* Milestone Header + Section Jump Pills */}
            <div style={{ display: "flex", flexDirection: "column", gap: "16px", paddingBottom: "20px", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <div style={{ fontSize: "0.8rem", fontWeight: 700, color: T.accent, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    Step {selectedStep.step_number} of {selectedStep.total_steps} · {selectedStep.difficulty} · {selectedStep.duration}
                  </div>
                  <h2 data-testid="workspace-step-title" style={{ margin: "6px 0 0", fontSize: "1.6rem", fontWeight: 800 }}>
                    {selectedStep.title}
                  </h2>
                </div>
                <span
                  style={{
                    padding: "5px 12px",
                    borderRadius: 999,
                    background: selectedStep.status === "completed" ? "rgba(16, 185, 129, 0.14)" : T.accentBg,
                    color: selectedStep.status === "completed" ? "#10b981" : T.accent,
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    textTransform: "capitalize",
                  }}
                >
                  {selectedStep.status.replace("_", " ")}
                </span>
              </div>

              {selectedStep.evidence_note && (
                <div style={{ padding: "10px 14px", borderRadius: "10px", background: T.surfaceSubtle, border: `1px solid ${T.border}`, fontSize: "0.86rem", color: T.textSoft }}>
                  <Sparkles size={14} color={T.accent} style={{ verticalAlign: "middle", marginRight: 6 }} />
                  {selectedStep.evidence_note}
                </div>
              )}

              {selectedStep.lock_reason && (
                <div data-testid="workspace-lock-notice" style={{ padding: "12px 14px", borderRadius: "10px", border: "1px solid rgba(245, 158, 11, 0.35)", background: "rgba(245, 158, 11, 0.08)", color: "#fbbf24", fontSize: "0.86rem", display: "flex", alignItems: "center", gap: 8 }}>
                  <Lock size={15} /> {selectedStep.lock_reason}
                </div>
              )}

              {/* Section Jump Bar */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {WORKSPACE_SECTIONS.map((sec, idx) => (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => jumpToSection(idx)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 999,
                      border: `1px solid ${activeSectionIdx === idx ? T.accent : T.border}`,
                      background: activeSectionIdx === idx ? T.accentBg : "transparent",
                      color: activeSectionIdx === idx ? T.accent : T.textMuted,
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {sec.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 1. INTRODUCTION */}
            <section id="lr-section-intro" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <h3 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 800 }}>1. Introduction</h3>
              <p style={{ margin: 0, fontSize: "0.96rem", color: T.textSoft, lineHeight: 1.65 }}>
                {intro.what_it_is || selectedStep.description}
              </p>
              <p style={{ margin: 0, fontSize: "0.94rem", color: T.textMuted, lineHeight: 1.65 }}>
                <strong style={{ color: T.text }}>Why it matters:</strong> {intro.why_important}
              </p>
              <div style={{ fontSize: "0.92rem", color: T.textMuted, lineHeight: 1.6 }}>
                <strong style={{ color: T.text }}>Real-world applications:</strong>{" "}
                {(intro.real_world_uses || selectedStep.job_relevance || []).join(" · ")}
              </div>
            </section>

            <hr style={{ border: "none", borderTop: `1px solid ${T.border}`, margin: 0 }} />

            {/* 2. CORE CONCEPTS */}
            <section id="lr-section-concepts" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <h3 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 800 }}>2. Core Concepts</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                {coreConcepts.map((c, idx) => (
                  <div key={idx} style={{ paddingLeft: 14, borderLeft: `3px solid ${T.accent}` }}>
                    <div style={{ fontWeight: 800, fontSize: "1rem", color: T.text }}>{c.title}</div>
                    <p style={{ margin: "6px 0 0", fontSize: "0.93rem", color: T.textSoft, lineHeight: 1.6 }}>
                      {c.explanation}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <hr style={{ border: "none", borderTop: `1px solid ${T.border}`, margin: 0 }} />

            {/* 3. EASY SUBTOPICS (EXPANDABLE) */}
            <section id="lr-section-subtopics" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <h3 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 800 }}>3. Easy Subtopics</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {subtopics.map((sub, idx) => {
                  const isOpen = expandedSubtopics.has(idx);
                  return (
                    <div key={idx} style={{ borderRadius: "10px", border: `1px solid ${T.border}`, background: T.surfaceSubtle }}>
                      <button
                        type="button"
                        data-testid={`subtopic-toggle-${idx}`}
                        onClick={() =>
                          setExpandedSubtopics((prev) => {
                            const next = new Set(prev);
                            if (next.has(idx)) next.delete(idx);
                            else next.add(idx);
                            return next;
                          })
                        }
                        style={{
                          width: "100%",
                          padding: "12px 16px",
                          border: "none",
                          background: "transparent",
                          color: T.text,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        <span style={{ fontWeight: 700, fontSize: "0.94rem" }}>{sub.title}</span>
                        {isOpen ? <ChevronUp size={16} color={T.textMuted} /> : <ChevronDown size={16} color={T.textMuted} />}
                      </button>
                      {isOpen && (
                        <div style={{ padding: "0 16px 14px", fontSize: "0.9rem", color: T.textSoft, lineHeight: 1.6 }}>
                          {sub.detail}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <hr style={{ border: "none", borderTop: `1px solid ${T.border}`, margin: 0 }} />

            {/* 4. PRACTICAL EXAMPLES */}
            <section id="lr-section-examples" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <h3 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 800 }}>4. Practical Examples</h3>
              <p style={{ margin: 0, fontSize: "0.93rem", color: T.textSoft, lineHeight: 1.6 }}>
                {practical.description}
              </p>

              {(practical.code || lc.code_example) && (
                <div style={{ borderRadius: "12px", border: `1px solid ${T.borderStrong}`, overflow: "hidden" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 14px", background: isDark ? "#1e293b" : "#f1f5f9", fontSize: "0.8rem", fontWeight: 700 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Code2 size={14} color={T.accent} /> {practical.language || lc.code_language || "code"}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(practical.code || lc.code_example, "practical")}
                      style={{ display: "inline-flex", alignItems: "center", gap: 5, border: "none", background: "transparent", color: T.accent, fontSize: "0.8rem", fontWeight: 700, cursor: "pointer" }}
                    >
                      <Copy size={13} /> {copiedKey === "practical" ? "Copied!" : "Copy Code"}
                    </button>
                  </div>
                  <pre style={{ margin: 0, padding: "16px 18px", background: "#020617", color: "#e2e8f0", fontSize: "0.86rem", lineHeight: 1.6, overflowX: "auto" }}>
                    <code>{practical.code || lc.code_example}</code>
                  </pre>
                </div>
              )}

              {(practical.sample_input || practical.sample_output) && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, fontSize: "0.86rem" }}>
                  <div style={{ padding: "12px 14px", borderRadius: "10px", background: T.surfaceSubtle, border: `1px solid ${T.border}` }}>
                    <strong style={{ color: T.text }}>Sample Input:</strong>{" "}
                    <span style={{ color: T.textMuted }}>{practical.sample_input}</span>
                  </div>
                  <div style={{ padding: "12px 14px", borderRadius: "10px", background: T.surfaceSubtle, border: `1px solid ${T.border}` }}>
                    <strong style={{ color: T.text }}>Expected Output:</strong>{" "}
                    <span style={{ color: T.textMuted }}>{practical.sample_output}</span>
                  </div>
                </div>
              )}
            </section>

            <hr style={{ border: "none", borderTop: `1px solid ${T.border}`, margin: 0 }} />

            {/* 5. HANDS-ON PRACTICE */}
            <section id="lr-section-practice" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <h3 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 800 }}>5. Hands-on Practice</h3>
                <span style={{ fontSize: "0.84rem", fontWeight: 700, color: T.accent }}>
                  {planCompletedCount} / {planItems.length} exercises completed
                </span>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {planItems.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`plan-item-${item.id}`}
                    disabled={selectedStep.status === "locked" || actionBusy}
                    onClick={() => handleToggleChecklistItem(item.id)}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "12px 16px",
                      borderRadius: "10px",
                      border: `1px solid ${item.completed ? "rgba(16, 185, 129, 0.4)" : T.border}`,
                      background: item.completed ? "rgba(16, 185, 129, 0.08)" : T.surfaceSubtle,
                      color: T.text,
                      fontSize: "0.92rem",
                      textAlign: "left",
                      cursor: selectedStep.status === "locked" ? "not-allowed" : "pointer",
                    }}
                  >
                    <span
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: "50%",
                        background: item.completed ? "#10b981" : T.accentBg,
                        color: item.completed ? "#ffffff" : T.accent,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "0.78rem",
                        fontWeight: 800,
                        flexShrink: 0,
                      }}
                    >
                      {item.completed ? "✓" : idx + 1}
                    </span>
                    <span style={{ textDecoration: item.completed ? "line-through" : "none", opacity: item.completed ? 0.8 : 1 }}>
                      {item.text}
                    </span>
                  </button>
                ))}
              </div>

              {/* Knowledge Check Questions */}
              {(lc.knowledge_check || []).map((q) => {
                const chosen = quizAnswers[q.id];
                return (
                  <div key={q.id} style={{ padding: "16px", borderRadius: "12px", border: `1px solid ${T.border}`, background: T.surfaceSubtle }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10 }}>
                      <strong style={{ fontSize: "0.94rem" }}>{q.question}</strong>
                      <button
                        type="button"
                        onClick={() => setShowHints((p) => ({ ...p, [q.id]: !p[q.id] }))}
                        style={{ display: "inline-flex", alignItems: "center", gap: 4, border: "none", background: "transparent", color: T.accent, fontSize: "0.78rem", fontWeight: 700, cursor: "pointer" }}
                      >
                        <Lightbulb size={13} /> Hint
                      </button>
                    </div>
                    {showHints[q.id] && (
                      <div style={{ fontSize: "0.82rem", color: T.textMuted, marginBottom: 10 }}>
                        Hint: {q.explanation}
                      </div>
                    )}
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {q.options.map((opt, oIdx) => {
                        const isPicked = chosen === oIdx;
                        const isRight = oIdx === q.correct_index;
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: oIdx }))}
                            style={{
                              padding: "9px 12px",
                              borderRadius: "8px",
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
                    {chosen !== undefined && (
                      <div style={{ marginTop: 8, fontSize: "0.82rem", color: chosen === q.correct_index ? "#10b981" : "#f87171" }}>
                        {chosen === q.correct_index ? `Correct — ${q.explanation}` : `Explanation: ${q.explanation}`}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>

            <hr style={{ border: "none", borderTop: `1px solid ${T.border}`, margin: 0 }} />

            {/* 6. MINI PROJECT / APPLICATION */}
            <section id="lr-section-project" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Hammer size={18} color={T.accent} />
                <h3 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 800 }}>6. Mini Project: {miniProject.title}</h3>
              </div>
              <p style={{ margin: 0, fontSize: "0.93rem", color: T.textSoft, lineHeight: 1.6 }}>
                <strong>Objective:</strong> {miniProject.objective}
              </p>
              <div style={{ fontSize: "0.9rem", color: T.textSoft, lineHeight: 1.6 }}>
                <strong>Requirements:</strong> {(miniProject.requirements || []).join(" · ")}
              </div>
              <div style={{ fontSize: "0.9rem", color: T.textMuted, lineHeight: 1.6 }}>
                <strong style={{ color: T.text }}>Expected Outcome:</strong> {miniProject.expected_outcome}
              </div>
            </section>

            <hr style={{ border: "none", borderTop: `1px solid ${T.border}`, margin: 0 }} />

            {/* 7. LEARNING RESOURCES */}
            <section id="lr-section-resources" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <h3 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 800 }}>Learning Resources & Documentation</h3>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "12px" }}>
                {[...(selectedStep.documentation || []), ...(selectedStep.official_resources || [])].map((res, i) => (
                  <a
                    key={i}
                    href={res.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "12px 14px",
                      borderRadius: "10px",
                      border: `1px solid ${T.border}`,
                      background: T.surfaceSubtle,
                      color: T.text,
                      textDecoration: "none",
                      fontSize: "0.86rem",
                    }}
                  >
                    <span>
                      <BookOpen size={13} color={T.accent} style={{ verticalAlign: "middle", marginRight: 6 }} />
                      <strong>{res.platform}</strong> — {res.title}
                    </span>
                    <ExternalLink size={14} color={T.textMuted} style={{ flexShrink: 0 }} />
                  </a>
                ))}
              </div>
            </section>

            {/* 3. LEARNING NAVIGATION FOOTER */}
            <footer
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "12px",
                paddingTop: "20px",
                borderTop: `1px solid ${T.border}`,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  data-testid="prev-section-btn"
                  disabled={activeSectionIdx <= 0}
                  onClick={() => jumpToSection(activeSectionIdx - 1)}
                  style={{
                    padding: "9px 14px",
                    borderRadius: "9px",
                    border: `1px solid ${T.borderStrong}`,
                    background: "transparent",
                    color: activeSectionIdx <= 0 ? T.textMuted : T.text,
                    fontSize: "0.84rem",
                    fontWeight: 700,
                    cursor: activeSectionIdx <= 0 ? "not-allowed" : "pointer",
                  }}
                >
                  ← Previous Section
                </button>
                <button
                  type="button"
                  data-testid="next-section-btn"
                  disabled={activeSectionIdx >= WORKSPACE_SECTIONS.length - 1}
                  onClick={() => jumpToSection(activeSectionIdx + 1)}
                  style={{
                    padding: "9px 14px",
                    borderRadius: "9px",
                    border: `1px solid ${T.borderStrong}`,
                    background: "transparent",
                    color: activeSectionIdx >= WORKSPACE_SECTIONS.length - 1 ? T.textMuted : T.text,
                    fontSize: "0.84rem",
                    fontWeight: 700,
                    cursor: activeSectionIdx >= WORKSPACE_SECTIONS.length - 1 ? "not-allowed" : "pointer",
                  }}
                >
                  Next Section →
                </button>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                {prevStep && (
                  <button
                    type="button"
                    data-testid="prev-milestone-btn"
                    onClick={() => setSelectedStepId(prevStep.step_id)}
                    style={{
                      padding: "10px 14px",
                      borderRadius: "10px",
                      border: `1px solid ${T.borderStrong}`,
                      background: "transparent",
                      color: T.textSoft,
                      fontSize: "0.84rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Previous Milestone
                  </button>
                )}

                <button
                  type="button"
                  data-testid="mark-step-completed-btn"
                  disabled={!canMarkCompleted || actionBusy}
                  onClick={handleMarkStepCompleted}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "10px 18px",
                    borderRadius: "10px",
                    border: `1px solid ${canMarkCompleted ? "#10b981" : T.borderStrong}`,
                    background: selectedStep.status === "completed" ? "rgba(16, 185, 129, 0.14)" : canMarkCompleted ? "#10b981" : "transparent",
                    color: selectedStep.status === "completed" ? "#10b981" : canMarkCompleted ? "#ffffff" : T.textMuted,
                    fontSize: "0.86rem",
                    fontWeight: 700,
                    cursor: canMarkCompleted ? "pointer" : "not-allowed",
                  }}
                >
                  <CheckCircle2 size={15} />
                  {selectedStep.status === "completed"
                    ? "Milestone Completed"
                    : canMarkCompleted
                    ? "Mark as Completed"
                    : "Complete a practice task first"}
                </button>

                {nextStep && nextStep.status !== "locked" && (
                  <button
                    type="button"
                    data-testid="next-milestone-btn"
                    onClick={() => setSelectedStepId(nextStep.step_id)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "10px 16px",
                      borderRadius: "10px",
                      border: "none",
                      background: T.gradientBtn,
                      color: "#ffffff",
                      fontSize: "0.86rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Next Milestone <ArrowRight size={14} />
                  </button>
                )}
              </div>
            </footer>
          </main>
        )}
      </div>

      {/* Compact Floating AI Learning Assistant */}
      <div style={{ position: "fixed", right: 24, bottom: 24, zIndex: 55 }}>
        {!aiOpen ? (
          <button
            type="button"
            data-testid="ai-assistant-launcher"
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
            <MessageSquare size={16} /> Ask AI
          </button>
        ) : (
          <div
            data-testid="ai-assistant-panel"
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
                  {skill} · {selectedStep?.title || "Roadmap"}
                </div>
              </div>
              <button type="button" onClick={() => setAiOpen(false)} style={{ border: "none", background: "transparent", color: "#fff", cursor: "pointer" }}>
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: "14px", maxHeight: "260px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
              {aiMessages.length === 0 ? (
                <div style={{ fontSize: "0.82rem", color: T.textMuted, lineHeight: 1.5 }}>
                  Ask me to explain a concept in <strong>{selectedStep?.title}</strong> or clarify any example.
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
            <form onSubmit={handleSendAiQuestion} style={{ display: "flex", gap: 8, padding: "10px 12px", borderTop: `1px solid ${T.border}` }}>
              <input
                type="text"
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                placeholder={`Ask about ${selectedStep?.title || skill}…`}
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
          .cv-roadmap-platform-grid {
            grid-template-columns: 1fr !important;
          }
          .cv-roadmap-desktop-timeline {
            display: none !important;
          }
          .cv-roadmap-mobile-selector {
            display: block !important;
          }
        }
      `}</style>
    </div>
  );
}
