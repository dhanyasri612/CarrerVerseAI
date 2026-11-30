import React, { useState } from "react";

/**
 * A. Interview Performance Donut Chart
 * Renders real category averages (Technical, DSA, HR) with center Avg Score & interactive hover.
 */
export function InterviewDonutChart({ items = [], avgScore = null }) {
  const [hovered, setHovered] = useState(null);

  if (!items || items.length === 0) {
    return (
      <div style={{ padding: "24px 12px", textAlign: "center", fontSize: "0.84rem", color: "var(--cvd-text-muted)" }}>
        No evaluated interview rounds yet. Complete a Technical, DSA, or HR interview to populate category scores.
      </div>
    );
  }

  const colors = ["#2563eb", "#7c3aed", "#ec4899"];
  const total = items.reduce((s, i) => s + Math.max(1, i.pct), 0);
  const r = 46;
  const c = 2 * Math.PI * r;
  let offsetAcc = 0;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "20px", flexWrap: "wrap" }}>
      <div style={{ position: "relative", width: 132, height: 132, flexShrink: 0 }}>
        <svg width="132" height="132" viewBox="0 0 132 132" role="img" aria-label="Interview Performance Donut Chart">
          <circle cx="66" cy="66" r={r} fill="none" stroke="var(--cvd-border-strong)" strokeWidth="14" />
          {items.map((item, idx) => {
            const frac = Math.max(1, item.pct) / total;
            const dash = frac * c;
            const gap = c - dash;
            const segOffset = -offsetAcc;
            offsetAcc += dash;
            const color = colors[idx % colors.length];
            const isHovered = hovered === item.label;
            return (
              <circle
                key={item.label}
                cx="66"
                cy="66"
                r={r}
                fill="none"
                stroke={color}
                strokeWidth={isHovered ? "17" : "14"}
                strokeDasharray={`${dash} ${gap}`}
                strokeDashoffset={segOffset}
                transform="rotate(-90 66 66)"
                style={{ cursor: "pointer", transition: "stroke-width 0.15s ease" }}
                onMouseEnter={() => setHovered(item.label)}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}
        </svg>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <strong style={{ fontSize: "1.35rem", fontWeight: 800, lineHeight: 1.1 }}>
            {avgScore !== null ? `${avgScore}%` : "—"}
          </strong>
          <span style={{ fontSize: "0.68rem", color: "var(--cvd-text-muted)", fontWeight: 600 }}>
            Avg. Score
          </span>
        </div>
      </div>

      <div style={{ flex: 1, minWidth: 160, display: "flex", flexDirection: "column", gap: "9px" }}>
        {items.map((item, idx) => {
          const color = colors[idx % colors.length];
          return (
            <div
              key={item.label}
              onMouseEnter={() => setHovered(item.label)}
              onMouseLeave={() => setHovered(null)}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: "0.84rem",
                padding: "5px 8px",
                borderRadius: "7px",
                background: hovered === item.label ? "var(--cvd-surface-subtle)" : "transparent",
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontWeight: 600 }}>
                <span style={{ width: 9, height: 9, borderRadius: "50%", background: color }} />
                {item.label}
              </span>
              <strong>{item.pct}%</strong>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * B. Interview Score Trend Line Chart
 * Plots real evaluated session scores chronologically with hover tooltips.
 */
export function InterviewTrendLineChart({ points = [] }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  if (!points || points.length === 0) {
    return (
      <div style={{ padding: "28px 12px", textAlign: "center", fontSize: "0.84rem", color: "var(--cvd-text-muted)" }}>
        Not enough interview score history yet. Complete evaluated rounds to track your score trend over time.
      </div>
    );
  }

  const W = 380;
  const H = 165;
  const padL = 34;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? padL + plotW / 2 : padL + (idx / (points.length - 1)) * plotW;
    const y = padT + plotH - (Math.max(0, Math.min(100, p.score)) / 100) * plotH;
    return { ...p, x, y };
  });

  const linePath = coords.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`).join(" ");
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x} ${padT + plotH} L ${coords[0].x} ${padT + plotH} Z`
      : "";

  const activePoint = hoverIdx !== null ? coords[hoverIdx] : coords[coords.length - 1];

  return (
    <div style={{ width: "100%" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px", fontSize: "0.76rem", color: "var(--cvd-text-muted)" }}>
        <span>{activePoint ? `${activePoint.label}: ${activePoint.score}% (${activePoint.role || "Interview"})` : ""}</span>
        <span>0% – 100%</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ overflow: "visible" }} role="img" aria-label="Interview Score Trend Line Chart">
        <defs>
          <linearGradient id="cvdTrendArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padT + plotH - (tick / 100) * plotH;
          return (
            <g key={tick}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--cvd-border)" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9.5" fill="var(--cvd-text-muted)">
                {tick}%
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#cvdTrendArea)" />}
        {coords.length > 1 && (
          <path d={linePath} fill="none" stroke="#6366f1" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {coords.map((pt, idx) => (
          <g key={idx}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r={hoverIdx === idx ? 6 : 4.2}
              fill="#ffffff"
              stroke="#4f46e5"
              strokeWidth="2.5"
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
            />
            <text x={pt.x} y={H - 8} textAnchor="middle" fontSize="9.5" fill="var(--cvd-text-muted)">
              {pt.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * C. Skill Readiness Radar Chart
 * Compares Current vs Target proficiency across candidate skills.
 */
export function SkillRadarChart({ skills = [], large = false }) {
  const [hovered, setHovered] = useState(null);

  if (!skills || skills.length < 3) {
    return (
      <div style={{ padding: "24px 12px", textAlign: "center", fontSize: "0.84rem", color: "var(--cvd-text-muted)" }}>
        Not enough analyzed skills yet for a radar comparison. Upload a resume or run Skill Gap Analysis.
      </div>
    );
  }

  const slice = skills.slice(0, 7);
  const w = large ? 440 : 280;
  const h = large ? 320 : 230;
  const cx = w / 2;
  const cy = h / 2 - (large ? 4 : 0);
  const maxR = large ? 105 : 76;
  const n = slice.length;

  const pointAt = (idx, pct) => {
    const angle = (Math.PI * 2 * idx) / n - Math.PI / 2;
    const rad = (Math.max(5, Math.min(100, pct)) / 100) * maxR;
    return [cx + Math.cos(angle) * rad, cy + Math.sin(angle) * rad];
  };

  const toPoly = (vals) =>
    vals.map((v, i) => pointAt(i, v).join(",")).join(" ");

  const currentPoly = toPoly(slice.map((s) => s.pct));
  const targetPoly = toPoly(slice.map((s) => s.target || 85));

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: large ? "12px" : "8px", width: "100%" }}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        width="100%"
        style={{ maxWidth: large ? 460 : 280, overflow: "visible" }}
        role="img"
        aria-label="Skill Readiness Radar Chart"
      >
        {[25, 50, 75, 100].map((ring) => (
          <polygon
            key={ring}
            points={toPoly(slice.map(() => ring))}
            fill="none"
            stroke="var(--cvd-border-strong)"
            strokeWidth="1"
          />
        ))}
        {slice.map((_, idx) => {
          const [x, y] = pointAt(idx, 100);
          return <line key={idx} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--cvd-border)" />;
        })}

        {/* Target Polygon */}
        <polygon
          points={targetPoly}
          fill="rgba(124, 58, 237, 0.12)"
          stroke="#8b5cf6"
          strokeWidth={large ? "2" : "1.6"}
          strokeDasharray="5 4"
        />

        {/* Current Polygon */}
        <polygon
          points={currentPoly}
          fill="rgba(37, 99, 235, 0.25)"
          stroke="#3b82f6"
          strokeWidth={large ? "2.6" : "2.2"}
        />

        {slice.map((sk, idx) => {
          const [lx, ly] = pointAt(idx, large ? 124 : 118);
          const [px, py] = pointAt(idx, sk.pct);
          const anchor =
            Math.abs(lx - cx) < 16 ? "middle" : lx > cx ? "start" : "end";
          return (
            <g key={sk.name}>
              <circle
                cx={px}
                cy={py}
                r={hovered?.name === sk.name ? 6.5 : large ? 4.5 : 3.5}
                fill="#3b82f6"
                stroke="#ffffff"
                strokeWidth="1.5"
                style={{ cursor: "pointer" }}
                onMouseEnter={() => setHovered(sk)}
                onMouseLeave={() => setHovered(null)}
              />
              <text
                x={lx}
                y={ly + 4}
                textAnchor={large ? anchor : "middle"}
                fontSize={large ? "11.5" : "9.5"}
                fontWeight="700"
                fill="var(--cvd-text-secondary)"
              >
                {large
                  ? sk.name.length > 20 ? `${sk.name.slice(0, 19)}…` : sk.name
                  : sk.name.length > 13 ? `${sk.name.slice(0, 12)}…` : sk.name}
              </text>
            </g>
          );
        })}
      </svg>

      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "16px", fontSize: large ? "0.82rem" : "0.74rem", color: "var(--cvd-text-muted)" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontWeight: 600 }}>
          <span style={{ width: 12, height: 3, background: "#3b82f6", borderRadius: 2 }} /> Current Level
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontWeight: 600 }}>
          <span style={{ width: 12, height: 3, borderTop: "2px dashed #8b5cf6" }} /> Required Level
        </span>
        {hovered && (
          <strong style={{ color: "var(--cvd-blue)" }}>
            {hovered.name}: {hovered.pct}% / {hovered.target || 85}%
          </strong>
        )}
      </div>
    </div>
  );
}

/**
 * D. CareerVerse AI Performance Bar Chart (DSA, Resume Interview, GitHub Interview)
 * Uses CareerVerse AI internal evaluation records ONLY (excludes LeetCode/HackerRank).
 */
export function CareerVerseTracksBarChart({ tracks = [] }) {
  const [hovered, setHovered] = useState(null);
  const hasAny = tracks.some((t) => t.count > 0);

  if (!hasAny) {
    return (
      <div style={{ padding: "24px 12px", textAlign: "center", fontSize: "0.84rem", color: "var(--cvd-text-muted)" }}>
        No CareerVerse AI DSA, Resume, or GitHub interview evaluations yet. Complete an interview round on CareerVerse to track track-level scores.
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--cvd-text-muted)" }}>
        <span>CareerVerse AI Rounds Only</span>
        <span>{hovered ? `${hovered.label}: ${hovered.pct}% (${hovered.count} rounds)` : "Hover bar for score"}</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: `repeat(${tracks.length}, 1fr)`, gap: "14px", alignItems: "end", height: 138, paddingTop: 10 }}>
        {tracks.map((t) => {
          const pct = t.count > 0 ? Math.max(8, t.pct) : 4;
          return (
            <div
              key={t.label}
              onMouseEnter={() => setHovered(t)}
              onMouseLeave={() => setHovered(null)}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", height: "100%", justifyContent: "flex-end", gap: "6px", cursor: "pointer" }}
            >
              <span style={{ fontSize: "0.78rem", fontWeight: 800, color: t.count > 0 ? "var(--cvd-text)" : "var(--cvd-text-muted)" }}>
                {t.count > 0 ? `${t.pct}%` : "—"}
              </span>
              <div
                style={{
                  width: "54%",
                  height: `${pct}%`,
                  borderRadius: "8px 8px 4px 4px",
                  background: t.count > 0 ? t.color : "var(--cvd-border-strong)",
                  transition: "opacity 0.15s ease",
                  opacity: hovered && hovered.label !== t.label ? 0.65 : 1,
                }}
              />
              <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--cvd-text-secondary)", textAlign: "center" }}>
                {t.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * E. Stronger Topics vs Weaker Topics Comparative Bar Chart
 * Visualizes top-performing strengths vs lowest-scoring / gap focus areas from real profile & interview data.
 */
export function TopicStrengthsWeaknessesChart({ stronger = [], weaker = [] }) {
  const [hoveredTopic, setHoveredTopic] = useState(null);

  if (stronger.length === 0 && weaker.length === 0) {
    return (
      <div style={{ padding: "24px 12px", textAlign: "center", fontSize: "0.84rem", color: "var(--cvd-text-muted)" }}>
        Not enough skill or evaluation records yet to compare stronger and weaker topics. Upload a resume or complete a mock interview.
      </div>
    );
  }

  const renderGroup = (title, items, accentColor, bgSoft, emptyText) => (
    <div style={{ display: "flex", flexDirection: "column", gap: "9px", flex: 1, minWidth: 200 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "0.76rem", fontWeight: 800, color: accentColor, textTransform: "uppercase", letterSpacing: "0.03em" }}>
        <span>{title}</span>
        <span>{items.length}</span>
      </div>
      {items.length === 0 ? (
        <div style={{ fontSize: "0.78rem", color: "var(--cvd-text-muted)", padding: "8px 10px", borderRadius: 8, background: "var(--cvd-surface-subtle)" }}>
          {emptyText}
        </div>
      ) : (
        items.map((item) => {
          const isHovered = hoveredTopic?.name === item.name;
          return (
            <div
              key={item.name}
              onMouseEnter={() => setHoveredTopic(item)}
              onMouseLeave={() => setHoveredTopic(null)}
              style={{
                padding: "8px 10px",
                borderRadius: "9px",
                background: isHovered ? bgSoft : "var(--cvd-surface-subtle)",
                border: `1px solid ${isHovered ? accentColor : "var(--cvd-border)"}`,
                transition: "border-color 0.15s ease, background 0.15s ease",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5, gap: 8 }}>
                <span
                  style={{
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    color: "var(--cvd-text)",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                  title={item.name}
                >
                  {item.name}
                </span>
                <strong style={{ fontSize: "0.78rem", color: accentColor, flexShrink: 0 }}>
                  {item.pct}%
                </strong>
              </div>
              <div style={{ height: 6, borderRadius: 999, background: "var(--cvd-border-strong)", overflow: "hidden" }}>
                <div
                  style={{
                    width: `${Math.max(4, Math.min(100, item.pct))}%`,
                    height: "100%",
                    borderRadius: 999,
                    background: accentColor,
                  }}
                />
              </div>
              {item.source && (
                <div style={{ marginTop: 5, fontSize: "0.73rem", color: "var(--cvd-text-secondary)", lineHeight: 1.4 }}>
                  {item.source}
                </div>
              )}
              {Array.isArray(item.evidenceTags) && item.evidenceTags.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
                  {item.evidenceTags.map((tag) => (
                    <span
                      key={tag}
                      style={{
                        fontSize: "0.66rem",
                        fontWeight: 700,
                        padding: "2px 7px",
                        borderRadius: "999px",
                        background: bgSoft,
                        color: accentColor,
                      }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.76rem", color: "var(--cvd-text-muted)" }}>
        <span>Based on verified skill proficiency &amp; interview evaluations</span>
        {hoveredTopic && (
          <strong style={{ color: "var(--cvd-text)" }}>
            {hoveredTopic.name}: {hoveredTopic.pct}%
          </strong>
        )}
      </div>
      <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
        {renderGroup(
          "Stronger Domains",
          stronger,
          "#10b981",
          "rgba(16, 185, 129, 0.10)",
          "No high-confidence domains recorded yet."
        )}
        {renderGroup(
          "Weaker Domains (Focus Areas)",
          weaker,
          "#f59e0b",
          "rgba(245, 158, 11, 0.10)",
          "No weak domains identified yet."
        )}
      </div>
    </div>
  );
}
