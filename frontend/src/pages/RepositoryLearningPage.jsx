import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Editor from "@monaco-editor/react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  Folder,
  FolderGit2,
  FolderOpen,
  GitBranch,
  History,
  Layers,
  Lightbulb,
  Network,
  PanelBottom,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Search,
  Send,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import {
  chatWithTeachingMentor,
  evaluateGitHubConceptCheck,
  evaluateGitHubLessonCheck,
  explainGitHubArchitectureFlow,
  generateGitHubFileLesson,
  getGitHubArchitecture,
  getGitHubConceptsDeep,
  getGitHubPracticeExercises,
  getGitHubTeachingProgress,
  getGithubRepositories,
  getRepositoryFileContent,
  getRepositoryFiles,
  submitGitHubPracticeAnswer,
} from "../services/careerService";
import { getApiError } from "../services/api";
import { useTheme } from "../context/ThemeContext";
import { ErrorState, LoadingState } from "../components/AsyncState";
import {
  buildFileTree,
  getMonacoLanguage,
  isImageFile,
  isMarkdownFile,
} from "../utils/githubIdeHelpers";
import IdeAssetAndMarkdownViewer from "../components/github/IdeAssetAndMarkdownViewer";
import CyraMarkdownMessage from "../components/github/CyraMarkdownMessage";
import "./RepositoryLearningPage.css";

const WORKSPACE_MODES = [
  { id: "learn", label: "Learn", icon: BookOpen },
  { id: "source", label: "Source", icon: Code2 },
  { id: "architecture", label: "Architecture", icon: Network },
  { id: "concepts", label: "Concepts", icon: Layers },
  { id: "practice", label: "Practice", icon: Terminal },
];

const ACTIVITY_ITEMS = [
  { id: "explorer", label: "Explorer", icon: Folder },
  { id: "search", label: "Search Files", icon: Search },
  { id: "sourceControl", label: "Source Control", icon: GitBranch },
  { id: "architecture", label: "Architecture", icon: Network },
  { id: "learn", label: "Learning", icon: BookOpen },
  { id: "practice", label: "Exercises", icon: Terminal },
];

const BOTTOM_TABS = [
  { id: "terminal", label: "Terminal" },
  { id: "output", label: "Output" },
  { id: "problems", label: "Problems" },
  { id: "activity", label: "Learning Activity" },
];

const ARCH_VIEWS = [
  { id: "project_overview", label: "1. Project Overview" },
  { id: "module_relationships", label: "2. Module Relationships" },
  { id: "request_response_flow", label: "3. Request & Response Flow" },
  { id: "selected_file_flow", label: "4. Selected File Flow" },
];

const HEADER_STORAGE_KEY = "cv_gh_ide_repo_header_open";
const getRepoName = (repo) => repo?.repo_name || repo?.name || "Repository";
const getRepoUrl = (repo) => repo?.repo_url || repo?.url || "";

function getFileDotColor(filePath = "") {
  const ext = String(filePath).split(".").pop()?.toLowerCase() || "";
  if (["py"].includes(ext)) return "#3b82f6";
  if (["java"].includes(ext)) return "#f97316";
  if (["js", "jsx"].includes(ext)) return "#eab308";
  if (["ts", "tsx"].includes(ext)) return "#38bdf8";
  if (["html", "css", "scss"].includes(ext)) return "#ec4899";
  if (["json", "yml", "yaml"].includes(ext)) return "#10b981";
  if (["md", "mdx"].includes(ext)) return "#a78bfa";
  if (["png", "jpg", "jpeg", "svg", "gif", "webp"].includes(ext)) return "#22d3ee";
  return "#94a3b8";
}

