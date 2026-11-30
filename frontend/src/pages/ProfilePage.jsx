import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  Brain,
  CheckCircle2,
  Clock,
  Code2,
  ExternalLink,
  FileText,
  GitBranch,
  GraduationCap,
  History,
  Layers,
  LayoutDashboard,
  Mail,
  MapPin,
  Menu,
  Mic,
  Moon,
  PanelLeft,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  Trash2,
  UploadCloud,
  User,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { getApiError } from "../services/api";
import {
  clearProfileSnapshot,
  deleteResume,
  getCandidateKnowledgeGraph,
  getCertifications,
  getProfileSnapshot,
  getResumes,
  importGoogleDriveCert,
  parseResume,
  syncGithub,
  syncHackerRank,
  syncLeetCode,
  updateProfile,
  uploadCertificate,
  uploadResume,
} from "../services/careerService";
import { clearSkillIntelligenceCache, getSkillIntelligence } from "../services/skillIntelligenceService";
import { getActivityMetrics, recordActivity } from "../services/activityTracker";
import CyraMascot from "../components/CyraMascot";
import CareerVerseLogo from "../components/CareerVerseLogo";
import CyraAssistantDrawer from "../components/dashboard/CyraAssistantDrawer";
import ProfileKnowledgeGraph from "../components/profile/ProfileKnowledgeGraph";
import TechnicalIdentitySection from "../components/profile/TechnicalIdentitySection";
import { classifySkillDomain } from "../utils/skillTaxonomy";
import { SIDEBAR_PRIMARY, SIDEBAR_SECONDARY, useSidebarCollapsed } from "../utils/navigationConfig";
import "./DashboardReimagined.css";

const TECHNICAL_IDENTITY_CATEGORIES = [
  { key: "Programming Languages", match: ["Programming Languages"] },
  { key: "Frontend", match: ["Frontend Development"] },
  { key: "Backend", match: ["Backend Development", "System Design"] },
  { key: "Databases", match: ["Databases"] },
  { key: "AI and Machine Learning", match: ["AI and Machine Learning"] },
  { key: "Generative AI", match: ["Generative AI and RAG"] },
  { key: "Cloud and DevOps", match: ["Cloud and DevOps"] },
  { key: "Data Structures and Algorithms", match: ["Data Structures and Algorithms"] },
  { key: "Software Engineering", match: ["Software Engineering", "Tools and Frameworks"] },
  { key: "Human Skills", match: ["Technical and Human Skills"] },
];

const PREFS_STORAGE_KEY = "cv_profile_career_prefs_v1";
const AUTOSYNC_STORAGE_KEY = "cv_profile_autosync_v1";

function loadCareerPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : { interests: "", preferredRoles: "", careerGoals: "", customSkills: [] };
  } catch {
    return { interests: "", preferredRoles: "", careerGoals: "", customSkills: [] };
  }
}

