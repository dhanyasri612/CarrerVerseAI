import { Cloud, Code2, Database, GitBranch, Server, Sparkles } from "lucide-react";

export function getSkillGapTokens(isDark) {
  return isDark
    ? {
        surface: "#0f172a",
        surfaceSubtle: "#131c31",
        border: "rgba(148, 163, 184, 0.14)",
        borderStrong: "rgba(148, 163, 184, 0.25)",
        text: "#f8fafc",
        textSoft: "#cbd5e1",
        textMuted: "#94a3b8",
        accent: "#818cf8",
        accentBg: "rgba(99, 102, 241, 0.14)",
        gradientBtn: "linear-gradient(135deg, #6366f1 0%, #7c3aed 100%)",
      }
    : {
        surface: "#ffffff",
        surfaceSubtle: "#f8fafc",
        border: "#e2e8f0",
        borderStrong: "#cbd5e1",
        text: "#0f172a",
        textSoft: "#334155",
        textMuted: "#64748b",
        accent: "#4f46e5",
        accentBg: "rgba(79, 70, 229, 0.08)",
        gradientBtn: "linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)",
      };
}

/**
 * Distinct, non-misleading skill evidence status classification:
 * - Demonstrated: Verified across >=2 sources, certification, or assessed >=75%
 * - Partially Demonstrated: Activity-backed or single-source developing evidence
 * - Not Assessed: Profile/resume evidence exists, but proficiency has not been assessed
 * - Not Demonstrated: Required/preferred by role, but no supporting evidence found
 */
export function getDistinctSkillStatus(sk) {
  if (!sk || sk.status === "verified_gap" || sk.status === "insufficient_evidence" || (sk.evidence_count || 0) === 0) {
    return {
      key: "Not Demonstrated",
      color: "#ef4444",
      bg: "rgba(239, 68, 68, 0.14)",
      bucket: "missing",
    };
  }
  if (sk.status === "strong" || sk.evidence_status === "Verified" || sk.evidence_status === "Assessed") {
    return {
      key: "Demonstrated",
      color: "#10b981",
      bg: "rgba(16, 185, 129, 0.15)",
      bucket: "demonstrated",
    };
  }
  if (sk.proficiency === null || sk.proficiency === undefined || sk.evidence_status === "Extracted" || sk.evidence_status === "Inferred") {
    return {
      key: "Not Assessed",
      color: "#94a3b8",
      bg: "rgba(148, 163, 184, 0.16)",
      bucket: "unassessed",
    };
  }
  return {
    key: "Partially Demonstrated",
    color: "#38bdf8",
    bg: "rgba(56, 189, 248, 0.14)",
    bucket: "partial",
  };
}

export function getMatchCategoryColor(category = "") {
  const c = category.toLowerCase();
  if (c.includes("strong")) return "#10b981";
  if (c.includes("potential") || c.includes("good")) return "#38bdf8";
  return "#f59e0b";
}

export function getTechIcon(name = "", category = "") {
  const n = `${name} ${category}`.toLowerCase();
  if (n.includes("cloud") || n.includes("aws") || n.includes("docker") || n.includes("kubernetes") || n.includes("devops")) return Cloud;
  if (n.includes("database") || n.includes("sql") || n.includes("vector") || n.includes("postgres")) return Database;
  if (n.includes("ai") || n.includes("ml") || n.includes("langchain") || n.includes("generative")) return Sparkles;
  if (n.includes("backend") || n.includes("api") || n.includes("system")) return Server;
  if (n.includes("git")) return GitBranch;
  return Code2;
}

export function formatTimestamp(iso) {
  if (!iso) return "Just now";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
    return d.toLocaleString(undefined, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(iso).slice(0, 16);
  }
}

export function getStoredTargetRole(searchParams) {
  const qRole = searchParams?.get("role");
  if (qRole) return qRole;
  if (typeof window !== "undefined") {
    const stored = sessionStorage.getItem("careerverse_target_role");
    if (stored) return stored;
  }
  return "Full Stack Developer";
}

export function persistTargetRole(roleName) {
  if (typeof window !== "undefined" && roleName) {
    sessionStorage.setItem("careerverse_target_role", roleName);
  }
}
