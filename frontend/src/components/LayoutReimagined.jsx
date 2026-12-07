import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  Brain,
  Code2,
  Compass,
  FileText,
  GraduationCap,
  History,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Mic,
  Moon,
  Orbit,
  PanelLeft,
  Search,
  Sparkles,
  Sun,
  Target,
  User,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { CHAPTERS, NAV_GROUPS, SIDEBAR_PRIMARY, SIDEBAR_SECONDARY, useSidebarCollapsed } from "../utils/navigationConfig";
import CareerVerseLogo from "./CareerVerseLogo";
import CyraMascot from "./CyraMascot";
import CyraAssistantDrawer from "./dashboard/CyraAssistantDrawer";
import "../pages/DashboardReimagined.css";
export { NAV_GROUPS };

export default function LayoutReimagined({ children = null }) {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, toggleSidebarCollapsed] = useSidebarCollapsed();
  const [showProfile, setShowProfile] = useState(false);
  const [showCmd, setShowCmd] = useState(false);
  const [cyraOpen, setCyraOpen] = useState(false);
  const [search, setSearch] = useState("");
  const cmdInput = useRef(null);

  const isDark = theme === "dark";
  const userDisplayName = user?.name || user?.email?.split("@")[0] || "User";
  const userInitial = (user?.name || user?.email || "U").trim().charAt(0).toUpperCase();

  const allNavItems = useMemo(() => NAV_GROUPS.flatMap((g) => g.items), []);
  const currentItem = useMemo(() => {
    const isSessionsView = location.pathname === "/question-bank" && location.search.includes("view=sessions");
    if (isSessionsView) return { label: "History" };
    if (location.pathname === "/interview") {
      return { label: "Mock Interviews" };
    }
    if (location.pathname === "/teaching/selection" || location.pathname === "/teaching") {
      return { label: "Teaching Studio" };
    }
    return (
      allNavItems.find((item) => item.href.split("?")[0] === location.pathname && !item.href.includes("?")) ||
      allNavItems.find((item) => item.href === location.pathname) ||
      { label: "CareerVerse" }
    );
  }, [allNavItems, location.pathname, location.search]);

  const isNavItemActive = (href, routerIsActive) => {
    if (href === "/question-bank?view=sessions") {
      return location.pathname === "/question-bank" && location.search.includes("view=sessions");
    }
    if (href === "/question-bank") {
      return location.pathname === "/question-bank" && !location.search.includes("view=sessions");
    }
    if (href === "/ai/interview") {
      return routerIsActive || location.pathname === "/interview";
    }
    if (href === "/ai/teaching") {
      return routerIsActive || location.pathname === "/teaching/selection" || location.pathname === "/teaching";
    }
    return routerIsActive;
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return !q ? allNavItems : allNavItems.filter((c) => `${c.label} ${c.href}`.toLowerCase().includes(q));
  }, [search, allNavItems]);

  useEffect(() => {
    const handler = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowCmd((v) => !v);
      }
      if (e.key === "Escape") {
        setShowCmd(false);
        setShowProfile(false);
        setSidebarOpen(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    if (showCmd) {
      setSearch("");
      setTimeout(() => cmdInput.current?.focus(), 20);
    }
  }, [showCmd]);

  useEffect(() => {
    setShowProfile(false);
    setShowCmd(false);
    setSidebarOpen(false);
  }, [location.pathname]);

  return (
    <div
      className="cv-saas-shell"
      style={{
        display: "flex",
        minHeight: "100vh",
        width: "100%",
        maxWidth: "100vw",
        overflowX: "clip",
        background: "var(--cv-bg)",
        color: "var(--cv-text)",
      }}
    >
      <a className="skip-link" href="#cv2-main">Skip to content</a>

      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.45)",
            zIndex: 45,
          }}
        />
      )}

      {/* ── Unified Constant Sidebar ───────────────────────────────────── */}
      <aside
        className={`cvd-sidebar ${sidebarCollapsed ? "collapsed" : ""} ${sidebarOpen ? "open" : ""}`}
        aria-label="Primary navigation"
      >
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
              onClick={() => (sidebarOpen ? setSidebarOpen(false) : toggleSidebarCollapsed())}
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
                <NavLink
                  key={item.label}
                  to={item.href}
                  className={({ isActive }) => `cvd-nav-item ${isNavItemActive(item.href, isActive) ? "active" : ""}`}
                >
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
                <NavLink
                  key={item.label}
                  to={item.href}
                  className={({ isActive }) => `cvd-nav-item ${isNavItemActive(item.href, isActive) ? "active" : ""}`}
                >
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

      {/* ── Right Content Column ────────────────────────────────────────── */}
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <header
          className="cvd-topbar"
          style={{
            background: "var(--cv-surface)",
            borderBottom: "1px solid var(--cv-border)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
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
            <button
              type="button"
              className="cv-sidebar-mobile-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              style={{
                background: "var(--cv-bg-subtle)",
                border: "1px solid var(--cv-border)",
                borderRadius: "6px",
                padding: "6px",
                color: "var(--cv-text)",
                cursor: "pointer",
                display: "none",
              }}
            >
              <Menu size={16} />
            </button>
            <span style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--cv-text)" }}>
              {currentItem.label}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px", position: "relative" }}>
            <button
              type="button"
              onClick={() => setShowCmd(true)}
              aria-label="Search CareerVerse (⌘K)"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "6px 12px",
                borderRadius: "7px",
                border: "1px solid var(--cv-border)",
                background: "var(--cv-bg-subtle)",
                color: "var(--cv-text-muted)",
                fontSize: "0.8rem",
                cursor: "pointer",
              }}
            >
              <Search size={14} />
              <span>Search…</span>
              <kbd style={{ fontSize: "0.7rem", opacity: 0.75 }}>⌘K</kbd>
            </button>

            <button
              type="button"
              data-testid="global-theme-toggle"
              onClick={toggleTheme}
              aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "6px 11px",
                borderRadius: "7px",
                border: "1px solid var(--cv-border)",
                background: "var(--cv-bg-subtle)",
                color: "var(--cv-text)",
                fontSize: "0.8rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {isDark ? <Sun size={14} /> : <Moon size={14} />}
              <span>{isDark ? "Light" : "Dark"}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowProfile((v) => !v)}
              aria-label={`Account menu: ${userDisplayName}`}
              style={{
                width: 32,
                height: 32,
                borderRadius: "50%",
                border: "1px solid var(--cv-accent-border)",
                background: "var(--cv-accent-soft)",
                color: "var(--cv-accent)",
                fontWeight: 700,
                fontSize: "0.82rem",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {userInitial}
            </button>

            {showProfile && (
              <div
                role="dialog"
                aria-label="Account Menu"
                style={{
                  position: "absolute",
                  right: 0,
                  top: "44px",
                  width: "230px",
                  background: "var(--cv-surface)",
                  border: "1px solid var(--cv-border)",
                  borderRadius: "10px",
                  boxShadow: "var(--cv-shadow-lg)",
                  padding: "12px",
                  zIndex: 100,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--cv-text)" }}>{userDisplayName}</div>
                <div style={{ fontSize: "0.76rem", color: "var(--cv-text-muted)", marginBottom: "10px" }}>
                  {user?.email || "candidate@careerverse.ai"}
                </div>
                <div style={{ borderTop: "1px solid var(--cv-border)", paddingTop: "8px", display: "flex", flexDirection: "column", gap: "4px" }}>
                  <Link
                    to="/profile"
                    onClick={() => setShowProfile(false)}
                    style={{ padding: "6px 8px", borderRadius: "6px", textDecoration: "none", color: "var(--cv-text)", fontSize: "0.82rem" }}
                  >
                    Profile &amp; Settings
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      navigate("/login");
                    }}
                    style={{
                      textAlign: "left",
                      padding: "6px 8px",
                      borderRadius: "6px",
                      border: "none",
                      background: "transparent",
                      color: "var(--cv-danger)",
                      fontSize: "0.82rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Sign out
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>

        <main id="cv2-main" style={{ flex: 1, minWidth: 0 }}>
          {children ?? <Outlet />}
        </main>
      </div>

      {/* ⌘K Command Search Modal */}
      {showCmd && (
        <div
          onClick={() => setShowCmd(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.45)",
            zIndex: 120,
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            paddingTop: "12vh",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(480px, 92vw)",
              background: "var(--cv-surface)",
              border: "1px solid var(--cv-border)",
              borderRadius: "12px",
              boxShadow: "var(--cv-shadow-lg)",
              overflow: "hidden",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "12px 14px", borderBottom: "1px solid var(--cv-border)" }}>
              <Search size={15} color="var(--cv-text-muted)" />
              <input
                ref={cmdInput}
                type="text"
                placeholder="Jump to any CareerVerse page…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{
                  flex: 1,
                  border: "none",
                  outline: "none",
                  background: "transparent",
                  color: "var(--cv-text)",
                  fontSize: "0.9rem",
                }}
              />
            </div>
            <div style={{ maxHeight: "300px", overflowY: "auto", padding: "6px" }}>
              {filteredItems.map((item) => (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => {
                    navigate(item.href);
                    setShowCmd(false);
                  }}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "9px 12px",
                    borderRadius: "7px",
                    border: "none",
                    background: "transparent",
                    color: "var(--cv-text)",
                    fontSize: "0.86rem",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                  }}
                >
                  <BookOpen size={14} color="var(--cv-accent)" />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <CyraAssistantDrawer open={cyraOpen} onClose={() => setCyraOpen(false)} />

      <style>{`
        @media (max-width: 1024px) {
          .cv-sidebar-mobile-btn {
            display: inline-flex !important;
          }
        }
      `}</style>
    </div>
  );
}