function FileTreeNode({
  node,
  depth = 0,
  expandedFolders,
  onToggleFolder,
  activeFilePath,
  onSelectFile,
  isDark,
  palette,
}) {
  const isFolder = node.type === "folder";
  const isExpanded = !!expandedFolders[node.path];
  const isActive = !isFolder && node.path === activeFilePath;

  return (
    <div>
      <button
        type="button"
        onClick={() => (isFolder ? onToggleFolder(node.path) : onSelectFile(node.file))}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: `4px 8px 4px ${8 + depth * 12}px`,
          textAlign: "left",
          fontSize: 12,
          backgroundColor: isActive
            ? isDark
              ? "rgba(139, 92, 246, 0.16)"
              : "rgba(139, 92, 246, 0.12)"
            : "transparent",
          color: isActive ? (isDark ? "#e9d5ff" : "#5b21b6") : palette.text,
          borderLeft: isActive ? "2px solid #8b5cf6" : "2px solid transparent",
        }}
      >
        {isFolder ? (
          <>
            {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            {isExpanded ? (
              <FolderOpen size={14} style={{ color: "#fbbf24", flexShrink: 0 }} />
            ) : (
              <Folder size={14} style={{ color: "#f59e0b", flexShrink: 0 }} />
            )}
          </>
        ) : (
          <>
            <span style={{ width: 13, flexShrink: 0 }} />
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                flexShrink: 0,
                backgroundColor: getFileDotColor(node.name),
              }}
            />
          </>
        )}
        <span
          style={{
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
            fontSize: 11.5,
          }}
        >
          {node.name}
        </span>
      </button>

      {isFolder && isExpanded && node.childrenList?.length > 0 && (
        <div>
          {node.childrenList.map((child) => (
            <FileTreeNode
              key={child.path}
              node={child}
              depth={depth + 1}
              expandedFolders={expandedFolders}
              onToggleFolder={onToggleFolder}
              activeFilePath={activeFilePath}
              onSelectFile={onSelectFile}
              isDark={isDark}
              palette={palette}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function RepositoryLearningPage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const [searchParams, setSearchParams] = useSearchParams();

  const palette = useMemo(
    () => ({
      bg: isDark ? "#0d0f14" : "#f8fafc",
      barBg: isDark ? "#11131a" : "#ffffff",
      panel: isDark ? "#13161f" : "#ffffff",
      panelAlt: isDark ? "#171b26" : "#f1f5f9",
      border: isDark ? "#232836" : "#e2e8f0",
      text: isDark ? "#e2e8f0" : "#0f172a",
      muted: isDark ? "#94a3b8" : "#64748b",
      accent: "#8b5cf6",
      accentSoft: isDark ? "rgba(139,92,246,0.16)" : "rgba(139,92,246,0.1)",
    }),
    [isDark]
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [repos, setRepos] = useState([]);
  const [selectedRepo, setSelectedRepo] = useState(null);
  const [repoFiles, setRepoFiles] = useState([]);
  const [progressSummary, setProgressSummary] = useState(null);
  const [showProgressModal, setShowProgressModal] = useState(false);

  const [activeFile, setActiveFile] = useState(null);
  const [openTabs, setOpenTabs] = useState([]);
  const [recentFiles, setRecentFiles] = useState([]);
  const [fileContent, setFileContent] = useState("");
  const [fileLoading, setFileLoading] = useState(false);
  const [rawSourceOverride, setRawSourceOverride] = useState(false);

  const [repoHeaderOpen, setRepoHeaderOpen] = useState(() => {
    try {
      const saved = localStorage.getItem(HEADER_STORAGE_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [repoDropdownOpen, setRepoDropdownOpen] = useState(false);
  const [repoSearch, setRepoSearch] = useState("");
  const [explorerSearch, setExplorerSearch] = useState("");
  const [expandedFolders, setExpandedFolders] = useState({});
  const [activityView, setActivityView] = useState("explorer");
  const [workspaceMode, setWorkspaceMode] = useState("learn");

  const [leftOpen, setLeftOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true
  );
  const [rightOpen, setRightOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const [bottomOpen, setBottomOpen] = useState(false);
  const [bottomTab, setBottomTab] = useState("terminal");
  const [leftWidth, setLeftWidth] = useState(255);
  const [rightWidth, setRightWidth] = useState(340);
  const [bottomHeight, setBottomHeight] = useState(190);

  const editorRef = useRef(null);
  const explorerSearchInputRef = useRef(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [selectedSnippet, setSelectedSnippet] = useState(null);
  const [gotoLineVal, setGotoLineVal] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);

  // LEARN MODE (6-step guided lesson)
  const [explanationLevel, setExplanationLevel] = useState("Intermediate");
  const [lessonData, setLessonData] = useState(null);
  const [lessonLoading, setLessonLoading] = useState(false);
  const [lessonStep, setLessonStep] = useState(0);
  const [lessonCheckAnswer, setLessonCheckAnswer] = useState("");
  const [lessonCheckResult, setLessonCheckResult] = useState(null);
  const [lessonCheckBusy, setLessonCheckBusy] = useState(false);
  const [showLessonHint, setShowLessonHint] = useState(false);

  // ARCHITECTURE MODE
  const [archData, setArchData] = useState(null);
  const [archLoading, setArchLoading] = useState(false);
  const [archView, setArchView] = useState("project_overview");
  const [selectedArchNode, setSelectedArchNode] = useState(null);
  const [archFlowExplanation, setArchFlowExplanation] = useState(null);
  const [archExplaining, setArchExplaining] = useState(false);

  // CONCEPTS MODE
  const [conceptsData, setConceptsData] = useState(null);
  const [conceptsLoading, setConceptsLoading] = useState(false);
  const [selectedConcept, setSelectedConcept] = useState(null);
  const [conceptCheckAnswer, setConceptCheckAnswer] = useState("");
  const [conceptCheckResult, setConceptCheckResult] = useState(null);
  const [conceptCheckBusy, setConceptCheckBusy] = useState(false);

  // PRACTICE MODE
  const [practiceData, setPracticeData] = useState(null);
  const [practiceLoading, setPracticeLoading] = useState(false);
  const [activeExerciseIdx, setActiveExerciseIdx] = useState(0);
  const [exerciseAnswers, setExerciseAnswers] = useState({});
  const [exerciseResults, setExerciseResults] = useState({});
  const [exerciseSubmitting, setExerciseSubmitting] = useState(false);
  const [revealedHints, setRevealedHints] = useState({});

  // Bottom panel logs
  const [terminalLogs, setTerminalLogs] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);

  // Cyra AI Chat
  const [chatMessages, setChatMessages] = useState([
    {
      role: "assistant",
      content:
        "I am **Cyra**, your repository-grounded programming teacher. I track your active file, current lesson step, learning level, and knowledge checks. Ask me to explain a method, trace execution, or quiz you!",
    },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef(null);

  const appendActivity = useCallback((text) => {
    const time = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    setActivityLogs((prev) => [{ time, text }, ...prev].slice(0, 40));
  }, []);

  const appendTerminalLog = useCallback((level, text) => {
    const time = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    setTerminalLogs((prev) => [...prev, { time, level, text }].slice(-60));
  }, []);

  const toggleRepoHeader = () => {
    setRepoHeaderOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(HEADER_STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const startHorizontalResize = (side) => (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = side === "left" ? leftWidth : rightWidth;
    const onMove = (ev) => {
      const delta = ev.clientX - startX;
      if (side === "left") {
        setLeftWidth(Math.min(420, Math.max(190, startW + delta)));
      } else {
        setRightWidth(Math.min(520, Math.max(270, startW - delta)));
      }
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startBottomResize = (e) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = bottomHeight;
    const onMove = (ev) => {
      const delta = startY - ev.clientY;
      setBottomHeight(Math.min(360, Math.max(120, startH + delta)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const loadRepositories = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const repoList = await getGithubRepositories();
      const list = Array.isArray(repoList) ? repoList : [];
      setRepos(list);
      if (list.length > 0) {
        const paramId = Number(searchParams.get("repo"));
        const initial = list.find((r) => r.id === paramId) || list[0];
        setSelectedRepo(initial);
      }
    } catch (err) {
      setError(getApiError(err, "Unable to load connected GitHub repositories."));
    } finally {
      setLoading(false);
    }
  }, [searchParams]);

  useEffect(() => {
    loadRepositories();
  }, [loadRepositories]);

  const handleSelectFile = useCallback(
    async (fileObj, targetLine = null, switchToSource = false) => {
      if (!fileObj || !selectedRepo) return;
      setActiveFile(fileObj);
      setRawSourceOverride(false);
      setSelectedSnippet(null);
      setLessonStep(0);
      setLessonCheckAnswer("");
      setLessonCheckResult(null);
      setShowLessonHint(false);

      setOpenTabs((prev) => {
        if (prev.some((t) => t.id === fileObj.id || t.file_path === fileObj.file_path)) {
          return prev;
        }
        return [...prev.slice(-7), fileObj];
      });
      setRecentFiles((prev) => {
        const filtered = prev.filter((f) => f.file_path !== fileObj.file_path);
        return [fileObj, ...filtered].slice(0, 6);
      });

      if (switchToSource) {
        setWorkspaceMode("source");
      }

      setFileLoading(true);
      try {
        const res = await getRepositoryFileContent(fileObj.id);
        const content = res?.content ?? fileObj.content ?? "";
        setFileContent(content);
        appendActivity(`Opened ${fileObj.file_path}`);
        if (targetLine && editorRef.current) {
          setTimeout(() => {
            editorRef.current?.revealLineInCenter(targetLine);
            editorRef.current?.setPosition({ lineNumber: targetLine, column: 1 });
          }, 80);
        }
      } catch (err) {
        setFileContent(fileObj.content || "");
        appendTerminalLog("error", getApiError(err, `Failed to load ${fileObj.file_path}.`));
      } finally {
        setFileLoading(false);
      }
    },
    [selectedRepo, appendActivity, appendTerminalLog]
  );

  // Load files & progress when selectedRepo changes
  useEffect(() => {
    if (!selectedRepo) return;
    let cancelled = false;

    async function loadRepoContext() {
      setExpandedFolders({});
      setOpenTabs([]);
      setActiveFile(null);
      setFileContent("");
      setLessonData(null);
      setArchData(null);
      setConceptsData(null);
      setPracticeData(null);

      try {
        const [filesRes, progRes] = await Promise.all([
          getRepositoryFiles(selectedRepo.id).catch(() => []),
          getGitHubTeachingProgress(selectedRepo.id).catch(() => null),
        ]);
        if (cancelled) return;

        const files = Array.isArray(filesRes) ? filesRes : [];
        setRepoFiles(files);
        setProgressSummary(progRes);

        appendTerminalLog(
          "info",
          `Loaded "${getRepoName(selectedRepo)}" (${files.length} indexed files, primary language: ${
            selectedRepo.language || "Mixed"
          }).`
        );

        if (files.length > 0) {
          const preferred =
            files.find((f) => /\.(py|java|js|jsx|ts|tsx)$/i.test(f.file_path)) ||
            files.find((f) => /readme\.md$/i.test(f.file_path)) ||
            files[0];
          handleSelectFile(preferred);
        }
      } catch (err) {
        if (!cancelled) {
          appendTerminalLog("error", getApiError(err, "Failed to inspect repository."));
        }
      }
    }

    loadRepoContext();
    return () => {
      cancelled = true;
    };
  }, [selectedRepo, appendTerminalLog, handleSelectFile]);

  // Fetch 6-Step Guided Lesson whenever activeFile or explanationLevel changes
  useEffect(() => {
    if (!selectedRepo || !activeFile) return;
    let cancelled = false;
    async function loadLesson() {
      setLessonLoading(true);
      try {
        const data = await generateGitHubFileLesson({
          repository_id: selectedRepo.id,
          file_id: activeFile.id,
          level: explanationLevel,
        });
        if (!cancelled) {
          setLessonData(data);
          setLessonStep(0);
          getGitHubTeachingProgress(selectedRepo.id)
            .then((p) => !cancelled && setProgressSummary(p))
            .catch(() => {});
        }
      } catch (err) {
        if (!cancelled) {
          appendTerminalLog("error", getApiError(err, "Failed to build guided lesson."));
        }
      } finally {
        if (!cancelled) setLessonLoading(false);
      }
    }
    loadLesson();
    return () => {
      cancelled = true;
    };
  }, [selectedRepo, activeFile, explanationLevel, appendTerminalLog]);

  // Fetch Architecture when switching to Architecture mode
  useEffect(() => {
    if (workspaceMode !== "architecture" || !selectedRepo) return;
    let cancelled = false;
    async function loadArch() {
      setArchLoading(true);
      try {
        const data = await getGitHubArchitecture(selectedRepo.id, activeFile?.id);
        if (!cancelled) {
          setArchData(data);
          if (!selectedArchNode && data?.nodes?.length) {
            const match = data.nodes.find((n) => n.file_path === activeFile?.file_path) || data.nodes[0];
            setSelectedArchNode(match);
          }
        }
      } catch (err) {
        if (!cancelled) appendTerminalLog("error", getApiError(err, "Architecture load failed."));
      } finally {
        if (!cancelled) setArchLoading(false);
      }
    }
    loadArch();
    return () => {
      cancelled = true;
    };
  }, [workspaceMode, selectedRepo, activeFile?.id, activeFile?.file_path, selectedArchNode, appendTerminalLog]);

  // Fetch Deep Concepts when switching to Concepts mode
  useEffect(() => {
    if (workspaceMode !== "concepts" || !selectedRepo) return;
    let cancelled = false;
    async function loadConcepts() {
      setConceptsLoading(true);
      try {
        const data = await getGitHubConceptsDeep(selectedRepo.id);
        if (!cancelled) {
          setConceptsData(data);
          const first = data?.found_in_repo?.[0] || data?.inferred_from_evidence?.[0] || null;
          setSelectedConcept((prev) => prev || first);
        }
      } catch (err) {
        if (!cancelled) appendTerminalLog("error", getApiError(err, "Concepts load failed."));
      } finally {
        if (!cancelled) setConceptsLoading(false);
      }
    }
    loadConcepts();
    return () => {
      cancelled = true;
    };
  }, [workspaceMode, selectedRepo, appendTerminalLog]);

  // Fetch Practice exercises when switching to Practice mode or changing active file
  useEffect(() => {
    if (workspaceMode !== "practice" || !selectedRepo) return;
    let cancelled = false;
    async function loadPractice() {
      setPracticeLoading(true);
      try {
        const data = await getGitHubPracticeExercises(selectedRepo.id, activeFile?.id);
        if (!cancelled) {
          setPracticeData(data);
          setActiveExerciseIdx(0);
          // Pre-fill starter codes if not yet edited
          const starterMap = {};
          for (const ex of data?.exercises || []) {
            if (ex.starter_code) starterMap[ex.exercise_id] = ex.starter_code;
          }
          setExerciseAnswers((prev) => ({ ...starterMap, ...prev }));
        }
      } catch (err) {
        if (!cancelled) appendTerminalLog("error", getApiError(err, "Practice load failed."));
      } finally {
        if (!cancelled) setPracticeLoading(false);
      }
    }
    loadPractice();
    return () => {
      cancelled = true;
    };
  }, [workspaceMode, selectedRepo, activeFile?.id, appendTerminalLog]);

  const handleCloseTab = (e, fileToClose) => {
    e.stopPropagation();
    setOpenTabs((prev) => {
      const next = prev.filter((t) => t.file_path !== fileToClose.file_path);
      if (activeFile?.file_path === fileToClose.file_path) {
        const fallback = next[next.length - 1] || null;
        if (fallback) {
          handleSelectFile(fallback);
        } else {
          setActiveFile(null);
          setFileContent("");
        }
      }
      return next;
    });
  };

  const filteredFiles = useMemo(() => {
    const q = explorerSearch.trim().toLowerCase();
    if (!q) return repoFiles;
    return repoFiles.filter((f) => String(f.file_path || "").toLowerCase().includes(q));
  }, [repoFiles, explorerSearch]);

  const fileTree = useMemo(() => buildFileTree(filteredFiles), [filteredFiles]);

  const repoProblems = useMemo(() => {
    const issues = [];
    for (const f of repoFiles) {
      if (typeof f.size === "number" && f.size === 0) {
        issues.push({
          file: f,
          severity: "Warning",
          message: "File is 0 bytes.",
        });
      }
    }
    if (lessonData?.is_empty && activeFile) {
      const already = issues.some((i) => i.file.file_path === activeFile.file_path);
      if (!already) {
        issues.unshift({
          file: activeFile,
          severity: "Warning",
          message: "Active file is empty or contains no recognizable symbols.",
        });
      }
    }
    return issues;
  }, [repoFiles, lessonData, activeFile]);

  const handleSubmitLessonCheck = async (currentLesson) => {
    if (!selectedRepo || !activeFile || !lessonCheckAnswer.trim()) return;
    setLessonCheckBusy(true);
    try {
      const res = await evaluateGitHubLessonCheck({
        repository_id: selectedRepo.id,
        file_id: activeFile.id,
        question: currentLesson.question,
        student_answer: lessonCheckAnswer,
        expected_points: currentLesson.expected_points || [],
      });
      setLessonCheckResult(res);
      if (res.progress) setProgressSummary(res.progress);
      appendTerminalLog(
        res.passed ? "success" : "info",
        `Knowledge check for ${activeFile.file_path}: ${res.passed ? "PASSED" : "Needs review"} (${res.score}/100).`
      );
      appendActivity(`${res.passed ? "Passed" : "Attempted"} lesson check for ${activeFile.file_path}`);
    } catch (err) {
      appendTerminalLog("error", getApiError(err, "Could not evaluate knowledge check."));
    } finally {
      setLessonCheckBusy(false);
    }
  };

  const handleExplainArchitectureFlow = async (nodePath = null) => {
    if (!selectedRepo) return;
    setArchExplaining(true);
    try {
      const res = await explainGitHubArchitectureFlow({
        repository_id: selectedRepo.id,
        flow_type: archView,
        node_path: nodePath ?? selectedArchNode?.file_path ?? null,
      });
      setArchFlowExplanation(res);
      appendActivity(`Explained architecture flow (${archView})`);
    } catch (err) {
      appendTerminalLog("error", getApiError(err, "Failed to explain architecture flow."));
    } finally {
      setArchExplaining(false);
    }
  };

  const handleSubmitConceptCheck = async () => {
    if (!selectedRepo || !selectedConcept || !conceptCheckAnswer.trim()) return;
    setConceptCheckBusy(true);
    try {
      const res = await evaluateGitHubConceptCheck({
        repository_id: selectedRepo.id,
        concept_id: selectedConcept.concept_id,
        question: selectedConcept.knowledge_check?.question || "",
        student_answer: conceptCheckAnswer,
      });
      setConceptCheckResult(res);
      if (res.progress) setProgressSummary(res.progress);
      if (res.passed) {
        setConceptsData((prev) => {
          if (!prev) return prev;
          const mark = (arr) =>
            (arr || []).map((c) =>
              c.concept_id === selectedConcept.concept_id ? { ...c, understood: true } : c
            );
          return {
            ...prev,
            found_in_repo: mark(prev.found_in_repo),
            inferred_from_evidence: mark(prev.inferred_from_evidence),
          };
        });
        setSelectedConcept((prev) => (prev ? { ...prev, understood: true } : prev));
      }
    } catch (err) {
      appendTerminalLog("error", getApiError(err, "Failed to evaluate concept check."));
    } finally {
      setConceptCheckBusy(false);
    }
  };

  const handleSubmitExercise = async (ex) => {
    if (!selectedRepo) return;
    const ans = (exerciseAnswers[ex.exercise_id] || "").trim();
    if (!ans) return;
    setExerciseSubmitting(true);
    try {
      const res = await submitGitHubPracticeAnswer({
        repository_id: selectedRepo.id,
        exercise_id: ex.exercise_id,
        exercise_type: ex.type,
        prompt: ex.prompt,
        submission: ans,
        file_id: activeFile?.id,
        language: ex.language || "Python",
      });
      setExerciseResults((prev) => ({ ...prev, [ex.exercise_id]: res }));
      if (res.progress) setProgressSummary(res.progress);
      appendTerminalLog(
        res.passed ? "success" : "info",
        `[${ex.type_label}] ${ex.title}: ${res.passed ? "PASSED" : "Needs Revision"} (${res.sandbox_status})`
      );
      setBottomTab("terminal");
      setBottomOpen(true);
    } catch (err) {
      appendTerminalLog("error", getApiError(err, "Practice submission failed."));
    } finally {
      setExerciseSubmitting(false);
    }
  };

  const handleSendChat = async (customPrompt = null) => {
    const msgText = (customPrompt ?? chatInput).trim();
    if (!msgText || !selectedRepo || chatLoading) return;
    if (!customPrompt) setChatInput("");

    const userMsg = { role: "user", content: msgText };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setChatLoading(true);
    if (!rightOpen) setRightOpen(true);

    const currentLessonTitle = lessonData?.lessons?.[lessonStep]?.title || workspaceMode;
    const contextualMessage = `${msgText}\n\n[Tutor Context: level=${explanationLevel}, mode=${workspaceMode}, lesson="${currentLessonTitle}", completed_lessons=${
      progressSummary?.lessons_completed?.length || 0
    }, gaps=${
      (progressSummary?.knowledge_gaps || [])
        .slice(-2)
        .map((g) => g.file || g.exercise_id)
        .join(", ") || "none"
    }]`;

    try {
      const res = await chatWithTeachingMentor({
        mode: "project",
        target_id: String(selectedRepo.id),
        repository_id: selectedRepo.id,
        file_path: activeFile?.file_path || "",
        file_id: activeFile?.id,
        lesson_id: `${workspaceMode}:${activeFile?.file_path || "repo"}:${lessonStep + 1}`,
        code_workspace: selectedSnippet?.text || "",
        active_file_content: (fileContent || "").slice(0, 8000),
        message: contextualMessage,
        chat_history: nextHistory.slice(-8),
      });
      const reply =
        res?.reply ||
        res?.response ||
        res?.answer ||
        "I inspected your file, but the response was empty. Please try rephrasing.";
      setChatMessages((prev) => [...prev, { role: "assistant", content: reply }]);
      appendActivity(`Asked Cyra about ${activeFile?.file_path || getRepoName(selectedRepo)}`);
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `**Error:** ${getApiError(err, "Could not reach Cyra AI right now.")}`,
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, chatLoading]);

  const handleJumpToLine = (lineNum) => {
    const line = Math.max(1, Number(lineNum) || 1);
    setWorkspaceMode("source");
    setRawSourceOverride(true);
    setTimeout(() => {
      if (editorRef.current) {
        editorRef.current.revealLineInCenter(line);
        editorRef.current.setPosition({ lineNumber: line, column: 1 });
        editorRef.current.focus();
      }
    }, 90);
  };

  const handleEditorMount = (editor) => {
    editorRef.current = editor;
    editor.onDidChangeCursorPosition((e) => {
      setCursorPos({ line: e.position.lineNumber, col: e.position.column });
    });
    editor.onDidChangeCursorSelection((e) => {
      const sel = e.selection;
      if (
        sel.startLineNumber === sel.endLineNumber &&
        sel.startColumn === sel.endColumn
      ) {
        setSelectedSnippet(null);
        return;
      }
      const model = editor.getModel();
      if (!model) return;
      const text = model.getValueInRange(sel);
      if (text && text.trim().length > 0) {
        setSelectedSnippet({
          text: text.slice(0, 1500),
          startLine: sel.startLineNumber,
          endLine: sel.endLineNumber,
        });
      } else {
        setSelectedSnippet(null);
      }
    });
  };

  const filteredRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter(
      (r) =>
        String(getRepoName(r)).toLowerCase().includes(q) ||
        String(r.language || "").toLowerCase().includes(q)
    );
  }, [repos, repoSearch]);

  const progressPct = progressSummary?.overall_pct ?? 0;

  if (loading) {
    return (
      <div style={{ padding: 24 }}>
        <LoadingState message="Loading GitHub Teaching IDE..." />
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: 24 }}>
        <ErrorState message={error} onRetry={loadRepositories} />
      </div>
    );
  }

  if (!repos.length) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "70vh",
          padding: 24,
          textAlign: "center",
          color: palette.text,
        }}
      >
        <FolderGit2 size={44} style={{ color: "#a78bfa", marginBottom: 12 }} />
        <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 6 }}>
          No GitHub Repositories Connected
        </h2>
        <p style={{ fontSize: 13, maxWidth: 420, color: palette.muted }}>
          Connect and index a GitHub repository in your profile to explore your real code inside the
          GitHub Teaching IDE.
        </p>
      </div>
    );
  }

  const activeFilePath = activeFile?.file_path || "";
  const isImg = isImageFile(activeFilePath);
  const isMd = isMarkdownFile(activeFilePath);
  const monacoLang = getMonacoLanguage(activeFilePath);
  const lessons = lessonData?.lessons || [];
  const currentLesson = lessons[lessonStep] || null;
  const exercises = practiceData?.exercises || [];
  const activeExercise = exercises[activeExerciseIdx] || null;

  return (
    <div
      className="cv-ide-root"
      style={{ backgroundColor: palette.bg, color: palette.text }}
    >
      {/* A. COMPACT TOP APPLICATION BAR */}
      <header
        className="cv-ide-topbar"
        style={{
          backgroundColor: palette.barBg,
          borderBottom: `1px solid ${palette.border}`,
        }}
      >
        <div className="cv-ide-topbar-left">
          <button
            type="button"
            onClick={() => setLeftOpen((o) => !o)}
            className="cv-ide-icon-btn"
            style={{ color: palette.muted }}
            title={leftOpen ? "Collapse Explorer" : "Expand Explorer"}
            aria-label="Toggle Explorer"
          >
            {leftOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <FolderGit2 size={15} style={{ color: "#a78bfa", flexShrink: 0 }} />
            <span style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap" }}>
              GitHub Teaching
            </span>
          </div>

          <span style={{ opacity: 0.35, fontSize: 12 }}>/</span>

          <div style={{ position: "relative" }}>
            <button
              type="button"
              onClick={() => setRepoDropdownOpen((o) => !o)}
              className="cv-ide-pill-btn"
              style={{
                backgroundColor: palette.panelAlt,
                border: `1px solid ${palette.border}`,
                color: palette.text,
                maxWidth: 200,
              }}
              aria-label="Switch repository"
            >
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {getRepoName(selectedRepo)}
              </span>
              <ChevronDown size={13} style={{ opacity: 0.7, flexShrink: 0 }} />
            </button>

            {repoDropdownOpen && (
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: "calc(100% + 4px)",
                  width: 280,
                  borderRadius: 8,
                  padding: 8,
                  zIndex: 50,
                  boxShadow: "0 12px 28px rgba(0,0,0,0.35)",
                  backgroundColor: palette.panel,
                  border: `1px solid ${palette.border}`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "5px 8px",
                    borderRadius: 5,
                    marginBottom: 6,
                    backgroundColor: palette.bg,
                    border: `1px solid ${palette.border}`,
                  }}
                >
                  <Search size={13} style={{ color: palette.muted }} />
                  <input
                    type="text"
                    value={repoSearch}
                    onChange={(e) => setRepoSearch(e.target.value)}
                    placeholder="Filter repositories..."
                    style={{
                      width: "100%",
                      background: "transparent",
                      border: "none",
                      outline: "none",
                      fontSize: 12,
                      color: palette.text,
                    }}
                  />
                </div>
                <div style={{ maxHeight: 240, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
                  {filteredRepos.map((repo) => {
                    const active = repo.id === selectedRepo?.id;
                    return (
                      <button
                        key={repo.id}
                        type="button"
                        onClick={() => {
                          setSelectedRepo(repo);
                          setSearchParams({ repo: String(repo.id) });
                          setRepoDropdownOpen(false);
                        }}
                        style={{
                          width: "100%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "6px 8px",
                          borderRadius: 5,
                          textAlign: "left",
                          fontSize: 12,
                          backgroundColor: active ? palette.accentSoft : "transparent",
                          color: active ? (isDark ? "#e9d5ff" : "#5b21b6") : palette.text,
                        }}
                      >
                        <span style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {getRepoName(repo)}
                        </span>
                        <span style={{ fontSize: 10.5, marginLeft: 8, color: palette.muted, flexShrink: 0 }}>
                          {repo.language || "Code"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleRepoHeader}
            className="cv-ide-pill-btn cv-ide-hide-sm"
            style={{
              border: `1px solid ${palette.border}`,
              color: palette.muted,
              fontSize: 11,
            }}
            title={repoHeaderOpen ? "Hide repository details" : "Show repository details"}
            aria-label="Toggle repository context"
          >
            {repoHeaderOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            <span>{repoHeaderOpen ? "Hide Info" : "Repo Info"}</span>
          </button>
        </div>

        <div className="cv-ide-topbar-right">
          <button
            type="button"
            onClick={() => setShowProgressModal((s) => !s)}
            className="cv-ide-pill-btn cv-ide-hide-sm"
            style={{
              backgroundColor: palette.panelAlt,
              border: `1px solid ${palette.border}`,
              color: palette.muted,
              fontSize: 11,
            }}
            title="View granular learning progress"
          >
            <span>Progress</span>
            <span style={{ fontWeight: 600, color: palette.text }}>{progressPct}%</span>
          </button>

          <button
            type="button"
            onClick={() => setBottomOpen((o) => !o)}
            className="cv-ide-icon-btn"
            style={{
              color: bottomOpen ? "#a78bfa" : palette.muted,
              backgroundColor: bottomOpen ? palette.accentSoft : "transparent",
            }}
            title="Toggle Bottom Panel"
            aria-label="Toggle Bottom Panel"
          >
            <PanelBottom size={16} />
          </button>

          <button
            type="button"
            onClick={() => setRightOpen((o) => !o)}
            className="cv-ide-pill-btn"
            style={{
              backgroundColor: rightOpen ? palette.accentSoft : palette.panelAlt,
              border: `1px solid ${rightOpen ? "rgba(139,92,246,0.4)" : palette.border}`,
              color: rightOpen ? (isDark ? "#ddd6fe" : "#5b21b6") : palette.text,
            }}
            aria-label="Toggle Cyra AI Tutor"
          >
            {rightOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
            <span>Cyra AI</span>
          </button>
        </div>
      </header>

      {/* Granular Progress Popover */}
      {showProgressModal && progressSummary && (
        <div
          style={{
            padding: "10px 14px",
            backgroundColor: palette.panelAlt,
            borderBottom: `1px solid ${palette.border}`,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            fontSize: 12,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
            <span>
              <strong>Files Explored:</strong> {progressSummary.files_explored?.length || 0}/{progressSummary.total_files || repoFiles.length}
            </span>
            <span>
              <strong>Lessons Completed:</strong> {progressSummary.lessons_completed?.length || 0}
            </span>
            <span>
              <strong>Concepts Understood:</strong> {progressSummary.concepts_understood?.length || 0}
            </span>
            <span>
              <strong>Knowledge Checks Passed:</strong> {progressSummary.knowledge_checks_passed?.length || 0}
            </span>
            <span>
              <strong>Exercises Completed:</strong> {progressSummary.exercises_completed?.length || 0}
            </span>
            <span>
              <strong>Practical Tasks Passed:</strong> {progressSummary.practical_tasks_passed?.length || 0}
            </span>
          </div>
          <button type="button" onClick={() => setShowProgressModal(false)} className="cv-ide-icon-btn">
            <X size={14} />
          </button>
        </div>
      )}

      {/* B. COLLAPSIBLE REPOSITORY CONTEXT HEADER */}
      {repoHeaderOpen && selectedRepo && (
        <div
          className="cv-ide-repo-bar"
          style={{
            backgroundColor: palette.panel,
            borderBottom: `1px solid ${palette.border}`,
          }}
        >
          <div className="cv-ide-repo-meta">
            <span style={{ fontWeight: 600, color: palette.text }}>
              {getRepoName(selectedRepo)}
            </span>
            {selectedRepo.language && (
              <span
                style={{
                  padding: "2px 6px",
                  borderRadius: 4,
                  fontSize: 10.5,
                  fontWeight: 500,
                  backgroundColor: palette.accentSoft,
                  color: isDark ? "#c4b5fd" : "#6d28d9",
                }}
              >
                {selectedRepo.language}
              </span>
            )}
            <span style={{ fontSize: 11, color: palette.muted }}>
              {repoFiles.length} indexed files
            </span>
            {selectedRepo.updated_at && (
              <span style={{ fontSize: 11, color: palette.muted }}>
                Updated {new Date(selectedRepo.updated_at).toLocaleDateString()}
              </span>
            )}
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                fontSize: 11,
                color: "#10b981",
              }}
            >
              <CheckCircle2 size={12} />
              Indexed
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {getRepoUrl(selectedRepo) && (
              <a
                href={getRepoUrl(selectedRepo)}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  color: isDark ? "#c4b5fd" : "#6d28d9",
                  textDecoration: "none",
                }}
              >
                <ExternalLink size={12} />
                GitHub
              </a>
            )}
            <button
              type="button"
              onClick={toggleRepoHeader}
              className="cv-ide-icon-btn"
              style={{ color: palette.muted }}
              aria-label="Collapse repository context"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* MAIN IDE BODY */}
      <div className="cv-ide-body">
        {/* C. LEFT NARROW ACTIVITY BAR */}
        <aside
          className="cv-ide-activity"
          style={{
            backgroundColor: palette.barBg,
            borderRight: `1px solid ${palette.border}`,
          }}
          aria-label="Activity Bar"
        >
          {ACTIVITY_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              (["explorer", "search", "sourceControl"].includes(item.id) &&
                leftOpen &&
                activityView === item.id) ||
              (["architecture", "learn", "practice"].includes(item.id) &&
                workspaceMode === item.id);

            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                aria-label={item.label}
                onClick={() => {
                  if (["explorer", "search", "sourceControl"].includes(item.id)) {
                    if (leftOpen && activityView === item.id) {
                      setLeftOpen(false);
                    } else {
                      setActivityView(item.id);
                      setLeftOpen(true);
                      if (item.id === "search") {
                        setTimeout(() => explorerSearchInputRef.current?.focus(), 60);
                      }
                    }
                  } else {
                    setWorkspaceMode(item.id);
                  }
                }}
                className="cv-ide-activity-btn"
                style={{
                  color: isActive ? "#a78bfa" : palette.muted,
                  backgroundColor: isActive ? palette.accentSoft : "transparent",
                }}
              >
                {isActive && (
                  <span
                    style={{
                      position: "absolute",
                      left: 0,
                      top: 6,
                      bottom: 6,
                      width: 2,
                      borderRadius: "0 2px 2px 0",
                      backgroundColor: "#8b5cf6",
                    }}
                  />
                )}
                <Icon size={16} />
              </button>
            );
          })}
        </aside>

        {/* D. COLLAPSIBLE & RESIZABLE PROJECT EXPLORER */}
        {leftOpen && (
          <>
            <aside
              className="cv-ide-explorer"
              style={{
                width: `${leftWidth}px`,
                backgroundColor: palette.panel,
                borderRight: `1px solid ${palette.border}`,
              }}
              aria-label="Project Explorer"
            >
              <div
                className="cv-ide-panel-hdr"
                style={{
                  borderBottom: `1px solid ${palette.border}`,
                  color: palette.muted,
                }}
              >
                <span>
                  {activityView === "sourceControl" ? "Repository Info" : "Project Explorer"}
                </span>
                <button
                  type="button"
                  onClick={() => setLeftOpen(false)}
                  className="cv-ide-icon-btn"
                  aria-label="Close Explorer"
                >
                  <X size={13} />
                </button>
              </div>

              {activityView === "sourceControl" ? (
                <div style={{ padding: 12, overflowY: "auto", fontSize: 12, display: "flex", flexDirection: "column", gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 10.5, textTransform: "uppercase", color: palette.muted, marginBottom: 4 }}>
                      Active Repository
                    </div>
                    <div style={{ fontFamily: "monospace", fontWeight: 600 }}>
                      {getRepoName(selectedRepo)}
                    </div>
                    <div style={{ fontSize: 11, marginTop: 2, color: palette.muted }}>
                      Branch: {selectedRepo?.default_branch || "main"} • {repoFiles.length} files
                    </div>
                  </div>
                  {recentFiles.length > 0 && (
                    <div>
                      <div
                        style={{
                          fontSize: 10.5,
                          textTransform: "uppercase",
                          color: palette.muted,
                          marginBottom: 4,
                          display: "flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <History size={12} />
                        Recently Opened
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        {recentFiles.map((rf) => (
                          <button
                            key={rf.file_path}
                            type="button"
                            onClick={() => handleSelectFile(rf)}
                            style={{
                              width: "100%",
                              textAlign: "left",
                              padding: "4px 8px",
                              borderRadius: 4,
                              fontSize: 11.5,
                              fontFamily: "monospace",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                              backgroundColor:
                                rf.file_path === activeFilePath
                                  ? palette.accentSoft
                                  : "transparent",
                            }}
                          >
                            {rf.file_path}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div style={{ padding: 8, borderBottom: `1px solid ${palette.border}`, flexShrink: 0 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "4px 8px",
                        borderRadius: 5,
                        backgroundColor: palette.bg,
                        border: `1px solid ${palette.border}`,
                      }}
                    >
                      <Search size={13} style={{ color: palette.muted, flexShrink: 0 }} />
                      <input
                        ref={explorerSearchInputRef}
                        type="text"
                        value={explorerSearch}
                        onChange={(e) => setExplorerSearch(e.target.value)}
                        placeholder="Search files..."
                        style={{
                          width: "100%",
                          background: "transparent",
                          border: "none",
                          outline: "none",
                          fontSize: 12,
                          color: palette.text,
                        }}
                      />
                      {explorerSearch && (
                        <button
                          type="button"
                          onClick={() => setExplorerSearch("")}
                          style={{ color: palette.muted }}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  </div>

                  {recentFiles.length > 0 && !explorerSearch && (
                    <div style={{ padding: "6px 8px", borderBottom: `1px solid ${palette.border}`, flexShrink: 0 }}>
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 600,
                          textTransform: "uppercase",
                          letterSpacing: "0.05em",
                          padding: "0 4px",
                          marginBottom: 4,
                          color: palette.muted,
                        }}
                      >
                        Recent
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        {recentFiles.slice(0, 3).map((rf) => (
                          <button
                            key={`recent-${rf.file_path}`}
                            type="button"
                            onClick={() => handleSelectFile(rf)}
                            style={{
                              width: "100%",
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              padding: "3px 6px",
                              borderRadius: 4,
                              textAlign: "left",
                              fontSize: 11,
                              fontFamily: "monospace",
                              overflow: "hidden",
                              backgroundColor:
                                rf.file_path === activeFilePath
                                  ? palette.accentSoft
                                  : "transparent",
                              color:
                                rf.file_path === activeFilePath
                                  ? isDark
                                    ? "#e9d5ff"
                                    : "#5b21b6"
                                  : palette.muted,
                            }}
                          >
                            <span
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: "50%",
                                flexShrink: 0,
                                backgroundColor: getFileDotColor(rf.file_path),
                              }}
                            />
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {rf.file_path.split("/").pop()}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div style={{ flex: 1, overflowY: "auto", padding: "4px 0" }}>
                    {fileTree.length === 0 ? (
                      <div style={{ padding: "12px", fontSize: 12, color: palette.muted }}>
                        No files match "{explorerSearch}".
                      </div>
                    ) : (
                      fileTree.map((node) => (
                        <FileTreeNode
                          key={node.path}
                          node={node}
                          expandedFolders={expandedFolders}
                          onToggleFolder={(path) =>
                            setExpandedFolders((prev) => ({ ...prev, [path]: !prev[path] }))
                          }
                          activeFilePath={activeFilePath}
                          onSelectFile={(f) => handleSelectFile(f)}
                          isDark={isDark}
                          palette={palette}
                        />
                      ))
                    )}
                  </div>
                </>
              )}
            </aside>

            <div
              onMouseDown={startHorizontalResize("left")}
              className="cv-ide-resizer-v"
              title="Resize Explorer"
            />
          </>
        )}

        {/* E. MAIN EDITOR & TEACHING WORKSPACE + G. BOTTOM PANEL */}
        <main className="cv-ide-main">
          {openTabs.length > 0 && (
            <div
              className="cv-ide-tabs"
              style={{
                backgroundColor: palette.barBg,
                borderBottom: `1px solid ${palette.border}`,
              }}
            >
              {openTabs.map((tab) => {
                const active = tab.file_path === activeFilePath;
                return (
                  <div
                    key={tab.file_path}
                    onClick={() => handleSelectFile(tab)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && handleSelectFile(tab)}
                    className="cv-ide-tab"
                    style={{
                      backgroundColor: active ? palette.bg : "transparent",
                      borderRight: `1px solid ${palette.border}`,
                      borderTop: active ? "2px solid #8b5cf6" : "2px solid transparent",
                      color: active ? palette.text : palette.muted,
                    }}
                  >
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        flexShrink: 0,
                        backgroundColor: getFileDotColor(tab.file_path),
                      }}
                    />
                    <span style={{ maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {tab.file_path.split("/").pop()}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleCloseTab(e, tab)}
                      className="cv-ide-icon-btn"
                      style={{ opacity: 0.7 }}
                      aria-label={`Close ${tab.file_path}`}
                    >
                      <X size={12} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div
            className="cv-ide-modebar"
            style={{
              backgroundColor: palette.panel,
              borderBottom: `1px solid ${palette.border}`,
            }}
          >
            <div className="cv-ide-modes">
              {WORKSPACE_MODES.map((m) => {
                const Icon = m.icon;
                const active = workspaceMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setWorkspaceMode(m.id)}
                    className="cv-ide-mode-btn"
                    style={{
                      backgroundColor: active ? palette.accentSoft : "transparent",
                      color: active ? (isDark ? "#e9d5ff" : "#5b21b6") : palette.muted,
                      border: active
                        ? "1px solid rgba(139,92,246,0.35)"
                        : "1px solid transparent",
                    }}
                  >
                    <Icon size={14} />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {activeFilePath && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: 11,
                  fontFamily: "monospace",
                  color: palette.muted,
                  maxWidth: "42%",
                  overflow: "hidden",
                }}
              >
                <span>{getRepoName(selectedRepo)}</span>
                <span>›</span>
                <span style={{ color: palette.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {activeFilePath}
                </span>
              </div>
            )}
          </div>

          {/* Center Workspace */}
          <div className="cv-ide-workspace">
            {/* 1. LEARN MODE: 6-STEP GUIDED AI LESSON */}
            {workspaceMode === "learn" && (
              <div className="cv-ide-scroll" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {!activeFile ? (
                  <p style={{ fontSize: 13, color: palette.muted }}>
                    Select a file from the Project Explorer to start a 6-step repository-grounded lesson.
                  </p>
                ) : fileLoading || lessonLoading ? (
                  <LoadingState message={`Preparing guided lesson for ${activeFilePath}...`} />
                ) : (
                  <>
                    {/* Header + Level Toggle */}
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <FileCode2 size={16} style={{ color: "#a78bfa" }} />
                          <h2 style={{ fontSize: 15, fontWeight: 600, fontFamily: "monospace", margin: 0 }}>
                            {activeFilePath}
                          </h2>
                          <span
                            style={{
                              fontSize: 10.5,
                              padding: "2px 6px",
                              borderRadius: 4,
                              backgroundColor: palette.panelAlt,
                              border: `1px solid ${palette.border}`,
                              color: palette.muted,
                            }}
                          >
                            {lessonData?.language || monacoLang} • {lessonData?.evidence?.line_count || 0} lines
                          </span>
                        </div>
                      </div>

                      <div
                        style={{
                          display: "inline-flex",
                          borderRadius: 6,
                          padding: 2,
                          fontSize: 11,
                          backgroundColor: palette.panelAlt,
                          border: `1px solid ${palette.border}`,
                        }}
                      >
                        {["Beginner", "Intermediate", "Advanced"].map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setExplanationLevel(lvl)}
                            style={{
                              padding: "3px 9px",
                              borderRadius: 4,
                              fontWeight: 500,
                              backgroundColor:
                                explanationLevel === lvl ? palette.accent : "transparent",
                              color: explanationLevel === lvl ? "#ffffff" : palette.muted,
                            }}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 6-Step Stepper */}
                    {lessons.length > 1 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {lessons.map((lsn, idx) => {
                          const active = idx === lessonStep;
                          return (
                            <button
                              key={lsn.key || idx}
                              type="button"
                              onClick={() => setLessonStep(idx)}
                              className="cv-ide-pill-btn"
                              style={{
                                backgroundColor: active ? palette.accentSoft : palette.panelAlt,
                                border: `1px solid ${active ? "rgba(139,92,246,0.45)" : palette.border}`,
                                color: active ? (isDark ? "#e9d5ff" : "#5b21b6") : palette.muted,
                              }}
                            >
                              <span>{idx + 1}. {lsn.title.replace(/^Lesson \d+:\s*/i, "")}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Current Lesson Card */}
                    {currentLesson && (
                      <div
                        className="cv-ide-card"
                        style={{
                          backgroundColor: palette.panel,
                          border: `1px solid ${palette.border}`,
                          display: "flex",
                          flexDirection: "column",
                          gap: 12,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <h3 style={{ fontSize: 15, fontWeight: 600, margin: 0, color: "#a78bfa" }}>
                            {currentLesson.title}
                          </h3>
                          <button
                            type="button"
                            onClick={() =>
                              handleSendChat(`Help me understand ${currentLesson.title} in ${activeFilePath}.`)
                            }
                            className="cv-ide-pill-btn"
                            style={{
                              border: `1px solid ${palette.border}`,
                              color: palette.text,
                            }}
                          >
                            <Sparkles size={12} />
                            Ask Cyra
                          </button>
                        </div>

                        <p style={{ fontSize: 13.5, lineHeight: 1.65, margin: 0 }}>
                          {currentLesson.summary}
                        </p>

                        {Array.isArray(currentLesson.bullets) && currentLesson.bullets.length > 0 && (
                          <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                            {currentLesson.bullets.map((b, i) => (
                              <li key={i} style={{ lineHeight: 1.55 }}>{b}</li>
                            ))}
                          </ul>
                        )}

                        {/* Code Highlights with real snippets & line jumps */}
                        {Array.isArray(currentLesson.code_highlights) && currentLesson.code_highlights.length > 0 && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                            {currentLesson.code_highlights.map((h, i) => (
                              <div
                                key={i}
                                style={{
                                  borderRadius: 6,
                                  border: `1px solid ${palette.border}`,
                                  backgroundColor: palette.bg,
                                  overflow: "hidden",
                                }}
                              >
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    padding: "6px 10px",
                                    backgroundColor: palette.panelAlt,
                                    borderBottom: `1px solid ${palette.border}`,
                                    fontSize: 11.5,
                                  }}
                                >
                                  <span style={{ fontFamily: "monospace", fontWeight: 600 }}>
                                    {h.label} (L{h.start_line}–L{h.end_line})
                                  </span>
                                  <div style={{ display: "flex", gap: 6 }}>
                                    <button
                                      type="button"
                                      onClick={() => handleJumpToLine(h.start_line)}
                                      style={{ color: "#a78bfa", fontSize: 11, textDecoration: "underline" }}
                                    >
                                      Open in Source
                                    </button>
                                  </div>
                                </div>
                                {h.snippet && (
                                  <pre
                                    style={{
                                      margin: 0,
                                      padding: 10,
                                      fontSize: 11.5,
                                      fontFamily: "monospace",
                                      overflowX: "auto",
                                    }}
                                  >
                                    <code>{h.snippet}</code>
                                  </pre>
                                )}
                                <div style={{ padding: "8px 10px", fontSize: 12, color: palette.muted, borderTop: `1px solid ${palette.border}` }}>
                                  {h.explanation}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Lesson 6: Interactive Knowledge Check */}
                        {currentLesson.question && (
                          <div
                            style={{
                              padding: 12,
                              borderRadius: 6,
                              backgroundColor: palette.panelAlt,
                              border: `1px solid ${palette.border}`,
                              display: "flex",
                              flexDirection: "column",
                              gap: 10,
                            }}
                          >
                            <div style={{ fontSize: 13, fontWeight: 600 }}>
                              Question: {currentLesson.question}
                            </div>
                            <textarea
                              rows={3}
                              value={lessonCheckAnswer}
                              onChange={(e) => setLessonCheckAnswer(e.target.value)}
                              placeholder="Write your explanation referencing the actual symbols and behavior in this file..."
                              style={{
                                width: "100%",
                                borderRadius: 6,
                                padding: 8,
                                fontSize: 12.5,
                                backgroundColor: palette.bg,
                                border: `1px solid ${palette.border}`,
                                color: palette.text,
                              }}
                            />
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                              <button
                                type="button"
                                onClick={() => handleSubmitLessonCheck(currentLesson)}
                                disabled={lessonCheckBusy || !lessonCheckAnswer.trim()}
                                className="cv-ide-pill-btn"
                                style={{ backgroundColor: palette.accent, color: "#ffffff" }}
                              >
                                {lessonCheckBusy ? "Evaluating..." : "Submit Answer"}
                              </button>
                              {currentLesson.hint && (
                                <button
                                  type="button"
                                  onClick={() => setShowLessonHint((h) => !h)}
                                  className="cv-ide-pill-btn"
                                  style={{ border: `1px solid ${palette.border}`, color: palette.muted }}
                                >
                                  <Lightbulb size={13} />
                                  {showLessonHint ? "Hide Hint" : "Show Hint"}
                                </button>
                              )}
                            </div>
                            {showLessonHint && currentLesson.hint && (
                              <div style={{ fontSize: 12, color: palette.muted }}>
                                Hint: {currentLesson.hint}
                              </div>
                            )}
                            {lessonCheckResult && (
                              <div
                                style={{
                                  padding: 10,
                                  borderRadius: 6,
                                  fontSize: 12,
                                  backgroundColor: lessonCheckResult.passed
                                    ? "rgba(16,185,129,0.12)"
                                    : "rgba(239,68,68,0.12)",
                                  color: lessonCheckResult.passed ? "#34d399" : "#f87171",
                                }}
                              >
                                <div style={{ fontWeight: 600, marginBottom: 4 }}>
                                  {lessonCheckResult.passed
                                    ? `Passed (${lessonCheckResult.score}/100)`
                                    : `Needs Review (${lessonCheckResult.score}/100) — Retry Allowed`}
                                </div>
                                <div>{lessonCheckResult.feedback}</div>
                                {lessonCheckResult.mistakes?.length > 0 && (
                                  <ul style={{ margin: "6px 0 0", paddingLeft: 16 }}>
                                    {lessonCheckResult.mistakes.map((m, i) => (
                                      <li key={i}>{m}</li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Previous / Next Navigation */}
                    {lessons.length > 1 && (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <button
                          type="button"
                          disabled={lessonStep === 0}
                          onClick={() => setLessonStep((s) => Math.max(0, s - 1))}
                          className="cv-ide-pill-btn"
                          style={{
                            border: `1px solid ${palette.border}`,
                            opacity: lessonStep === 0 ? 0.45 : 1,
                          }}
                        >
                          <ArrowLeft size={13} />
                          Previous Lesson
                        </button>
                        <span style={{ fontSize: 11.5, color: palette.muted }}>
                          Step {lessonStep + 1} of {lessons.length}
                        </span>
                        <button
                          type="button"
                          disabled={lessonStep >= lessons.length - 1}
                          onClick={() => setLessonStep((s) => Math.min(lessons.length - 1, s + 1))}
                          className="cv-ide-pill-btn"
                          style={{
                            backgroundColor: palette.accent,
                            color: "#ffffff",
                            opacity: lessonStep >= lessons.length - 1 ? 0.45 : 1,
                          }}
                        >
                          Next Lesson
                          <ArrowRight size={13} />
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* 2. SOURCE MODE */}
            {workspaceMode === "source" && (
              <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
                {!activeFile ? (
                  <div style={{ padding: 24, fontSize: 13, color: palette.muted }}>
                    Select a file from the Project Explorer to view its source.
                  </div>
                ) : (isImg || isMd) && !rawSourceOverride ? (
                  <IdeAssetAndMarkdownViewer
                    filePath={activeFilePath}
                    content={fileContent}
                    repoUrl={getRepoUrl(selectedRepo)}
                    defaultBranch={selectedRepo?.default_branch || "main"}
                    isDark={isDark}
                    palette={palette}
                    onSwitchToRawEditor={() => setRawSourceOverride(true)}
                  />
                ) : (
                  <>
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        padding: "5px 12px",
                        fontSize: 12,
                        flexShrink: 0,
                        backgroundColor: palette.panel,
                        borderBottom: `1px solid ${palette.border}`,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span
                          style={{
                            padding: "2px 6px",
                            borderRadius: 4,
                            fontFamily: "monospace",
                            fontSize: 10,
                            textTransform: "uppercase",
                            backgroundColor: palette.panelAlt,
                            border: `1px solid ${palette.border}`,
                            color: palette.muted,
                          }}
                        >
                          {monacoLang}
                        </span>
                        <span style={{ fontSize: 11, color: palette.muted }}>Read-only</span>
                        {(isImg || isMd) && rawSourceOverride && (
                          <button
                            type="button"
                            onClick={() => setRawSourceOverride(false)}
                            style={{ fontSize: 11, textDecoration: "underline", color: "#a78bfa" }}
                          >
                            Back to Preview
                          </button>
                        )}
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {selectedSnippet && (
                          <button
                            type="button"
                            onClick={() =>
                              handleSendChat(
                                `Explain lines ${selectedSnippet.startLine}-${selectedSnippet.endLine} in \`${activeFilePath}\`:\n\`\`\`${monacoLang}\n${selectedSnippet.text}\n\`\`\``
                              )
                            }
                            className="cv-ide-pill-btn"
                            style={{ backgroundColor: palette.accent, color: "#ffffff" }}
                          >
                            <Sparkles size={12} />
                            Ask Cyra (L{selectedSnippet.startLine}–L{selectedSnippet.endLine})
                          </button>
                        )}

                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleJumpToLine(gotoLineVal);
                          }}
                          style={{ display: "flex", alignItems: "center", gap: 4 }}
                        >
                          <input
                            type="number"
                            min="1"
                            value={gotoLineVal}
                            onChange={(e) => setGotoLineVal(e.target.value)}
                            placeholder="Line #"
                            style={{
                              width: 60,
                              padding: "2px 6px",
                              borderRadius: 4,
                              fontSize: 11,
                              background: "transparent",
                              color: palette.text,
                              border: `1px solid ${palette.border}`,
                            }}
                          />
                          <button
                            type="submit"
                            className="cv-ide-pill-btn"
                            style={{ border: `1px solid ${palette.border}`, color: palette.muted }}
                          >
                            Go
                          </button>
                        </form>

                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(fileContent || "");
                            setCopiedCode(true);
                            setTimeout(() => setCopiedCode(false), 1500);
                          }}
                          className="cv-ide-pill-btn"
                          style={{ border: `1px solid ${palette.border}`, color: palette.text }}
                        >
                          <Copy size={12} />
                          {copiedCode ? "Copied" : "Copy"}
                        </button>
                      </div>
                    </div>

                    <div style={{ flex: 1, minHeight: 0 }}>
                      <Editor
                        height="100%"
                        language={monacoLang}
                        theme={isDark ? "vs-dark" : "light"}
                        value={fileContent}
                        onMount={handleEditorMount}
                        options={{
                          readOnly: true,
                          minimap: { enabled: false },
                          fontSize: 13,
                          lineNumbers: "on",
                          scrollBeyondLastLine: false,
                          automaticLayout: true,
                          wordWrap: "on",
                          renderLineHighlight: "all",
                          padding: { top: 10 },
                        }}
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {/* 3. ARCHITECTURE MODE: 4 FOCUSED VIEWS + EXPLAIN THIS FLOW */}
            {workspaceMode === "architecture" && (
              <div className="cv-ide-scroll" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div>
                    <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>
                      Interactive Architecture Teacher
                    </h2>
                    <p style={{ fontSize: 12, marginTop: 3, color: palette.muted }}>
                      Verified layers, import dependencies, and request flows in {getRepoName(selectedRepo)}.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleExplainArchitectureFlow()}
                    disabled={archExplaining}
                    className="cv-ide-pill-btn"
                    style={{ backgroundColor: palette.accent, color: "#ffffff" }}
                  >
                    <Sparkles size={13} />
                    {archExplaining ? "Explaining Flow..." : "Explain This Flow"}
                  </button>
                </div>

                {/* 4 Focused Diagram Views */}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {ARCH_VIEWS.map((v) => {
                    const active = archView === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setArchView(v.id);
                          setArchFlowExplanation(null);
                        }}
                        className="cv-ide-pill-btn"
                        style={{
                          backgroundColor: active ? palette.accentSoft : palette.panelAlt,
                          border: `1px solid ${active ? "rgba(139,92,246,0.45)" : palette.border}`,
                          color: active ? (isDark ? "#e9d5ff" : "#5b21b6") : palette.muted,
                        }}
                      >
                        {v.label}
                      </button>
                    );
                  })}
                </div>

                {archLoading || !archData ? (
                  <LoadingState message="Analyzing repository architecture..." />
                ) : (
                  <>
                    {/* Flow Explanation Output */}
                    {archFlowExplanation && (
                      <div
                        className="cv-ide-card"
                        style={{
                          backgroundColor: palette.panel,
                          border: "1px solid rgba(139,92,246,0.35)",
                        }}
                      >
                        <CyraMarkdownMessage
                          content={archFlowExplanation.explanation_markdown}
                          isDark={isDark}
                          palette={palette}
                          knownFiles={repoFiles}
                          onOpenFileReference={(f, line) => handleSelectFile(f, line, true)}
                        />
                      </div>
                    )}

                    {/* View 1: Project Overview Layers */}
                    {archView === "project_overview" && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                        {archData.external_integrations?.length > 0 && (
                          <div
                            className="cv-ide-card"
                            style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}` }}
                          >
                            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                              External Integrations & Packages ({archData.external_integrations.length})
                            </div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                              {archData.external_integrations.map((ext) => (
                                <span
                                  key={ext}
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: 4,
                                    fontFamily: "monospace",
                                    fontSize: 11,
                                    backgroundColor: palette.panelAlt,
                                    border: `1px solid ${palette.border}`,
                                  }}
                                >
                                  {ext}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="cv-ide-grid-3">
                          {(archData.layers || []).map((grp) => (
                            <div
                              key={grp.layer}
                              className="cv-ide-card"
                              style={{
                                backgroundColor: palette.panel,
                                border: `1px solid ${palette.border}`,
                                display: "flex",
                                flexDirection: "column",
                                gap: 6,
                              }}
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600 }}>
                                <span style={{ color: "#a78bfa" }}>{grp.layer}</span>
                                <span style={{ color: palette.muted }}>{grp.count}</span>
                              </div>
                              {grp.nodes.slice(0, 7).map((n) => (
                                <button
                                  key={n.file_path}
                                  type="button"
                                  onClick={() => {
                                    setSelectedArchNode(n);
                                    handleExplainArchitectureFlow(n.file_path);
                                  }}
                                  style={{
                                    width: "100%",
                                    textAlign: "left",
                                    padding: "5px 8px",
                                    borderRadius: 5,
                                    fontFamily: "monospace",
                                    fontSize: 11.5,
                                    backgroundColor:
                                      selectedArchNode?.file_path === n.file_path
                                        ? palette.accentSoft
                                        : palette.panelAlt,
                                    border: `1px solid ${palette.border}`,
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {n.file_path}
                                </button>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* View 2: Module Relationships */}
                    {archView === "module_relationships" && (
                      <div className="cv-ide-card" style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}` }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>
                          Verified Import Edges ({archData.edges?.length || 0})
                        </div>
                        {archData.edges?.length ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {archData.edges.map((e, idx) => (
                              <div
                                key={idx}
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  alignItems: "center",
                                  gap: 8,
                                  padding: "6px 10px",
                                  borderRadius: 5,
                                  backgroundColor: palette.panelAlt,
                                  fontFamily: "monospace",
                                  fontSize: 11.5,
                                }}
                              >
                                <span style={{ color: "#a78bfa" }}>{e.source}</span>
                                <span>→</span>
                                <span>{e.target}</span>
                                <span style={{ color: palette.muted, fontSize: 10.5 }}>({e.evidence})</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p style={{ fontSize: 12, color: palette.muted, margin: 0 }}>
                            No local cross-file import statements were detected between the indexed files in this repository.
                          </p>
                        )}
                      </div>
                    )}

                    {/* View 3: Request & Response Flow */}
                    {archView === "request_response_flow" && (
                      <div className="cv-ide-card" style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}` }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>
                          Detected Route Handlers & Service Chains
                        </div>
                        {archData.request_response_chains?.length ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            {archData.request_response_chains.map((ch, idx) => (
                              <div
                                key={idx}
                                style={{
                                  padding: 10,
                                  borderRadius: 6,
                                  backgroundColor: palette.panelAlt,
                                  border: `1px solid ${palette.border}`,
                                  fontSize: 12,
                                }}
                              >
                                <div style={{ fontFamily: "monospace", fontWeight: 600, color: "#a78bfa" }}>
                                  {ch.entry}
                                </div>
                                <div style={{ fontSize: 11.5, color: palette.muted, marginTop: 4 }}>
                                  Routes: {ch.routes?.join(", ") || "Route module"}
                                </div>
                                <div style={{ fontSize: 11.5, marginTop: 4 }}>
                                  Calls: {ch.calls_files?.join(" → ") || "No local service imports"}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p style={{ fontSize: 12, color: palette.muted, margin: 0 }}>
                            No HTTP route decorators (`@router`, `@app`, `router.get`) were detected in this repository.
                          </p>
                        )}
                      </div>
                    )}

                    {/* View 4: Selected File Dependency Flow */}
                    {archView === "selected_file_flow" && (
                      <div className="cv-ide-card" style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}` }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>
                          Dependencies for {archData.selected_file_path || activeFilePath || "Selected File"}
                        </div>
                        {archData.selected_file_edges?.length ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {archData.selected_file_edges.map((e, idx) => (
                              <div
                                key={idx}
                                style={{
                                  padding: "6px 10px",
                                  borderRadius: 5,
                                  backgroundColor: palette.panelAlt,
                                  fontFamily: "monospace",
                                  fontSize: 11.5,
                                }}
                              >
                                {e.source} → {e.target} ({e.evidence})
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p style={{ fontSize: 12, color: palette.muted, margin: 0 }}>
                            No verified incoming or outgoing local file imports detected for this file.
                          </p>
                        )}
                      </div>
                    )}

                    {/* Selected Node Inspector */}
                    {selectedArchNode && (
                      <div
                        className="cv-ide-card"
                        style={{
                          backgroundColor: palette.panel,
                          border: `1px solid ${palette.border}`,
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                        }}
                      >
                        <div>
                          <div style={{ fontFamily: "monospace", fontSize: 13, fontWeight: 600 }}>
                            Selected Node: {selectedArchNode.file_path}
                          </div>
                          <div style={{ fontSize: 11.5, color: palette.muted, marginTop: 2 }}>
                            Layer: {selectedArchNode.layer} • Symbols:{" "}
                            {selectedArchNode.symbols?.join(", ") || "None"}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const found = repoFiles.find((rf) => rf.file_path === selectedArchNode.file_path);
                            if (found) handleSelectFile(found, 1, true);
                          }}
                          className="cv-ide-pill-btn"
                          style={{ border: `1px solid ${palette.border}`, color: palette.text }}
                        >
                          <FileCode2 size={13} />
                          Open in Source
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* 4. CONCEPTS MODE: 9-PART DEEP TEACHING */}
            {workspaceMode === "concepts" && (
              <div className="cv-ide-scroll" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div>
                  <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>
                    Repository Concepts & Engineering Patterns
                  </h2>
                  <p style={{ fontSize: 12, marginTop: 4, color: palette.muted }}>
                    Concepts evidenced in {getRepoName(selectedRepo)}. Complete each concept&apos;s knowledge check to mark it understood.
                  </p>
                </div>

                {conceptsLoading || !conceptsData ? (
                  <LoadingState message="Extracting concepts from repository code..." />
                ) : (
                  <div className="cv-ide-grid-2">
                    {/* Left: Found / Inferred / Recommended List */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "#10b981" }}>
                        Found in Repository ({conceptsData.found_in_repo?.length || 0})
                      </div>
                      {(conceptsData.found_in_repo || []).map((c) => {
                        const active = selectedConcept?.concept_id === c.concept_id;
                        return (
                          <button
                            key={c.concept_id}
                            type="button"
                            onClick={() => {
                              setSelectedConcept(c);
                              setConceptCheckAnswer("");
                              setConceptCheckResult(null);
                            }}
                            style={{
                              width: "100%",
                              textAlign: "left",
                              padding: 12,
                              borderRadius: 8,
                              backgroundColor: active ? palette.accentSoft : palette.panel,
                              border: `1px solid ${active ? "rgba(139,92,246,0.45)" : palette.border}`,
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <span style={{ fontSize: 13, fontWeight: 600 }}>{c.title}</span>
                              {c.understood && <CheckCircle2 size={14} style={{ color: "#10b981" }} />}
                            </div>
                            <div style={{ fontSize: 11, fontFamily: "monospace", color: palette.muted, marginTop: 4 }}>
                              {c.where_used_in_repo?.file_path} ({c.where_used_in_repo?.line_range})
                            </div>
                          </button>
                        );
                      })}

                      {conceptsData.inferred_from_evidence?.length > 0 && (
                        <>
                          <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: "#fbbf24", marginTop: 6 }}>
                            Inferred from Source Evidence ({conceptsData.inferred_from_evidence.length})
                          </div>
                          {conceptsData.inferred_from_evidence.map((c) => (
                            <button
                              key={c.concept_id}
                              type="button"
                              onClick={() => {
                                setSelectedConcept(c);
                                setConceptCheckAnswer("");
                                setConceptCheckResult(null);
                              }}
                              style={{
                                width: "100%",
                                textAlign: "left",
                                padding: 12,
                                borderRadius: 8,
                                backgroundColor:
                                  selectedConcept?.concept_id === c.concept_id
                                    ? palette.accentSoft
                                    : palette.panel,
                                border: `1px solid ${palette.border}`,
                              }}
                            >
                              <div style={{ fontSize: 13, fontWeight: 600 }}>{c.title}</div>
                              <div style={{ fontSize: 11, color: "#fbbf24", marginTop: 2 }}>Inferred</div>
                            </button>
                          ))}
                        </>
                      )}

                      {conceptsData.recommended_next?.length > 0 && (
                        <>
                          <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", color: palette.muted, marginTop: 6 }}>
                            Recommended Next
                          </div>
                          {conceptsData.recommended_next.map((r) => (
                            <div
                              key={r.concept_id}
                              className="cv-ide-card"
                              style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}`, fontSize: 12 }}
                            >
                              <div style={{ fontWeight: 600 }}>{r.title}</div>
                              <div style={{ color: palette.muted, marginTop: 2 }}>{r.why_needed}</div>
                            </div>
                          ))}
                        </>
                      )}
                    </div>

                    {/* Right: 9-Part Deep Teaching Workspace */}
                    {selectedConcept && (
                      <div
                        className="cv-ide-card"
                        style={{
                          backgroundColor: palette.panel,
                          border: `1px solid ${palette.border}`,
                          display: "flex",
                          flexDirection: "column",
                          gap: 12,
                          fontSize: 12.5,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <h3 style={{ fontSize: 15, fontWeight: 600, margin: 0, color: "#a78bfa" }}>
                            {selectedConcept.title}
                          </h3>
                          {selectedConcept.understood && (
                            <span style={{ fontSize: 11, color: "#10b981", fontWeight: 600 }}>
                              Understood
                            </span>
                          )}
                        </div>

                        <div><strong>1. What is it?</strong><br />{selectedConcept.what_is_it}</div>
                        <div><strong>2. Why is it needed?</strong><br />{selectedConcept.why_needed}</div>
                        <div><strong>3. How does it work?</strong><br />{selectedConcept.how_it_works}</div>

                        <div>
                          <strong>4. Where used in {getRepoName(selectedRepo)}:</strong>{" "}
                          <button
                            type="button"
                            onClick={() => {
                              const f = repoFiles.find((rf) => rf.file_path === selectedConcept.where_used_in_repo?.file_path);
                              if (f) handleSelectFile(f, 1, true);
                            }}
                            style={{ fontFamily: "monospace", color: "#a78bfa", textDecoration: "underline" }}
                          >
                            {selectedConcept.where_used_in_repo?.file_path} ({selectedConcept.where_used_in_repo?.line_range})
                          </button>
                        </div>

                        <div>
                          <strong>5. Relevant Repository Source Code:</strong>
                          <pre style={{ margin: "6px 0 0", padding: 10, borderRadius: 6, backgroundColor: palette.bg, fontSize: 11.5, overflowX: "auto" }}>
                            <code>{selectedConcept.relevant_source_code}</code>
                          </pre>
                        </div>

                        <div>
                          <strong>6. Step-by-step explanation:</strong>
                          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                            {(selectedConcept.code_step_by_step || []).map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ul>
                        </div>

                        <div>
                          <strong>7. Simple independent example:</strong>
                          <pre style={{ margin: "6px 0 0", padding: 10, borderRadius: 6, backgroundColor: palette.bg, fontSize: 11.5, overflowX: "auto" }}>
                            <code>{selectedConcept.independent_example}</code>
                          </pre>
                        </div>

                        <div><strong>8. Alternative approaches:</strong><br />{selectedConcept.alternative_approaches}</div>

                        {/* 9. Knowledge Check */}
                        {selectedConcept.knowledge_check && (
                          <div style={{ padding: 10, borderRadius: 6, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, display: "flex", flexDirection: "column", gap: 8 }}>
                            <div><strong>9. Knowledge Check:</strong> {selectedConcept.knowledge_check.question}</div>
                            <textarea
                              rows={2}
                              value={conceptCheckAnswer}
                              onChange={(e) => setConceptCheckAnswer(e.target.value)}
                              placeholder="Answer to verify understanding..."
                              style={{ width: "100%", padding: 8, borderRadius: 5, fontSize: 12, backgroundColor: palette.bg, border: `1px solid ${palette.border}`, color: palette.text }}
                            />
                            <button
                              type="button"
                              onClick={handleSubmitConceptCheck}
                              disabled={conceptCheckBusy || !conceptCheckAnswer.trim()}
                              className="cv-ide-pill-btn"
                              style={{ backgroundColor: palette.accent, color: "#ffffff", alignSelf: "flex-start" }}
                            >
                              {conceptCheckBusy ? "Checking..." : "Verify Understanding"}
                            </button>
                            {conceptCheckResult && (
                              <div style={{ color: conceptCheckResult.passed ? "#34d399" : "#f87171", fontSize: 12 }}>
                                {conceptCheckResult.feedback}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 5. PRACTICE MODE: 5 HANDS-ON TYPES + SANDBOX / AI EVALUATION */}
            {workspaceMode === "practice" && (
              <div className="cv-ide-scroll" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div>
                    <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>
                      Hands-On Repository Practice
                    </h2>
                    <p style={{ fontSize: 12, marginTop: 3, color: palette.muted }}>
                      Grounded in {practiceData?.file_path || activeFilePath || getRepoName(selectedRepo)}.
                    </p>
                  </div>
                  <span
                    style={{
                      fontSize: 11,
                      padding: "3px 8px",
                      borderRadius: 5,
                      backgroundColor: palette.panelAlt,
                      border: `1px solid ${palette.border}`,
                      color: practiceData?.sandbox_healthy ? "#34d399" : "#fbbf24",
                    }}
                  >
                    {practiceData?.sandbox_healthy
                      ? "Isolated Sandbox Online"
                      : "Sandbox Offline — AI Teacher Review Mode"}
                  </span>
                </div>

                {practiceLoading ? (
                  <LoadingState message="Generating repository-grounded exercises..." />
                ) : exercises.length === 0 ? (
                  <div className="cv-ide-card" style={{ backgroundColor: palette.panel, border: `1px solid ${palette.border}`, fontSize: 12, color: palette.muted }}>
                    Select a code file in the Project Explorer to generate practice challenges.
                  </div>
                ) : (
                  <>
                    {/* Exercise Selector Pills */}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {exercises.map((ex, idx) => {
                        const active = idx === activeExerciseIdx;
                        return (
                          <button
                            key={ex.exercise_id}
                            type="button"
                            onClick={() => setActiveExerciseIdx(idx)}
                            className="cv-ide-pill-btn"
                            style={{
                              backgroundColor: active ? palette.accentSoft : palette.panelAlt,
                              border: `1px solid ${active ? "rgba(139,92,246,0.45)" : palette.border}`,
                              color: active ? (isDark ? "#e9d5ff" : "#5b21b6") : palette.muted,
                            }}
                          >
                            <span>{ex.type_label}</span>
                            {ex.completed && <CheckCircle2 size={12} style={{ color: "#10b981" }} />}
                          </button>
                        );
                      })}
                    </div>

                    {activeExercise && (
                      <div
                        className="cv-ide-card"
                        style={{
                          backgroundColor: palette.panel,
                          border: `1px solid ${palette.border}`,
                          display: "flex",
                          flexDirection: "column",
                          gap: 12,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <div>
                            <div style={{ fontSize: 11, color: "#a78bfa", fontWeight: 600 }}>
                              {activeExercise.type_label} • {activeExercise.difficulty}
                            </div>
                            <h3 style={{ fontSize: 15, fontWeight: 600, margin: "2px 0 0" }}>
                              {activeExercise.title}
                            </h3>
                          </div>
                          <span style={{ fontFamily: "monospace", fontSize: 11, color: palette.muted }}>
                            {activeExercise.language}
                          </span>
                        </div>

                        <p style={{ fontSize: 13, lineHeight: 1.6, margin: 0 }}>
                          {activeExercise.prompt}
                        </p>

                        {activeExercise.public_test_cases?.length > 0 && (
                          <div style={{ fontSize: 12, padding: 10, borderRadius: 6, backgroundColor: palette.panelAlt }}>
                            <strong>Public Test Cases:</strong>
                            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                              {activeExercise.public_test_cases.map((tc, i) => (
                                <li key={i}>
                                  <code>{tc.input}</code> → {tc.expected}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <textarea
                          rows={7}
                          value={exerciseAnswers[activeExercise.exercise_id] || ""}
                          onChange={(e) =>
                            setExerciseAnswers((prev) => ({
                              ...prev,
                              [activeExercise.exercise_id]: e.target.value,
                            }))
                          }
                          placeholder={
                            activeExercise.is_coding
                              ? `Write your ${activeExercise.language} code here...`
                              : "Write your detailed explanation here..."
                          }
                          style={{
                            width: "100%",
                            borderRadius: 6,
                            padding: 10,
                            fontSize: 12.5,
                            fontFamily: "monospace",
                            backgroundColor: palette.bg,
                            border: `1px solid ${palette.border}`,
                            color: palette.text,
                          }}
                        />

                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                          <button
                            type="button"
                            onClick={() => handleSubmitExercise(activeExercise)}
                            disabled={exerciseSubmitting}
                            className="cv-ide-pill-btn"
                            style={{ backgroundColor: palette.accent, color: "#ffffff" }}
                          >
                            <Play size={13} />
                            {exerciseSubmitting ? "Evaluating..." : "Run & Evaluate"}
                          </button>
                          {activeExercise.hint && (
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedHints((prev) => ({
                                  ...prev,
                                  [activeExercise.exercise_id]: !prev[activeExercise.exercise_id],
                                }))
                              }
                              className="cv-ide-pill-btn"
                              style={{ border: `1px solid ${palette.border}`, color: palette.muted }}
                            >
                              <Lightbulb size={13} />
                              {revealedHints[activeExercise.exercise_id] ? "Hide Hint" : "Show Hint"}
                            </button>
                          )}
                        </div>

                        {revealedHints[activeExercise.exercise_id] && activeExercise.hint && (
                          <div style={{ fontSize: 12, color: palette.muted }}>
                            Hint: {activeExercise.hint}
                          </div>
                        )}

                        {exerciseResults[activeExercise.exercise_id] && (
                          <div
                            style={{
                              padding: 12,
                              borderRadius: 6,
                              fontSize: 12,
                              backgroundColor: exerciseResults[activeExercise.exercise_id].passed
                                ? "rgba(16,185,129,0.12)"
                                : "rgba(239,68,68,0.12)",
                              border: `1px solid ${palette.border}`,
                              display: "flex",
                              flexDirection: "column",
                              gap: 6,
                            }}
                          >
                            <div style={{ fontWeight: 600 }}>
                              {exerciseResults[activeExercise.exercise_id].passed
                                ? "Passed"
                                : "Needs Revision"}{" "}
                              • {exerciseResults[activeExercise.exercise_id].sandbox_status}
                            </div>
                            {exerciseResults[activeExercise.exercise_id].compilation_error && (
                              <pre style={{ margin: 0, color: "#f87171" }}>
                                Compile Error: {exerciseResults[activeExercise.exercise_id].compilation_error}
                              </pre>
                            )}
                            {exerciseResults[activeExercise.exercise_id].runtime_error && (
                              <pre style={{ margin: 0, color: "#f87171" }}>
                                Runtime Error: {exerciseResults[activeExercise.exercise_id].runtime_error}
                              </pre>
                            )}
                            {exerciseResults[activeExercise.exercise_id].stdout && (
                              <pre style={{ margin: 0 }}>
                                Output: {exerciseResults[activeExercise.exercise_id].stdout}
                              </pre>
                            )}
                            <div>{exerciseResults[activeExercise.exercise_id].feedback}</div>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* G. COLLAPSIBLE BOTTOM PANEL */}
          {bottomOpen && (
            <>
              <div
                onMouseDown={startBottomResize}
                className="cv-ide-resizer-h"
                title="Resize Bottom Panel"
              />
              <section
                className="cv-ide-bottom"
                style={{
                  height: `${bottomHeight}px`,
                  backgroundColor: palette.panel,
                  borderTop: `1px solid ${palette.border}`,
                }}
                aria-label="Bottom Panel"
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "0 12px",
                    height: 32,
                    flexShrink: 0,
                    borderBottom: `1px solid ${palette.border}`,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    {BOTTOM_TABS.map((t) => {
                      const active = bottomTab === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setBottomTab(t.id)}
                          style={{
                            fontSize: 11.5,
                            fontWeight: 500,
                            height: 32,
                            borderBottom: active ? "2px solid #8b5cf6" : "2px solid transparent",
                            color: active ? palette.text : palette.muted,
                          }}
                        >
                          {t.label}
                          {t.id === "problems" && repoProblems.length > 0
                            ? ` (${repoProblems.length})`
                            : ""}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setBottomOpen(false)}
                    className="cv-ide-icon-btn"
                    style={{ color: palette.muted }}
                    aria-label="Close Bottom Panel"
                  >
                    <X size={13} />
                  </button>
                </div>

                <div
                  style={{
                    flex: 1,
                    overflowY: "auto",
                    padding: 12,
                    fontFamily: "monospace",
                    fontSize: 11.5,
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  {bottomTab === "terminal" && (
                    <>
                      <div style={{ color: palette.muted }}>
                        CareerVerse IDE Console — displays repository indexing, sandbox execution, and assessment diagnostics.
                      </div>
                      {terminalLogs.map((log, i) => (
                        <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                          <span style={{ color: palette.muted }}>[{log.time}]</span>
                          <span
                            style={{
                              color:
                                log.level === "error"
                                  ? "#f87171"
                                  : log.level === "success"
                                  ? "#34d399"
                                  : palette.text,
                            }}
                          >
                            {log.text}
                          </span>
                        </div>
                      ))}
                    </>
                  )}
                  {bottomTab === "output" && (
                    <div style={{ color: palette.muted }}>
                      {lessonData
                        ? `Guided 6-step lesson ready for ${activeFilePath} (${explanationLevel} level).`
                        : "Select a file to inspect lesson generation output."}
                    </div>
                  )}
                  {bottomTab === "problems" &&
                    (repoProblems.length === 0 ? (
                      <div style={{ color: "#34d399" }}>
                        No empty-file or indexing problems detected in {getRepoName(selectedRepo)}.
                      </div>
                    ) : (
                      repoProblems.map((p, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSelectFile(p.file, 1, true)}
                          style={{
                            width: "100%",
                            textAlign: "left",
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            padding: "2px 0",
                          }}
                        >
                          <AlertTriangle size={13} style={{ color: "#fbbf24", flexShrink: 0 }} />
                          <span style={{ color: "#fbbf24" }}>{p.file.file_path}:</span>
                          <span style={{ color: palette.muted }}>{p.message}</span>
                        </button>
                      ))
                    ))}
                  {bottomTab === "activity" &&
                    (activityLogs.length === 0 ? (
                      <div style={{ color: palette.muted }}>No activity recorded yet.</div>
                    ) : (
                      activityLogs.map((a, i) => (
                        <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ color: palette.muted }}>[{a.time}]</span>
                          <span>{a.text}</span>
                        </div>
                      ))
                    ))}
                </div>
              </section>
            </>
          )}
        </main>

        {/* F. RIGHT CYRA AI TUTOR PANEL */}
        {rightOpen && (
          <>
            <div
              onMouseDown={startHorizontalResize("right")}
              className="cv-ide-resizer-v"
              title="Resize Cyra AI Panel"
            />
            <aside
              className="cv-ide-cyra"
              style={{
                width: `${rightWidth}px`,
                backgroundColor: palette.panel,
                borderLeft: `1px solid ${palette.border}`,
              }}
              aria-label="Cyra AI Assistant"
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0 12px",
                  height: 36,
                  flexShrink: 0,
                  borderBottom: `1px solid ${palette.border}`,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Bot size={15} style={{ color: "#a78bfa" }} />
                  <span style={{ fontSize: 12, fontWeight: 600 }}>Cyra AI Teacher</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRightOpen(false)}
                  className="cv-ide-icon-btn"
                  style={{ color: palette.muted }}
                  aria-label="Close Cyra AI"
                >
                  <X size={13} />
                </button>
              </div>

              {activeFilePath && (
                <div
                  style={{
                    padding: "6px 12px",
                    fontSize: 11,
                    fontFamily: "monospace",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                    backgroundColor: palette.panelAlt,
                    borderBottom: `1px solid ${palette.border}`,
                    color: palette.muted,
                  }}
                >
                  {activeFilePath} • {explanationLevel} • Step {lessonStep + 1}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 6,
                  padding: "8px 12px",
                  flexShrink: 0,
                  borderBottom: `1px solid ${palette.border}`,
                }}
              >
                {[
                  "Explain this in simpler words",
                  "Explain line by line",
                  "What happens if I remove this?",
                  "Ask me a question",
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleSendChat(prompt)}
                    className="cv-ide-pill-btn"
                    style={{
                      backgroundColor: palette.panelAlt,
                      border: `1px solid ${palette.border}`,
                      color: palette.text,
                      fontSize: 11,
                    }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>

              <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                {chatMessages.map((m, idx) => (
                  <div
                    key={idx}
                    style={{
                      borderRadius: 6,
                      padding: 10,
                      fontSize: 12,
                      backgroundColor:
                        m.role === "user" ? palette.accentSoft : palette.panelAlt,
                      border: `1px solid ${
                        m.role === "user" ? "rgba(139,92,246,0.35)" : palette.border
                      }`,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                        marginBottom: 4,
                        color: m.role === "user" ? "#a78bfa" : palette.muted,
                      }}
                    >
                      {m.role === "user" ? "You" : "Cyra"}
                    </div>
                    {m.role === "user" ? (
                      <div style={{ whiteSpace: "pre-wrap" }}>{m.content}</div>
                    ) : (
                      <CyraMarkdownMessage
                        content={m.content}
                        isDark={isDark}
                        palette={palette}
                        knownFiles={repoFiles}
                        onOpenFileReference={(f, line) => handleSelectFile(f, line, true)}
                      />
                    )}
                  </div>
                ))}
                {chatLoading && (
                  <div style={{ fontSize: 12, fontStyle: "italic", color: palette.muted }}>
                    Cyra is analyzing {activeFilePath || "your repository"}...
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendChat();
                }}
                style={{
                  padding: 10,
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  borderTop: `1px solid ${palette.border}`,
                }}
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask Cyra about this code..."
                  style={{
                    flex: 1,
                    padding: "6px 10px",
                    borderRadius: 6,
                    fontSize: 12,
                    outline: "none",
                    backgroundColor: palette.bg,
                    border: `1px solid ${palette.border}`,
                    color: palette.text,
                  }}
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || chatLoading}
                  style={{
                    padding: 7,
                    borderRadius: 6,
                    backgroundColor: palette.accent,
                    color: "#ffffff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: !chatInput.trim() || chatLoading ? 0.5 : 1,
                  }}
                  aria-label="Send message"
                >
                  <Send size={13} />
                </button>
              </form>
            </aside>
          </>
        )}
      </div>

      {/* H. BOTTOM STATUS BAR */}
      <footer
        className="cv-ide-statusbar"
        style={{
          backgroundColor: palette.barBg,
          borderTop: `1px solid ${palette.border}`,
          color: palette.muted,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          <span style={{ fontWeight: 500, color: palette.text }}>
            {getRepoName(selectedRepo)}
          </span>
          {activeFilePath && (
            <span className="cv-ide-hide-sm" style={{ fontFamily: "monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {activeFilePath}
            </span>
          )}
          <button
            type="button"
            onClick={() => setBottomOpen((o) => !o)}
            style={{ textDecoration: "underline", whiteSpace: "nowrap" }}
          >
            {bottomOpen ? "Hide Panel" : "Terminal / Output"}
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12, fontFamily: "monospace", flexShrink: 0 }}>
          {activeFilePath && (
            <>
              <span className="cv-ide-hide-sm">
                Ln {cursorPos.line}, Col {cursorPos.col}
              </span>
              <span className="cv-ide-hide-sm" style={{ textTransform: "uppercase" }}>{monacoLang}</span>
            </>
          )}
          <span>{progressPct}% complete</span>
        </div>
      </footer>
    </div>
  );
}
