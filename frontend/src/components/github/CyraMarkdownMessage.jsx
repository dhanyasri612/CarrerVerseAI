import React, { useMemo } from "react";
import { marked } from "marked";
import { FileCode2 } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";

function sanitizeHtml(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/\son\w+=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
}

/**
 * Converts accidental raw LaTeX math sequences into clean readable Unicode/plain expressions
 * while leaving fenced code blocks untouched.
 */
function formatReadableMath(text) {
  const src = String(text || "");
  const parts = src.split(/(```[\s\S]*?```)/g);
  return parts
    .map((part) => {
      if (part.startsWith("```")) return part;
      let out = part
        .replace(/\\\[([\s\S]*?)\\\]/g, (_, inner) => `\n\n\`${inner.trim()}\`\n\n`)
        .replace(/\\\(([\s\S]*?)\\\)/g, (_, inner) => `\`${inner.trim()}\``)
        .replace(/\$\$([\s\S]*?)\$\$/g, (_, inner) => `\n\n\`${inner.trim()}\`\n\n`)
        .replace(/\\underbrace\{([^{}]*)\}_\{([^{}]*)\}/g, "$1 ($2)")
        .replace(/\\(?:text|mathrm|mathbf|mathit)\{([^{}]*)\}/g, "$1")
        .replace(/\\Longleftrightarrow|\\iff/g, " <=> ")
        .replace(/\\Longrightarrow|\\Rightarrow/g, " => ")
        .replace(/\\longrightarrow|\\rightarrow|\\to(?![a-zA-Z])/g, " -> ")
        .replace(/\\leq|\\le(?![a-zA-Z])/g, " ≤ ")
        .replace(/\\geq|\\ge(?![a-zA-Z])/g, " ≥ ")
        .replace(/\\neq|\\ne(?![a-zA-Z])/g, " != ")
        .replace(/\\times(?![a-zA-Z])/g, " * ")
        .replace(/\\cdot(?![a-zA-Z])/g, " * ")
        .replace(/\\quad|\\qquad/g, "  ")
        .replace(/\\sum/g, "sum")
        .replace(/\\infty/g, "infinity")
        .replace(/\\ldots|\\dots/g, "...")
        .replace(/\\left|\\right/g, "")
        .replace(/\\\{/g, "{")
        .replace(/\\\}/g, "}")
        .replace(/_\{([^{}]+)\}/g, "_$1");
      return out;
    })
    .join("");
}

/**
 * Extracts clickable repository file references (e.g. `src/App.jsx:14` or `Main.java`)
 * that match actual files in the active repository.
 */
function extractFileReferences(text = "", knownFiles = []) {
  if (!text || !Array.isArray(knownFiles) || knownFiles.length === 0) return [];
  const matches = [];
  const seen = new Set();

  for (const f of knownFiles) {
    const fp = String(f.file_path || "");
    if (!fp) continue;
    const base = fp.split("/").pop();
    const escapedPath = fp.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const escapedBase = base ? base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "";

    const pathRegex = new RegExp(`(?:${escapedPath}|${escapedBase})(?::(\\d+)|\\s*\\(?L(\\d+))?`, "g");
    let m;
    while ((m = pathRegex.exec(text)) !== null) {
      const line = Number(m[1] || m[2] || 1);
      const key = `${fp}:${line}`;
      if (!seen.has(key)) {
        seen.add(key);
        matches.push({ file: f, filePath: fp, line, label: line > 1 ? `${base}:${line}` : base });
      }
      if (matches.length >= 6) return matches;
    }
  }
  return matches;
}