export default function ProfilePage() {
  const { user: authUser } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, toggleSidebarCollapsed] = useSidebarCollapsed();
  const [cyraOpen, setCyraOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [profile, setProfile] = useState(null);
  const [resumes, setResumes] = useState([]);
  const [dbCerts, setDbCerts] = useState([]);
  const [skillIntel, setSkillIntel] = useState(null);
  const [knowledgeGraph, setKnowledgeGraph] = useState(null);
  const [selectedGraphSkillName, setSelectedGraphSkillName] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Resume upload state
  const fileInputRef = useRef(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [parsingStatus, setParsingStatus] = useState("");
  const [confirmDeleteResumeId, setConfirmDeleteResumeId] = useState(null);

  // Sync & Auto Sync state
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(() => {
    try { return localStorage.getItem(AUTOSYNC_STORAGE_KEY) === "true"; } catch { return false; }
  });
  const [syncingAll, setSyncingAll] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(() => {
    try { return localStorage.getItem("cv_last_profile_sync") || ""; } catch { return ""; }
  });
  const [sourceSyncState, setSourceSyncState] = useState({});

  // Modals: Connect Coding Account, Add Certificate, Edit Profile, Skill Detail
  const [connectModal, setConnectModal] = useState(null); // 'LeetCode' | 'HackerRank' | 'GitHub'
  const [connectUsername, setConnectUsername] = useState("");
  const [connecting, setConnecting] = useState(false);

  const [certModalOpen, setCertModalOpen] = useState(false);
  const [certName, setCertName] = useState("");
  const [certIssuer, setCertIssuer] = useState("");
  const [certDriveUrl, setCertDriveUrl] = useState("");
  const [certFile, setCertFile] = useState(null);
  const [certSaving, setCertSaving] = useState(false);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [careerPrefs, setCareerPrefs] = useState(loadCareerPrefs);
  const [newSkillInput, setNewSkillInput] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [selectedSkillDetail, setSelectedSkillDetail] = useState(null);
  const [activityMetrics, setActivityMetrics] = useState(() => getActivityMetrics());

  const loadAll = useCallback(async ({ force = false } = {}) => {
    setError("");
    try {
      const [snapRes, resumesRes, certsRes, intelRes, kgRes] = await Promise.allSettled([
        getProfileSnapshot({ force }),
        getResumes(),
        getCertifications(),
        getSkillIntelligence(null, { refresh: force }),
        getCandidateKnowledgeGraph(),
      ]);
      if (snapRes.status === "fulfilled") {
        setProfile(snapRes.value.unified);
        const basic = snapRes.value.basic || snapRes.value.unified?.user_profile || {};
        setEditForm({
          name: basic.name || "",
          email: basic.email || "",
          phone: basic.phone || "",
          college: basic.college || "",
          degree: basic.degree || "",
          graduation_year: basic.graduation_year || "",
          location: basic.location || "",
          bio: basic.bio || "",
        });
      }
      if (resumesRes.status === "fulfilled") {
        setResumes(Array.isArray(resumesRes.value) ? resumesRes.value : resumesRes.value ? [resumesRes.value] : []);
      }
      if (certsRes.status === "fulfilled") {
        setDbCerts(Array.isArray(certsRes.value) ? certsRes.value : []);
      }
      if (intelRes.status === "fulfilled" && intelRes.value) {
        setSkillIntel(intelRes.value);
      }
      if (kgRes.status === "fulfilled" && kgRes.value) {
        setKnowledgeGraph(kgRes.value);
      }
      setActivityMetrics(getActivityMetrics());
    } catch (err) {
      setError(getApiError(err, "Unable to load profile management data."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleToggleAutoSync = () => {
    const next = !autoSyncEnabled;
    setAutoSyncEnabled(next);
    try { localStorage.setItem(AUTOSYNC_STORAGE_KEY, String(next)); } catch {}
    if (next) {
      handleSyncAll();
    }
  };

  const handleSyncAll = useCallback(async () => {
    if (syncingAll) return;
    setSyncingAll(true);
    setSourceSyncState({ Resume: "syncing", GitHub: "syncing", LeetCode: "syncing", HackerRank: "syncing", Certificates: "syncing" });
    try {
      const ghUser = profile?.github_summary?.username;
      const lcUser = profile?.leetcode_summary?.username;
      const hrUser = profile?.hackerrank_summary?.username;

      if (ghUser) await syncGithub(ghUser).catch(() => {});
      setSourceSyncState((s) => ({ ...s, GitHub: ghUser ? "synced" : "idle" }));

      if (lcUser) await syncLeetCode(lcUser).catch(() => {});
      setSourceSyncState((s) => ({ ...s, LeetCode: lcUser ? "synced" : "idle" }));

      if (hrUser) await syncHackerRank(hrUser).catch(() => {});
      setSourceSyncState((s) => ({ ...s, HackerRank: hrUser ? "synced" : "idle" }));

      clearProfileSnapshot();
      clearSkillIntelligenceCache();
      await loadAll({ force: true });

      const ts = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      setLastSyncedAt(ts);
      try { localStorage.setItem("cv_last_profile_sync", ts); } catch {}
      setSourceSyncState({ Resume: "synced", GitHub: ghUser ? "synced" : "idle", LeetCode: lcUser ? "synced" : "idle", HackerRank: hrUser ? "synced" : "idle", Certificates: "synced" });
      recordActivity({ type: "skill", title: "Synchronized Career Profile & Knowledge Graph", detail: "Refreshed connected sources" });
      setActivityMetrics(getActivityMetrics());
    } finally {
      setSyncingAll(false);
    }
  }, [syncingAll, profile, loadAll]);

  const handleResumeUpload = async (file) => {
    if (!file) return;
    setUploadingResume(true);
    setUploadProgress(25);
    setParsingStatus("Uploading resume…");
    setError("");
    setNotice("");
    try {
      const uploaded = await uploadResume(file);
      setUploadProgress(65);
      setParsingStatus("Parsing skills, experience & projects…");
      if (uploaded?.id) {
        await parseResume(uploaded.id).catch(() => {});
      }
      setUploadProgress(100);
      setParsingStatus("Analysis complete");
      clearProfileSnapshot();
      clearSkillIntelligenceCache();
      recordActivity({ type: "skill", title: "Resume Uploaded & Analyzed", detail: file.name });
      await loadAll({ force: true });
      setNotice(`Resume "${file.name}" uploaded and analyzed.`);
    } catch (err) {
      setError(getApiError(err, "Resume upload failed. Backend accepts PDF files."));
      setParsingStatus("Failed");
    } finally {
      setUploadingResume(false);
    }
  };

  const handleDeleteResume = async (resumeId) => {
    try {
      await deleteResume(resumeId);
      setConfirmDeleteResumeId(null);
      clearProfileSnapshot();
      clearSkillIntelligenceCache();
      await loadAll({ force: true });
      setNotice("Resume removed from your profile.");
    } catch (err) {
      setError(getApiError(err, "Unable to remove resume."));
    }
  };

  const handleConnectSubmit = async (e) => {
    e.preventDefault();
    if (!connectUsername.trim() || !connectModal) return;
    setConnecting(true);
    setError("");
    try {
      if (connectModal === "LeetCode") await syncLeetCode(connectUsername.trim());
      else if (connectModal === "HackerRank") await syncHackerRank(connectUsername.trim());
      else if (connectModal === "GitHub") await syncGithub(connectUsername.trim());

      clearProfileSnapshot();
      clearSkillIntelligenceCache();
      recordActivity({ type: "dsa", title: `Connected ${connectModal} (${connectUsername.trim()})`, detail: "Synced profile telemetry" });
      await loadAll({ force: true });
      setConnectModal(null);
      setConnectUsername("");
      setNotice(`${connectModal} connected and synchronized.`);
    } catch (err) {
      setError(getApiError(err, `Could not connect ${connectModal}. Verify the username and try again.`));
    } finally {
      setConnecting(false);
    }
  };

  const handleSaveCertificate = async (e) => {
    e.preventDefault();
    setCertSaving(true);
    setError("");
    try {
      if (certFile) {
        await uploadCertificate(certFile);
      } else if (certDriveUrl.trim()) {
        await importGoogleDriveCert(certDriveUrl.trim(), certName.trim() || "Certificate.pdf");
      } else {
        setError("Please upload a certificate file or provide a Google Drive credential URL.");
        setCertSaving(false);
        return;
      }
      clearProfileSnapshot();
      clearSkillIntelligenceCache();
      recordActivity({ type: "cert", title: `Added Certificate: ${certName.trim() || "Credential"}`, detail: certIssuer.trim() || "Verified" });
      await loadAll({ force: true });
      setCertModalOpen(false);
      setCertName("");
      setCertIssuer("");
      setCertDriveUrl("");
      setCertFile(null);
      setNotice("Certificate added to your profile.");
    } catch (err) {
      setError(getApiError(err, "Unable to add certificate."));
    } finally {
      setCertSaving(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!editForm.name?.trim() || !editForm.email?.trim()) {
      setError("Full name and email are required.");
      return;
    }
    setSavingProfile(true);
    setError("");
    try {
      const payload = {
        ...editForm,
        graduation_year: editForm.graduation_year ? Number(editForm.graduation_year) : null,
      };
      await updateProfile(payload);
      try { localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(careerPrefs)); } catch {}
      clearProfileSnapshot();
      recordActivity({ type: "skill", title: "Updated Candidate Profile", detail: payload.name });
      await loadAll({ force: true });
      setEditModalOpen(false);
      setNotice("Profile summary updated.");
    } catch (err) {
      setError(getApiError(err, "Unable to save profile changes."));
    } finally {
      setSavingProfile(false);
    }
  };

  const userProfile = profile?.user_profile || {};
  const displayName = userProfile.name || authUser?.name || authUser?.email?.split("@")[0] || "Candidate";
  const firstName = displayName.split(" ")[0];
  const userInitial = displayName.trim().charAt(0).toUpperCase();

  const lcSummary = profile?.leetcode_summary || {};
  const hrSummary = profile?.hackerrank_summary || {};
  const ghSummary = profile?.github_summary || {};
  const latestResume = resumes[0] || null;
  const extractedSkills = profile?.unified_skills || [];
  const projects = profile?.projects || [];
  const experience = profile?.experience || [];
  const educationList = profile?.education || [];

  const certifications = useMemo(() => {
    const fromSummary = profile?.certifications_summary?.items || [];
    const map = new Map();
    dbCerts.forEach((c) => {
      const k = (c.certification_name || c.name || "").toLowerCase().trim();
      if (k) map.set(k, c);
    });
    fromSummary.forEach((c) => {
      const k = (c.certification_name || c.name || "").toLowerCase().trim();
      if (k && !map.has(k)) map.set(k, c);
    });
    return Array.from(map.values());
  }, [profile, dbCerts]);

  // Unified skill list for Knowledge Graph & Technical Identity
  const allTechnicalSkills = useMemo(() => {
    const intelSkills = Array.isArray(skillIntel?.skills) ? skillIntel.skills : [];
    if (intelSkills.length > 0) return intelSkills;
    return extractedSkills.map((s) => {
      const name = typeof s === "string" ? s : s.name || s.skill;
      return {
        name,
        category: classifySkillDomain(name),
        proficiency: null,
        confidence: "Insufficient evidence",
        evidence_count: 0,
        sources: [],
        status: "unverified",
      };
    });
  }, [skillIntel, extractedSkills]);

  // Real Completeness Breakdown (8 sections)
  const completenessBreakdown = useMemo(() => {
    const items = [
      { label: "Personal Information", done: Boolean(userProfile.name && userProfile.email && userProfile.location), action: () => setEditModalOpen(true), actionLabel: "Complete" },
      { label: "Resume", done: resumes.length > 0, action: () => fileInputRef.current?.click(), actionLabel: "Upload" },
      { label: "Education", done: Boolean(userProfile.degree || userProfile.college || educationList.length > 0), action: () => setEditModalOpen(true), actionLabel: "Add" },
      { label: "Technical Skills", done: extractedSkills.length > 0 || (careerPrefs.customSkills?.length || 0) > 0, action: () => setEditModalOpen(true), actionLabel: "Add" },
      { label: "Projects", done: projects.length > 0, action: () => setConnectModal("GitHub"), actionLabel: "Connect GitHub" },
      { label: "Coding Profiles", done: Boolean(lcSummary.connected || hrSummary.connected), action: () => setConnectModal("LeetCode"), actionLabel: "Connect" },
      { label: "Certificates", done: certifications.length > 0, action: () => setCertModalOpen(true), actionLabel: "Add" },
      { label: "Career Preferences", done: Boolean(careerPrefs.preferredRoles || careerPrefs.interests || careerPrefs.careerGoals), action: () => setEditModalOpen(true), actionLabel: "Set" },
    ];
    const doneCount = items.filter((i) => i.done).length;
    return { pct: Math.round((doneCount / items.length) * 100), items };
  }, [userProfile, resumes.length, educationList.length, extractedSkills.length, careerPrefs, projects.length, lcSummary.connected, hrSummary.connected, certifications.length]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return [
      ...SIDEBAR_PRIMARY.map((i) => ({ label: i.label, sub: "Workspace", to: i.href })),
      ...allTechnicalSkills.slice(0, 10).map((s) => ({ label: s.name, sub: s.category, onClick: () => setSelectedSkillDetail(s) })),
    ].filter((r) => r.label.toLowerCase().includes(q)).slice(0, 6);
  }, [searchQuery, allTechnicalSkills]);

  return (
    <div className="cvd-shell" data-testid="profile-management-page">
      {/* ── SECTION A: DEEP NAVY SIDEBAR ────────────────────────────────── */}
      <aside className={`cvd-sidebar ${sidebarCollapsed ? "collapsed" : ""} ${mobileSidebarOpen ? "open" : ""}`} aria-label="Profile Sidebar">
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <Link to="/dashboard" className="cvd-brand">
              <CareerVerseLogo size={32} />
              <span>CareerVerse AI</span>
            </Link>
            <button
              type="button"
              className="cvd-sidebar-toggle-btn"
              data-testid="sidebar-collapse-btn"
              onClick={() => (mobileSidebarOpen ? setMobileSidebarOpen(false) : toggleSidebarCollapsed())}
              aria-label="Collapse sidebar"
              title="Toggle sidebar"
            >
              <PanelLeft size={16} />
            </button>
          </div>

          <nav className="cvd-nav-list">
            {SIDEBAR_PRIMARY.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink key={item.label} to={item.href} className={({ isActive }) => `cvd-nav-item ${isActive ? "active" : ""}`}>
                  <Icon size={17} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="cvd-nav-divider" />

          <nav className="cvd-nav-list">
            {SIDEBAR_SECONDARY.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink key={item.label} to={item.href} className={({ isActive }) => `cvd-nav-item ${isActive ? "active" : ""}`}>
                  <Icon size={17} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="cvd-cyra-card">
          <CyraMascot size={76} style={{ margin: "0 auto", display: "block" }} />
          <h4>Meet Cyra</h4>
          <p>Your AI Career Companion</p>
          <button type="button" className="cvd-cyra-btn" onClick={() => setCyraOpen(true)}>
            Chat with Cyra <ArrowRight size={13} />
          </button>
        </div>
      </aside>

      {/* ── MAIN WORKSPACE ──────────────────────────────────────────────── */}
      <div className="cvd-main">
        {/* TOP HEADER */}
        <header className="cvd-topbar">
          <div className="cvd-topbar-left">
            {sidebarCollapsed && (
              <button
                type="button"
                className="cvd-topbar-toggle-btn"
                data-testid="sidebar-expand-btn"
                onClick={toggleSidebarCollapsed}
                aria-label="Open sidebar"
                title="Open sidebar"
              >
                <PanelLeft size={16} />
              </button>
            )}
            <button type="button" className="cvd-mobile-menu-btn" onClick={() => setMobileSidebarOpen(true)} aria-label="Open Navigation">
              <Menu size={18} />
            </button>
            <h1 className="cvd-page-title">Profile Management</h1>
          </div>

          <div className="cvd-search-wrap">
            <Search size={15} color="var(--cvd-text-muted)" style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)" }} />
            <input
              type="text"
              className="cvd-search-input"
              placeholder="Search anything (skills, roles, interviews...)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchResults.length > 0 && (
              <div className="cvd-search-dropdown">
                {searchResults.map((res, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      if (res.onClick) res.onClick();
                      else if (res.to) navigate(res.to);
                    }}
                    style={{ width: "100%", textAlign: "left", padding: "8px 10px", border: "none", borderRadius: "8px", background: "transparent", color: "var(--cvd-text)", cursor: "pointer", display: "flex", justifyContent: "space-between", fontSize: "0.82rem" }}
                  >
                    <strong>{res.label}</strong>
                    <span style={{ color: "var(--cvd-text-muted)", fontSize: "0.74rem" }}>{res.sub}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="cvd-topbar-actions">
            <button type="button" data-testid="global-theme-toggle" onClick={toggleTheme} className="cvd-icon-btn" aria-label="Toggle Light/Dark Mode">
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button type="button" onClick={() => setNotifOpen(!notifOpen)} className="cvd-icon-btn" aria-label="Notifications">
              <Bell size={16} />
            </button>
            {notifOpen && (
              <div style={{ position: "absolute", top: 44, right: 44, width: 260, background: "var(--cvd-surface)", border: "1px solid var(--cvd-border-strong)", borderRadius: "12px", padding: "12px", boxShadow: "var(--cvd-shadow-md)", zIndex: 50, fontSize: "0.8rem" }}>
                <strong>Profile Status</strong>
                <div style={{ color: "var(--cvd-text-secondary)", marginTop: 4 }}>Profile completeness: {completenessBreakdown.pct}%</div>
              </div>
            )}
            <div className="cvd-avatar-btn" title={displayName}>{userInitial}</div>
          </div>
        </header>

        <main className="cvd-content">
          {error && (
            <div style={{ padding: "12px 16px", borderRadius: "10px", background: "rgba(239, 68, 68, 0.12)", border: "1px solid rgba(239, 68, 68, 0.3)", color: "#ef4444", fontSize: "0.85rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>{error}</span>
              <button type="button" onClick={() => setError("")} style={{ background: "none", border: "none", color: "inherit", cursor: "pointer" }}><X size={15} /></button>
            </div>
          )}
          {notice && (
            <div style={{ padding: "12px 16px", borderRadius: "10px", background: "rgba(16, 185, 129, 0.12)", border: "1px solid rgba(16, 185, 129, 0.3)", color: "#10b981", fontSize: "0.85rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice("")} style={{ background: "none", border: "none", color: "inherit", cursor: "pointer" }}><X size={15} /></button>
            </div>
          )}

          {/* ── SECTION 2: RESUME MANAGEMENT HERO CARD ──────────────────── */}
          <section
            className="cvd-welcome"
            style={{ padding: "24px 28px" }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files?.[0]) handleResumeUpload(e.dataTransfer.files[0]);
            }}
            data-testid="resume-hero-card"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.doc,.docx"
              style={{ display: "none" }}
              onChange={(e) => e.target.files?.[0] && handleResumeUpload(e.target.files[0])}
            />

            <div style={{ display: "flex", alignItems: "center", gap: "24px", flexWrap: "wrap", flex: 1 }}>
              {/* Resume Illustration */}
              <svg width="96" height="106" viewBox="0 0 96 106" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
                <rect x="10" y="6" width="76" height="94" rx="12" fill="var(--cvd-surface)" stroke="var(--cvd-blue)" strokeWidth="2" />
                <circle cx="32" cy="30" r="10" fill="rgba(99,102,241,0.18)" />
                <circle cx="32" cy="28" r="4" fill="#4f46e5" />
                <rect x="48" y="24" width="26" height="5" rx="2.5" fill="#6366f1" />
                <rect x="48" y="33" width="20" height="4" rx="2" fill="#cbd5e1" />
                <rect x="22" y="52" width="52" height="5" rx="2.5" fill="#cbd5e1" />
                <rect x="22" y="63" width="44" height="5" rx="2.5" fill="#cbd5e1" />
                <rect x="22" y="74" width="48" height="5" rx="2.5" fill="#cbd5e1" />
              </svg>

              <div style={{ flex: 1, minWidth: 260 }}>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.45rem", fontWeight: 800 }}>Build Your Career Profile</h2>
                <p style={{ margin: "0 0 14px", fontSize: "0.9rem", color: "var(--cvd-text-secondary)", maxWidth: 620 }}>
                  Upload your resume, connect your accounts, and keep your profile updated to receive personalized career insights.
                </p>

                <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingResume}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "10px 20px",
                      borderRadius: "10px",
                      border: "none",
                      background: "linear-gradient(90deg, #4f46e5, #7c3aed)",
                      color: "#ffffff",
                      fontWeight: 700,
                      fontSize: "0.88rem",
                      cursor: "pointer",
                    }}
                  >
                    <UploadCloud size={17} />
                    {uploadingResume ? "Uploading…" : latestResume ? "Replace Resume" : "Upload Resume"}
                  </button>
                  <span style={{ fontSize: "0.78rem", color: "var(--cvd-text-muted)" }}>
                    Drag &amp; drop or browse • PDF supported (backend limit: PDF)
                  </span>
                </div>

                {uploadingResume && (
                  <div style={{ marginTop: "10px", maxWidth: 360 }}>
                    <div style={{ fontSize: "0.75rem", color: "var(--cvd-blue)", marginBottom: 4 }}>{parsingStatus}</div>
                    <div style={{ height: 6, borderRadius: 999, background: "var(--cvd-border-strong)", overflow: "hidden" }}>
                      <div style={{ width: `${uploadProgress}%`, height: "100%", background: "linear-gradient(90deg, #2563eb, #7c3aed)" }} />
                    </div>
                  </div>
                )}

                {latestResume && (
                  <div style={{ marginTop: "14px", padding: "12px 14px", borderRadius: "10px", background: "var(--cvd-surface)", border: "1px solid var(--cvd-border)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                    <div style={{ fontSize: "0.82rem" }}>
                      <strong style={{ color: "var(--cvd-text)" }}>{latestResume.file_name || latestResume.filename || "Uploaded Resume.pdf"}</strong>
                      <div style={{ fontSize: "0.74rem", color: "var(--cvd-text-muted)" }}>
                        Skills: {extractedSkills.length} • Experience: {experience.length} • Education: {educationList.length} • Projects: {projects.length} • Status: {profile?.resume_summary?.parsed ? "Analyzed" : "Uploaded"}
                      </div>
                    </div>
                    {confirmDeleteResumeId === latestResume.id ? (
                      <div style={{ display: "flex", gap: "6px" }}>
                        <button type="button" onClick={() => handleDeleteResume(latestResume.id)} style={{ padding: "5px 10px", borderRadius: "6px", border: "none", background: "#ef4444", color: "#fff", fontSize: "0.75rem", fontWeight: 700, cursor: "pointer" }}>
                          Confirm Remove
                        </button>
                        <button type="button" onClick={() => setConfirmDeleteResumeId(null)} style={{ padding: "5px 10px", borderRadius: "6px", border: "1px solid var(--cvd-border)", background: "transparent", color: "var(--cvd-text)", fontSize: "0.75rem", cursor: "pointer" }}>
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button type="button" onClick={() => setConfirmDeleteResumeId(latestResume.id)} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 10px", borderRadius: "7px", border: "1px solid var(--cvd-border-strong)", background: "transparent", color: "#ef4444", fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}>
                        <Trash2 size={13} /> Remove Resume
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* ── SECTION 3: CONNECTED CODING PROFILES & CERTIFICATES (3 CARDS) ─ */}
          <section className="cvd-perf-grid" data-testid="coding-certs-cards">
            {/* Card 1: LeetCode */}
            <div className="cvd-card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "12px" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span style={{ width: 34, height: 34, borderRadius: "9px", background: "rgba(245, 158, 11, 0.14)", color: "#d97706", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                      <Code2 size={18} />
                    </span>
                    <strong style={{ fontSize: "1rem" }}>LeetCode</strong>
                  </div>
                  {lcSummary.connected && (
                    <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "#10b981" }}>@{lcSummary.username}</span>
                  )}
                </div>
                {lcSummary.connected ? (
                  <div style={{ fontSize: "0.82rem", color: "var(--cvd-text-secondary)", display: "flex", flexDirection: "column", gap: "4px" }}>
                    <div><strong>{lcSummary.total_solved ?? 0}</strong> problems solved (E: {lcSummary.easy_solved ?? 0} / M: {lcSummary.medium_solved ?? 0} / H: {lcSummary.hard_solved ?? 0})</div>
                    <div>Streak: {lcSummary.streak ?? 0}d • Last synced: {lastSyncedAt || "Recently"}</div>
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--cvd-text-muted)" }}>
                    Connect to sync your coding activity, problem stats and streak.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => { setConnectUsername(lcSummary.username || ""); setConnectModal("LeetCode"); }}
                style={{ width: "100%", padding: "8px 12px", borderRadius: "999px", border: "1px solid var(--cvd-border-strong)", background: "var(--cvd-surface-subtle)", color: "var(--cvd-text)", fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}
              >
                {lcSummary.connected ? "Sync LeetCode" : "Connect"}
              </button>
            </div>

            {/* Card 2: HackerRank */}
            <div className="cvd-card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "12px" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span style={{ width: 34, height: 34, borderRadius: "9px", background: "rgba(16, 185, 129, 0.14)", color: "#10b981", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                      <Layers size={18} />
                    </span>
                    <strong style={{ fontSize: "1rem" }}>HackerRank</strong>
                  </div>
                  {hrSummary.connected && (
                    <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "#10b981" }}>@{hrSummary.username}</span>
                  )}
                </div>
                {hrSummary.connected ? (
                  <div style={{ fontSize: "0.82rem", color: "var(--cvd-text-secondary)", display: "flex", flexDirection: "column", gap: "4px" }}>
                    <div><strong>{hrSummary.total_solved ?? 0}</strong> solved • Badges: {hrSummary.badges?.length ?? 0}</div>
                    <div>Last synced: {lastSyncedAt || "Recently"}</div>
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--cvd-text-muted)" }}>
                    Sync your coding profile, badges and contest performance.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => { setConnectUsername(hrSummary.username || ""); setConnectModal("HackerRank"); }}
                style={{ width: "100%", padding: "8px 12px", borderRadius: "999px", border: "1px solid var(--cvd-border-strong)", background: "var(--cvd-surface-subtle)", color: "var(--cvd-text)", fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}
              >
                {hrSummary.connected ? "Sync HackerRank" : "Connect"}
              </button>
            </div>

            {/* Card 3: Certificates */}
            <div className="cvd-card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "12px" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span style={{ width: 34, height: 34, borderRadius: "9px", background: "var(--cvd-accent-soft)", color: "var(--cvd-violet)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                      <Award size={18} />
                    </span>
                    <strong style={{ fontSize: "1rem" }}>Certificates</strong>
                  </div>
                  <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--cvd-text-muted)" }}>{certifications.length} added</span>
                </div>
                {certifications.length > 0 ? (
                  <div style={{ fontSize: "0.8rem", color: "var(--cvd-text-secondary)" }}>
                    Latest: <strong>{certifications[0].certification_name || certifications[0].name}</strong>
                    {certifications[0].issuing_organization ? ` (${certifications[0].issuing_organization})` : ""}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--cvd-text-muted)" }}>
                    Add your certifications to enhance your profile and recommendations.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCertModalOpen(true)}
                style={{ width: "100%", padding: "8px 12px", borderRadius: "999px", border: "1px solid var(--cvd-border-strong)", background: "var(--cvd-surface-subtle)", color: "var(--cvd-text)", fontSize: "0.82rem", fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}
              >
                <Plus size={14} /> Add Certificates
              </button>
            </div>
          </section>

          {/* ── SECTION 4: AUTOMATIC SYNC CARD ──────────────────────────── */}
          <section className="cvd-card" data-testid="automatic-sync-card">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "14px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <span style={{ width: 38, height: 38, borderRadius: "10px", background: "var(--cvd-accent-soft)", color: "var(--cvd-blue)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                  <RefreshCw size={18} className={syncingAll ? "animate-spin" : ""} />
                </span>
                <div>
                  <h3 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 800 }}>Automatic Sync</h3>
                  <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--cvd-text-muted)" }}>
                    Keep your profile, skills and knowledge graph up to date{lastSyncedAt ? ` • Last synced at ${lastSyncedAt}` : ""}.
                  </p>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={handleSyncAll}
                  disabled={syncingAll}
                  style={{ padding: "7px 14px", borderRadius: "8px", border: "1px solid var(--cvd-border-strong)", background: "var(--cvd-surface-subtle)", color: "var(--cvd-text)", fontSize: "0.78rem", fontWeight: 700, cursor: "pointer" }}
                >
                  {syncingAll ? "Syncing…" : "Sync Now"}
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={autoSyncEnabled}
                  onClick={handleToggleAutoSync}
                  style={{ display: "inline-flex", alignItems: "center", gap: "8px", background: "transparent", border: "none", cursor: "pointer", color: "var(--cvd-text)", fontSize: "0.82rem", fontWeight: 700 }}
                >
                  <span style={{ width: 42, height: 22, borderRadius: 999, background: autoSyncEnabled ? "#4f46e5" : "var(--cvd-border-strong)", position: "relative", transition: "background 0.2s" }}>
                    <span style={{ position: "absolute", top: 3, left: autoSyncEnabled ? 22 : 3, width: 16, height: 16, borderRadius: "50%", background: "#ffffff", transition: "left 0.2s" }} />
                  </span>
                  <span>{autoSyncEnabled ? "Auto Sync Enabled" : "Auto Sync Off"}</span>
                </button>
              </div>
            </div>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "12px", paddingTop: "12px", borderTop: "1px solid var(--cvd-border)", fontSize: "0.75rem" }}>
              {[
                { name: "Resume", ok: resumes.length > 0 },
                { name: "GitHub", ok: ghSummary.connected },
                { name: "LeetCode", ok: lcSummary.connected },
                { name: "HackerRank", ok: hrSummary.connected },
                { name: "Certificates", ok: certifications.length > 0 },
              ].map((src) => {
                const st = sourceSyncState[src.name];
                return (
                  <span key={src.name} style={{ padding: "4px 10px", borderRadius: "999px", background: "var(--cvd-surface-subtle)", border: "1px solid var(--cvd-border)", color: st === "syncing" ? "var(--cvd-blue)" : src.ok ? "#10b981" : "var(--cvd-text-muted)", fontWeight: 600 }}>
                    {src.name}: {st === "syncing" ? "Syncing…" : src.ok ? "Connected" : "Not connected"}
                  </span>
                );
              })}
            </div>
          </section>

          {/* ── SECTION 5: FULL-WIDTH KNOWLEDGE GRAPH ──────────────────────── */}
          <div id="profile-knowledge-graph-anchor">
            <ProfileKnowledgeGraph
              candidateName={displayName}
              graphData={knowledgeGraph}
              skills={allTechnicalSkills}
              selectedSkillName={selectedGraphSkillName}
              onSelectSkillName={setSelectedGraphSkillName}
              onRefreshGraph={() => loadAll({ force: true })}
              refreshing={loading}
            />
          </div>

          {/* ── SECTION 6: PROFILE SUMMARY (CANDIDATE DOSSIER) ───────────── */}
          <section
            className="cvd-card"
            data-testid="profile-summary-card"
            style={{
              position: "relative",
              overflow: "hidden",
              background:
                theme === "dark"
                  ? "linear-gradient(135deg, rgba(30, 27, 75, 0.45) 0%, var(--cvd-surface, #0f172a) 52%, rgba(15, 23, 42, 0.95) 100%)"
                  : "linear-gradient(135deg, rgba(99, 102, 241, 0.06) 0%, var(--cvd-surface, #ffffff) 52%, #f8fafc 100%)",
              border:
                theme === "dark"
                  ? "1px solid rgba(99, 102, 241, 0.28)"
                  : "1px solid rgba(99, 102, 241, 0.22)",
            }}
          >
            {/* Top Identity Banner */}
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "16px",
                paddingBottom: "18px",
                borderBottom: "1px solid var(--cvd-border)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "16px", minWidth: 0 }}>
                <div
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: "18px",
                    background: "linear-gradient(135deg, #6366f1 0%, #8b5cf6 55%, #06b6d4 100%)",
                    padding: 2,
                    boxShadow:
                      theme === "dark"
                        ? "0 10px 24px -8px rgba(99, 102, 241, 0.65)"
                        : "0 10px 20px -8px rgba(99, 102, 241, 0.35)",
                    flexShrink: 0,
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      borderRadius: "16px",
                      background: theme === "dark" ? "#0b1120" : "#ffffff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "1.15rem",
                      fontWeight: 900,
                      color: theme === "dark" ? "#e0e7ff" : "#4338ca",
                      letterSpacing: "0.04em",
                    }}
                  >
                    {(userProfile.name || "DK")
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((w) => w[0]?.toUpperCase())
                      .join("") || "U"}
                  </div>
                </div>

                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    <h3 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 800, color: "var(--cvd-text)" }}>
                      {userProfile.name || "Candidate Profile"}
                    </h3>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "3px 10px",
                        borderRadius: 999,
                        background: theme === "dark" ? "rgba(16, 185, 129, 0.14)" : "rgba(16, 185, 129, 0.1)",
                        border: "1px solid rgba(16, 185, 129, 0.35)",
                        color: theme === "dark" ? "#34d399" : "#047857",
                        fontSize: "0.72rem",
                        fontWeight: 700,
                      }}
                    >
                      <ShieldCheck size={12} />
                      {[resumes.length > 0, ghSummary.connected, lcSummary.connected, hrSummary.connected, certifications.length > 0].filter(Boolean).length}/5 Sources Active
                    </span>
                  </div>

                  <div style={{ marginTop: 4, fontSize: "0.86rem", fontWeight: 600, color: theme === "dark" ? "#a5b4fc" : "#4f46e5" }}>
                    {careerPrefs.careerGoals || userProfile.bio || "Aspiring Software & AI Engineer"}
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px", marginTop: 8, fontSize: "0.77rem", color: "var(--cvd-text-muted)" }}>
                    {(userProfile.email || authUser?.email) && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <Mail size={13} color={theme === "dark" ? "#818cf8" : "#4f46e5"} />
                        {userProfile.email || authUser?.email}
                      </span>
                    )}
                    {userProfile.phone && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <Phone size={13} color={theme === "dark" ? "#38bdf8" : "#0284c7"} />
                        {userProfile.phone}
                      </span>
                    )}
                    {userProfile.location && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <MapPin size={13} color={theme === "dark" ? "#34d399" : "#059669"} />
                        {userProfile.location}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                data-testid="edit-profile-btn"
                onClick={() => setEditModalOpen(true)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 14px",
                  borderRadius: "10px",
                  border: theme === "dark" ? "1px solid rgba(129, 140, 248, 0.45)" : "1px solid rgba(79, 70, 229, 0.3)",
                  background: theme === "dark" ? "rgba(99, 102, 241, 0.16)" : "rgba(79, 70, 229, 0.08)",
                  color: theme === "dark" ? "#e0e7ff" : "#4338ca",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                <Pencil size={13} /> Edit Profile
              </button>
            </div>

            {/* Bento Detail Grid: Academic + Career Focus + Platform Footprint */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                gap: "12px",
                marginTop: "16px",
              }}
            >
              {/* Academic Anchor */}
              <div
                style={{
                  padding: "13px 14px",
                  borderRadius: "12px",
                  border: "1px solid var(--cvd-border)",
                  background: theme === "dark" ? "rgba(15, 23, 42, 0.55)" : "var(--cvd-surface-subtle, #f8fafc)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: "0.72rem", fontWeight: 700, color: theme === "dark" ? "#38bdf8" : "#0284c7", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  <GraduationCap size={14} /> Education
                </div>
                <div style={{ marginTop: 6, fontSize: "0.86rem", fontWeight: 700, color: "var(--cvd-text)", lineHeight: 1.4 }}>
                  {userProfile.degree || userProfile.college
                    ? `${userProfile.degree || ""}${userProfile.college ? ` • ${userProfile.college}` : ""}${userProfile.graduation_year ? ` (${userProfile.graduation_year})` : ""}`.trim()
                    : "Add your degree & institution"}
                </div>
              </div>

              {/* Target Roles & Interests */}
              <div
                style={{
                  padding: "13px 14px",
                  borderRadius: "12px",
                  border: "1px solid var(--cvd-border)",
                  background: theme === "dark" ? "rgba(15, 23, 42, 0.55)" : "var(--cvd-surface-subtle, #f8fafc)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: "0.72rem", fontWeight: 700, color: theme === "dark" ? "#c084fc" : "#7e22ce", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  <Target size={14} /> Target Roles & Interests
                </div>
                <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {careerPrefs.preferredRoles || careerPrefs.interests ? (
                    `${careerPrefs.preferredRoles || ""}${careerPrefs.preferredRoles && careerPrefs.interests ? ", " : ""}${careerPrefs.interests || ""}`
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean)
                      .slice(0, 5)
                      .map((tag) => (
                        <span
                          key={tag}
                          style={{
                            padding: "3px 9px",
                            borderRadius: 999,
                            background: theme === "dark" ? "rgba(168, 85, 247, 0.14)" : "rgba(147, 51, 234, 0.08)",
                            border: "1px solid rgba(168, 85, 247, 0.3)",
                            color: theme === "dark" ? "#e9d5ff" : "#6b21a8",
                            fontSize: "0.74rem",
                            fontWeight: 600,
                          }}
                        >
                          {tag}
                        </span>
                      ))
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditModalOpen(true)}
                      style={{
                        padding: "4px 10px",
                        borderRadius: 999,
                        border: "1px dashed rgba(168, 85, 247, 0.45)",
                        background: "transparent",
                        color: theme === "dark" ? "#c084fc" : "#7e22ce",
                        fontSize: "0.75rem",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      + Set target roles & interests
                    </button>
                  )}
                </div>
              </div>

              {/* Live Platform Footprint */}
              <div
                style={{
                  padding: "13px 14px",
                  borderRadius: "12px",
                  border: "1px solid var(--cvd-border)",
                  background: theme === "dark" ? "rgba(15, 23, 42, 0.55)" : "var(--cvd-surface-subtle, #f8fafc)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: "0.72rem", fontWeight: 700, color: theme === "dark" ? "#34d399" : "#047857", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  <Sparkles size={14} /> Verified Footprint
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginTop: 8, textAlign: "center" }}>
                  {[
                    { label: "Skills", val: allTechnicalSkills.length },
                    { label: "Projects", val: projects.length },
                    { label: "DSA", val: (lcSummary.total_solved ?? 0) + (hrSummary.total_solved ?? 0) },
                    { label: "Certs", val: certifications.length },
                  ].map((m) => (
                    <div
                      key={m.label}
                      style={{
                        padding: "5px 4px",
                        borderRadius: 8,
                        background: theme === "dark" ? "rgba(30, 41, 59, 0.6)" : "#ffffff",
                        border: "1px solid var(--cvd-border)",
                      }}
                    >
                      <div style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--cvd-text)" }}>{m.val}</div>
                      <div style={{ fontSize: "0.66rem", color: "var(--cvd-text-muted)", fontWeight: 600 }}>{m.label}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Core Evidenced Skills Strip */}
            <div style={{ marginTop: "14px", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
              <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--cvd-text-muted)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Top Core Skills
              </span>
              <div style={{ display: "flex", gap: "7px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                {(() => {
                  const cleanSkills = [...allTechnicalSkills]
                    .filter((sk) => {
                      const n = String(sk?.name || "").toLowerCase();
                      return n && !n.startsWith("dsa ") && !n.startsWith("skill ") && !/^project\s+\d+/.test(n) && n !== "comprehensive";
                    })
                    .sort((a, b) => (b.evidence_count || b.sources?.length || 0) - (a.evidence_count || a.sources?.length || 0));
                  const shown = cleanSkills.slice(0, 8);
                  if (shown.length === 0) {
                    return <span style={{ color: "var(--cvd-text-muted)", fontSize: "0.8rem" }}>None recorded</span>;
                  }
                  return (
                    <>
                      {shown.map((sk) => (
                        <button
                          key={sk.name}
                          type="button"
                          onClick={() => {
                            setSelectedGraphSkillName(sk.name);
                            const el = document.getElementById("profile-knowledge-graph-anchor");
                            if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                          }}
                          style={{
                            padding: "4px 10px",
                            borderRadius: 999,
                            background: theme === "dark" ? "rgba(56, 189, 248, 0.1)" : "rgba(2, 132, 199, 0.08)",
                            border: theme === "dark" ? "1px solid rgba(56, 189, 248, 0.28)" : "1px solid rgba(2, 132, 199, 0.25)",
                            color: theme === "dark" ? "#e0f2fe" : "#0369a1",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          {sk.name}
                        </button>
                      ))}
                      {allTechnicalSkills.length > shown.length && (
                        <span style={{ padding: "4px 9px", borderRadius: 999, background: "var(--cvd-accent-soft)", color: "var(--cvd-blue)", fontSize: "0.75rem", fontWeight: 700 }}>
                          +{allTechnicalSkills.length - shown.length} more
                        </span>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          </section>

          {/* ── SECTION 7: YOUR TECHNICAL IDENTITY (10-DOMAIN SKILL DASHBOARD) ─ */}
          <TechnicalIdentitySection
            graphData={knowledgeGraph}
            skills={allTechnicalSkills}
            connectedSourcesCount={
              [
                resumes.length > 0,
                ghSummary.connected,
                lcSummary.connected,
                hrSummary.connected,
                certifications.length > 0,
              ].filter(Boolean).length
            }
            selectedSkillName={selectedGraphSkillName}
            onSelectSkill={(skillName) => {
              setSelectedGraphSkillName(skillName);
              const el = document.getElementById("profile-knowledge-graph-anchor");
              if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
          />

          {/* ── SECTION 8 & 9: COMPLETENESS INDICATOR + RECENT ACTIVITY ──── */}
          <section className="cvd-bottom-grid">
            {/* Completeness Breakdown */}
            <div className="cvd-card" data-testid="profile-completeness-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 800 }}>Career Profile Completeness</h3>
                  <p style={{ margin: "2px 0 0", fontSize: "0.78rem", color: "var(--cvd-text-muted)" }}>
                    Calculated from verified profile fields and connected sources.
                  </p>
                </div>
                <strong style={{ fontSize: "1.25rem", color: "var(--cvd-violet)" }}>{completenessBreakdown.pct}%</strong>
              </div>
              <div style={{ height: 8, borderRadius: 999, background: "var(--cvd-border-strong)", overflow: "hidden", marginBottom: "14px" }}>
                <div style={{ width: `${completenessBreakdown.pct}%`, height: "100%", background: "linear-gradient(90deg, #2563eb, #7c3aed)" }} />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "8px" }}>
                {completenessBreakdown.items.map((item) => (
                  <div key={item.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 10px", borderRadius: "8px", background: "var(--cvd-surface-subtle)", border: "1px solid var(--cvd-border)", fontSize: "0.78rem" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                      {item.done ? <CheckCircle2 size={14} color="#10b981" /> : <AlertCircle size={14} color="#f59e0b" />}
                      {item.label}
                    </span>
                    {!item.done && (
                      <button type="button" onClick={item.action} style={{ background: "none", border: "none", color: "var(--cvd-blue)", fontWeight: 700, fontSize: "0.74rem", cursor: "pointer" }}>
                        {item.actionLabel} →
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Profile Activity */}
            <div className="cvd-card" data-testid="profile-recent-activity">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <h3 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 800 }}>Recent Profile Activity</h3>
                <Link to="/question-bank" style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--cvd-blue)", textDecoration: "none" }}>
                  View All Activity →
                </Link>
              </div>
              {(activityMetrics.recentActivities || []).length === 0 ? (
                <div style={{ fontSize: "0.82rem", color: "var(--cvd-text-muted)", padding: "12px 0" }}>
                  No recorded profile activity yet. Upload a resume, connect a coding account, or update your profile.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {activityMetrics.recentActivities.slice(0, 5).map((act, idx) => (
                    <div key={act.id || idx} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 11px", borderRadius: "8px", background: "var(--cvd-surface-subtle)", border: "1px solid var(--cvd-border)", fontSize: "0.8rem" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Clock size={14} color="var(--cvd-violet)" />
                        <div>
                          <div style={{ fontWeight: 700 }}>{act.title}</div>
                          {act.detail && <div style={{ fontSize: "0.72rem", color: "var(--cvd-text-muted)" }}>{act.detail}</div>}
                        </div>
                      </div>
                      <span style={{ fontSize: "0.72rem", color: "var(--cvd-text-muted)" }}>{act.date}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </main>
      </div>

      {/* ── MODAL: CONNECT CODING ACCOUNT (LeetCode / HackerRank / GitHub) ─ */}
      {connectModal && (
        <div className="cvd-drawer-backdrop" style={{ alignItems: "center", justifyContent: "center" }} onClick={() => setConnectModal(null)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConnectSubmit}
            style={{ width: "min(420px, 92vw)", background: "var(--cvd-surface)", border: "1px solid var(--cvd-border-strong)", borderRadius: "14px", padding: "22px", display: "flex", flexDirection: "column", gap: "14px" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800 }}>Connect {connectModal}</h3>
              <button type="button" onClick={() => setConnectModal(null)} style={{ background: "none", border: "none", color: "var(--cvd-text)", cursor: "pointer" }}><X size={18} /></button>
            </div>
            <label style={{ fontSize: "0.82rem", fontWeight: 600 }}>
              {connectModal} Username
              <input
                type="text"
                required
                value={connectUsername}
                onChange={(e) => setConnectUsername(e.target.value)}
                placeholder={`Enter your ${connectModal} username`}
                style={{ width: "100%", marginTop: 6, height: 38, padding: "0 12px", boxSizing: "border-box", borderRadius: "8px", border: "1px solid var(--cvd-border-strong)", background: "var(--cvd-surface-subtle)", color: "var(--cvd-text)" }}
              />
            </label>
            <button type="submit" disabled={connecting} style={{ padding: "10px 16px", borderRadius: "8px", border: "none", background: "linear-gradient(90deg, #2563eb, #7c3aed)", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
              {connecting ? "Synchronizing…" : `Connect & Sync ${connectModal}`}
            </button>
          </form>
        </div>
      )}

      {/* ── MODAL: ADD CERTIFICATE ──────────────────────────────────────── */}
      {certModalOpen && (
        <div className="cvd-drawer-backdrop" style={{ alignItems: "center", justifyContent: "center" }} onClick={() => setCertModalOpen(false)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveCertificate}
            style={{ width: "min(460px, 92vw)", background: "var(--cvd-surface)", border: "1px solid var(--cvd-border-strong)", borderRadius: "14px", padding: "22px", display: "flex", flexDirection: "column", gap: "12px" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800 }}>Add Certificate</h3>
              <button type="button" onClick={() => setCertModalOpen(false)} style={{ background: "none", border: "none", color: "var(--cvd-text)", cursor: "pointer" }}><X size={18} /></button>
            </div>
            <input type="text" placeholder="Certificate Name" value={certName} onChange={(e) => setCertName(e.target.value)} style={{ height: 38, padding: "0 12px", borderRadius: "8px", border: "1px solid var(--cvd-border-strong)", background: "var(--cvd-surface-subtle)", color: "var(--cvd-text)" }} />
            <input type="text" placeholder="Issuing Organization" value={certIssuer} onChange={(e) => setCertIssuer(e.target.value)} style={{ height: 38, padding: "0 12px", borderRadius: "8px", border: "1px solid var(--cvd-border-strong)", background: "var(--cvd-surface-subtle)", color: "var(--cvd-text)" }} />
            <input type="url" placeholder="Credential / Google Drive URL" value={certDriveUrl} onChange={(e) => setCertDriveUrl(e.target.value)} style={{ height: 38, padding: "0 12px", borderRadius: "8px", border: "1px solid var(--cvd-border-strong)", background: "var(--cvd-surface-subtle)", color: "var(--cvd-text)" }} />
            <label style={{ fontSize: "0.78rem", color: "var(--cvd-text-muted)" }}>
              Or upload certificate file (PDF/Image):
              <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => setCertFile(e.target.files?.[0] || null)} style={{ display: "block", marginTop: 6 }} />
            </label>
            <button type="submit" disabled={certSaving} style={{ padding: "10px 16px", borderRadius: "8px", border: "none", background: "linear-gradient(90deg, #2563eb, #7c3aed)", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
              {certSaving ? "Saving…" : "Save Certificate"}
            </button>
          </form>
        </div>
      )}

      {/* ── MODAL: EDIT PROFILE ─────────────────────────────────────────── */}
      {editModalOpen && (
        <div className="cvd-drawer-backdrop" style={{ alignItems: "center", justifyContent: "center" }} onClick={() => setEditModalOpen(false)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveProfile}
            style={{ width: "min(560px, 94vw)", maxHeight: "88vh", overflowY: "auto", background: "var(--cvd-surface)", border: "1px solid var(--cvd-border-strong)", borderRadius: "14px", padding: "22px", display: "flex", flexDirection: "column", gap: "12px" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 800 }}>Edit Profile</h3>
              <button type="button" onClick={() => setEditModalOpen(false)} style={{ background: "none", border: "none", color: "var(--cvd-text)", cursor: "pointer" }}><X size={18} /></button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px" }}>
              {[
                ["name", "Full Name", "text"],
                ["email", "Email", "email"],
                ["phone", "Phone", "tel"],
                ["location", "Location", "text"],
                ["college", "College / University", "text"],
                ["degree", "Degree", "text"],
                ["graduation_year", "Graduation Year", "number"],
              ].map(([k, label, type]) => (
                <label key={k} style={{ fontSize: "0.76rem", fontWeight: 600 }}>
                  {label}
                  <input
                    type={type}
                    value={editForm[k] || ""}
                    onChange={(e) => setEditForm((p) => ({ ...p, [k]: e.target.value }))}
                    style={{ width: "100%", marginTop: 4, height: 36, padding: "0 10px", boxSizing: "border-box", borderRadius: "8px", border: "1px solid var(--cvd-border-strong)", background: "var(--cvd-surface-subtle)", color: "var(--cvd-text)" }}
                  />
                </label>
              ))}
            </div>
            <label style={{ fontSize: "0.76rem", fontWeight: 600 }}>
              Interests
              <input type="text" value={careerPrefs.interests || ""} onChange={(e) => setCareerPrefs((p) => ({ ...p, interests: e.target.value }))} placeholder="e.g. Distributed Systems, Applied AI" style={{ width: "100%", marginTop: 4, height: 36, padding: "0 10px", boxSizing: "border-box", borderRadius: "8px", border: "1px solid var(--cvd-border-strong)", background: "var(--cvd-surface-subtle)", color: "var(--cvd-text)" }} />
            </label>
            <label style={{ fontSize: "0.76rem", fontWeight: 600 }}>
              Preferred Career Roles
              <input type="text" value={careerPrefs.preferredRoles || ""} onChange={(e) => setCareerPrefs((p) => ({ ...p, preferredRoles: e.target.value }))} placeholder="e.g. Full Stack Developer, Backend Engineer" style={{ width: "100%", marginTop: 4, height: 36, padding: "0 10px", boxSizing: "border-box", borderRadius: "8px", border: "1px solid var(--cvd-border-strong)", background: "var(--cvd-surface-subtle)", color: "var(--cvd-text)" }} />
            </label>
            <label style={{ fontSize: "0.76rem", fontWeight: 600 }}>
              Career Objectives / Bio
              <textarea rows={2} value={editForm.bio || careerPrefs.careerGoals || ""} onChange={(e) => { setEditForm((p) => ({ ...p, bio: e.target.value })); setCareerPrefs((p) => ({ ...p, careerGoals: e.target.value })); }} style={{ width: "100%", marginTop: 4, padding: "8px 10px", boxSizing: "border-box", borderRadius: "8px", border: "1px solid var(--cvd-border-strong)", background: "var(--cvd-surface-subtle)", color: "var(--cvd-text)" }} />
            </label>
            <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", marginTop: 4 }}>
              <button type="button" onClick={() => setEditModalOpen(false)} style={{ padding: "8px 14px", borderRadius: "8px", border: "1px solid var(--cvd-border-strong)", background: "transparent", color: "var(--cvd-text)", cursor: "pointer" }}>Cancel</button>
              <button type="submit" disabled={savingProfile} style={{ padding: "8px 18px", borderRadius: "8px", border: "none", background: "linear-gradient(90deg, #2563eb, #7c3aed)", color: "#fff", fontWeight: 700, cursor: "pointer" }}>
                {savingProfile ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── DRAWER: SKILL EVIDENCE DETAIL ───────────────────────────────── */}
      {selectedSkillDetail && (
        <div className="cvd-drawer-backdrop" onClick={() => setSelectedSkillDetail(null)}>
          <div className="cvd-drawer" onClick={(e) => e.stopPropagation()} style={{ padding: "20px", gap: "14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: "12px", borderBottom: "1px solid var(--cvd-border)" }}>
              <div>
                <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--cvd-blue)", textTransform: "uppercase" }}>{selectedSkillDetail.category}</div>
                <h3 style={{ margin: "2px 0 0", fontSize: "1.15rem", fontWeight: 800 }}>{selectedSkillDetail.name}</h3>
              </div>
              <button type="button" onClick={() => setSelectedSkillDetail(null)} style={{ background: "none", border: "none", color: "var(--cvd-text)", cursor: "pointer" }}><X size={18} /></button>
            </div>
            <div style={{ fontSize: "0.84rem" }}>
              <strong>Proficiency:</strong> {typeof selectedSkillDetail.proficiency === "number" ? `${selectedSkillDetail.proficiency}%` : "Not assessed"} • <strong>Confidence:</strong> {selectedSkillDetail.confidence || "Not assessed"}
            </div>
            {selectedSkillDetail.confidence_explanation && (
              <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--cvd-text-secondary)" }}>{selectedSkillDetail.confidence_explanation}</p>
            )}
            <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--cvd-text-muted)" }}>SUPPORTING EVIDENCE</div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px", overflowY: "auto" }}>
              {(selectedSkillDetail.sources || []).map((s, idx) => (
                <div key={idx} style={{ padding: "10px 12px", borderRadius: "8px", background: "var(--cvd-surface-subtle)", border: "1px solid var(--cvd-border)", fontSize: "0.8rem" }}>
                  <strong>{s.source_type}: {s.title}</strong>
                  <div style={{ color: "var(--cvd-text-secondary)", marginTop: 2 }}>{s.excerpt}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <CyraAssistantDrawer isOpen={cyraOpen} onClose={() => setCyraOpen(false)} candidateName={firstName} />
    </div>
  );
}
