import React, { useMemo } from "react";
import { marked } from "marked";
import { FileCode2 } from "lucide-react";

function sanitizeHtml(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/\son\w+=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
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
  isDark = true,
  palette = {},
  knownFiles = [],
  onOpenFileReference,
}) {
  const html = useMemo(() => {
    const raw = marked.parse(String(content || ""), {
      gfm: true,
      breaks: true,
    });
    return sanitizeHtml(raw);
  }, [content]);

  const fileRefs = useMemo(
    () => extractFileReferences(content, knownFiles),
    [content, knownFiles]
  );

  const borderCol = palette.border || (isDark ? "#252938" : "#e2e8f0");

  return (
    <div className="space-y-2">
      <div
        className={`cyra-md text-[12.5px] leading-relaxed break-words ${
          isDark ? "text-slate-200" : "text-slate-800"
        }`}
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
                backgroundColor: isDark ? "rgba(139,92,246,0.14)" : "rgba(139,92,246,0.1)",
                border: `1px solid ${isDark ? "rgba(139,92,246,0.35)" : "rgba(139,92,246,0.28)"}`,
                color: isDark ? "#c4b5fd" : "#6d28d9",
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
        .cyra-md h1, .cyra-md h2, .cyra-md h3, .cyra-md h4 {
          font-weight: 600;
          margin: 0.55rem 0 0.25rem;
          color: ${isDark ? "#f8fafc" : "#0f172a"};
        }
        .cyra-md h1 { font-size: 0.98rem; }
        .cyra-md h2 { font-size: 0.92rem; }
        .cyra-md h3 { font-size: 0.86rem; }
        .cyra-md p { margin: 0.25rem 0; }
        .cyra-md ul, .cyra-md ol { margin: 0.3rem 0 0.4rem 1.1rem; list-style: disc; }
        .cyra-md ol { list-style: decimal; }
        .cyra-md li { margin: 0.12rem 0; }
        .cyra-md strong { font-weight: 600; color: inherit !important; opacity: 1 !important; }
        .cyra-md code {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 0.88em;
          padding: 0.08rem 0.3rem;
          border-radius: 4px;
          background: ${isDark ? "rgba(148,163,184,0.16)" : "rgba(15,23,42,0.07)"};
        }
        .cyra-md pre {
          margin: 0.45rem 0;
          padding: 0.55rem 0.7rem;
          border-radius: 6px;
          overflow-x: auto;
          background: ${isDark ? "#0b0d13" : "#f8fafc"};
          border: 1px solid ${borderCol};
        }
        .cyra-md pre code { background: transparent; padding: 0; font-size: 11.5px; }
        .cyra-md table { width: 100%; border-collapse: collapse; margin: 0.45rem 0; font-size: 11.5px; }
        .cyra-md th, .cyra-md td { border: 1px solid ${borderCol}; padding: 0.28rem 0.45rem; text-align: left; }
        .cyra-md blockquote {
          border-left: 2px solid #8b5cf6;
          padding-left: 0.6rem;
          margin: 0.35rem 0;
          opacity: 0.9;
        }
      `}</style>
    </div>
  );
}