export default function CyraMarkdownMessage({
  content = "",
  isDark = undefined,
  palette = {},
  knownFiles = [],
  onOpenFileReference,
}) {
  const { theme } = useTheme();
  const effectiveDark =
    typeof isDark === "boolean"
      ? isDark
      : theme === "dark" ||
        (typeof document !== "undefined" && document.documentElement.getAttribute("data-theme") === "dark");

  const html = useMemo(() => {
    const cleaned = formatReadableMath(content);
    const raw = marked.parse(String(cleaned || ""), {
      gfm: true,
      breaks: true,
    });
    return sanitizeHtml(raw);
  }, [content]);

  const fileRefs = useMemo(
    () => extractFileReferences(content, knownFiles),
    [content, knownFiles]
  );

  const borderCol = palette.border || (effectiveDark ? "#252938" : "#cbd5e1");
  const textPrimary = effectiveDark ? "#e2e8f0" : "#0f172a";
  const headingPrimary = effectiveDark ? "#f8fafc" : "#0f172a";
  const codeBg = effectiveDark ? "#0b0d13" : "#f1f5f9";
  const codeText = effectiveDark ? "#e2e8f0" : "#0f172a";

  return (
    <div className="space-y-2">
      <div
        className={`cyra-md text-[12.5px] leading-relaxed break-words ${
          effectiveDark ? "text-slate-200" : "text-slate-800"
        }`}
        style={{ color: textPrimary }}
        dangerouslySetInnerHTML={{ __html: html }}
      />

      {fileRefs.length > 0 && onOpenFileReference && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {fileRefs.map((ref) => (
            <button
              key={`${ref.filePath}:${ref.line}`}
              type="button"
              onClick={() => onOpenFileReference(ref.file, ref.line)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono transition-colors hover:opacity-90"
              style={{
                backgroundColor: effectiveDark ? "rgba(139,92,246,0.14)" : "rgba(139,92,246,0.1)",
                border: `1px solid ${effectiveDark ? "rgba(139,92,246,0.35)" : "rgba(139,92,246,0.28)"}`,
                color: effectiveDark ? "#c4b5fd" : "#6d28d9",
              }}
              title={`Open ${ref.filePath}${ref.line > 1 ? ` at line ${ref.line}` : ""}`}
            >
              <FileCode2 className="w-3 h-3 shrink-0" />
              <span>{ref.label}</span>
            </button>
          ))}
        </div>
      )}

      <style>{`
        .cyra-md { color: ${textPrimary}; }
        .cyra-md h1, .cyra-md h2, .cyra-md h3, .cyra-md h4 {
          font-weight: 700;
          margin: 0.65rem 0 0.3rem;
          color: ${headingPrimary} !important;
        }
        .cyra-md h1 { font-size: 0.98rem; }
        .cyra-md h2 { font-size: 0.92rem; }
        .cyra-md h3 { font-size: 0.86rem; }
        .cyra-md p { margin: 0.3rem 0; color: ${textPrimary}; }
        .cyra-md ul, .cyra-md ol { margin: 0.35rem 0 0.45rem 1.2rem; list-style: disc; color: ${textPrimary}; }
        .cyra-md ol { list-style: decimal; }
        .cyra-md li { margin: 0.16rem 0; }
        .cyra-md strong { font-weight: 700; color: ${headingPrimary} !important; opacity: 1 !important; }
        .cyra-md code {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 0.88em;
          padding: 0.1rem 0.35rem;
          border-radius: 4px;
          color: ${codeText};
          background: ${effectiveDark ? "rgba(148,163,184,0.18)" : "rgba(15,23,42,0.08)"};
        }
        .cyra-md pre {
          margin: 0.5rem 0;
          padding: 0.65rem 0.8rem;
          border-radius: 8px;
          overflow-x: auto;
          background: ${codeBg};
          color: ${codeText};
          border: 1px solid ${borderCol};
        }
        .cyra-md pre code { background: transparent; padding: 0; font-size: 12px; color: ${codeText}; }
        .cyra-md table { width: 100%; border-collapse: collapse; margin: 0.5rem 0; font-size: 12px; color: ${textPrimary}; }
        .cyra-md th, .cyra-md td { border: 1px solid ${borderCol}; padding: 0.35rem 0.5rem; text-align: left; }
        .cyra-md th { background: ${effectiveDark ? "rgba(255,255,255,0.04)" : "rgba(15,23,42,0.04)"}; font-weight: 700; }
        .cyra-md blockquote {
          border-left: 3px solid #8b5cf6;
          padding-left: 0.65rem;
          margin: 0.4rem 0;
          color: ${textPrimary};
          opacity: 0.92;
        }
      `}</style>
    </div>
  );
}
