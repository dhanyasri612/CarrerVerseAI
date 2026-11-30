import React, { useMemo, useState } from "react";
import { marked } from "marked";
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ExternalLink,
  ImageOff,
  FileCode2,
  Eye,
} from "lucide-react";
import {
  isImageFile,
  isMarkdownFile,
  resolveGitHubAssetUrl,
} from "../../utils/githubIdeHelpers";

function sanitizeHtmlBasic(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/\son\w+=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
}

export default function IdeAssetAndMarkdownViewer({
  filePath = "",
  content = "",
  repoUrl = "",
  defaultBranch = "main",
  isDark = true,
  palette = {},
  onSwitchToRawEditor,
}) {
  const [zoom, setZoom] = useState(1);
  const [imgError, setImgError] = useState(false);

  const isImg = isImageFile(filePath);
  const isMd = isMarkdownFile(filePath);
  const isSvg = String(filePath).toLowerCase().endsWith(".svg");

  const imageSrc = useMemo(() => {
    setImgError(false);
    const trimmed = String(content || "").trim();
    if (isSvg && trimmed.includes("<svg")) {
      return `data:image/svg+xml;utf8,${encodeURIComponent(trimmed)}`;
    }
    if (/^(https?:|data:image\/)/i.test(trimmed)) {
      return trimmed;
    }
    return resolveGitHubAssetUrl(repoUrl, defaultBranch, "", filePath);
  }, [filePath, content, repoUrl, defaultBranch, isSvg]);

  const renderedMarkdown = useMemo(() => {
    if (!isMd) return "";
    const trimmed = String(content || "");
    if (!trimmed.trim()) return "";

    const renderer = new marked.Renderer();
    renderer.image = ({ href, title, text }) => {
      const resolved = resolveGitHubAssetUrl(repoUrl, defaultBranch, filePath, href || "");
      const safeAlt = String(text || "").replace(/"/g, "&quot;");
      const safeTitle = title ? ` title="${String(title).replace(/"/g, "&quot;")}"` : "";
      return `<img src="${resolved}" alt="${safeAlt}"${safeTitle} loading="lazy" class="ide-md-img" />`;
    };

    const rawHtml = marked.parse(trimmed, {
      gfm: true,
      breaks: true,
      renderer,
    });
    return sanitizeHtmlBasic(rawHtml);
  }, [isMd, content, repoUrl, defaultBranch, filePath]);

  const borderCol = palette.border || (isDark ? "#232734" : "#e2e8f0");
  const panelBg = palette.panel || (isDark ? "#13161f" : "#ffffff");
  const subText = palette.muted || (isDark ? "#94a3b8" : "#64748b");
  const headingText = palette.text || (isDark ? "#e2e8f0" : "#0f172a");

  if (isImg) {
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", width: "100%", overflow: "hidden" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "6px 12px",
            fontSize: 12,
            flexShrink: 0,
            borderBottom: `1px solid ${borderCol}`,
            backgroundColor: panelBg,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontFamily: "monospace", fontWeight: 600, color: headingText }}>
              {filePath.split("/").pop()}
            </span>
            <span
              style={{
                padding: "2px 6px",
                borderRadius: 4,
                fontSize: 10,
                fontWeight: 600,
                textTransform: "uppercase",
                backgroundColor: isDark ? "rgba(139,92,246,0.16)" : "rgba(139,92,246,0.12)",
                color: isDark ? "#c4b5fd" : "#6d28d9",
              }}
            >
              Image Preview
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
              className="cv-ide-icon-btn"
              style={{ border: `1px solid ${borderCol}`, color: subText }}
              title="Zoom out"
            >
              <ZoomOut size={14} />
            </button>
            <span style={{ fontFamily: "monospace", fontSize: 11, width: 44, textAlign: "center", color: subText }}>
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              className="cv-ide-icon-btn"
              style={{ border: `1px solid ${borderCol}`, color: subText }}
              title="Zoom in"
            >
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="cv-ide-icon-btn"
              style={{ border: `1px solid ${borderCol}`, color: subText }}
              title="Reset zoom"
            >
              <RotateCcw size={14} />
            </button>
            {isSvg && onSwitchToRawEditor && (
              <button
                type="button"
                onClick={onSwitchToRawEditor}
                className="cv-ide-pill-btn"
                style={{ border: `1px solid ${borderCol}`, color: headingText }}
              >
                <FileCode2 size={12} />
                Raw SVG
              </button>
            )}
            {imageSrc && !imageSrc.startsWith("data:") && (
              <a
                href={imageSrc}
                target="_blank"
                rel="noopener noreferrer"
                className="cv-ide-pill-btn"
                style={{ border: `1px solid ${borderCol}`, color: headingText, textDecoration: "none" }}
              >
                <ExternalLink size={12} />
                Open
              </a>
            )}
          </div>
        </div>

        <div
          style={{
            flex: 1,
            overflow: "auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            backgroundColor: isDark ? "#0b0d13" : "#f1f5f9",
            backgroundImage: isDark
              ? "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)"
              : "radial-gradient(rgba(15,23,42,0.08) 1px, transparent 1px)",
            backgroundSize: "16px 16px",
          }}
        >
          {imgError || !imageSrc ? (
            <div
              style={{
                maxWidth: 420,
                borderRadius: 8,
                padding: 20,
                textAlign: "center",
                backgroundColor: panelBg,
                border: `1px solid ${borderCol}`,
              }}
            >
              <ImageOff size={32} style={{ margin: "0 auto 8px", color: subText }} />
              <div style={{ fontSize: 14, fontWeight: 600, color: headingText, marginBottom: 6 }}>
                Preview unavailable for this image asset
              </div>
              <p style={{ fontSize: 12, lineHeight: 1.5, color: subText, marginBottom: 12 }}>
                This binary asset could not be loaded from{" "}
                <span style={{ fontFamily: "monospace", wordBreak: "break-all" }}>
                  {imageSrc || filePath}
                </span>
                . Private repositories may require opening on GitHub directly.
              </p>
              {repoUrl && (
                <a
                  href={repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 500,
                    padding: "6px 12px",
                    borderRadius: 6,
                    backgroundColor: "rgba(139,92,246,0.16)",
                    color: isDark ? "#c4b5fd" : "#6d28d9",
                    textDecoration: "none",
                  }}
                >
                  <ExternalLink size={13} />
                  Open Repository on GitHub
                </a>
              )}
            </div>
          ) : (
            <img
              src={imageSrc}
              alt={filePath}
              onError={() => setImgError(true)}
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: "center center",
                transition: "transform 120ms ease",
                maxWidth: "100%",
                maxHeight: "100%",
                objectFit: "contain",
                borderRadius: 6,
                boxShadow: "0 8px 24px rgba(0,0,0,0.28)",
              }}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", width: "100%", overflow: "hidden" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "6px 12px",
          fontSize: 12,
          flexShrink: 0,
          borderBottom: `1px solid ${borderCol}`,
          backgroundColor: panelBg,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Eye size={14} style={{ color: "#8b5cf6" }} />
          <span style={{ fontFamily: "monospace", fontWeight: 600, color: headingText }}>
            {filePath.split("/").pop()}
          </span>
          <span style={{ fontSize: 11, color: subText }}>Markdown Preview</span>
        </div>
        {onSwitchToRawEditor && (
          <button
            type="button"
            onClick={onSwitchToRawEditor}
            className="cv-ide-pill-btn"
            style={{ border: `1px solid ${borderCol}`, color: headingText }}
          >
            <FileCode2 size={12} />
            View Raw Source
          </button>
        )}
      </div>

      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "20px 24px",
          backgroundColor: isDark ? "#0e1017" : "#ffffff",
        }}
      >
        {!renderedMarkdown ? (
          <p style={{ fontSize: 12, fontStyle: "italic", color: subText }}>
            This Markdown file is empty.
          </p>
        ) : (
          <div
            className="ide-markdown-body"
            style={{
              maxWidth: 820,
              fontSize: 13.5,
              lineHeight: 1.65,
              color: isDark ? "#e2e8f0" : "#1e293b",
            }}
            dangerouslySetInnerHTML={{ __html: renderedMarkdown }}
          />
        )}
      </div>

      <style>{`
        .ide-markdown-body h1, .ide-markdown-body h2, .ide-markdown-body h3 {
          font-weight: 600;
          margin-top: 1.25rem;
          margin-bottom: 0.5rem;
          color: ${isDark ? "#f8fafc" : "#0f172a"};
        }
        .ide-markdown-body h1 { font-size: 1.35rem; border-bottom: 1px solid ${borderCol}; padding-bottom: 0.35rem; }
        .ide-markdown-body h2 { font-size: 1.12rem; }
        .ide-markdown-body h3 { font-size: 0.98rem; }
        .ide-markdown-body p { margin-bottom: 0.75rem; }
        .ide-markdown-body ul, .ide-markdown-body ol { margin: 0.5rem 0 0.75rem 1.25rem; list-style: disc; }
        .ide-markdown-body ol { list-style: decimal; }
        .ide-markdown-body code {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 0.85em;
          padding: 0.12rem 0.35rem;
          border-radius: 4px;
          background: ${isDark ? "rgba(148,163,184,0.14)" : "rgba(15,23,42,0.06)"};
        }
        .ide-markdown-body pre {
          margin: 0.75rem 0;
          padding: 0.75rem 1rem;
          border-radius: 6px;
          overflow-x: auto;
          background: ${isDark ? "#151924" : "#f8fafc"};
          border: 1px solid ${borderCol};
        }
        .ide-markdown-body pre code { background: transparent; padding: 0; }
        .ide-markdown-body table { width: 100%; border-collapse: collapse; margin: 0.75rem 0; font-size: 12.5px; }
        .ide-markdown-body th, .ide-markdown-body td {
          border: 1px solid ${borderCol};
          padding: 0.4rem 0.65rem;
          text-align: left;
        }
        .ide-markdown-body a { color: #8b5cf6; text-decoration: underline; }
        .ide-markdown-body img.ide-md-img {
          max-width: 100%;
          border-radius: 6px;
          margin: 0.75rem 0;
          border: 1px solid ${borderCol};
        }
      `}</style>
    </div>
  );
}
