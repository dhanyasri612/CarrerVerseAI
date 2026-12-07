export const SKILL_DOMAINS = [
  {
    name: "Programming Languages",
    color: "#3b82f6",
    soft: "rgba(59, 130, 246, 0.14)",
    ring: "#60a5fa",
    icon: "Code2",
  },
  {
    name: "Frontend Development",
    color: "#8b5cf6",
    soft: "rgba(139, 92, 246, 0.14)",
    ring: "#a78bfa",
    icon: "Layout",
  },
  {
    name: "Backend Development",
    color: "#0ea5e9",
    soft: "rgba(14, 165, 233, 0.14)",
    ring: "#38bdf8",
    icon: "Server",
  },
  {
    name: "Databases",
    color: "#14b8a6",
    soft: "rgba(20, 184, 166, 0.14)",
    ring: "#2dd4bf",
    icon: "Database",
  },
  {
    name: "AI and Machine Learning",
    color: "#ec4899",
    soft: "rgba(236, 72, 153, 0.14)",
    ring: "#f472b6",
    icon: "Brain",
  },
  {
    name: "Generative AI",
    color: "#a855f7",
    soft: "rgba(168, 85, 247, 0.14)",
    ring: "#c084fc",
    icon: "Sparkles",
  },
  {
    name: "Cloud and DevOps",
    color: "#06b6d4",
    soft: "rgba(6, 182, 212, 0.14)",
    ring: "#22d3ee",
    icon: "Cloud",
  },
  {
    name: "Data Structures and Algorithms",
    color: "#6366f1",
    soft: "rgba(99, 102, 241, 0.14)",
    ring: "#818cf8",
    icon: "GitBranch",
  },
  {
    name: "Software Engineering",
    color: "#10b981",
    soft: "rgba(16, 185, 129, 0.14)",
    ring: "#34d399",
    icon: "Wrench",
  },
  {
    name: "Human Skills",
    color: "#f59e0b",
    soft: "rgba(245, 158, 11, 0.14)",
    ring: "#fbbf24",
    icon: "Users",
  },
];

export const DOMAIN_MAP = Object.fromEntries(SKILL_DOMAINS.map((d) => [d.name, d]));

