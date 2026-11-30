import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { marked } from "marked";
import {
  AlertCircle,
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2,
  Cpu,
  ExternalLink,
  FileText,
  GitBranch,
  HelpCircle,
  History,
  Info,
  Layers,
  Lightbulb,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  getQuestionBank,
  toggleQuestionBookmark,
  getInterviewSessionsList,
} from "../services/careerService";
import { useTheme } from "../context/ThemeContext";
import "./QuestionBankPage.css";

const LONG_QUESTION_LIMIT = 240;

function renderMd(text) {
  if (!text) return "";
  try {
    return marked.parse(String(text), { gfm: true, breaks: true });
  } catch {
    return String(text);
  }
}

function CategoryIcon({ category }) {
  const c = (category || "").toLowerCase();
  if (c.includes("dsa") || c.includes("coding")) return <Code2 size={12} />;
  if (c.includes("system")) return <Cpu size={12} />;
  if (c.includes("hr") || c.includes("behavior")) return <Users size={12} />;
  if (c.includes("resume")) return <FileText size={12} />;
  if (c.includes("github")) return <GitBranch size={12} />;
  if (c.includes("project")) return <Layers size={12} />;
  return <Code2 size={12} />;
}

function difficultyClass(diff) {
  const d = (diff || "medium").toLowerCase();
  if (d === "easy") return "easy";
  if (d === "hard") return "hard";
  return "medium";
}

function provenanceClass(classification) {
  const c = (classification || "").toUpperCase();
  if (c.includes("VERIFIED")) return "verified";
  if (c.includes("REPORTED")) return "reported";
  if (c.includes("AI-GENERATED")) return "generated";
  return "common";
}

function provenanceShortLabel(classification) {
  const c = (classification || "").toUpperCase();
  if (c.includes("VERIFIED")) return "Verified Past Interview";
  if (c.includes("REPORTED")) return "Reported Interview";
  if (c.includes("AI-GENERATED")) return "AI-Generated Practice";
  return "Common Interview Question";
}

