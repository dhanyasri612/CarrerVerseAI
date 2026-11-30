/**
 * Lightweight IDE helpers for GitHub Teaching:
 * - Hierarchical folder/file tree builder
 * - Language detection for Monaco Editor, image/SVG, and Markdown files
 * - GitHub raw asset URL resolution for relative image/Markdown paths
 * - Honest content-grounded AST-lite parser (empty-file aware, Java/Python/JS/TS/C/SQL)
 */

export function buildFileTree(files = []) {
  const root = { name: "", path: "", type: "folder", children: new Map(), file: null };

  for (const f of files) {
    const rawPath = String(f.file_path || "").replace(/^\/+/, "");
    if (!rawPath) continue;
    const parts = rawPath.split("/");
    let curr = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLeaf = i === parts.length - 1;
      const subPath = parts.slice(0, i + 1).join("/");
      if (!curr.children.has(part)) {
        curr.children.set(part, {
          name: part,
          path: subPath,
          type: isLeaf ? "file" : "folder",
          children: new Map(),
          file: isLeaf ? f : null,
        });
      }
      curr = curr.children.get(part);
    }
  }

  function toSortedArray(node) {
    const arr = Array.from(node.children.values()).map((child) => ({
      ...child,
      childrenList: child.type === "folder" ? toSortedArray(child) : [],
    }));
    arr.sort((a, b) => {
      if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return arr;
  }

  return toSortedArray(root);
}

export function getMonacoLanguage(filePath = "") {
  const ext = String(filePath || "").split(".").pop()?.toLowerCase() || "";
  const map = {
    py: "python",
    js: "javascript",
    mjs: "javascript",
    cjs: "javascript",
    jsx: "javascript",
    ts: "typescript",
    tsx: "typescript",
    java: "java",
    html: "html",
    htm: "html",
    css: "css",
    scss: "scss",
    less: "less",
    json: "json",
    sql: "sql",
    c: "c",
    h: "c",
    cpp: "cpp",
    cc: "cpp",
    hpp: "cpp",
    md: "markdown",
    mdx: "markdown",
    yml: "yaml",
    yaml: "yaml",
    xml: "xml",
    svg: "xml",
    sh: "shell",
    bash: "shell",
    zsh: "shell",
    dockerfile: "dockerfile",
    rs: "rust",
    go: "go",
    rb: "ruby",
    php: "php",
  };
  const base = String(filePath || "").split("/").pop()?.toLowerCase() || "";
  if (base === "dockerfile") return "dockerfile";
  return map[ext] || "plaintext";
}

export function isImageFile(filePath = "") {
  const ext = String(filePath || "").split(".").pop()?.toLowerCase() || "";
  return ["png", "jpg", "jpeg", "svg", "gif", "webp", "ico", "bmp"].includes(ext);
}

export function isMarkdownFile(filePath = "") {
  const ext = String(filePath || "").split(".").pop()?.toLowerCase() || "";
  return ["md", "mdx", "markdown"].includes(ext);
}

/**
 * Resolves a repo-relative asset path (e.g. "./assets/arch.png" from "docs/README.md")
 * to a GitHub raw URL (https://raw.githubusercontent.com/<owner>/<repo>/<branch>/<path>).
 */
export function resolveGitHubAssetUrl(
  repoUrl = "",
  branch = "main",
  currentFilePath = "",
  targetPath = ""
) {
  const cleanTarget = String(targetPath || "").trim();
  if (!cleanTarget) return "";
  if (/^(https?:|data:|blob:)/i.test(cleanTarget)) return cleanTarget;

  const ghMatch = String(repoUrl || "").match(
    /github\.com\/([^/]+)\/([^/#?]+?)(?:\.git)?(?:\/|$)/i
  );
  if (!ghMatch) return cleanTarget;
  const owner = ghMatch[1];
  const repo = ghMatch[2];
  const ref = branch || "main";

  // Normalize relative path against currentFilePath directory
  const baseDir = String(currentFilePath || "").includes("/")
    ? String(currentFilePath).split("/").slice(0, -1)
    : [];
  const segments = cleanTarget.startsWith("/")
    ? cleanTarget.replace(/^\/+/, "").split("/")
    : [...baseDir, ...cleanTarget.split("/")];

  const resolved = [];
  for (const seg of segments) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      if (resolved.length > 0) resolved.pop();
    } else {
      resolved.push(seg);
    }
  }
  const finalPath = resolved.join("/");
  return `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(ref)}/${finalPath}`;
}

export function parseFileAstLight(filePath = "", content = "", repoName = "", language = "") {
  const rawContent = String(content || "");
  const isEmpty = rawContent.trim().length === 0;
  const fileName = filePath.split("/").pop() || filePath || "Selected File";

  if (isEmpty) {
    return {
      fileName,
      isEmpty: true,
      lineCount: 0,
      imports: [],
      symbols: [],
      constants: [],
      routes: [],
      dbOps: [],
      roles: [],
      purpose: `${fileName} is empty and contains no recognizable symbols, imports, or executable statements.`,
    };
  }

  const lines = rawContent.split("\n");
  const imports = [];
  const symbols = [];
  const constants = [];
  const routes = [];
  const dbOps = [];
  const roles = [];

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    // Python imports
    const pyImp = trimmed.match(/^(?:from\s+([\w.]+)\s+import|import\s+([\w.,\s]+))/);
    if (pyImp && !trimmed.endsWith(";")) {
      const mod = (pyImp[1] || pyImp[2] || "").split(",")[0].trim();
      if (mod && !imports.includes(mod)) imports.push(mod);
    }

    // Java imports
    const javaImp = trimmed.match(/^import\s+(?:static\s+)?([\w.*]+);/);
    if (javaImp && !imports.includes(javaImp[1])) {
      imports.push(javaImp[1]);
    }

    // JS/TS imports & require
    const jsImp = trimmed.match(/^import\s+.*from\s+["']([^"']+)["']/);
    if (jsImp && !imports.includes(jsImp[1])) {
      imports.push(jsImp[1]);
    }
    const reqImp = trimmed.match(/require\(\s*["']([^"']+)["']\s*\)/);
    if (reqImp && !imports.includes(reqImp[1])) {
      imports.push(reqImp[1]);
    }

    // C/C++ includes
    const cInc = trimmed.match(/^#include\s+[<"]([^>"]+)[>"]/);
    if (cInc && !imports.includes(cInc[1])) {
      imports.push(cInc[1]);
    }

    // Python / JS / TS classes & functions
    const symMatch = trimmed.match(
      /^(?:export\s+(?:default\s+)?)?(?:async\s+)?(def|class|function|interface|type)\s+([A-Za-z_][\w]*)/
    );
    if (symMatch) {
      symbols.push({
        kind: symMatch[1],
        name: symMatch[2],
        line: lineNum,
        snippet: lines.slice(i, Math.min(lines.length, i + 12)).join("\n"),
      });
    } else {
      // JS/TS arrow function const foo = (...) =>
      const arrowMatch = trimmed.match(
        /^(?:export\s+)?(?:const|let)\s+([A-Za-z_][\w]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>/
      );
      if (arrowMatch) {
        symbols.push({
          kind: "function",
          name: arrowMatch[1],
          line: lineNum,
          snippet: lines.slice(i, Math.min(lines.length, i + 12)).join("\n"),
        });
      }
      // Java class / method declarations
      const javaClass = trimmed.match(
        /^(?:public|private|protected)?\s*(?:abstract|final|static)?\s*(class|interface|enum)\s+([A-Za-z_][\w]*)/
      );
      if (javaClass) {
        symbols.push({
          kind: javaClass[1],
          name: javaClass[2],
          line: lineNum,
          snippet: lines.slice(i, Math.min(lines.length, i + 12)).join("\n"),
        });
      } else {
        const javaMethod = trimmed.match(
          /^(?:public|private|protected)\s+(?:static\s+)?(?:final\s+)?[\w<>[\]]+\s+([A-Za-z_][\w]*)\s*\([^;]*\)\s*\{?$/
        );
        if (javaMethod && !["if", "for", "while", "switch", "catch"].includes(javaMethod[1])) {
          symbols.push({
            kind: "method",
            name: javaMethod[1],
            line: lineNum,
            snippet: lines.slice(i, Math.min(lines.length, i + 12)).join("\n"),
          });
        }
      }
    }

    // Constants (UPPER_SNAKE_CASE or export const)
    const constMatch = trimmed.match(/^(?:export\s+)?(?:const\s+|final\s+[\w<>]+\s+)?([A-Z][A-Z0-9_]{2,})\s*=/);
    if (constMatch && !constants.some((c) => c.name === constMatch[1])) {
      constants.push({ name: constMatch[1], line: lineNum });
    }

    // API routes
    const routeMatch = trimmed.match(
      /@(?:router|app)\.(get|post|put|delete|patch)\(\s*["']([^"']+)["']/
    );
    if (routeMatch) {
      routes.push(`${routeMatch[1].toUpperCase()} ${routeMatch[2]}`);
      if (!roles.includes("API Routing")) roles.push("API Routing");
    }

    if (/useState\(|useEffect\(|return\s*\(?</.test(trimmed) && !roles.includes("UI Component")) {
      roles.push("UI Component");
    }
    if (/Column\(|Base\)|db\.query|SELECT |INSERT |UPDATE |CREATE TABLE /i.test(trimmed)) {
      if (!roles.includes("Database Layer")) roles.push("Database Layer");
      if (!dbOps.includes(trimmed.slice(0, 48))) dbOps.push(trimmed.slice(0, 48));
    }
    if (/get_current_user|jwt|Bearer|ProtectedRoute/i.test(trimmed) && !roles.includes("Authentication")) {
      roles.push("Authentication");
    }
  }

  const detectedRoles = roles.length > 0 ? roles : [language || "Core Module"];

  return {
    fileName,
    isEmpty: false,
    lineCount: lines.length,
    imports: imports.slice(0, 12),
    symbols: symbols.slice(0, 16),
    constants: constants.slice(0, 8),
    routes: routes.slice(0, 6),
    dbOps: dbOps.slice(0, 4),
    roles: detectedRoles,
    purpose:
      roles.length > 0
        ? `${fileName} implements ${detectedRoles.join(" & ")} responsibilities inside ${repoName || "this project"}.`
        : `${fileName} is a ${language || "source"} file (${lines.length} lines) in ${repoName || "this project"}.`,
  };
}

export function getExplanationForLevel(ast, filePath, level = "Intermediate") {
  if (!ast) return "";
  if (ast.isEmpty) {
    return `${ast.fileName} is currently empty (0 non-whitespace lines), so there are no imports, classes, or functions to analyze yet.`;
  }
  if (level === "Beginner") {
    return `In simple terms, ${ast.fileName} is a building block of your project (${ast.lineCount} lines). It brings in ${
      ast.imports.length > 0
        ? `${ast.imports.length} helper module(s) (${ast.imports.slice(0, 3).join(", ")})`
        : "no external modules"
    } and defines ${ast.symbols.length} named ${ast.symbols.length === 1 ? "block" : "blocks"} (${
      ast.symbols.slice(0, 3).map((s) => `${s.name} at line ${s.line}`).join(", ") || "top-level statements"
    }) to handle ${ast.roles.join(" and ").toLowerCase()}.`;
  }
  if (level === "Advanced") {
    return `${filePath} (${ast.lineCount} LOC) acts as a ${ast.roles.join(" / ")} boundary. Dependencies: ${
      ast.imports.join(", ") || "none"
    }. Exposed symbols: ${
      ast.symbols.map((s) => `${s.kind} ${s.name}@L${s.line}`).join(", ") || "module-level"
    }.${ast.constants?.length ? ` Constants: ${ast.constants.map((c) => c.name).join(", ")}.` : ""} Consider coupling, error boundaries, and testability across these interfaces.`;
  }
  return `${ast.purpose} It imports ${
    ast.imports.slice(0, 4).join(", ") || "no external dependencies"
  } and defines ${ast.symbols.length} symbol(s) including ${
    ast.symbols.slice(0, 4).map((s) => `${s.name} (L${s.line})`).join(", ") || "module-level statements"
  }.`;
}
