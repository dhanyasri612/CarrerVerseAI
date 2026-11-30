import React, { useMemo, useState } from "react";
import DOMPurify from "dompurify";
import { marked } from "marked";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import cpp from "highlight.js/lib/languages/cpp";
import css from "highlight.js/lib/languages/css";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";

[
  ["bash", bash],
  ["cpp", cpp],
  ["css", css],
  ["java", java],
  ["javascript", javascript],
  ["json", json],
  ["python", python],
  ["sql", sql],
  ["typescript", typescript],
  ["xml", xml],
].forEach(([name, language]) => {
  if (!hljs.getLanguage(name)) hljs.registerLanguage(name, language);
});

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

function renderMarkdown(text) {
  const renderer = new marked.Renderer();
  let codeBlockIndex = 0;
  renderer.code = ({ text: code, lang }) => {
    const rawLanguage = (lang || "").split(/\s+/)[0].toLowerCase();
    const language = rawLanguage === "py" ? "python" : rawLanguage === "js" ? "javascript" : rawLanguage;
    const highlighted = hljs.getLanguage(language)
      ? hljs.highlight(code, { language }).value
      : escapeHtml(code);
    const index = codeBlockIndex++;
    return [
      '<div class="ivs-code-block">',
      '<div class="ivs-code-block-header">',
      `<span>${escapeHtml(language || "code")}</span>`,
      `<button type="button" class="ivs-code-copy" data-code-copy="${index}" aria-label="Copy code block ${index + 1}">Copy code</button>`,
      "</div>",
      `<pre><code class="hljs language-${escapeHtml(language)}">${highlighted}</code></pre>`,
      "</div>",
    ].join("");
  };

  const html = marked.parse(String(text || ""), { gfm: true, breaks: true, renderer });
  return DOMPurify.sanitize(html, {
    ADD_TAGS: ["button"],
    ADD_ATTR: ["type", "data-code-copy", "aria-label"],
  });
}

export default function CyraChatMessage({ text, className = "", expandable = true }) {
  const html = useMemo(() => renderMarkdown(text), [text]);
  const [expanded, setExpanded] = useState(false);
  const [copyState, setCopyState] = useState("");
  const shouldCollapse = expandable && String(text || "").length > 900;

  const handleCopy = async (event) => {
    const button = event.target.closest("[data-code-copy]");
    if (!button) return;
    const code = button.closest(".ivs-code-block")?.querySelector("pre code")?.textContent || "";
    try {
      await navigator.clipboard.writeText(code);
      setCopyState(button.dataset.codeCopy);
      window.setTimeout(() => setCopyState(""), 1400);
    } catch {
      setCopyState(`failed:${button.dataset.codeCopy}`);
      window.setTimeout(() => setCopyState(""), 2200);
    }
  };

  return (
    <div className={`ivs-chat-rendered ${className}`}>
      <div
        className={`ivs-chat-md-content ${shouldCollapse && !expanded ? "collapsed" : ""}`}
        onClick={handleCopy}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {shouldCollapse && (
        <button
          type="button"
          className="ivs-chat-expand-btn"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Show less" : "Show detailed explanation"}
        </button>
      )}
      {copyState.startsWith("failed:") && (
        <span className="ivs-copy-error" role="status">Code could not be copied.</span>
      )}
      {copyState && !copyState.startsWith("failed:") && (
        <span className="ivs-copy-confirmation" role="status">Code copied.</span>
      )}
    </div>
  );
}