const DOMAIN_RULES = [
  [
    "Databases",
    /\b(postgresql|postgres|mysql|sqlite|mongodb|redis|neo4j|chromadb|pgvector|sqlalchemy|orm|database|databases|nosql|sql)\b/i,
  ],
  [
    "Generative AI",
    /\b(llm|llms|rag|langchain|langgraph|embeddings|vector|prompt|prompt engineering|openai|groq|hugging face|transformers|fine-tuning|generative ai|genai|agentic ai)\b/i,
  ],
  [
    "AI and Machine Learning",
    /\b(machine learning|deep learning|pytorch|tensorflow|scikit-learn|nlp|computer vision|pandas|numpy|data science|xgboost|opencv)\b/i,
  ],
  [
    "Frontend Development",
    /\b(react|next\.js|nextjs|vue|angular|svelte|html|html5|css|css3|tailwind|tailwindcss|redux|vite|webpack|ui|ux|ui\/ux|figma|accessibility)\b/i,
  ],
  [
    "Backend Development",
    /\b(fastapi|django|flask|node|node\.js|nodejs|express|express\.js|spring|spring boot|graphql|rest|rest api|rest apis|api|microservices|grpc|celery|asyncio|auth|jwt)\b/i,
  ],
  [
    "Cloud and DevOps",
    /\b(docker|kubernetes|aws|gcp|azure|terraform|ci\/cd|github actions|linux|nginx|prometheus|grafana|serverless|vercel|git|github)\b/i,
  ],
  [
    "Data Structures and Algorithms",
    /\b(dsa|algorithms|data structures|dynamic programming|trees|binary tree|binary search tree|binary search trees|binary indexed tree|segment tree|graphs|graph theory|breadth-first search|depth-first search|topological sort|union-find|sliding window|binary search|recursion|heaps|two pointers|arrays|strings|hashing|linked lists|stacks and queues|greedy algorithms|backtracking|sorting|trie|bit manipulation|quickselect|monotonic stack|monotonic queue|divide and conquer|data stream|rolling hash|leetcode|hackerrank)\b/i,
  ],
  [
    "Human Skills",
    /\b(communication|leadership|mentoring|problem solving|teamwork|agile|scrum|documentation|ownership|stakeholder)\b/i,
  ],
  [
    "Programming Languages",
    /\b(python|javascript|typescript|java|c\+\+|c#|c|go|golang|rust|ruby|php|kotlin|swift|scala|bash|shell)\b/i,
  ],
];

export function classifySkillDomain(skillName = "", backendCategory = "") {
  const name = String(skillName || "").trim();
  for (const [domain, regex] of DOMAIN_RULES) {
    if (regex.test(name)) return domain;
  }
  if (backendCategory === "Generative AI and RAG" || backendCategory === "Generative AI and LLMs") {
    return "Generative AI";
  }
  if (backendCategory === "Technical and Human Skills") return "Human Skills";
  if (backendCategory === "System Design" || backendCategory === "Tools and Frameworks") {
    return "Software Engineering";
  }
  if (DOMAIN_MAP[backendCategory]) return backendCategory;
  return "Software Engineering";
}

export const SKILL_STATUS_LIST = [
  { key: "Interview Assessed", color: "#8b5cf6", bg: "rgba(139, 92, 246, 0.16)" },
  { key: "Certificate Verified", color: "#10b981", bg: "rgba(16, 185, 129, 0.16)" },
  { key: "HackerRank Assessed", color: "#22c55e", bg: "rgba(34, 197, 94, 0.15)" },
  { key: "GitHub Activity", color: "#38bdf8", bg: "rgba(56, 189, 248, 0.15)" },
  { key: "LeetCode Activity", color: "#f59e0b", bg: "rgba(245, 158, 11, 0.15)" },
  { key: "Resume Extracted", color: "#3b82f6", bg: "rgba(59, 130, 246, 0.15)" },
  { key: "Inferred", color: "#94a3b8", bg: "rgba(148, 163, 184, 0.16)" },
  { key: "Unverified", color: "#64748b", bg: "rgba(100, 116, 139, 0.16)" },
];

export const SKILL_STATUS_MAP = Object.fromEntries(SKILL_STATUS_LIST.map((s) => [s.key, s]));

export function deriveSkillEvidenceStatus(evidenceList = []) {
  if (!Array.isArray(evidenceList) || evidenceList.length === 0) return "Unverified";
  const types = evidenceList.map((e) => String(e.source_type || "").toLowerCase());
  if (types.some((t) => t.includes("interview") || t.includes("teaching"))) return "Interview Assessed";
  if (types.some((t) => t.includes("cert"))) return "Certificate Verified";
  if (types.some((t) => t.includes("hackerrank"))) return "HackerRank Assessed";
  if (types.some((t) => t.includes("github"))) return "GitHub Activity";
  if (types.some((t) => t.includes("leetcode"))) return "LeetCode Activity";
  if (types.some((t) => t.includes("resume"))) return "Resume Extracted";
  return "Inferred";
}

export function extractSourceGroups(evidenceList = []) {
  const groups = new Set();
  (evidenceList || []).forEach((ev) => {
    const st = String(ev.source_type || "").toLowerCase();
    if (st.includes("resume")) groups.add("Resume");
    else if (st.includes("github")) groups.add("GitHub");
    else if (st.includes("leetcode")) groups.add("LeetCode");
    else if (st.includes("hackerrank")) groups.add("HackerRank");
    else if (st.includes("cert")) groups.add("Certificates");
    else if (st.includes("interview") || st.includes("teaching")) groups.add("Interviews");
    else groups.add("Profile");
  });
  return Array.from(groups);
}

export const EVIDENCE_SOURCE_GROUPS = [
  { key: "Resume", label: "Resume", match: ["resume"] },
  { key: "GitHub", label: "GitHub", match: ["github"] },
  { key: "LeetCode", label: "LeetCode", match: ["leetcode"] },
  { key: "HackerRank", label: "HackerRank", match: ["hackerrank"] },
  { key: "Certificates", label: "Certificates", match: ["cert", "certificate", "certification"] },
  { key: "Interviews", label: "Interviews", match: ["interview", "teaching"] },
];

export function normalizeEvidenceList(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const sourceType = String(item.source_type || item.source || "").trim();
      if (!sourceType) return null;
      return {
        source_type: sourceType,
        title: String(item.title || sourceType),
        excerpt: String(item.excerpt || ""),
        date: item.date ? String(item.date) : null,
        link: item.link || item.url || null,
      };
    })
    .filter(Boolean);
}

