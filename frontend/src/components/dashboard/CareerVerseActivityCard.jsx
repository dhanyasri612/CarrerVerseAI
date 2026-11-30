import React, { useMemo, useState } from "react";
import { Award, Calendar, CheckCircle2, Flame, Layers, Lock, Trophy } from "lucide-react";
import { getYearlyActivityData } from "../../services/activityTracker";

const ACTIVITY_FILTERS = [
  { id: "all", label: "All Activity" },
  { id: "dsa", label: "DSA" },
  { id: "interview", label: "Interviews" },
  { id: "learning", label: "Learning" },
  { id: "project", label: "Projects" },
];

const BADGE_MILESTONES = [
  { days: 7, title: "7 Days", desc: "Active 7 consecutive days", color: "#7c3aed" },
  { days: 30, title: "30 Days", desc: "Active 30 consecutive days", color: "#d97706" },
  { days: 100, title: "100 Days", desc: "Active 100 consecutive days", color: "#4f46e5" },
  { days: 365, title: "365 Days", desc: "Active 365 consecutive days", color: "#0284c7" },
];

export default function CareerVerseActivityCard({
  extraActivities = [],
  onFilterChange,
}) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [filter, setFilter] = useState("all");
  const [hoveredCell, setHoveredCell] = useState(null);
  const [selectedBadge, setSelectedBadge] = useState(null);

  const yearly = useMemo(
    () => getYearlyActivityData(selectedYear, filter, extraActivities),
    [selectedYear, filter, extraActivities]
  );

  const years = [currentYear, currentYear - 1, currentYear - 2];

  // Progress ring math (target dynamically scales if not configured)
  const targetGoal = Math.max(yearly.totalActivities, 50);
  const ringPct = yearly.totalActivities === 0 ? 0 : Math.min(100, Math.round((yearly.totalActivities / targetGoal) * 100));
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (ringPct / 100) * circumference;

  const earnedBadges = BADGE_MILESTONES.filter((b) => yearly.longestStreak >= b.days);
  const latestEarned = earnedBadges.length > 0 ? earnedBadges[earnedBadges.length - 1] : null;

  const handleFilterClick = (id) => {
    setFilter(id);
    if (onFilterChange) onFilterChange(id);
  };

  const heatColor = (level, inYear) => {
    if (!inYear) return "transparent";
    if (level === 3) return "var(--cvd-heat-3)";
    if (level === 2) return "var(--cvd-heat-2)";
    if (level === 1) return "var(--cvd-heat-1)";
    return "var(--cvd-heat-0)";
  };

  return (
    <section className="cvd-card" data-testid="careerverse-activity-section">
      {/* Header + Filter Controls + Year Selector */}
      <div className="cvd-activity-top">
        <div>
          <h2 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 800, color: "var(--cvd-text)" }}>
            CareerVerse Activity
          </h2>
          <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--cvd-text-muted)" }}>
            Your overall practice and learning activity on CareerVerse.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <div className="cvd-filter-pills" role="tablist" aria-label="Activity Filters">
            {ACTIVITY_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                className={`cvd-pill-btn ${filter === f.id ? "active" : ""}`}
                onClick={() => handleFilterClick(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Select Activity Year"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            style={{
              padding: "6px 10px",
              borderRadius: "8px",
              border: "1px solid var(--cvd-border-strong)",
              background: "var(--cvd-surface-subtle)",
              color: "var(--cvd-text)",
              fontSize: "0.8rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary Ring + Breakdowns | Streaks + 52-Week Heatmap */}
      <div className="cvd-activity-body">
        {/* Left: Circular Progress + Category Breakdowns */}
        <div className="cvd-ring-panel">
          <div style={{ position: "relative", width: 124, height: 124, flexShrink: 0 }}>
            <svg width="124" height="124" viewBox="0 0 124 124">
              <defs>
                <linearGradient id="cvdRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#3b82f6" />
                  <stop offset="100%" stopColor="#7c3aed" />
                </linearGradient>
              </defs>
              <circle
                cx="62"
                cy="62"
                r={radius}
                fill="none"
                stroke="var(--cvd-border-strong)"
                strokeWidth="10"
              />
              <circle
                cx="62"
                cy="62"
                r={radius}
                fill="none"
                stroke="url(#cvdRingGrad)"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                transform="rotate(-90 62 62)"
              />
            </svg>
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
              }}
            >
              <strong style={{ fontSize: "1.35rem", fontWeight: 800, lineHeight: 1.1 }}>
                {yearly.totalActivities}
              </strong>
              <span style={{ fontSize: "0.66rem", color: "var(--cvd-text-muted)", fontWeight: 600 }}>
                Completed
              </span>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "8px", flex: 1, minWidth: 0 }}>
            {[
              { label: "DSA", count: yearly.countsByCategory.dsa, color: "#2563eb" },
              { label: "Interviews", count: yearly.countsByCategory.interview, color: "#7c3aed" },
              { label: "Learning", count: yearly.countsByCategory.learning, color: "#10b981" },
            ].map((cat) => (
              <div
                key={cat.label}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "7px 10px",
                  borderRadius: "8px",
                  background: "var(--cvd-surface-subtle)",
                  border: "1px solid var(--cvd-border)",
                  fontSize: "0.78rem",
                }}
              >
                <span style={{ fontWeight: 600, color: "var(--cvd-text-secondary)" }}>{cat.label}</span>
                <strong style={{ color: cat.color }}>{cat.count}</strong>
              </div>
            ))}
          </div>
        </div>

        {/* Right: 4 Streak Stats + 52-Week Contribution Heatmap */}
        <div style={{ minWidth: 0 }}>
          <div className="cvd-streak-grid">
            <div className="cvd-streak-tile">
              <Flame size={18} color="#f97316" />
              <div>
                <div style={{ fontSize: "0.95rem", fontWeight: 800 }}>{yearly.currentStreak} Days</div>
                <div style={{ fontSize: "0.7rem", color: "var(--cvd-text-muted)" }}>Current Streak</div>
              </div>
            </div>
            <div className="cvd-streak-tile">
              <Trophy size={18} color="#eab308" />
              <div>
                <div style={{ fontSize: "0.95rem", fontWeight: 800 }}>{yearly.longestStreak} Days</div>
                <div style={{ fontSize: "0.7rem", color: "var(--cvd-text-muted)" }}>Longest Streak</div>
              </div>
            </div>
            <div className="cvd-streak-tile">
              <Calendar size={18} color="#6366f1" />
              <div>
                <div style={{ fontSize: "0.95rem", fontWeight: 800 }}>{yearly.totalActiveDays}</div>
                <div style={{ fontSize: "0.7rem", color: "var(--cvd-text-muted)" }}>Active Days</div>
              </div>
            </div>
            <div className="cvd-streak-tile">
              <Layers size={18} color="#2563eb" />
              <div>
                <div style={{ fontSize: "0.95rem", fontWeight: 800 }}>{yearly.totalActivities}</div>
                <div style={{ fontSize: "0.7rem", color: "var(--cvd-text-muted)" }}>Total Activities</div>
              </div>
            </div>
          </div>

          {/* 52/53-Week Contribution Heatmap */}
          <div className="cvd-heatmap-scroll">
            <div style={{ display: "inline-flex", flexDirection: "column", gap: "4px", minWidth: "max-content" }}>
              {/* Month Labels */}
              <div style={{ display: "flex", paddingLeft: "28px", height: "16px", position: "relative", fontSize: "0.7rem", color: "var(--cvd-text-muted)", fontWeight: 600 }}>
                {yearly.monthLabels.map((m) => (
                  <span
                    key={`${m.label}-${m.weekIdx}`}
                    style={{ position: "absolute", left: `${28 + m.weekIdx * 15}px` }}
                  >
                    {m.label}
                  </span>
                ))}
              </div>

              <div style={{ display: "flex", gap: "6px" }}>
                {/* Day of week labels */}
                <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", fontSize: "0.66rem", color: "var(--cvd-text-muted)", width: "22px", padding: "2px 0" }}>
                  <span></span>
                  <span>Mon</span>
                  <span></span>
                  <span>Wed</span>
                  <span></span>
                  <span>Fri</span>
                  <span></span>
                </div>

                {/* Weeks columns */}
                <div style={{ display: "flex", gap: "3px" }} data-testid="activity-heatmap-grid">
                  {yearly.weeks.map((week, wIdx) => (
                    <div key={wIdx} style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                      {week.map((day) => (
                        <div
                          key={day.date}
                          onMouseEnter={() => day.inYear && setHoveredCell(day)}
                          onMouseLeave={() => setHoveredCell(null)}
                          title={day.inYear ? `${day.date}: ${day.count} ${day.count === 1 ? "activity" : "activities"}` : ""}
                          style={{
                            width: 12,
                            height: 12,
                            borderRadius: 2.5,
                            background: heatColor(day.level, day.inYear),
                            cursor: day.inYear ? "pointer" : "default",
                          }}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Tooltip readout + Legend */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px", marginTop: "8px", fontSize: "0.72rem", color: "var(--cvd-text-muted)" }}>
            <span>
              {hoveredCell
                ? `${hoveredCell.date}: ${hoveredCell.count} ${hoveredCell.count === 1 ? "activity" : "activities"}`
                : `Hover over any square to inspect ${selectedYear} daily activity`}
            </span>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <span>No activity</span>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--cvd-heat-0)" }} />
              <span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--cvd-heat-1)" }} />
              <span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--cvd-heat-2)" }} />
              <span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--cvd-heat-3)" }} />
              <span>5+ activities</span>
            </div>
          </div>
        </div>
      </div>

      {/* Badges & Achievements */}
      <div className="cvd-badges-row">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
            <Award size={16} color="var(--cvd-violet)" />
            <strong style={{ fontSize: "0.88rem" }}>Badges</strong>
            <span style={{ padding: "2px 8px", borderRadius: "999px", background: "var(--cvd-accent-soft)", color: "var(--cvd-blue)", fontSize: "0.72rem", fontWeight: 700 }}>
              {earnedBadges.length} / {BADGE_MILESTONES.length}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            {BADGE_MILESTONES.map((badge) => {
              const earned = yearly.longestStreak >= badge.days;
              return (
                <button
                  key={badge.days}
                  type="button"
                  onClick={() => setSelectedBadge({ ...badge, earned })}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 66,
                    height: 70,
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    opacity: earned ? 1 : 0.45,
                  }}
                  title={`${badge.title} Streak — ${earned ? "Earned" : "Locked"}`}
                >
                  <div
                    style={{
                      width: 48,
                      height: 52,
                      clipPath: "polygon(50% 0%, 95% 25%, 95% 75%, 50% 100%, 5% 75%, 5% 25%)",
                      background: earned ? badge.color : "var(--cvd-heat-0)",
                      color: earned ? "#ffffff" : "var(--cvd-text-muted)",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.7rem",
                      fontWeight: 800,
                      lineHeight: 1.05,
                    }}
                  >
                    {earned ? <span>{badge.days}</span> : <Lock size={14} />}
                    <span style={{ fontSize: "0.56rem", fontWeight: 600 }}>Days</span>
                  </div>
                </button>
              );
            })}
          </div>
          {selectedBadge && (
            <div style={{ marginTop: "6px", fontSize: "0.76rem", color: "var(--cvd-text-secondary)" }}>
              <strong>{selectedBadge.title} Streak:</strong> {selectedBadge.desc} ({selectedBadge.earned ? "Earned" : `Locked — reach a ${selectedBadge.days}-day streak`})
            </div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
            padding: "10px 14px",
            borderRadius: "10px",
            background: "var(--cvd-surface-subtle)",
            border: "1px solid var(--cvd-border)",
          }}
        >
          <CheckCircle2 size={20} color={latestEarned ? "#10b981" : "var(--cvd-text-muted)"} />
          <div>
            <div style={{ fontSize: "0.7rem", color: "var(--cvd-text-muted)", fontWeight: 700 }}>
              Most Recent Badge
            </div>
            <div style={{ fontSize: "0.86rem", fontWeight: 700 }}>
              {latestEarned ? `${latestEarned.title} Streak` : "No streak badge earned yet"}
            </div>
            <div style={{ fontSize: "0.72rem", color: "var(--cvd-text-secondary)" }}>
              {latestEarned ? latestEarned.desc : "Complete 7 consecutive days of practice to unlock your first badge."}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
