import React, { useState } from "react";
import { Link } from "react-router-dom";
import CareerVerseLogo from "../components/CareerVerseLogo";
import {
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  Code2,
  Compass,
  FileText,
  GitBranch,
  GraduationCap,
  Layers,
  Menu,
  Mic,
  Moon,
  Network,
  Play,
  Sparkles,
  Sun,
  Target,
  TrendingUp,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import CyraMascot from "../components/CyraMascot";
import "./LandingPage.css";

const AI_AGENTS = [
  {
    id: "interview",
    title: "Interview Agent",
    desc: "Practice technical, DSA and HR interviews with Cyra.",
    icon: UserCheck,
    accent: "#7c3aed",
    soft: "rgba(124, 58, 237, 0.12)",
    to: "/ai/interview",
  },
  {
    id: "dsa",
    title: "DSA Agent",
    desc: "Solve coding problems with intelligent guidance and feedback.",
    icon: Code2,
    accent: "#2563eb",
    soft: "rgba(37, 99, 235, 0.12)",
    to: "/dsa-practice",
  },
  {
    id: "teaching",
    title: "Teaching Agent",
    desc: "Understand technical concepts through personalized AI explanations.",
    icon: GraduationCap,
    accent: "#0d9488",
    soft: "rgba(13, 148, 136, 0.12)",
    to: "/ai/teaching",
  },
  {
    id: "resume",
    title: "Resume Agent",
    desc: "Analyze your resume and discover opportunities for improvement.",
    icon: FileText,
    accent: "#d97706",
    soft: "rgba(217, 119, 6, 0.12)",
    to: "/resume",
  },
  {
    id: "feedback",
    title: "Feedback Agent",
    desc: "Get detailed performance analysis and personalized next steps.",
    icon: BarChart3,
    accent: "#e11d48",
    soft: "rgba(225, 29, 72, 0.12)",
    to: "/question-bank",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "Step 1",
    title: "Build Your Profile",
    desc: "Upload your resume and connect your coding profiles.",
    icon: UserPlus,
  },
  {
    step: "Step 2",
    title: "Discover Your Potential",
    desc: "Explore career opportunities, skill gaps and personalized insights.",
    icon: Compass,
  },
  {
    step: "Step 3",
    title: "Practice with AI",
    desc: "Improve through mock interviews, coding challenges and AI teaching.",
    icon: Mic,
  },
  {
    step: "Step 4",
    title: "Grow Your Skills",
    desc: "Follow your personalized roadmap and track your progress.",
    icon: TrendingUp,
  },
];

const GRAPH_NODES = [
  { id: "python", label: "Python", x: 110, y: 78, kind: "skill", links: ["FastAPI", "Machine Learning", "Backend Development"] },
  { id: "react", label: "React", x: 370, y: 74, kind: "skill", links: ["System Design", "Full-Stack Projects"] },
  { id: "fastapi", label: "FastAPI", x: 155, y: 175, kind: "tech", links: ["Python", "SQL", "Backend Development"] },
  { id: "sql", label: "SQL", x: 92, y: 262, kind: "skill", links: ["FastAPI", "Backend Development"] },
  { id: "ml", label: "Machine Learning", x: 268, y: 145, kind: "domain", links: ["Python", "Data & AI Roles"] },
  { id: "sys", label: "System Design", x: 365, y: 195, kind: "domain", links: ["React", "Backend Development"] },
  { id: "backend", label: "Backend Development", x: 245, y: 268, kind: "role", links: ["Python", "FastAPI", "SQL", "System Design"] },
];

const INTERVIEW_PREVIEWS = {
  technical: {
    label: "Technical",
    badge: "SYSTEM ARCHITECTURE • MEDIUM",
    question: "How would you design an idempotent webhook ingestion pipeline that handles duplicate bursts without dropping events?",
    evidence: "Grounded in: CareerVerseAI FastAPI & PostgreSQL services",
    answerSnippet: "I would attach a unique idempotency key per event header, persist it with a unique constraint in PostgreSQL, and process downstream side effects asynchronously via a worker queue...",
    coachTitle: "Answer Coach • Expectations",
    coachPoints: [
      "Define idempotency key storage & TTL strategy",
      "Explain atomic DB upsert or Redis lock semantics",
      "Address dead-letter queues for transient failures",
    ],
    followUp: "Cyra Follow-up: What happens if the worker crashes after committing the DB record but before publishing the downstream event?",
    score: "8.6 / 10",
  },
  dsa: {
    label: "DSA Coding",
    badge: "ALGORITHMS • MEDIUM",
    question: "Given an array of meeting intervals, return the minimum number of conference rooms required.",
    evidence: "Grounded in: LeetCode Interval Patterns",
    answerSnippet: "def min_meeting_rooms(intervals):\n    starts = sorted(i[0] for i in intervals)\n    ends = sorted(i[1] for i in intervals)\n    ...",
    coachTitle: "Answer Coach • Complexity Invariant",
    coachPoints: [
      "Sort start and end arrays independently in O(n log n)",
      "Use two pointers to track overlapping rooms in O(n)",
      "Handle edge cases: empty list or zero-duration meetings",
    ],
    followUp: "Cyra Follow-up: Can you compare the two-pointer approach against a min-heap in terms of streaming inputs?",
    score: "9.1 / 10",
  },
  hr: {
    label: "HR / STAR",
    badge: "LEADERSHIP • STAR",
    question: "Tell me about a time you disagreed with a technical approach during a tight release window.",
    evidence: "Grounded in: Behavioral & Ownership Rubric",
    answerSnippet: "Situation: Ahead of our v2 launch, our team debated caching strategies. Task: I needed to align everyone without delaying release...",
    coachTitle: "Answer Coach • STAR Structure",
    coachPoints: [
      "Situation & Task: Set concrete constraints clearly",
      "Action: Highlight data-driven trade-offs & alignment",
      "Result: Share measurable outcome & team learning",
    ],
    followUp: "Cyra Follow-up: Looking back, what signal helped you decide when to commit to the final decision?",
    score: "8.8 / 10",
  },
};

function CyraHeroIllustration() {
  return <CyraMascot size={220} className="lp-cyra-bot" />;
}

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedGraphNode, setSelectedGraphNode] = useState("python");
  const [activePreviewTab, setActivePreviewTab] = useState("technical");

  const activeNodeObj = GRAPH_NODES.find((n) => n.id === selectedGraphNode) || GRAPH_NODES[0];
  const preview = INTERVIEW_PREVIEWS[activePreviewTab];

  return (
    <div className="lp-root" data-testid="landing-page">
      {/* ── 1. STICKY TOP NAVIGATION ────────────────────────────────────── */}
      <header className="lp-nav">
        <div className="lp-nav-inner">
          <a href="#home" className="lp-brand">
            <CareerVerseLogo size={32} />
            <span>CareerVerse AI</span>
          </a>

          <nav className="lp-nav-links" aria-label="Landing Navigation">
            <a href="#home" className="lp-nav-link">Home</a>
            <a href="#features" className="lp-nav-link">Features</a>
            <a href="#agents" className="lp-nav-link">AI Agents</a>
            <a href="#how-it-works" className="lp-nav-link">How It Works</a>
            <a href="#about" className="lp-nav-link">About</a>
          </nav>

          <div className="lp-nav-actions">
            <button
              type="button"
              data-testid="landing-theme-toggle"
              onClick={toggleTheme}
              className="lp-theme-btn"
              aria-label={`Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`}
              title={`Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`}
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <Link to="/login" className="lp-btn-ghost">Sign In</Link>
            <Link to="/register" className="lp-btn-primary">Register</Link>
          </div>

          <button
            type="button"
            className="lp-mobile-toggle"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        {/* Mobile Drawer */}
        <div className={`lp-mobile-drawer ${mobileMenuOpen ? "open" : ""}`}>
          <a href="#home" className="lp-nav-link" onClick={() => setMobileMenuOpen(false)}>Home</a>
          <a href="#features" className="lp-nav-link" onClick={() => setMobileMenuOpen(false)}>Features</a>
          <a href="#agents" className="lp-nav-link" onClick={() => setMobileMenuOpen(false)}>AI Agents</a>
          <a href="#how-it-works" className="lp-nav-link" onClick={() => setMobileMenuOpen(false)}>How It Works</a>
          <a href="#about" className="lp-nav-link" onClick={() => setMobileMenuOpen(false)}>About</a>
          <div style={{ display: "flex", gap: "8px", marginTop: "8px", alignItems: "center" }}>
            <button type="button" onClick={toggleTheme} className="lp-theme-btn" aria-label="Toggle Theme">
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <Link to="/login" className="lp-btn-ghost" style={{ flex: 1, textAlign: "center" }}>Sign In</Link>
            <Link to="/register" className="lp-btn-primary" style={{ flex: 1, justifyContent: "center" }}>Register</Link>
          </div>
        </div>
      </header>

      {/* ── 2. SPLIT-SCREEN HERO SECTION ────────────────────────────────── */}
      <section id="home" className="lp-hero">
        <div className="lp-container lp-hero-grid">
          <div>
            <div className="lp-hero-badge">
              <Sparkles size={14} />
              <span>AI-Powered Career Intelligence</span>
            </div>

            <h1 className="lp-hero-h1">
              Your AI Career Companion for Skills, Interviews and{" "}
              <span className="lp-grad-text">Career Growth</span>
            </h1>

            <p className="lp-hero-sub">
              Personalized career recommendations, AI mock interviews, skill-gap analysis and learning roadmaps — all in one intelligent platform.
            </p>

            <div className="lp-hero-ctas">
              <Link to="/register" className="lp-btn-primary">
                <span>Get Started</span>
                <ArrowRight size={16} />
              </Link>
              <a href="#interview-preview" className="lp-btn-secondary">
                <Play size={14} />
                <span>Watch Demo</span>
              </a>
            </div>

            <div className="lp-hero-highlights">
              <div className="lp-hero-highlight">
                <span className="lp-hero-highlight-icon"><Compass size={15} /></span>
                <span>Personalized Career Paths</span>
              </div>
              <div className="lp-hero-highlight">
                <span className="lp-hero-highlight-icon"><Code2 size={15} /></span>
                <span>AI Mock Interviews</span>
              </div>
              <div className="lp-hero-highlight">
                <span className="lp-hero-highlight-icon"><Target size={15} /></span>
                <span>Skill Gap Analysis</span>
              </div>
            </div>
          </div>

          {/* RIGHT: Cyra 3D Robot Centerpiece + Floating Labels */}
          <div className="lp-cyra-stage">
            <div className="lp-cyra-orbit">
              <CyraHeroIllustration />

              <div className="lp-cyra-bubble">
                <strong>Hi! I&apos;m Cyra 👋</strong>
                Your AI career companion. Let&apos;s build your career journey together!
              </div>

              <div className="lp-mobile-pills">
                <div className="lp-float-pill lp-pill-1">
                  <Mic size={13} color="#7c3aed" /> Mock Interviews
                </div>
                <div className="lp-float-pill lp-pill-2">
                  <Compass size={13} color="#2563eb" /> Career Discovery
                </div>
                <div className="lp-float-pill lp-pill-3">
                  <Layers size={13} color="#0d9488" /> Learning Roadmap
                </div>
                <div className="lp-float-pill lp-pill-4">
                  <Target size={13} color="#2563eb" /> Skill Gap Analysis
                </div>
                <div className="lp-float-pill lp-pill-5">
                  <GitBranch size={13} color="#7c3aed" /> Resume &amp; GitHub Analysis
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 3. EXPLORE AI AGENTS SECTION ────────────────────────────────── */}
      <section id="agents" className="lp-section">
        <div className="lp-container">
          <div className="lp-section-head">
            <span className="lp-eyebrow">Specialized Multi-Agent Architecture</span>
            <h2 className="lp-h2">Meet Your AI Career Team</h2>
            <p className="lp-lead">
              Specialized AI agents working together to support every stage of your career journey.
            </p>
          </div>

          <div className="lp-agents-grid">
            {AI_AGENTS.map((agent) => {
              const Icon = agent.icon;
              return (
                <Link
                  key={agent.id}
                  to={agent.to}
                  className="lp-agent-card"
                  style={{ "--agent-accent": agent.accent, "--agent-soft": agent.soft }}
                >
                  <div>
                    <div className="lp-agent-icon">
                      <Icon size={20} />
                    </div>
                    <h3 className="lp-agent-title">{agent.title}</h3>
                    <p className="lp-agent-desc">{agent.desc}</p>
                  </div>
                  <span className="lp-agent-cta">
                    Explore Agent <ArrowRight size={13} />
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── 4. HOW IT WORKS SECTION ─────────────────────────────────────── */}
      <section id="how-it-works" className="lp-section lp-section-alt">
        <div className="lp-container">
          <div className="lp-section-head">
            <span className="lp-eyebrow">How It Works</span>
            <h2 className="lp-h2">Your Career Journey, Powered by AI</h2>
            <p className="lp-lead">
              A connected four-step progression from verified profile evidence to interview readiness.
            </p>
          </div>

          <div className="lp-steps-track">
            {WORKFLOW_STEPS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.step} className="lp-step-item">
                  <div className="lp-step-node">
                    <Icon size={22} />
                  </div>
                  <div>
                    <div className="lp-step-num">{item.step}</div>
                    <h3 className="lp-step-title">{item.title}</h3>
                    <p className="lp-step-desc">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── 5. PLATFORM FEATURES (ALTERNATING TEXT & PREVIEWS) ──────────── */}
      <section id="features" className="lp-section">
        <div className="lp-container">
          <div className="lp-section-head">
            <span className="lp-eyebrow">Platform Capabilities</span>
            <h2 className="lp-h2">Everything You Need to Become Career Ready</h2>
            <p className="lp-lead">
              Purpose-built intelligence workspaces designed for clarity, grounded evidence, and measurable progress.
            </p>
          </div>

          <div className="lp-features-stack">
            {/* Feature 1: Career Intelligence */}
            <div className="lp-feature-row">
              <div className="lp-feature-copy">
                <div className="lp-feature-kicker"><Sparkles size={14} /> Career Intelligence</div>
                <h3 className="lp-feature-h3">Career Intelligence</h3>
                <p className="lp-feature-p">
                  Personalized career recommendations grounded directly in your verified skills, repositories, and project outcomes.
                </p>
                <Link to="/career-discovery" className="lp-btn-secondary">
                  Explore Career Paths <ArrowRight size={14} />
                </Link>
              </div>
              <div className="lp-feature-visual">
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--lp-text-muted)", marginBottom: "10px" }}>
                  RECOMMENDED ROLE FIT
                </div>
                {[
                  { role: "Full-Stack Systems Engineer", fit: "94% match", width: "94%" },
                  { role: "Backend & Distributed APIs", fit: "88% match", width: "88%" },
                  { role: "AI Platform Engineer", fit: "82% match", width: "82%" },
                ].map((r) => (
                  <div key={r.role} style={{ marginBottom: "10px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.83rem", fontWeight: 600, marginBottom: "4px" }}>
                      <span>{r.role}</span>
                      <span style={{ color: "var(--lp-blue)" }}>{r.fit}</span>
                    </div>
                    <div style={{ height: 7, borderRadius: 999, background: "var(--lp-surface-elevated)", overflow: "hidden" }}>
                      <div style={{ width: r.width, height: "100%", background: "linear-gradient(90deg, var(--lp-blue), var(--lp-violet))" }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Feature 2: Skill Gap Analysis */}
            <div className="lp-feature-row reverse">
              <div className="lp-feature-copy">
                <div className="lp-feature-kicker"><Target size={14} /> Competency Matrix</div>
                <h3 className="lp-feature-h3">Skill Gap Analysis</h3>
                <p className="lp-feature-p">
                  Identify missing skills, compare proficiency against target roles, and see exactly what to learn next.
                </p>
                <Link to="/skill-gap" className="lp-btn-secondary">
                  Inspect Skill Gaps <ArrowRight size={14} />
                </Link>
              </div>
              <div className="lp-feature-visual">
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "10px", fontSize: "0.78rem" }}>
                  <div style={{ padding: "10px", borderRadius: "8px", background: "var(--lp-bg-subtle)", border: "1px solid var(--lp-border)" }}>
                    <div style={{ fontWeight: 700, color: "#10b981", marginBottom: "6px" }}>Evidenced</div>
                    <div>React • FastAPI • SQL</div>
                  </div>
                  <div style={{ padding: "10px", borderRadius: "8px", background: "var(--lp-bg-subtle)", border: "1px solid var(--lp-border)" }}>
                    <div style={{ fontWeight: 700, color: "var(--lp-blue)", marginBottom: "6px" }}>Developing</div>
                    <div>Docker • Redis</div>
                  </div>
                  <div style={{ padding: "10px", borderRadius: "8px", background: "var(--lp-bg-subtle)", border: "1px solid var(--lp-border)" }}>
                    <div style={{ fontWeight: 700, color: "#f59e0b", marginBottom: "6px" }}>Priority Gap</div>
                    <div>Kubernetes • Kafka</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Feature 3: AI Mock Interviews */}
            <div className="lp-feature-row">
              <div className="lp-feature-copy">
                <div className="lp-feature-kicker"><Mic size={14} /> Adaptive Studio</div>
                <h3 className="lp-feature-h3">AI Mock Interviews</h3>
                <p className="lp-feature-p">
                  Practice technical, DSA, GitHub codebase, and HR interviews with adaptive follow-up questions and voice interaction.
                </p>
                <Link to="/ai/interview" className="lp-btn-secondary">
                  Launch Interview Studio <ArrowRight size={14} />
                </Link>
              </div>
              <div className="lp-feature-visual">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
                  <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "var(--lp-violet)" }}>CYRA • ADAPTIVE ROUND</span>
                  <span style={{ fontSize: "0.74rem", color: "var(--lp-text-muted)" }}>EN • TA • HI • ML</span>
                </div>
                <div style={{ fontSize: "0.86rem", fontWeight: 600, marginBottom: "8px" }}>
                  &ldquo;Walk me through how your backend handles idempotency under retry storms.&rdquo;
                </div>
                <div style={{ fontSize: "0.78rem", color: "var(--lp-text-secondary)", padding: "8px 10px", borderRadius: "8px", background: "var(--lp-bg-subtle)" }}>
                  Answer Coach: Clarify key storage → atomic lock → dead-letter fallback.
                </div>
              </div>
            </div>

            {/* Feature 4: Intelligent Learning Roadmaps */}
            <div className="lp-feature-row reverse">
              <div className="lp-feature-copy">
                <div className="lp-feature-kicker"><Layers size={14} /> Structured Progression</div>
                <h3 className="lp-feature-h3">Intelligent Learning Roadmaps</h3>
                <p className="lp-feature-p">
                  Receive structured, stage-by-stage learning paths calibrated to your skill gaps and target engineering role.
                </p>
                <Link to="/career-roadmap" className="lp-btn-secondary">
                  View Roadmaps <ArrowRight size={14} />
                </Link>
              </div>
              <div className="lp-feature-visual">
                {[
                  { stage: "Stage 1", title: "Core Distributed Patterns & Caching", status: "Completed" },
                  { stage: "Stage 2", title: "Container Orchestration & CI Pipelines", status: "In Progress" },
                  { stage: "Stage 3", title: "Observability & Incident Drills", status: "Upcoming" },
                ].map((m) => (
                  <div key={m.stage} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid var(--lp-border)", fontSize: "0.82rem" }}>
                    <div>
                      <span style={{ fontWeight: 700, color: "var(--lp-blue)", marginRight: "8px" }}>{m.stage}</span>
                      <span>{m.title}</span>
                    </div>
                    <span style={{ fontSize: "0.74rem", color: "var(--lp-text-muted)" }}>{m.status}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Feature 5: Coding Performance */}
            <div className="lp-feature-row">
              <div className="lp-feature-copy">
                <div className="lp-feature-kicker"><Code2 size={14} /> Algorithmic Telemetry</div>
                <h3 className="lp-feature-h3">Coding Performance</h3>
                <p className="lp-feature-p">
                  Analyze coding activity, algorithmic pattern mastery, and Big-O problem-solving readiness in one workbench.
                </p>
                <Link to="/dsa-practice" className="lp-btn-secondary">
                  Open DSA Workbench <ArrowRight size={14} />
                </Link>
              </div>
              <div className="lp-feature-visual">
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "10px", textAlign: "center" }}>
                  {[
                    { k: "Trees & Graphs", v: "Strong" },
                    { k: "Dynamic Prog.", v: "Practicing" },
                    { k: "Sliding Window", v: "Mastered" },
                  ].map((item) => (
                    <div key={item.k} style={{ padding: "12px 8px", borderRadius: "8px", background: "var(--lp-bg-subtle)", border: "1px solid var(--lp-border)" }}>
                      <div style={{ fontSize: "0.78rem", fontWeight: 700 }}>{item.k}</div>
                      <div style={{ fontSize: "0.74rem", color: "var(--lp-blue)", marginTop: "4px", fontWeight: 600 }}>{item.v}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Feature 6: Knowledge Graph Intelligence */}
            <div className="lp-feature-row reverse">
              <div className="lp-feature-copy">
                <div className="lp-feature-kicker"><Network size={14} /> Graph Reasoning</div>
                <h3 className="lp-feature-h3">Knowledge Graph Intelligence</h3>
                <p className="lp-feature-p">
                  Visualize relationships between skills, technologies, prerequisites, and target career roles across your evidence.
                </p>
                <Link to="/ai/intelligence" className="lp-btn-secondary">
                  Open AI Intelligence <ArrowRight size={14} />
                </Link>
              </div>
              <div className="lp-feature-visual">
                <div style={{ fontSize: "0.8rem", color: "var(--lp-text-secondary)", display: "flex", flexDirection: "column", gap: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <CheckCircle2 size={15} color="#2563eb" />
                    <span><strong>Python + FastAPI + SQL</strong> → Backend Development</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <CheckCircle2 size={15} color="#7c3aed" />
                    <span><strong>React + System Design</strong> → Full-Stack Architecture</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <CheckCircle2 size={15} color="#0d9488" />
                    <span><strong>Python + ML</strong> → Applied AI Engineering</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 6. KNOWLEDGE GRAPH SHOWCASE ─────────────────────────────────── */}
      <section className="lp-section lp-section-alt">
        <div className="lp-container lp-kg-grid">
          <div>
            <span className="lp-eyebrow">Knowledge Graph Foundation</span>
            <h2 className="lp-h2">Understand Your Skills Beyond Your Resume</h2>
            <p className="lp-lead" style={{ marginBottom: "18px" }}>
              CareerVerse connects skills, technologies, projects and career requirements through an intelligent knowledge graph.
            </p>
            <div
              style={{
                padding: "14px 16px",
                borderRadius: "10px",
                background: "var(--lp-surface)",
                border: "1px solid var(--lp-border-strong)",
                fontSize: "0.86rem",
              }}
            >
              <div style={{ fontWeight: 700, color: "var(--lp-blue)", marginBottom: "4px" }}>
                Selected Node: {activeNodeObj.label}
              </div>
              <div style={{ color: "var(--lp-text-secondary)" }}>
                Connected to: {activeNodeObj.links.join(" • ")}
              </div>
            </div>
          </div>

          <div className="lp-kg-canvas">
            <svg viewBox="0 0 470 320" width="100%" role="img" aria-label="Interactive Skill Knowledge Graph">
              {/* Edges */}
              <g stroke="var(--lp-border-strong)" strokeWidth="1.6">
                <line x1="110" y1="78" x2="155" y2="175" />
                <line x1="110" y1="78" x2="268" y2="145" />
                <line x1="155" y1="175" x2="92" y2="262" />
                <line x1="155" y1="175" x2="245" y2="268" />
                <line x1="92" y1="262" x2="245" y2="268" />
                <line x1="370" y1="74" x2="365" y2="195" />
                <line x1="365" y1="195" x2="245" y2="268" />
                <line x1="268" y1="145" x2="365" y2="195" />
              </g>

              {GRAPH_NODES.map((node) => {
                const isSelected = node.id === selectedGraphNode;
                return (
                  <g
                    key={node.id}
                    onClick={() => setSelectedGraphNode(node.id)}
                    style={{ cursor: "pointer" }}
                  >
                    <rect
                      x={node.x - 62}
                      y={node.y - 18}
                      width="124"
                      height="36"
                      rx="18"
                      fill={isSelected ? "#2563eb" : "var(--lp-surface-elevated)"}
                      stroke={isSelected ? "#7c3aed" : "var(--lp-border-strong)"}
                      strokeWidth="1.5"
                    />
                    <text
                      x={node.x}
                      y={node.y + 4}
                      textAnchor="middle"
                      fontSize="11.5"
                      fontWeight="700"
                      fill={isSelected ? "#ffffff" : "var(--lp-text)"}
                    >
                      {node.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </section>

      {/* ── 7. INTERVIEW EXPERIENCE SHOWCASE ────────────────────────────── */}
      <section id="interview-preview" className="lp-section">
        <div className="lp-container">
          <div className="lp-section-head">
            <span className="lp-eyebrow">Interview Studio Preview</span>
            <h2 className="lp-h2">Practice Smarter. Perform Better.</h2>
            <p className="lp-lead">
              Switch seamlessly across Technical, DSA Coding, GitHub Codebase, and HR / STAR interview modes with live Answer Coaching and Socratic follow-ups.
            </p>
          </div>

          <div className="lp-studio-preview">
            <div className="lp-studio-topbar">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <Bot size={18} color="var(--lp-blue)" />
                <strong style={{ fontSize: "0.9rem" }}>CareerVerse Interview Studio</strong>
              </div>
              <div className="lp-studio-tabs">
                {Object.entries(INTERVIEW_PREVIEWS).map(([key, item]) => (
                  <button
                    key={key}
                    type="button"
                    className={`lp-studio-tab ${activePreviewTab === key ? "active" : ""}`}
                    onClick={() => setActivePreviewTab(key)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lp-studio-body">
              <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <div style={{ padding: "16px", borderRadius: "10px", background: "var(--lp-bg-subtle)", border: "1px solid var(--lp-border)" }}>
                  <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "var(--lp-blue)", marginBottom: "6px" }}>
                    {preview.badge}
                  </div>
                  <div style={{ fontSize: "0.98rem", fontWeight: 700, marginBottom: "8px" }}>
                    {preview.question}
                  </div>
                  <div style={{ fontSize: "0.76rem", color: "var(--lp-text-muted)" }}>{preview.evidence}</div>
                </div>

                <div style={{ padding: "14px", borderRadius: "10px", background: "var(--lp-bg)", border: "1px solid var(--lp-border-strong)", fontSize: "0.84rem", fontFamily: activePreviewTab === "dsa" ? "monospace" : "inherit", whiteSpace: "pre-wrap", color: "var(--lp-text-secondary)" }}>
                  {preview.answerSnippet}
                </div>

                <div style={{ padding: "10px 14px", borderRadius: "8px", background: "var(--lp-accent-soft)", fontSize: "0.8rem", fontWeight: 600, color: "var(--lp-blue)" }}>
                  {preview.followUp}
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div style={{ padding: "14px", borderRadius: "10px", background: "var(--lp-bg-subtle)", border: "1px solid var(--lp-border)" }}>
                  <div style={{ fontSize: "0.8rem", fontWeight: 700, marginBottom: "8px", color: "var(--lp-violet)" }}>
                    {preview.coachTitle}
                  </div>
                  <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.8rem", color: "var(--lp-text-secondary)", display: "flex", flexDirection: "column", gap: "5px" }}>
                    {preview.coachPoints.map((pt) => (
                      <li key={pt}>{pt}</li>
                    ))}
                  </ul>
                </div>

                <div style={{ padding: "14px", borderRadius: "10px", background: "var(--lp-bg-subtle)", border: "1px solid var(--lp-border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ fontSize: "0.72rem", color: "var(--lp-text-muted)", fontWeight: 700 }}>CYRA EVALUATION</div>
                    <div style={{ fontSize: "0.84rem", fontWeight: 700 }}>Structured &amp; Clear</div>
                  </div>
                  <div style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--lp-blue)" }}>{preview.score}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 8. FINAL CALL TO ACTION ─────────────────────────────────────── */}
      <section id="about" className="lp-section">
        <div className="lp-container">
          <div className="lp-cta-box">
            <h2 className="lp-h2">Your Next Career Milestone Starts Here.</h2>
            <p className="lp-lead" style={{ maxWidth: 560, margin: "0 auto 24px" }}>
              Build your profile, discover your potential and prepare confidently with CareerVerse AI.
            </p>
            <div style={{ display: "flex", gap: "12px", justifyContent: "center", flexWrap: "wrap" }}>
              <Link to="/register" className="lp-btn-primary">
                <span>Get Started</span>
                <ArrowRight size={16} />
              </Link>
              <a href="#features" className="lp-btn-secondary">
                Explore Features
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── 9. PROFESSIONAL FOOTER ──────────────────────────────────────── */}
      <footer className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer-grid">
            <div>
              <a href="#home" className="lp-brand" style={{ marginBottom: "10px" }}>
                <CareerVerseLogo size={30} />
                <span>CareerVerse AI</span>
              </a>
              <p style={{ fontSize: "0.85rem", color: "var(--lp-text-secondary)", maxWidth: 280, margin: "10px 0 0" }}>
                AI-powered career intelligence, skill-gap analysis, adaptive mock interviews, and personalized learning roadmaps.
              </p>
            </div>

            <div className="lp-footer-col">
              <h4>Product</h4>
              <ul>
                <li><a href="#features">Features</a></li>
                <li><a href="#agents">AI Agents</a></li>
                <li><a href="#how-it-works">How It Works</a></li>
                <li><a href="#interview-preview">Interview Studio</a></li>
              </ul>
            </div>

            <div className="lp-footer-col">
              <h4>Platform</h4>
              <ul>
                <li><Link to="/login">Sign In</Link></li>
                <li><Link to="/register">Register</Link></li>
                <li><a href="#about">About</a></li>
                <li><a href="mailto:support@careerverse.ai">Contact</a></li>
              </ul>
            </div>

            <div className="lp-footer-col">
              <h4>Legal &amp; Social</h4>
              <ul>
                <li><a href="#about">Privacy Policy</a></li>
                <li><a href="#about">Terms and Conditions</a></li>
                <li><a href="https://github.com" target="_blank" rel="noreferrer">GitHub</a></li>
                <li><a href="https://linkedin.com" target="_blank" rel="noreferrer">LinkedIn</a></li>
              </ul>
            </div>
          </div>

          <div style={{ paddingTop: "20px", borderTop: "1px solid var(--lp-border)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "12px", fontSize: "0.8rem", color: "var(--lp-text-muted)" }}>
            <span>© {new Date().getFullYear()} CareerVerse AI. All rights reserved.</span>
            <span>Built for skills, interviews, and career growth.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