export function groupEvidenceBySource(evidenceList) {
  const normalized = normalizeEvidenceList(evidenceList);
  return EVIDENCE_SOURCE_GROUPS.map((grp) => {
    const items = normalized.filter((ev) => {
      const st = ev.source_type.toLowerCase();
      return grp.match.some((m) => st.includes(m));
    });
    return {
      key: grp.key,
      label: grp.label,
      items,
    };
  });
}

/**
 * Normalizes backend skill records + Neo4j graph nodes into a single unified list
 * shared identically by Knowledge Graph and Technical Identity.
 */
export function buildUnifiedSkillRecords(graphData, fallbackSkills = []) {
  const rawNodes = Array.isArray(graphData?.nodes) ? graphData.nodes : [];
  const byKey = new Map();

  rawNodes
    .filter((n) => n.type === "Skill")
    .forEach((n) => {
      const name = String(n.name || "").trim();
      const key = name.toLowerCase();
      if (!key) return;
      const props = n.properties || {};
      const evidence = normalizeEvidenceList(props.evidence || props.sources);
      const domain = classifySkillDomain(name, props.category);
      const assessedInInterview =
        Boolean(props.assessed_in_interview) ||
        evidence.some((e) => e.source_type.toLowerCase().includes("interview"));
      const evidenceStatus = deriveSkillEvidenceStatus(evidence);
      const sourceGroups = extractSourceGroups(evidence);

      byKey.set(key, {
        id: n.id,
        name,
        domain,
        evidence,
        source_groups: sourceGroups,
        evidence_count: evidence.length,
        independent_source_count: sourceGroups.filter((g) => g !== "Profile").length || sourceGroups.length,
        assessed_in_interview: assessedInInterview,
        evidence_status: evidenceStatus,
        proficiency: typeof props.proficiency === "number" ? props.proficiency : null,
        proficiency_label:
          props.proficiency_label ||
          (typeof props.proficiency === "number" ? `${props.proficiency}%` : "Not assessed"),
        confidence: evidence.length > 0 && props.confidence ? props.confidence : "Insufficient evidence",
        confidence_explanation:
          evidence.length > 0 && props.confidence_explanation
            ? props.confidence_explanation
            : "No source-level evidence recorded yet.",
        recommended_action:
          props.recommended_action || `Demonstrate ${name} in a CareerVerse mock interview or link a source.`,
        last_verified: props.last_verified || null,
        is_gap: Boolean(props.is_gap),
      });
    });

  (Array.isArray(fallbackSkills) ? fallbackSkills : []).forEach((sk) => {
    const rawName = typeof sk === "string" ? sk : sk?.name || sk?.skill;
    const name = String(rawName || "").trim();
    const key = name.toLowerCase();
    if (!key || byKey.has(key) || sk?.status === "verified_gap") return;
    const evidence = normalizeEvidenceList(sk?.sources || sk?.evidence);
    const domain = classifySkillDomain(name, sk?.category);
    const assessedInInterview = evidence.some((e) => e.source_type.toLowerCase().includes("interview"));
    const evidenceStatus = deriveSkillEvidenceStatus(evidence);
    const sourceGroups = extractSourceGroups(evidence);

    byKey.set(key, {
      id: `skill:${key}`,
      name,
      domain,
      evidence,
      source_groups: sourceGroups,
      evidence_count: evidence.length,
      independent_source_count: sourceGroups.filter((g) => g !== "Profile").length || sourceGroups.length,
      assessed_in_interview: assessedInInterview,
      evidence_status: evidenceStatus,
      proficiency: typeof sk?.proficiency === "number" ? sk.proficiency : null,
      proficiency_label:
        sk?.proficiency_label ||
        (typeof sk?.proficiency === "number" ? `${sk.proficiency}%` : "Not assessed"),
      confidence: evidence.length > 0 && sk?.confidence ? sk.confidence : "Insufficient evidence",
      confidence_explanation:
        evidence.length > 0 && sk?.confidence_explanation
          ? sk.confidence_explanation
          : "No source-level evidence recorded yet.",
      recommended_action:
        sk?.recommended_action || `Demonstrate ${name} in a CareerVerse mock interview or link a source.`,
      last_verified: sk?.last_verified || null,
      is_gap: false,
    });
  });

  return Array.from(byKey.values());
}