export default function QuestionBankPage() {
  const navigate = useNavigate();
  const { theme } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialView = searchParams.get("view") === "sessions" ? "sessions" : "book";

  const [viewMode, setViewMode] = useState(initialView); // "book" | "sessions"
  const [questions, setQuestions] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [availableFilters, setAvailableFilters] = useState({
    categories: [
      "Technical",
      "DSA",
      "HR / Behavioral",
      "System Design",
      "Resume Based",
      "GitHub Based",
      "Project Based",
    ],
    difficulties: ["Easy", "Medium", "Hard"],
    technologies: [],
    source_classifications: [
      "VERIFIED PAST INTERVIEW",
      "REPORTED INTERVIEW QUESTION",
      "COMMON INTERVIEW QUESTION",
      "AI-GENERATED PRACTICE QUESTION",
    ],
    companies: [],
  });
  const [bookmarkedIds, setBookmarkedIds] = useState(new Set());
  const [openSections, setOpenSections] = useState({}); // { [qid]: { hints: bool, hintCount: number, answer: bool, explanation: bool } }
  const [expandedQuestionIds, setExpandedQuestionIds] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("q") || "");
  const [classificationFilter, setClassificationFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [difficultyFilter, setDifficultyFilter] = useState("all");
  const [companyFilter, setCompanyFilter] = useState("all");
  const [technologyFilter, setTechnologyFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState("all"); // "all" | "personalized" | "general" | "bookmarked"

  // Book pagination & animation state
  const [isMobile, setIsMobile] = useState(() => (typeof window !== "undefined" ? window.innerWidth <= 820 : false));
  const [currentSpread, setCurrentSpread] = useState(0);
  const [turnDirection, setTurnDirection] = useState(null); // "next" | "prev" | null
  const touchStartXRef = useRef(null);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 820);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    setViewMode(searchParams.get("view") === "sessions" ? "sessions" : "book");
  }, [searchParams]);

  const loadQuestionBank = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [qbData, sessData] = await Promise.all([
        getQuestionBank({}),
        getInterviewSessionsList().catch(() => []),
      ]);
      setQuestions(Array.isArray(qbData?.questions) ? qbData.questions : []);
      setBookmarkedIds(new Set(qbData?.bookmarked_ids || []));
      if (qbData?.available_filters) {
        setAvailableFilters((prev) => ({
          ...prev,
          ...qbData.available_filters,
        }));
      }
      setSessions(Array.isArray(sessData) ? sessData : []);
    } catch (err) {
      console.error("Failed to load Question Bank:", err);
      setError("Unable to load Question Bank right now. Please check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQuestionBank();
  }, [loadQuestionBank]);

  const filteredQuestions = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return questions.filter((item) => {
      if (scopeFilter === "personalized" && !item.is_personalized) return false;
      if (scopeFilter === "general" && item.is_personalized) return false;
      if (scopeFilter === "bookmarked" && !bookmarkedIds.has(item.question_id)) return false;

      if (
        classificationFilter !== "all" &&
        (item.source_classification || "").toUpperCase() !== classificationFilter.toUpperCase()
      ) {
        return false;
      }
      if (categoryFilter !== "all" && (item.category || "").toLowerCase() !== categoryFilter.toLowerCase()) {
        return false;
      }
      if (difficultyFilter !== "all" && (item.difficulty || "").toLowerCase() !== difficultyFilter.toLowerCase()) {
        return false;
      }
      if (companyFilter !== "all" && (item.company || "").toLowerCase() !== companyFilter.toLowerCase()) {
        return false;
      }
      if (technologyFilter !== "all" && (item.technology_role || "").toLowerCase() !== technologyFilter.toLowerCase()) {
        return false;
      }
      if (qLower) {
        const hay = [
          item.question,
          item.expected_answer,
          item.detailed_explanation,
          item.title,
          item.category,
          item.technology_role,
          item.source_classification,
          item.source_title,
          item.company,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [
    questions,
    searchQuery,
    classificationFilter,
    categoryFilter,
    difficultyFilter,
    companyFilter,
    technologyFilter,
    scopeFilter,
    bookmarkedIds,
  ]);

  useEffect(() => {
    setCurrentSpread(0);
  }, [searchQuery, classificationFilter, categoryFilter, difficultyFilter, companyFilter, technologyFilter, scopeFilter, isMobile]);

  const itemsPerSpread = isMobile ? 4 : 8;
  const totalSpreads = Math.max(1, Math.ceil(filteredQuestions.length / itemsPerSpread));
  const safeSpread = Math.min(currentSpread, totalSpreads - 1);

  const spreadStartIdx = safeSpread * itemsPerSpread;
  const leftPageQuestions = filteredQuestions.slice(spreadStartIdx, spreadStartIdx + 4);
  const rightPageQuestions = isMobile ? [] : filteredQuestions.slice(spreadStartIdx + 4, spreadStartIdx + 8);

  const leftPageNumber = isMobile ? safeSpread + 1 : safeSpread * 2 + 1;
  const rightPageNumber = safeSpread * 2 + 2;
  const totalBookPages = isMobile ? totalSpreads : Math.max(1, Math.ceil(filteredQuestions.length / 4));

  const triggerTurn = useCallback(
    (dir) => {
      if (dir === "next" && safeSpread < totalSpreads - 1) {
        setTurnDirection("next");
        setTimeout(() => {
          setCurrentSpread((p) => Math.min(totalSpreads - 1, p + 1));
          setTurnDirection(null);
        }, 250);
      } else if (dir === "prev" && safeSpread > 0) {
        setTurnDirection("prev");
        setTimeout(() => {
          setCurrentSpread((p) => Math.max(0, p - 1));
          setTurnDirection(null);
        }, 250);
      }
    },
    [safeSpread, totalSpreads]
  );

  useEffect(() => {
    const onKeyDown = (e) => {
      if (viewMode !== "book") return;
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.key === "ArrowRight") triggerTurn("next");
      if (e.key === "ArrowLeft") triggerTurn("prev");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [triggerTurn, viewMode]);

  const handleTouchStart = (e) => {
    touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches?.[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) > 48) {
      if (delta < 0) triggerTurn("next");
      else triggerTurn("prev");
    }
  };

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    classificationFilter !== "all" ||
    categoryFilter !== "all" ||
    difficultyFilter !== "all" ||
    companyFilter !== "all" ||
    technologyFilter !== "all" ||
    scopeFilter !== "all";

  const clearAllFilters = () => {
    setSearchQuery("");
    setClassificationFilter("all");
    setCategoryFilter("all");
    setDifficultyFilter("all");
    setCompanyFilter("all");
    setTechnologyFilter("all");
    setScopeFilter("all");
  };

  const toggleSection = (qid, key) => {
    setOpenSections((prev) => {
      const cur = prev[qid] || { hints: false, hintCount: 1, answer: false, explanation: false };
      return {
        ...prev,
        [qid]: {
          ...cur,
          [key]: !cur[key],
          hintCount: cur.hintCount || 1,
        },
      };
    });
  };

  const revealNextHint = (qid, maxHints) => {
    setOpenSections((prev) => {
      const cur = prev[qid] || { hints: true, hintCount: 1, answer: false, explanation: false };
      return {
        ...prev,
        [qid]: {
          ...cur,
          hints: true,
          hintCount: Math.min(maxHints, (cur.hintCount || 1) + 1),
        },
      };
    });
  };

  const toggleFullQuestion = (qid) => {
    setExpandedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(qid)) next.delete(qid);
      else next.add(qid);
      return next;
    });
  };

  const handleBookmark = async (item) => {
    const qid = item.question_id;
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(qid)) next.delete(qid);
      else next.add(qid);
      return next;
    });
    try {
      const res = await toggleQuestionBookmark({
        question_id: qid,
        question: item.question,
        title: item.title || null,
        category: item.category,
        interview_type: item.interview_type,
        difficulty: item.difficulty,
        technology_role: item.technology_role,
      });
      if (Array.isArray(res?.bookmarked_ids)) {
        setBookmarkedIds(new Set(res.bookmarked_ids));
      }
    } catch (err) {
      console.error("Bookmark toggle failed:", err);
      loadQuestionBank();
    }
  };

  const handlePractise = (item) => {
    navigate("/ai/interview", {
      state: {
        practiceQuestion: {
          question_id: item.question_id,
          title: item.title,
          question: item.question,
          category: item.category,
          difficulty: item.difficulty,
          technology_role: item.technology_role,
          requires_code: Boolean(item.requires_code),
          problem_id: item.problem_id || null,
          problem_slug: item.problem_slug || null,
          personalization_source: item.personalization_source || null,
          evidence_label: item.evidence_label || null,
        },
      },
    });
  };

  const activeChapterTitle = categoryFilter === "all" ? "All Topics" : categoryFilter;
  const readingProgressPct = Math.round(((safeSpread + 1) / totalSpreads) * 100);

  const visibleDots = useMemo(() => {
    if (totalSpreads <= 7) return Array.from({ length: totalSpreads }, (_, i) => i);
    const start = Math.max(0, Math.min(totalSpreads - 7, safeSpread - 3));
    return Array.from({ length: 7 }, (_, i) => start + i);
  }, [totalSpreads, safeSpread]);

  const renderBookQuestion = (item, globalNumber) => {
    const isSaved = bookmarkedIds.has(item.question_id);
    const secState = openSections[item.question_id] || {
      hints: false,
      hintCount: 1,
      answer: false,
      explanation: false,
    };
    const hintsList = Array.isArray(item.hints) ? item.hints : [];
    const expectedAnswer = item.expected_answer || item.answer || "";
    const detailedExplanation = item.detailed_explanation || "";

    const fullQ = String(item.question || "");
    const isLongQ = fullQ.length > LONG_QUESTION_LIMIT;
    const isQExpanded = expandedQuestionIds.has(item.question_id);
    const displayQ = isLongQ && !isQExpanded ? `${fullQ.slice(0, LONG_QUESTION_LIMIT).trim()}…` : fullQ;
    const provCls = provenanceClass(item.source_classification);

    return (
      <article
        key={item.question_id}
        className={`qb-book-entry ${isSaved ? "bookmarked" : ""}`}
        data-testid={`qb-card-${item.question_id}`}
      >
        <div className="qb-entry-top">
          <div className="qb-entry-meta">
            <span className="qb-q-num">Q{String(globalNumber).padStart(2, "0")}</span>
            <span className="qb-cat-pill">
              <CategoryIcon category={item.category} />
              <span>{item.category}</span>
            </span>
            <span className={`qb-diff-pill ${difficultyClass(item.difficulty)}`}>
              {item.difficulty || "Medium"}
            </span>
            <span
              className={`qb-prov-badge ${provCls}`}
              data-testid={`qb-prov-${item.question_id}`}
              title={`Verification: ${item.verification_status || "unverified"}`}
            >
              {provCls === "verified" && <ShieldCheck size={10} />}
              {provCls === "generated" && <Sparkles size={10} />}
              <span>{provenanceShortLabel(item.source_classification)}</span>
            </span>
          </div>

          <div className="qb-entry-actions">
            <button
              type="button"
              className={`qb-bookmark-icon-btn ${isSaved ? "saved" : ""}`}
              onClick={() => handleBookmark(item)}
              aria-label={isSaved ? "Remove bookmark" : "Bookmark question"}
              title={isSaved ? "Saved to Bookmarks" : "Save question"}
            >
              <Bookmark size={14} fill={isSaved ? "currentColor" : "none"} />
            </button>
            <button
              type="button"
              className="qb-practise-cta"
              onClick={() => handlePractise(item)}
            >
              <Play size={11} fill="currentColor" />
              <span>Practise</span>
            </button>
          </div>
        </div>

        {/* Source, Company, Role & Verification Metadata */}
        <div className="qb-source-meta-row">
          {item.company && <span>Company: <strong>{item.company}</strong></span>}
          {item.interview_role && <span>Role/Topic: <strong>{item.interview_role}</strong></span>}
          {item.interview_date && <span>Date: {item.interview_date}</span>}
          {item.source_url ? (
            <a
              href={item.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="qb-source-link"
              data-testid={`qb-source-link-${item.question_id}`}
            >
              <span>{item.source_title || item.source_platform || "View Source"}</span>
              <ExternalLink size={10} />
            </a>
          ) : (
            <span>
              {item.source_title || "CareerVerse Bank"}
              {item.verification_status === "unverified" ? " (Company source unverified)" : ""}
            </span>
          )}
        </div>

        <p className="qb-entry-question">{displayQ}</p>
        {isLongQ && (
          <button
            type="button"
            className="qb-read-more-link"
            onClick={() => toggleFullQuestion(item.question_id)}
          >
            {isQExpanded ? "Show less" : "Read full question"}
          </button>
        )}

        {/* Independent Expandable Sections: Hints | Expected Answer | Detailed Explanation */}
        <div className="qb-sections-stack">
          <div className="qb-section-tabs-row">
            {hintsList.length > 0 && (
              <button
                type="button"
                className={`qb-sec-btn ${secState.hints ? "open" : ""}`}
                aria-expanded={secState.hints}
                onClick={() => toggleSection(item.question_id, "hints")}
              >
                <HelpCircle size={12} />
                <span>Hints ({hintsList.length})</span>
                {secState.hints ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            )}
            {expectedAnswer && (
              <button
                type="button"
                className={`qb-sec-btn ${secState.answer ? "open" : ""}`}
                aria-expanded={secState.answer}
                onClick={() => toggleSection(item.question_id, "answer")}
              >
                <Lightbulb size={12} />
                <span>Expected Answer</span>
                {secState.answer ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            )}
            {detailedExplanation && (
              <button
                type="button"
                className={`qb-sec-btn ${secState.explanation ? "open" : ""}`}
                aria-expanded={secState.explanation}
                onClick={() => toggleSection(item.question_id, "explanation")}
              >
                <Info size={12} />
                <span>Detailed Explanation</span>
                {secState.explanation ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            )}
          </div>

          {secState.hints && hintsList.length > 0 && (
            <div className="qb-sec-panel hints" data-testid={`qb-hints-${item.question_id}`}>
              <div className="qb-sec-panel-header">
                <span className="qb-sec-panel-title">Progressive Hints</span>
              </div>
              <ol style={{ margin: 0, paddingLeft: "1.15rem" }}>
                {hintsList.slice(0, secState.hintCount || 1).map((h, i) => (
                  <li key={i} style={{ marginBottom: "0.25rem" }}>{h}</li>
                ))}
              </ol>
              {(secState.hintCount || 1) < hintsList.length && (
                <button
                  type="button"
                  className="qb-hint-next-btn"
                  onClick={() => revealNextHint(item.question_id, hintsList.length)}
                >
                  Reveal Next Hint ({secState.hintCount || 1}/{hintsList.length})
                </button>
              )}
            </div>
          )}

          {secState.answer && expectedAnswer && (
            <div className="qb-sec-panel" data-testid={`qb-answer-${item.question_id}`}>
              <div className="qb-sec-panel-header">
                <span className="qb-sec-panel-title">Expected Answer</span>
              </div>
              <div
                className="qb-rich-md"
                dangerouslySetInnerHTML={{ __html: renderMd(expectedAnswer) }}
              />
            </div>
          )}

          {secState.explanation && detailedExplanation && (
            <div className="qb-sec-panel explanation" data-testid={`qb-explanation-${item.question_id}`}>
              <div className="qb-sec-panel-header">
                <span className="qb-sec-panel-title">Detailed Explanation</span>
              </div>
              <div
                className="qb-rich-md"
                dangerouslySetInnerHTML={{ __html: renderMd(detailedExplanation) }}
              />
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <div
      className="qb-workbook-page"
      data-theme={theme === "light" ? "light" : "dark"}
      data-testid="question-bank-page"
    >
      <div className="qb-workbook-container">
        <header className="qb-wb-header">
          <div className="qb-wb-title-group">
            <div className="qb-wb-icon">
              <BookOpen size={21} />
            </div>
            <div>
              <h1 className="qb-wb-heading">
                Question <span className="qb-wb-heading-accent">Bank</span>
              </h1>
              <p className="qb-wb-subtitle">
                Interactive interview-preparation workbook with verified provenance, hints, expected answers, and live practice.
              </p>
            </div>
          </div>

          <div className="qb-wb-mode-switch" role="tablist" aria-label="View mode">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "book"}
              className={`qb-wb-mode-btn ${viewMode === "book" ? "active" : ""}`}
              onClick={() => {
                setViewMode("book");
                setSearchParams({}, { replace: true });
              }}
            >
              <BookOpen size={14} />
              <span>Question Book</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "sessions"}
              className={`qb-wb-mode-btn ${viewMode === "sessions" ? "active" : ""}`}
              onClick={() => {
                setViewMode("sessions");
                setSearchParams({ view: "sessions" }, { replace: true });
              }}
            >
              <History size={14} />
              <span>Sessions ({sessions.length})</span>
            </button>
          </div>
        </header>

        {viewMode === "sessions" ? (
          <div
            style={{
              background: "var(--qb-surface)",
              border: "1px solid var(--qb-card-border)",
              borderRadius: "14px",
              overflowX: "auto",
            }}
          >
            {sessions.length === 0 ? (
              <div style={{ padding: "48px 24px", textAlign: "center", color: "var(--qb-text-muted)" }}>
                No completed or active interview sessions found yet.
              </div>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.86rem" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--qb-card-border)", textAlign: "left", color: "var(--qb-text-muted)" }}>
                    <th style={{ padding: "14px 16px" }}>Role &amp; Category</th>
                    <th style={{ padding: "14px 16px" }}>Date</th>
                    <th style={{ padding: "14px 16px" }}>Status</th>
                    <th style={{ padding: "14px 16px" }}>Score</th>
                    <th style={{ padding: "14px 16px", textAlign: "right" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <tr key={s.session_id} style={{ borderBottom: "1px solid var(--qb-card-border)" }}>
                      <td style={{ padding: "14px 16px", fontWeight: 600 }}>
                        {s.target_role || "Software Engineer"} • {s.interview_mode}
                      </td>
                      <td style={{ padding: "14px 16px", color: "var(--qb-text-muted)" }}>
                        {s.created_at ? new Date(s.created_at).toLocaleDateString() : "—"}
                      </td>
                      <td style={{ padding: "14px 16px" }}>{s.status}</td>
                      <td style={{ padding: "14px 16px" }}>
                        {s.overall_score != null ? `${s.overall_score}/10` : "—"}
                      </td>
                      <td style={{ padding: "14px 16px", textAlign: "right" }}>
                        <Link
                          to={`/ai/interview?session_id=${s.session_id}${s.status === "completed" ? "&view_report=true" : ""}`}
                          className="qb-practise-cta"
                          style={{ textDecoration: "none", display: "inline-flex" }}
                        >
                          {s.status === "completed" ? "View Report" : "Resume"}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <>
            {/* Search & Provenance/Technical Filters */}
            <div className="qb-wb-filters">
              <div className="qb-wb-search-wrap">
                <Search size={15} color="#64748b" />
                <input
                  type="text"
                  className="qb-wb-search-input"
                  aria-label="Search questions"
                  placeholder="Search questions, answers, topics…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", padding: 0 }}
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className={`qb-wb-select-box ${classificationFilter !== "all" ? "active" : ""}`}>
                <span className="qb-wb-select-label">Source Classification</span>
                <select
                  aria-label="Source Classification filter"
                  className="qb-wb-select"
                  value={classificationFilter}
                  onChange={(e) => setClassificationFilter(e.target.value)}
                >
                  <option value="all">All Classifications</option>
                  {(availableFilters.source_classifications || []).map((sc) => (
                    <option key={sc} value={sc}>
                      {provenanceShortLabel(sc)}
                    </option>
                  ))}
                </select>
              </div>

              <div className={`qb-wb-select-box ${categoryFilter !== "all" ? "active" : ""}`}>
                <span className="qb-wb-select-label">Category</span>
                <select
                  aria-label="Category filter"
                  className="qb-wb-select"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                >
                  <option value="all">All Categories</option>
                  {availableFilters.categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className={`qb-wb-select-box ${difficultyFilter !== "all" ? "active" : ""}`}>
                <span className="qb-wb-select-label">Difficulty</span>
                <select
                  aria-label="Difficulty filter"
                  className="qb-wb-select"
                  value={difficultyFilter}
                  onChange={(e) => setDifficultyFilter(e.target.value)}
                >
                  <option value="all">All Levels</option>
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>

              <div className={`qb-wb-select-box ${companyFilter !== "all" ? "active" : ""}`}>
                <span className="qb-wb-select-label">Company</span>
                <select
                  aria-label="Company filter"
                  className="qb-wb-select"
                  value={companyFilter}
                  onChange={(e) => setCompanyFilter(e.target.value)}
                >
                  <option value="all">
                    {availableFilters.companies?.length ? "All Companies" : "All (0 Verified)"}
                  </option>
                  {(availableFilters.companies || []).map((co) => (
                    <option key={co} value={co}>
                      {co}
                    </option>
                  ))}
                </select>
              </div>

              <div className={`qb-wb-select-box ${technologyFilter !== "all" ? "active" : ""}`}>
                <span className="qb-wb-select-label">Role / Topic</span>
                <select
                  aria-label="Technology or Role filter"
                  className="qb-wb-select"
                  value={technologyFilter}
                  onChange={(e) => setTechnologyFilter(e.target.value)}
                >
                  <option value="all">All Roles / Topics</option>
                  {availableFilters.technologies.map((tech) => (
                    <option key={tech} value={tech}>
                      {tech}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Meta Count & Scope Chips */}
            <div className="qb-wb-meta-row">
              <div className="qb-wb-count" data-testid="qb-total-count">
                <strong>{filteredQuestions.length}</strong> questions found
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    style={{
                      marginLeft: "0.75rem",
                      background: "none",
                      border: "none",
                      color: "#8b5cf6",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <RotateCcw size={11} style={{ marginRight: 3, verticalAlign: "-1px" }} />
                    Reset
                  </button>
                )}
              </div>

              <div className="qb-wb-chips">
                <button
                  type="button"
                  className={`qb-wb-chip ${scopeFilter === "all" ? "active" : ""}`}
                  onClick={() => setScopeFilter("all")}
                >
                  All Questions
                </button>
                <button
                  type="button"
                  className={`qb-wb-chip ${scopeFilter === "personalized" ? "active" : ""}`}
                  onClick={() => setScopeFilter("personalized")}
                >
                  <Sparkles size={11} />
                  <span>Personalized</span>
                </button>
                <button
                  type="button"
                  className={`qb-wb-chip ${scopeFilter === "general" ? "active" : ""}`}
                  onClick={() => setScopeFilter("general")}
                >
                  General
                </button>
                <button
                  type="button"
                  className={`qb-wb-chip ${scopeFilter === "bookmarked" ? "active" : ""}`}
                  onClick={() => setScopeFilter("bookmarked")}
                >
                  <Bookmark size={11} fill={scopeFilter === "bookmarked" ? "currentColor" : "none"} />
                  <span>Bookmarked ({bookmarkedIds.size})</span>
                </button>
              </div>
            </div>

            {/* Open-Book Main Interface */}
            {loading ? (
              <div className="qb-book-shell" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                <div style={{ textAlign: "center", padding: "3rem", color: "var(--qb-text-muted)" }}>
                  <RefreshCw size={28} className="spin" color="#8b5cf6" style={{ marginBottom: "0.75rem" }} />
                  <div style={{ fontWeight: 700, color: "var(--qb-text)" }}>Opening your Question Bank…</div>
                </div>
              </div>
            ) : error ? (
              <div className="qb-book-shell" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                <div style={{ textAlign: "center", padding: "3rem" }}>
                  <AlertCircle size={28} color="#ef4444" style={{ marginBottom: "0.75rem" }} />
                  <div style={{ fontWeight: 700, marginBottom: "0.5rem" }}>Unable to Load Question Bank</div>
                  <div style={{ color: "var(--qb-text-muted)", marginBottom: "1rem", fontSize: "0.9rem" }}>{error}</div>
                  <button type="button" className="qb-nav-btn qb-nav-next" onClick={loadQuestionBank}>
                    Retry
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div
                  className="qb-book-stage"
                  onTouchStart={handleTouchStart}
                  onTouchEnd={handleTouchEnd}
                >
                  <div className="qb-book-shell" data-testid="qb-open-book">
                    <button
                      type="button"
                      className="qb-ribbon-bookmark"
                      title={scopeFilter === "bookmarked" ? "Show all questions" : "Filter to bookmarked questions"}
                      aria-label="Toggle bookmarked questions"
                      onClick={() => setScopeFilter((s) => (s === "bookmarked" ? "all" : "bookmarked"))}
                    />

                    <div className="qb-book-spine" aria-hidden="true" />

                    {turnDirection && <div className={`qb-turning-leaf ${turnDirection}`} aria-hidden="true" />}

                    <section className="qb-page-leaf qb-page-left" aria-label="Left book page">
                      <div className="qb-page-header">
                        <div className="qb-page-chapter">
                          <span className="qb-chapter-badge">
                            <CategoryIcon category={activeChapterTitle} />
                          </span>
                          <span className="qb-chapter-title">
                            {activeChapterTitle} <span className="qb-chapter-sub">· Chapter</span>
                          </span>
                        </div>
                        <span className="qb-page-folio">Page {String(leftPageNumber).padStart(2, "0")}</span>
                      </div>

                      <div className="qb-page-questions">
                        {leftPageQuestions.length === 0 ? (
                          <div style={{ padding: "3rem 1.25rem", textAlign: "center", color: "var(--qb-text-muted)" }}>
                            <BookOpen size={28} style={{ marginBottom: "0.6rem", opacity: 0.6 }} />
                            <div style={{ fontWeight: 700, color: "var(--qb-text)" }}>
                              {scopeFilter === "bookmarked"
                                ? "No bookmarked questions yet"
                                : "No matching questions on this page"}
                            </div>
                            <div style={{ fontSize: "0.84rem", marginTop: "0.35rem" }}>
                              {scopeFilter === "bookmarked"
                                ? "Tap the bookmark icon on any question to save it here."
                                : "Try adjusting your search or classification filters."}
                            </div>
                            {hasActiveFilters && (
                              <button
                                type="button"
                                className="qb-practise-cta"
                                style={{ marginTop: "1rem" }}
                                onClick={clearAllFilters}
                              >
                                Clear filters
                              </button>
                            )}
                          </div>
                        ) : (
                          leftPageQuestions.map((item, idx) =>
                            renderBookQuestion(item, spreadStartIdx + idx + 1)
                          )
                        )}
                      </div>
                    </section>

                    {!isMobile && (
                      <section className="qb-page-leaf qb-page-right" aria-label="Right book page">
                        <div className="qb-page-header">
                          <div className="qb-page-chapter">
                            <span className="qb-chapter-badge">
                              <CategoryIcon category={activeChapterTitle} />
                            </span>
                            <span className="qb-chapter-title">
                              {activeChapterTitle} <span className="qb-chapter-sub">· Workbook</span>
                            </span>
                          </div>
                          <span className="qb-page-folio">Page {String(rightPageNumber).padStart(2, "0")}</span>
                        </div>

                        <div className="qb-page-questions">
                          {rightPageQuestions.length === 0 ? (
                            <div
                              style={{
                                flex: 1,
                                display: "flex",
                                flexDirection: "column",
                                alignItems: "center",
                                justifyContent: "center",
                                color: "var(--qb-text-subtle)",
                                fontSize: "0.85rem",
                              }}
                            >
                              {leftPageQuestions.length > 0 ? "End of current chapter." : "No additional questions."}
                            </div>
                          ) : (
                            rightPageQuestions.map((item, idx) =>
                              renderBookQuestion(item, spreadStartIdx + 4 + idx + 1)
                            )
                          )}
                        </div>

                        {safeSpread < totalSpreads - 1 && (
                          <button
                            type="button"
                            className="qb-page-curl"
                            aria-label="Turn to next page"
                            title="Next page"
                            onClick={() => triggerTurn("next")}
                          />
                        )}
                      </section>
                    )}
                  </div>
                </div>

                <footer className="qb-book-footer">
                  <div className="qb-progress-track" aria-label="Reading progress">
                    <div className="qb-progress-fill" style={{ width: `${readingProgressPct}%` }} />
                  </div>

                  <nav className="qb-book-nav-row" aria-label="Book page navigation">
                    <button
                      type="button"
                      className="qb-nav-btn qb-nav-prev"
                      disabled={safeSpread <= 0 || Boolean(turnDirection)}
                      onClick={() => triggerTurn("prev")}
                    >
                      <ChevronLeft size={16} />
                      <span>Previous</span>
                    </button>

                    <div className="qb-nav-center">
                      <div className="qb-dots">
                        {visibleDots.map((dotIdx) => (
                          <button
                            key={dotIdx}
                            type="button"
                            className={`qb-dot ${dotIdx === safeSpread ? "active" : ""}`}
                            aria-label={`Go to spread ${dotIdx + 1}`}
                            onClick={() => setCurrentSpread(dotIdx)}
                          />
                        ))}
                      </div>
                      <div className="qb-folio-counter" data-testid="qb-page-counter">
                        {isMobile
                          ? `Page ${String(leftPageNumber).padStart(2, "0")} of ${String(totalBookPages).padStart(2, "0")}`
                          : `Pages ${String(leftPageNumber).padStart(2, "0")}–${String(Math.min(rightPageNumber, totalBookPages)).padStart(2, "0")} of ${String(totalBookPages).padStart(2, "0")} · ${readingProgressPct}%`}
                      </div>
                    </div>

                    <button
                      type="button"
                      className="qb-nav-btn qb-nav-next"
                      disabled={safeSpread >= totalSpreads - 1 || Boolean(turnDirection)}
                      onClick={() => triggerTurn("next")}
                    >
                      <span>Next page</span>
                      <ChevronRight size={16} />
                    </button>
                  </nav>
                </footer>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
