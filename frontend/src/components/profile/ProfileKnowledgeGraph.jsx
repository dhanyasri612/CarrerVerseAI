import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY } from "d3-force";
import { select } from "d3-selection";
import { zoom as d3Zoom, zoomIdentity } from "d3-zoom";
import {
  Award,
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronRight,
  Code2,
  Cpu,
  Database,
  ExternalLink,
  FileText,
  FolderGit2,
  GitBranch,
  GraduationCap,
  List,
  Maximize2,
  Mic,
  Minimize2,
  Network,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  SKILL_STATUS_LIST,
  SKILL_STATUS_MAP,
  buildUnifiedSkillRecords,
  deriveSkillEvidenceStatus,
  groupEvidenceBySource,
} from "../../utils/skillTaxonomy";
import { useTheme } from "../../context/ThemeContext";

/* ── Semantic Entity Visual System ─────────────────────────────────────────── */

const ENTITY_CONFIG = {
  Candidate: {
    label: "Candidate",
    color: "#6366f1",
    fill: "#1e1b4b",
    stroke: "#818cf8",
    shape: "circle",
    radius: 32,
    sectorAngle: 0,
    sectorRadius: 0,
    icon: User,
  },
  Skill: {
    label: "Skill",
    color: "#38bdf8",
    fill: "#0c243c",
    stroke: "#38bdf8",
    shape: "circle",
    radius: 15,
    sectorAngle: Math.PI, // left hemisphere
    sectorRadius: 310,
    icon: Code2,
  },
  Project: {
    label: "Project",
    color: "#10b981",
    fill: "#062e24",
    stroke: "#34d399",
    shape: "hexagon",
    radius: 16,
    sectorAngle: -0.35, // top-right
    sectorRadius: 320,
    icon: FolderGit2,
  },
  Technology: {
    label: "Technology",
    color: "#06b6d4",
    fill: "#082f3a",
    stroke: "#22d3ee",
    shape: "roundedSquare",
    radius: 13,
    sectorAngle: 0.2, // right
    sectorRadius: 260,
    icon: Cpu,
  },
  Certification: {
    label: "Certification",
    color: "#f59e0b",
    fill: "#362306",
    stroke: "#fbbf24",
    shape: "diamond",
    radius: 15,
    sectorAngle: 0.95, // bottom-right
    sectorRadius: 310,
    icon: Award,
  },
  Education: {
    label: "Education",
    color: "#0ea5e9",
    fill: "#08273e",
    stroke: "#38bdf8",
    shape: "pentagon",
    radius: 16,
    sectorAngle: 1.75, // bottom
    sectorRadius: 270,
    icon: GraduationCap,
  },
  Experience: {
    label: "Experience",
    color: "#fb7185",
    fill: "#3b101b",
    stroke: "#fda4af",
    shape: "hexagon",
    radius: 16,
    sectorAngle: 2.3, // bottom-left
    sectorRadius: 270,
    icon: Briefcase,
  },
  "Interview Assessment": {
    label: "Interview Assessment",
    color: "#a855f7",
    fill: "#2b1246",
    stroke: "#c084fc",
    shape: "diamond",
    radius: 17,
    sectorAngle: -1.45, // top
    sectorRadius: 240,
    icon: Mic,
  },
  Concept: {
    label: "Concept",
    color: "#d946ef",
    fill: "#35103d",
    stroke: "#e879f9",
    shape: "circle",
    radius: 13,
    sectorAngle: -2.15, // top-left
    sectorRadius: 260,
    icon: Sparkles,
  },
};

const ENTITY_ORDER = [
  "Candidate",
  "Skill",
  "Project",
  "Technology",
  "Certification",
  "Education",
  "Experience",
  "Interview Assessment",
  "Concept",
];

const EVIDENCE_SOURCE_FILTERS = [
  { id: "ALL", label: "All Evidence Sources" },
  { id: "resume", label: "Resume" },
  { id: "github", label: "GitHub" },
  { id: "leetcode", label: "LeetCode" },
  { id: "hackerrank", label: "HackerRank" },
  { id: "certificate", label: "Certificates" },
  { id: "interview", label: "Interviews" },
];

function getEntityConfig(type) {
  return ENTITY_CONFIG[type] || ENTITY_CONFIG.Concept;
}

function polygonPoints(sides, r, rotationOffset = 0) {
  const pts = [];
  for (let i = 0; i < sides; i += 1) {
    const angle = rotationOffset + (i * 2 * Math.PI) / sides;
    pts.push(`${(Math.cos(angle) * r).toFixed(2)},${(Math.sin(angle) * r).toFixed(2)}`);
  }
  return pts.join(" ");
}

function getSkillNodeRadius(node) {
  const evCount = Number(node?.evidenceCount || node?.properties?.evidence_count || 0);
  return Math.min(22, 12 + Math.sqrt(evCount) * 1.9);
}

function getSkillStatusStroke(node) {
  const status = node?.statusMeta?.key || node?.properties?.evidence_status || "Unverified";
  return SKILL_STATUS_MAP[status]?.color || "#64748b";
}

function truncateLabel(text, maxLen = 20) {
  const str = String(text || "").trim();
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen - 1)}…`;
}

function matchesEvidenceSourceFilter(node, sourceFilter) {
  if (sourceFilter === "ALL") return true;
  if (node.type === "Candidate") return true;
  if (node.type === "Skill") {
    const groups = node.sourceGroups || [];
    if (sourceFilter === "resume") return groups.includes("Resume");
    if (sourceFilter === "github") return groups.includes("GitHub");
    if (sourceFilter === "leetcode") return groups.includes("LeetCode");
    if (sourceFilter === "hackerrank") return groups.includes("HackerRank");
    if (sourceFilter === "certificate") return groups.includes("Certificates");
    if (sourceFilter === "interview") return groups.includes("Interviews");
  }
  if (node.type === "Project" && sourceFilter === "github") return true;
  if (node.type === "Technology" && sourceFilter === "github") return true;
  if (node.type === "Certification" && sourceFilter === "certificate") return true;
  if (node.type === "Interview Assessment" && sourceFilter === "interview") return true;
  return false;
}

/* ── Main Component ────────────────────────────────────────────────────────── */

export default function ProfileKnowledgeGraph({
  graphData,
  skillIntelligence,
  candidateName = "Candidate",
  loading,
  error,
  onRefresh,
  selectedSkillName,
  onSelectSkill,
}) {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const T = useMemo(
    () =>
      isDark
        ? {
            surface: "#0b1120",
            surfaceAlt: "#0f172a",
            border: "#1e293b",
            text: "#f8fafc",
            textSoft: "#e2e8f0",
            textMuted: "#94a3b8",
            legendBg: "rgba(15, 23, 42, 0.72)",
            canvasBg: "radial-gradient(circle at 50% 48%, rgba(49, 46, 129, 0.24) 0%, #070b14 68%, #04070d 100%)",
            dotFill: "rgba(148, 163, 184, 0.14)",
            labelHalo: "#070b14",
            edgeDefault: "rgba(148, 163, 184, 0.22)",
            edgeLabelBg: "rgba(15, 23, 42, 0.92)",
            edgeLabelText: "#e0e7ff",
            nodeGlyph: "#f8fafc",
            zoomBg: "rgba(15, 23, 42, 0.88)",
            lightNodeFills: null,
          }
        : {
            surface: "#ffffff",
            surfaceAlt: "#f8fafc",
            border: "#e2e8f0",
            text: "#0f172a",
            textSoft: "#1e293b",
            textMuted: "#475569",
            legendBg: "#f8fafc",
            canvasBg: "radial-gradient(circle at 50% 48%, rgba(99, 102, 241, 0.06) 0%, #f8fafc 70%, #f1f5f9 100%)",
            dotFill: "rgba(100, 116, 139, 0.22)",
            labelHalo: "#f8fafc",
            edgeDefault: "rgba(100, 116, 139, 0.34)",
            edgeLabelBg: "rgba(255, 255, 255, 0.95)",
            edgeLabelText: "#312e81",
            nodeGlyph: "#0f172a",
            zoomBg: "rgba(255, 255, 255, 0.94)",
            lightNodeFills: {
              Candidate: "#4f46e5",
              Skill: "#eff6ff",
              Project: "#ecfdf5",
              Technology: "#ecfeff",
              Certification: "#fffbeb",
              Education: "#f0f9ff",
              Experience: "#fff1f2",
              "Interview Assessment": "#faf5ff",
              Concept: "#fdf4ff",
            },
          },
    [isDark]
  );

  const svgRef = useRef(null);
  const zoomBehaviorRef = useRef(null);
  const canvasWrapRef = useRef(null);

  const [viewMode, setViewMode] = useState("graph"); // "graph" | "list"
  const [showAllEntities, setShowAllEntities] = useState(false);
  const [expandedNodeIds, setExpandedNodeIds] = useState(() => new Set());
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState(null);
  const [hoveredNodeId, setHoveredNodeId] = useState(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [entityTypeFilter, setEntityTypeFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [expandedSources, setExpandedSources] = useState({
    Resume: true,
    GitHub: true,
    LeetCode: true,
    HackerRank: true,
    Certificates: true,
    Interviews: true,
  });
  const [dragOverrides, setDragOverrides] = useState({});
  const dragStateRef = useRef(null);
  const [currentTransform, setCurrentTransform] = useState(zoomIdentity);

  /* ── 1. Normalize Unified Skills & Merge with Backend Graph ──────────────── */

  const unifiedSkills = useMemo(
    () => buildUnifiedSkillRecords(graphData, skillIntelligence),
    [graphData, skillIntelligence]
  );

  const skillByIdOrKey = useMemo(() => {
    const byId = new Map();
    const byName = new Map();
    for (const sk of unifiedSkills) {
      if (sk.id) byId.set(sk.id, sk);
      byName.set(sk.name.toLowerCase(), sk);
    }
    return { byId, byName };
  }, [unifiedSkills]);

  const { allNodes, allEdges, adjacencyMap, candidateNodeId } = useMemo(() => {
    const rawNodes = graphData?.nodes || [];
    const rawEdges = graphData?.edges || [];

    const nodesMap = new Map();
    let candId = null;

    for (const rn of rawNodes) {
      const id = String(rn.id);
      const type = rn.type || "Concept";
      if (type === "Candidate" && !candId) candId = id;

      if (type === "Skill") {
        const matched =
          skillByIdOrKey.byId.get(id) ||
          skillByIdOrKey.byName.get(String(rn.name || "").toLowerCase());
        const evList = matched?.evidence || rn.properties?.evidence || [];
        const statusKey =
          matched?.evidence_status ||
          rn.properties?.evidence_status ||
          deriveSkillEvidenceStatus(evList);
        nodesMap.set(id, {
          id,
          type: "Skill",
          name: matched?.name || rn.name || "Skill",
          domain: matched?.domain || rn.properties?.category || "Software Engineering",
          evidenceCount: matched?.evidence_count ?? rn.properties?.evidence_count ?? evList.length,
          evidence: evList,
          sourceGroups: matched?.source_groups || [],
          statusMeta: SKILL_STATUS_MAP[statusKey] || SKILL_STATUS_MAP.Unverified,
          proficiencyLabel: matched?.proficiency_label || rn.properties?.proficiency_label || "Not assessed",
          confidence: matched?.confidence || rn.properties?.confidence || "Insufficient evidence",
          confidenceExplanation: matched?.confidence_explanation || rn.properties?.confidence_explanation || "",
          recommendedAction: matched?.recommended_action || rn.properties?.recommended_action || "",
          lastVerified: matched?.last_verified || rn.properties?.last_verified || null,
          properties: rn.properties || {},
        });
      } else {
        nodesMap.set(id, {
          id,
          type,
          name:
            type === "Candidate"
              ? rn.name || candidateName
              : rn.name || rn.properties?.title || rn.properties?.name || id,
          properties: rn.properties || {},
        });
      }
    }

    if (!candId) {
      candId = "candidate:1";
      nodesMap.set(candId, {
        id: candId,
        type: "Candidate",
        name: candidateName,
        properties: { name: candidateName },
      });
    }

    // Add any unified skills not yet in rawNodes
    for (const sk of unifiedSkills) {
      const sid = sk.id || `skill:${sk.name.toLowerCase()}`;
      if (!nodesMap.has(sid)) {
        const statusKey = sk.evidence_status || deriveSkillEvidenceStatus(sk.evidence);
        nodesMap.set(sid, {
          id: sid,
          type: "Skill",
          name: sk.name,
          domain: sk.domain,
          evidenceCount: sk.evidence_count ?? 0,
          evidence: sk.evidence || [],
          sourceGroups: sk.source_groups || [],
          statusMeta: SKILL_STATUS_MAP[statusKey] || SKILL_STATUS_MAP.Unverified,
          proficiencyLabel: sk.proficiency_label || "Not assessed",
          confidence: sk.confidence || "Insufficient evidence",
          confidenceExplanation: sk.confidence_explanation || "",
          recommendedAction: sk.recommended_action || "",
          lastVerified: sk.last_verified || null,
          properties: {},
        });
      }
    }

    const edgesList = [];
    const seenEdge = new Set();
    for (const re of rawEdges) {
      const src = String(re.source);
      const tgt = String(re.target);
      if (!nodesMap.has(src) || !nodesMap.has(tgt) || src === tgt) continue;
      const rel = re.label || re.type || "RELATED_TO";
      const key = `${src}->${tgt}:${rel}`;
      if (seenEdge.has(key)) continue;
      seenEdge.add(key);
      edgesList.push({
        id: re.id || key,
        source: src,
        target: tgt,
        type: re.type || rel,
        label: rel,
        isGap: Boolean(re.is_gap),
      });
    }

    // Ensure every Skill has at least Candidate -> Skill HAS_SKILL if orphan
    const connectedIds = new Set();
    for (const e of edgesList) {
      connectedIds.add(e.source);
      connectedIds.add(e.target);
    }
    for (const n of nodesMap.values()) {
      if (n.type === "Skill" && !connectedIds.has(n.id)) {
        const key = `${candId}->${n.id}:HAS_SKILL`;
        if (!seenEdge.has(key)) {
          seenEdge.add(key);
          edgesList.push({
            id: key,
            source: candId,
            target: n.id,
            type: "HAS_SKILL",
            label: "HAS_SKILL",
            isGap: false,
          });
        }
      }
    }

    const adj = new Map();
    for (const n of nodesMap.values()) adj.set(n.id, new Set());
    for (const e of edgesList) {
      adj.get(e.source)?.add(e.target);
      adj.get(e.target)?.add(e.source);
    }

    return {
      allNodes: Array.from(nodesMap.values()),
      allEdges: edgesList,
      adjacencyMap: adj,
      candidateNodeId: candId,
    };
  }, [graphData, unifiedSkills, skillByIdOrKey, candidateName]);

  const entityCounts = useMemo(() => {
    const counts = {};
    for (const n of allNodes) {
      counts[n.type] = (counts[n.type] || 0) + 1;
    }
    return counts;
  }, [allNodes]);

  /* ── Sync External Selected Skill Name ────────────────────────────────────── */

  useEffect(() => {
    if (!selectedSkillName) return;
    const match = allNodes.find(
      (n) => n.type === "Skill" && n.name.toLowerCase() === selectedSkillName.toLowerCase()
    );
    if (match) {
      setSelectedNodeId(match.id);
    }
  }, [selectedSkillName, allNodes]);

  /* ── 2. Determine Visible Subgraph (Progressive + Filters + Search) ──────── */

  const { visibleNodes, visibleEdges } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const hasActiveFilter =
      showAllEntities || entityTypeFilter !== "ALL" || sourceFilter !== "ALL" || q.length > 0;

    let candidateSet = new Set();

    if (hasActiveFilter) {
      for (const n of allNodes) {
        if (n.id === candidateNodeId) {
          candidateSet.add(n.id);
          continue;
        }
        const typeOk = entityTypeFilter === "ALL" || n.type === entityTypeFilter;
        const sourceOk = matchesEvidenceSourceFilter(n, sourceFilter);
        const searchOk =
          !q ||
          n.name.toLowerCase().includes(q) ||
          n.type.toLowerCase().includes(q) ||
          String(n.domain || "").toLowerCase().includes(q);
        if (typeOk && sourceOk && searchOk) {
          candidateSet.add(n.id);
        }
      }
      // If searching or filtering a specific type, also include 1-hop neighbors of matched nodes if helpful
      if (q.length > 0) {
        const snapshot = Array.from(candidateSet);
        for (const id of snapshot) {
          if (id === candidateNodeId) continue;
          for (const nb of adjacencyMap.get(id) || []) {
            if (nb !== candidateNodeId) candidateSet.add(nb);
          }
        }
      }
    } else {
      // Curated default semantic subgraph: Candidate at center + representatives from every entity type
      candidateSet.add(candidateNodeId);

      const byType = new Map();
      for (const n of allNodes) {
        if (!byType.has(n.type)) byType.set(n.type, []);
        byType.get(n.type).push(n);
      }

      // Include all Interview Assessments, Education, Experience, Technologies, Concepts
      for (const t of ["Interview Assessment", "Education", "Experience", "Technology", "Concept"]) {
        for (const n of byType.get(t) || []) candidateSet.add(n.id);
      }

      // Top 22 evidenced Skills (ensuring Interview & Certificate & HackerRank & GitHub representation)
      const sortedSkills = [...(byType.get("Skill") || [])].sort(
        (a, b) => (b.evidenceCount || 0) - (a.evidenceCount || 0)
      );
      for (const sk of sortedSkills.slice(0, 22)) candidateSet.add(sk.id);

      // Top 10 Projects (prioritize projects connected to Technology/Skills)
      const sortedProjects = [...(byType.get("Project") || [])].sort(
        (a, b) => (adjacencyMap.get(b.id)?.size || 0) - (adjacencyMap.get(a.id)?.size || 0)
      );
      for (const p of sortedProjects.slice(0, 10)) candidateSet.add(p.id);

      // Top 8 Certifications
      for (const c of (byType.get("Certification") || []).slice(0, 8)) candidateSet.add(c.id);
    }

    // Always include selected node and explicitly expanded nodes' 1-hop neighbors
    if (selectedNodeId && allNodes.some((n) => n.id === selectedNodeId)) {
      candidateSet.add(selectedNodeId);
    }
    for (const expId of expandedNodeIds) {
      candidateSet.add(expId);
      for (const nb of adjacencyMap.get(expId) || []) {
        candidateSet.add(nb);
      }
    }

    const vNodes = allNodes.filter((n) => candidateSet.has(n.id));
    const vIds = new Set(vNodes.map((n) => n.id));
    const vEdges = allEdges.filter((e) => vIds.has(e.source) && vIds.has(e.target));

    return { visibleNodes: vNodes, visibleEdges: vEdges };
  }, [
    allNodes,
    allEdges,
    adjacencyMap,
    candidateNodeId,
    showAllEntities,
    entityTypeFilter,
    sourceFilter,
    searchQuery,
    selectedNodeId,
    expandedNodeIds,
  ]);

  /* ── 3. Force-Directed Clustered Layout with Collision Detection ─────────── */

  const layout = useMemo(() => {
    const count = visibleNodes.length;
    const scaleFactor = count > 110 ? 1.55 : count > 65 ? 1.25 : 1.0;

    // Group skills by domain so they cluster neatly within the Skill sector
    const domainList = Array.from(
      new Set(visibleNodes.filter((n) => n.type === "Skill").map((n) => n.domain || "Other"))
    );

    const simNodes = visibleNodes.map((n, idx) => {
      if (n.id === candidateNodeId) {
        return {
          ...n,
          x: 0,
          y: 0,
          fx: 0,
          fy: 0,
          r: ENTITY_CONFIG.Candidate.radius,
        };
      }
      const cfg = getEntityConfig(n.type);
      const r = n.type === "Skill" ? getSkillNodeRadius(n) : cfg.radius;

      let angle = cfg.sectorAngle;
      let targetR = cfg.sectorRadius * scaleFactor;
      if (n.type === "Skill") {
        const dIdx = Math.max(0, domainList.indexOf(n.domain || "Other"));
        const spread = Math.PI * 0.95; // spread skills across left hemisphere
        const frac = domainList.length > 1 ? dIdx / (domainList.length - 1) - 0.5 : 0;
        angle = Math.PI + frac * spread;
        targetR = (265 + (idx % 3) * 58) * scaleFactor;
      } else {
        // Slight deterministic jitter so nodes start separated
        angle += ((idx % 7) - 3) * 0.08;
        targetR += (idx % 3) * 28;
      }

      return {
        ...n,
        x: Math.cos(angle) * targetR,
        y: Math.sin(angle) * targetR,
        targetX: Math.cos(angle) * targetR,
        targetY: Math.sin(angle) * targetR,
        r,
      };
    });

    const simLinks = visibleEdges.map((e) => ({
      source: e.source,
      target: e.target,
      type: e.type,
    }));

    const simulation = forceSimulation(simNodes)
      .force(
        "link",
        forceLink(simLinks)
          .id((d) => d.id)
          .distance((l) => (l.type === "USES_TECHNOLOGY" || l.type === "DEMONSTRATES" ? 95 : 210 * scaleFactor))
          .strength((l) => (l.type === "USES_TECHNOLOGY" || l.type === "DEMONSTRATES" ? 0.55 : 0.14))
      )
      .force("charge", forceManyBody().strength(-210 * scaleFactor))
      .force(
        "collide",
        forceCollide()
          .radius((d) => (d.id === candidateNodeId ? d.r + 42 : d.r + 36))
          .strength(0.94)
          .iterations(3)
      )
      .force("x", forceX((d) => d.targetX || 0).strength((d) => (d.id === candidateNodeId ? 1 : 0.24)))
      .force("y", forceY((d) => d.targetY || 0).strength((d) => (d.id === candidateNodeId ? 1 : 0.24)))
      .stop();

    for (let i = 0; i < 280; i += 1) {
      simulation.tick();
    }

    const posMap = new Map();
    for (const sn of simNodes) {
      const override = dragOverrides[sn.id];
      posMap.set(sn.id, {
        ...sn,
        x: override ? override.x : sn.x,
        y: override ? override.y : sn.y,
      });
    }
    return posMap;
  }, [visibleNodes, visibleEdges, candidateNodeId, dragOverrides]);

  /* ── 4. D3 Zoom & Fit-to-Screen ─────────────────────────────────────────── */

  const fitToScreen = useCallback(() => {
    const svgEl = svgRef.current;
    const zoomBehavior = zoomBehaviorRef.current;
    if (!svgEl || !zoomBehavior || layout.size === 0) return;

    const width = svgEl.clientWidth || 960;
    const height = svgEl.clientHeight || 680;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of layout.values()) {
      minX = Math.min(minX, n.x - n.r - 48);
      maxX = Math.max(maxX, n.x + n.r + 48);
      minY = Math.min(minY, n.y - n.r - 36);
      maxY = Math.max(maxY, n.y + n.r + 36);
    }

    const graphW = Math.max(200, maxX - minX);
    const graphH = Math.max(200, maxY - minY);
    const scale = Math.min(1.15, Math.max(0.28, 0.9 * Math.min(width / graphW, height / graphH)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const tx = width / 2 - cx * scale;
    const ty = height / 2 - cy * scale;

    select(svgEl)
      .transition()
      .duration(320)
      .call(zoomBehavior.transform, zoomIdentity.translate(tx, ty).scale(scale));
  }, [layout]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const zoomBehavior = d3Zoom()
      .scaleExtent([0.2, 2.8])
      .filter((event) => !event.target.closest("[data-kg-node]"))
      .on("zoom", (event) => {
        setCurrentTransform(event.transform);
      });

    zoomBehaviorRef.current = zoomBehavior;
    select(svgEl).call(zoomBehavior);
    return () => {
      select(svgEl).on(".zoom", null);
    };
  }, [viewMode]);

  useEffect(() => {
    if (viewMode === "graph" && layout.size > 0) {
      const id = setTimeout(() => fitToScreen(), 60);
      return () => clearTimeout(id);
    }
  }, [viewMode, visibleNodes.length, fitToScreen]);

  /* ── 5. Node Dragging & Interactions ─────────────────────────────────────── */

  const handleNodePointerDown = (e, node) => {
    e.stopPropagation();
    const svgEl = svgRef.current;
    if (!svgEl) return;
    dragStateRef.current = {
      id: node.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: node.x,
      origY: node.y,
      moved: false,
    };
  };

  const handleSvgPointerMove = (e) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = (e.clientX - drag.startClientX) / currentTransform.k;
    const dy = (e.clientY - drag.startClientY) / currentTransform.k;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      drag.moved = true;
    }
    if (drag.moved) {
      setDragOverrides((prev) => ({
        ...prev,
        [drag.id]: { x: drag.origX + dx, y: drag.origY + dy },
      }));
    }
  };

  const handleSvgPointerUp = () => {
    dragStateRef.current = null;
  };

  const handleNodeClick = (e, node) => {
    e.stopPropagation();
    if (dragStateRef.current?.moved) return;
    setSelectedNodeId((prev) => (prev === node.id ? null : node.id));
    if (node.type === "Skill" && onSelectSkill) {
      onSelectSkill(node.name);
    }
  };

  const toggleExpandNode = (nodeId) => {
    setExpandedNodeIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  const handleReset = () => {
    setShowAllEntities(false);
    setExpandedNodeIds(new Set());
    setSelectedNodeId(null);
    setSearchQuery("");
    setEntityTypeFilter("ALL");
    setSourceFilter("ALL");
    setDragOverrides({});
    setTimeout(() => fitToScreen(), 80);
  };

  /* ── 6. Active Highlight Set (1-Hop Neighborhood) ────────────────────────── */

  const focusNodeId = hoveredNodeId || selectedNodeId;
  const activeNeighborIds = useMemo(() => {
    if (!focusNodeId) return null;
    const set = new Set([focusNodeId]);
    for (const e of visibleEdges) {
      if (e.source === focusNodeId) set.add(e.target);
      if (e.target === focusNodeId) set.add(e.source);
    }
    return set;
  }, [focusNodeId, visibleEdges]);

  const selectedNode = useMemo(
    () => allNodes.find((n) => n.id === selectedNodeId) || null,
    [allNodes, selectedNodeId]
  );

  const selectedNodeConnections = useMemo(() => {
    if (!selectedNode) return [];
    const conns = [];
    for (const e of allEdges) {
      if (e.source === selectedNode.id) {
        const target = allNodes.find((n) => n.id === e.target);
        if (target) conns.push({ direction: "outgoing", rel: e.label, node: target });
      } else if (e.target === selectedNode.id) {
        const source = allNodes.find((n) => n.id === e.source);
        if (source) conns.push({ direction: "incoming", rel: e.label, node: source });
      }
    }
    return conns;
  }, [selectedNode, allEdges, allNodes]);

  const selectedSkillEvidenceGroups = useMemo(() => {
    if (!selectedNode || selectedNode.type !== "Skill") return [];
    return groupEvidenceBySource(selectedNode.evidence || []);
  }, [selectedNode]);

  const hiddenNeighborCount = useMemo(() => {
    if (!selectedNode) return 0;
    const visSet = new Set(visibleNodes.map((n) => n.id));
    let hidden = 0;
    for (const nb of adjacencyMap.get(selectedNode.id) || []) {
      if (!visSet.has(nb)) hidden += 1;
    }
    return hidden;
  }, [selectedNode, visibleNodes, adjacencyMap]);

  /* ── Loading & Error States ──────────────────────────────────────────────── */

  if (loading && !graphData) {
    return (
      <div
        data-testid="profile-knowledge-graph"
        style={{
          padding: "56px 24px",
          borderRadius: "16px",
          border: `1px solid ${T.border}`,
          background: T.surface,
          textAlign: "center",
          color: T.textMuted,
        }}
      >
        Loading semantic knowledge graph…
      </div>
    );
  }

  if (error && !graphData) {
    return (
      <div
        data-testid="profile-knowledge-graph"
        style={{
          padding: "32px 24px",
          borderRadius: "16px",
          border: "1px solid rgba(239, 68, 68, 0.35)",
          background: "rgba(239, 68, 68, 0.08)",
          color: "#fca5a5",
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: 6 }}>Unable to load Knowledge Graph</div>
        <div style={{ fontSize: "0.88rem" }}>{error}</div>
      </div>
    );
  }

  return (
    <section
      data-testid="profile-knowledge-graph"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "14px",
        color: T.text,
      }}
    >
      {/* ── Top Control Bar ──────────────────────────────────────────────── */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 800, display: "flex", alignItems: "center", gap: 8, color: T.text }}>
            <Network size={20} color="#6366f1" />
            Semantic Skill Knowledge Graph
          </h2>
          <p style={{ margin: "3px 0 0", fontSize: "0.82rem", color: T.textMuted }}>
            Showing {visibleNodes.length} of {allNodes.length} entities and {visibleEdges.length} of {allEdges.length} relationships. Click any node to trace its connections or inspect evidence.
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <div
            style={{
              display: "inline-flex",
              padding: 3,
              borderRadius: 10,
              border: `1px solid ${T.border}`,
              background: T.surfaceAlt,
            }}
          >
            <button
              type="button"
              data-testid="kg-view-graph"
              onClick={() => setViewMode("graph")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 12px",
                borderRadius: 8,
                border: "none",
                cursor: "pointer",
                fontSize: "0.8rem",
                fontWeight: 700,
                background: viewMode === "graph" ? "linear-gradient(135deg, #6366f1, #7c3aed)" : "transparent",
                color: viewMode === "graph" ? "#ffffff" : T.textMuted,
              }}
            >
              <Network size={14} /> Graph
            </button>
            <button
              type="button"
              data-testid="kg-view-list"
              onClick={() => setViewMode("list")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 12px",
                borderRadius: 8,
                border: "none",
                cursor: "pointer",
                fontSize: "0.8rem",
                fontWeight: 700,
                background: viewMode === "list" ? "linear-gradient(135deg, #6366f1, #7c3aed)" : "transparent",
                color: viewMode === "list" ? "#ffffff" : T.textMuted,
              }}
            >
              <List size={14} /> Entities
            </button>
          </div>

          <button
            type="button"
            data-testid="kg-expand-all-btn"
            onClick={() => setShowAllEntities((v) => !v)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "7px 12px",
              borderRadius: 10,
              border: "1px solid rgba(99, 102, 241, 0.45)",
              background: showAllEntities ? "rgba(99, 102, 241, 0.16)" : T.surfaceAlt,
              color: T.textSoft,
              fontSize: "0.8rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {showAllEntities ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            {showAllEntities ? "Focused Subgraph" : `Show All (${allNodes.length})`}
          </button>

          <button
            type="button"
            data-testid="kg-fit-btn"
            onClick={fitToScreen}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "7px 11px",
              borderRadius: 10,
              border: `1px solid ${T.border}`,
              background: T.surfaceAlt,
              color: T.textSoft,
              fontSize: "0.8rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Fit
          </button>

          <button
            type="button"
            data-testid="kg-reset-btn"
            onClick={handleReset}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: "7px 11px",
              borderRadius: 10,
              border: `1px solid ${T.border}`,
              background: T.surfaceAlt,
              color: T.textSoft,
              fontSize: "0.8rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <RotateCcw size={13} /> Reset
          </button>

          {onRefresh && (
            <button
              type="button"
              data-testid="kg-refresh-btn"
              onClick={onRefresh}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "7px 11px",
                borderRadius: 10,
                border: `1px solid ${T.border}`,
                background: T.surfaceAlt,
                color: T.textSoft,
                fontSize: "0.8rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <RefreshCw size={13} /> Refresh
            </button>
          )}
        </div>
      </div>

      {/* ── Search & Filters ─────────────────────────────────────────────── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(220px, 1.3fr) minmax(170px, 1fr) minmax(170px, 1fr)",
          gap: "10px",
        }}
      >
        <div style={{ position: "relative" }}>
          <Search
            size={15}
            style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: T.textMuted }}
          />
          <input
            type="text"
            data-testid="kg-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search skills, projects, technologies, concepts…"
            style={{
              width: "100%",
              padding: "8px 12px 8px 34px",
              borderRadius: 10,
              border: `1px solid ${T.border}`,
              background: T.surface,
              color: T.text,
              fontSize: "0.84rem",
              outline: "none",
              boxSizing: "border-box",
            }}
          />
        </div>

        <select
          data-testid="kg-entity-filter"
          value={entityTypeFilter}
          onChange={(e) => setEntityTypeFilter(e.target.value)}
          style={{
            padding: "8px 10px",
            borderRadius: 10,
            border: `1px solid ${T.border}`,
            background: T.surface,
            color: T.text,
            fontSize: "0.84rem",
          }}
        >
          <option value="ALL">All Entity Types ({allNodes.length})</option>
          {ENTITY_ORDER.filter((t) => (entityCounts[t] || 0) > 0).map((t) => (
            <option key={t} value={t}>
              {t} ({entityCounts[t]})
            </option>
          ))}
        </select>

        <select
          data-testid="kg-source-filter"
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          style={{
            padding: "8px 10px",
            borderRadius: 10,
            border: `1px solid ${T.border}`,
            background: T.surface,
            color: T.text,
            fontSize: "0.84rem",
          }}
        >
          {EVIDENCE_SOURCE_FILTERS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </div>

      {/* ── Entity Type & Evidence Status Legend ─────────────────────────── */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "8px",
          padding: "10px 14px",
          borderRadius: 12,
          border: `1px solid ${T.border}`,
          background: T.legendBg,
          fontSize: "0.75rem",
          color: T.textSoft,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
          <span style={{ fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Entities:
          </span>
          {ENTITY_ORDER.filter((t) => (entityCounts[t] || 0) > 0).map((t) => {
            const cfg = getEntityConfig(t);
            const active = entityTypeFilter === t;
            return (
              <button
                key={t}
                type="button"
                data-testid={`kg-legend-entity-${t.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                onClick={() => setEntityTypeFilter((prev) => (prev === t ? "ALL" : t))}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "3px 8px",
                  borderRadius: 999,
                  border: active ? `1px solid ${cfg.stroke}` : "1px solid transparent",
                  background: active ? "rgba(99, 102, 241, 0.14)" : "transparent",
                  color: T.textSoft,
                  cursor: "pointer",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                }}
              >
                <span
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: cfg.shape === "diamond" ? 2 : cfg.shape === "roundedSquare" ? 3 : "50%",
                    transform: cfg.shape === "diamond" ? "rotate(45deg)" : "none",
                    background: cfg.color,
                    display: "inline-block",
                  }}
                />
                {t} ({entityCounts[t]})
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px", borderTop: `1px solid ${T.border}`, paddingTop: 7 }}>
          <span style={{ fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.05em" }}>
            Skill Evidence:
          </span>
          {SKILL_STATUS_LIST.map((st) => (
            <span
              key={st.key}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                fontSize: "0.72rem",
                color: T.textSoft,
              }}
            >
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: st.color, display: "inline-block" }} />
              {st.key}
            </span>
          ))}
        </div>
      </div>

      {/* ── Main Graph / List + Inspector Split ──────────────────────────── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: selectedNode ? "minmax(0, 1fr) 390px" : "minmax(0, 1fr)",
          gap: "14px",
          alignItems: "stretch",
        }}
      >
        {viewMode === "graph" ? (
          <div
            ref={canvasWrapRef}
            style={{
              position: "relative",
              height: 680,
              borderRadius: 16,
              border: `1px solid ${T.border}`,
              background: T.canvasBg,
              overflow: "hidden",
            }}
          >
            {/* Subtle Zoom Toolbar inside canvas */}
            <div
              style={{
                position: "absolute",
                left: 14,
                bottom: 14,
                zIndex: 5,
                display: "flex",
                flexDirection: "column",
                gap: 4,
                padding: 4,
                borderRadius: 10,
                border: `1px solid ${T.border}`,
                background: T.zoomBg,
              }}
            >
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => {
                  if (svgRef.current && zoomBehaviorRef.current) {
                    select(svgRef.current).transition().duration(180).call(zoomBehaviorRef.current.scaleBy, 1.25);
                  }
                }}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 7,
                  border: "none",
                  background: "transparent",
                  color: T.textSoft,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ZoomIn size={15} />
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => {
                  if (svgRef.current && zoomBehaviorRef.current) {
                    select(svgRef.current).transition().duration(180).call(zoomBehaviorRef.current.scaleBy, 0.8);
                  }
                }}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 7,
                  border: "none",
                  background: "transparent",
                  color: T.textSoft,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ZoomOut size={15} />
              </button>
              <button
                type="button"
                aria-label="Fit to screen"
                onClick={fitToScreen}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 7,
                  border: "none",
                  background: "transparent",
                  color: T.textSoft,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Maximize2 size={14} />
              </button>
            </div>

            <svg
              ref={svgRef}
              data-testid="kg-svg-canvas"
              width="100%"
              height="100%"
              style={{ display: "block", cursor: "grab" }}
              onClick={() => {
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
              }}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
            >
              <defs>
                <pattern id="kg-dot-grid" width="26" height="26" patternUnits="userSpaceOnUse">
                  <circle cx="1.5" cy="1.5" r="1" fill={T.dotFill} />
                </pattern>
                <marker
                  id="kg-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="rgba(148, 163, 184, 0.45)" />
                </marker>
                <marker
                  id="kg-arrow-active"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6.5"
                  markerHeight="6.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#a5b4fc" />
                </marker>
                <radialGradient id="kg-cand-glow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(99, 102, 241, 0.45)" />
                  <stop offset="100%" stopColor="rgba(99, 102, 241, 0)" />
                </radialGradient>
              </defs>

              <rect width="100%" height="100%" fill="url(#kg-dot-grid)" />

              <g transform={`translate(${currentTransform.x}, ${currentTransform.y}) scale(${currentTransform.k})`}>
                {/* ── Relationship Edges ───────────────────────────────── */}
                {visibleEdges.map((edge, idx) => {
                  const s = layout.get(edge.source);
                  const t = layout.get(edge.target);
                  if (!s || !t) return null;

                  const dx = t.x - s.x;
                  const dy = t.y - s.y;
                  const dist = Math.hypot(dx, dy) || 1;
                  const sx = s.x + (dx / dist) * (s.r + 2);
                  const sy = s.y + (dy / dist) * (s.r + 2);
                  const tx = t.x - (dx / dist) * (t.r + 6);
                  const ty = t.y - (dy / dist) * (t.r + 6);

                  // Gentle curve offset
                  const mx = (sx + tx) / 2 - (dy / dist) * 14 * (idx % 2 === 0 ? 1 : -1);
                  const my = (sy + ty) / 2 + (dx / dist) * 14 * (idx % 2 === 0 ? 1 : -1);

                  const isEdgeHovered = hoveredEdgeId === edge.id;
                  const isEdgeSelected = selectedEdgeId === edge.id;
                  const isConnectedToFocus =
                    focusNodeId && (edge.source === focusNodeId || edge.target === focusNodeId);
                  const dimmed =
                    (focusNodeId && !isConnectedToFocus && !isEdgeHovered && !isEdgeSelected) ||
                    (!focusNodeId && selectedEdgeId && !isEdgeSelected);

                  const showEdgeLabel = isEdgeHovered || isEdgeSelected || isConnectedToFocus;
                  const strokeColor = isConnectedToFocus || isEdgeHovered || isEdgeSelected
                    ? isDark ? "#a5b4fc" : "#4f46e5"
                    : edge.type === "DEMONSTRATES"
                    ? "rgba(16, 185, 129, 0.42)"
                    : edge.type === "USES_TECHNOLOGY"
                    ? "rgba(6, 182, 212, 0.42)"
                    : edge.type === "ASSESSED_ON"
                    ? "rgba(168, 85, 247, 0.48)"
                    : edge.type === "VERIFIES"
                    ? "rgba(245, 158, 11, 0.48)"
                    : T.edgeDefault;

                  return (
                    <g
                      key={edge.id}
                      style={{ opacity: dimmed ? 0.12 : 1, transition: "opacity 150ms ease", cursor: "pointer" }}
                      onMouseEnter={() => setHoveredEdgeId(edge.id)}
                      onMouseLeave={() => setHoveredEdgeId(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedEdgeId((prev) => (prev === edge.id ? null : edge.id));
                      }}
                    >
                      <path
                        d={`M ${sx} ${sy} Q ${mx} ${my} ${tx} ${ty}`}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isConnectedToFocus || isEdgeHovered ? 2.1 : 1.05}
                        markerEnd={
                          isConnectedToFocus || isEdgeHovered ? "url(#kg-arrow-active)" : "url(#kg-arrow)"
                        }
                      />
                      {/* Invisible wider hit target for hover */}
                      <path
                        d={`M ${sx} ${sy} Q ${mx} ${my} ${tx} ${ty}`}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={10}
                      />
                      {showEdgeLabel && (
                        <g transform={`translate(${mx}, ${my})`} style={{ pointerEvents: "none" }}>
                          <rect
                            x={-42}
                            y={-10}
                            width={84}
                            height={18}
                            rx={6}
                            fill={T.edgeLabelBg}
                            stroke="rgba(99, 102, 241, 0.55)"
                            strokeWidth={0.8}
                          />
                          <text
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill={T.edgeLabelText}
                            fontSize={9}
                            fontWeight={700}
                          >
                            {edge.label}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* ── Entity Nodes ─────────────────────────────────────── */}
                {Array.from(layout.values()).map((node) => {
                  const cfg = getEntityConfig(node.type);
                  const isSelected = selectedNodeId === node.id;
                  const isHovered = hoveredNodeId === node.id;
                  const isHighlighted = activeNeighborIds ? activeNeighborIds.has(node.id) : false;
                  const dimmed = activeNeighborIds && !isHighlighted;

                  const strokeColor =
                    node.type === "Skill" ? getSkillStatusStroke(node) : cfg.stroke;
                  const nodeFill = T.lightNodeFills ? T.lightNodeFills[node.type] || "#f8fafc" : cfg.fill;
                  const glyphColor = node.type === "Candidate" ? "#ffffff" : T.nodeGlyph;
                  const slug = node.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
                  const testId =
                    node.type === "Candidate"
                      ? "kg-node-candidate"
                      : node.type === "Skill"
                      ? `kg-skill-node-${slug}`
                      : `kg-entity-node-${node.type.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${slug}`;

                  return (
                    <g
                      key={node.id}
                      data-kg-node="true"
                      data-testid={testId}
                      transform={`translate(${node.x}, ${node.y})`}
                      style={{
                        cursor: "pointer",
                        opacity: dimmed ? 0.16 : 1,
                        transition: "opacity 150ms ease",
                      }}
                      onPointerDown={(e) => handleNodePointerDown(e, node)}
                      onClick={(e) => handleNodeClick(e, node)}
                      onMouseEnter={() => setHoveredNodeId(node.id)}
                      onMouseLeave={() => setHoveredNodeId(null)}
                    >
                      {node.type === "Candidate" && (
                        <>
                          <circle r={node.r + 22} fill="url(#kg-cand-glow)" />
                          <circle
                            r={node.r + 7}
                            fill="none"
                            stroke="rgba(129, 140, 248, 0.45)"
                            strokeWidth={1.4}
                            strokeDasharray="4 4"
                          />
                        </>
                      )}

                      {(isSelected || isHovered) && (
                        <circle
                          r={node.r + 6}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth={1.8}
                          strokeOpacity={0.75}
                        />
                      )}

                      {/* Distinct Entity Geometry */}
                      {cfg.shape === "diamond" ? (
                        <polygon
                          points={polygonPoints(4, node.r * 1.12, 0)}
                          fill={nodeFill}
                          stroke={strokeColor}
                          strokeWidth={isSelected ? 2.6 : 1.8}
                        />
                      ) : cfg.shape === "hexagon" ? (
                        <polygon
                          points={polygonPoints(6, node.r, Math.PI / 6)}
                          fill={nodeFill}
                          stroke={strokeColor}
                          strokeWidth={isSelected ? 2.6 : 1.8}
                        />
                      ) : cfg.shape === "pentagon" ? (
                        <polygon
                          points={polygonPoints(5, node.r, -Math.PI / 2)}
                          fill={nodeFill}
                          stroke={strokeColor}
                          strokeWidth={isSelected ? 2.6 : 1.8}
                        />
                      ) : cfg.shape === "roundedSquare" ? (
                        <rect
                          x={-node.r}
                          y={-node.r}
                          width={node.r * 2}
                          height={node.r * 2}
                          rx={6}
                          fill={nodeFill}
                          stroke={strokeColor}
                          strokeWidth={isSelected ? 2.6 : 1.8}
                        />
                      ) : (
                        <circle
                          r={node.r}
                          fill={nodeFill}
                          stroke={strokeColor}
                          strokeWidth={isSelected ? 2.8 : node.type === "Candidate" ? 2.6 : 1.9}
                        />
                      )}

                      {/* Center Glyph */}
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={glyphColor}
                        fontSize={node.type === "Candidate" ? 13 : 9.5}
                        fontWeight={800}
                        style={{ pointerEvents: "none", userSelect: "none" }}
                      >
                        {node.type === "Candidate"
                          ? "CAND"
                          : node.type === "Skill"
                          ? node.evidenceCount > 0
                            ? `${node.evidenceCount}`
                            : "•"
                          : node.type.slice(0, 2).toUpperCase()}
                      </text>

                      {/* Readable Label Pill Below Node */}
                      <text
                        y={node.r + 14}
                        textAnchor="middle"
                        fill={T.textSoft}
                        fontSize={node.type === "Candidate" ? 12.5 : 10.5}
                        fontWeight={node.type === "Candidate" || isSelected ? 800 : 600}
                        stroke={T.labelHalo}
                        strokeWidth={3.2}
                        paintOrder="stroke"
                        style={{ pointerEvents: "none", userSelect: "none" }}
                      >
                        {node.type === "Skill" && node.evidenceCount > 0
                          ? `${truncateLabel(node.name, 26)} (${node.evidenceCount})`
                          : truncateLabel(node.name, node.type === "Candidate" ? 32 : 28)}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>
        ) : (
          /* ── Accessible Entity List View ──────────────────────────────── */
          <div
            data-testid="kg-list-view"
            style={{
              height: 680,
              overflowY: "auto",
              borderRadius: 16,
              border: `1px solid ${T.border}`,
              background: T.surface,
              padding: "14px",
              display: "flex",
              flexDirection: "column",
              gap: "8px",
            }}
          >
            {visibleNodes.map((n) => {
              const cfg = getEntityConfig(n.type);
              const isSelected = selectedNodeId === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    setSelectedNodeId(n.id);
                    if (n.type === "Skill" && onSelectSkill) onSelectSkill(n.name);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "11px 14px",
                    borderRadius: 12,
                    border: isSelected ? `1px solid ${cfg.stroke}` : `1px solid ${T.border}`,
                    background: isSelected ? "rgba(99, 102, 241, 0.1)" : T.surfaceAlt,
                    color: T.text,
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>{n.name}</div>
                    <div style={{ fontSize: "0.75rem", color: T.textMuted, marginTop: 2 }}>
                      {n.type}
                      {n.domain ? ` • ${n.domain}` : ""}
                      {n.type === "Skill" && n.sourceGroups?.length
                        ? ` • ${n.sourceGroups.join(", ")}`
                        : ""}
                    </div>
                  </div>
                  <span
                    style={{
                      padding: "3px 9px",
                      borderRadius: 999,
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      background: "rgba(148, 163, 184, 0.12)",
                      color: n.type === "Skill" ? getSkillStatusStroke(n) : cfg.stroke,
                    }}
                  >
                    {n.type === "Skill" ? n.statusMeta?.key || "Unverified" : n.type}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* ── Right Side Evidence & Entity Inspector ──────────────────────── */}
        {selectedNode && (
          <aside
            data-testid="kg-skill-detail-panel"
            style={{
              height: 680,
              overflowY: "auto",
              borderRadius: 16,
              border: `1px solid ${T.border}`,
              background: T.surface,
              padding: "18px",
              display: "block",
              color: T.text,
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, marginBottom: 14 }}>
              <div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
                  <span
                    style={{
                      padding: "3px 9px",
                      borderRadius: 999,
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      background: "rgba(99, 102, 241, 0.16)",
                      color: getEntityConfig(selectedNode.type).stroke,
                    }}
                  >
                    {selectedNode.type}
                  </span>
                  {selectedNode.type === "Skill" && (
                    <span
                      style={{
                        padding: "3px 9px",
                        borderRadius: 999,
                        fontSize: "0.72rem",
                        fontWeight: 700,
                        background: "rgba(16, 185, 129, 0.14)",
                        color: getSkillStatusStroke(selectedNode),
                      }}
                    >
                      {selectedNode.statusMeta?.key || "Unverified"}
                    </span>
                  )}
                </div>
                <h3 style={{ margin: 0, fontSize: "1.12rem", fontWeight: 800, color: T.text }}>
                  {selectedNode.name}
                </h3>
                {selectedNode.domain && (
                  <div style={{ fontSize: "0.78rem", color: T.textMuted, marginTop: 3 }}>
                    Domain: {selectedNode.domain}
                  </div>
                )}
              </div>

              <button
                type="button"
                aria-label="Close inspector"
                onClick={() => {
                setSelectedNodeId(null);
                setSelectedEdgeId(null);
              }}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "#94a3b8",
                  cursor: "pointer",
                  padding: 4,
                }}
              >
                <X size={18} />
              </button>
            </div>

            {hiddenNeighborCount > 0 && (
              <button
                type="button"
                data-testid="kg-expand-node-btn"
                onClick={() => toggleExpandNode(selectedNode.id)}
                style={{
                  padding: "8px 12px",
                  borderRadius: 10,
                  border: "1px solid rgba(99, 102, 241, 0.5)",
                  background: "rgba(99, 102, 241, 0.14)",
                  color: isDark ? "#c7d2fe" : "#4338ca",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  marginBottom: 12,
                }}
              >
                Expand {hiddenNeighborCount} Connected Entities
              </button>
            )}

            {/* Skill Evidence Breakdown */}
            {selectedNode.type === "Skill" ? (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
                  <div style={{ padding: "10px 12px", borderRadius: 10, border: `1px solid ${T.border}`, background: T.surfaceAlt }}>
                    <div style={{ fontSize: "0.7rem", color: T.textMuted }}>Proficiency</div>
                    <div style={{ fontSize: "0.9rem", fontWeight: 700, marginTop: 2, color: T.text }}>{selectedNode.proficiencyLabel}</div>
                  </div>
                  <div style={{ padding: "10px 12px", borderRadius: 10, border: `1px solid ${T.border}`, background: T.surfaceAlt }}>
                    <div style={{ fontSize: "0.7rem", color: T.textMuted }}>Confidence</div>
                    <div style={{ fontSize: "0.9rem", fontWeight: 700, marginTop: 2, color: T.text }}>{selectedNode.confidence}</div>
                  </div>
                  <div style={{ padding: "10px 12px", borderRadius: 10, border: `1px solid ${T.border}`, background: T.surfaceAlt }}>
                    <div style={{ fontSize: "0.7rem", color: T.textMuted }}>Evidence Count</div>
                    <div style={{ fontSize: "0.9rem", fontWeight: 700, marginTop: 2, color: T.text }}>{selectedNode.evidenceCount} record(s)</div>
                  </div>
                  <div style={{ padding: "10px 12px", borderRadius: 10, border: `1px solid ${T.border}`, background: T.surfaceAlt }}>
                    <div style={{ fontSize: "0.7rem", color: T.textMuted }}>Last Verified</div>
                    <div style={{ fontSize: "0.9rem", fontWeight: 700, marginTop: 2, color: T.text }}>
                      {selectedNode.lastVerified ? String(selectedNode.lastVerified).slice(0, 10) : "—"}
                    </div>
                  </div>
                </div>

                {selectedNode.confidenceExplanation && (
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      border: "1px solid rgba(99, 102, 241, 0.25)",
                      background: "rgba(99, 102, 241, 0.08)",
                      fontSize: "0.78rem",
                      color: T.textSoft,
                      lineHeight: 1.45,
                    }}
                  >
                    {selectedNode.confidenceExplanation}
                  </div>
                )}

                <div style={{ fontSize: "0.82rem", fontWeight: 800, color: T.text, marginTop: 14, marginBottom: 10 }}>
                  Source Evidence Breakdown
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14 }}>
                {selectedSkillEvidenceGroups.map(({ key: srcName, label, items }) => {
                  const isOpen = Boolean(expandedSources[srcName]);
                  const IconMap = {
                    Resume: FileText,
                    GitHub: GitBranch,
                    LeetCode: Code2,
                    HackerRank: Database,
                    Certificates: Award,
                    Interviews: Mic,
                  };
                  const SrcIcon = IconMap[srcName] || BookOpen;

                  return (
                    <div
                      key={srcName}
                      style={{
                        borderRadius: 10,
                        border: `1px solid ${T.border}`,
                        background: T.surfaceAlt,
                        overflow: "hidden",
                        flexShrink: 0,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedSources((p) => ({ ...p, [srcName]: !p[srcName] }))}
                        style={{
                          width: "100%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "9px 12px",
                          border: "none",
                          background: "transparent",
                          color: T.text,
                          fontSize: "0.82rem",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                          <SrcIcon size={14} color={items.length > 0 ? "#34d399" : "#64748b"} />
                          {label}
                        </span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.74rem", color: items.length > 0 ? "#34d399" : "#64748b" }}>
                          {items.length} found
                          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </span>
                      </button>

                      {isOpen && (
                        <div style={{ padding: "0 12px 10px", display: "flex", flexDirection: "column", gap: 8 }}>
                          {items.length === 0 ? (
                            <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                              No {srcName} evidence recorded yet.
                            </div>
                          ) : (
                            items.map((ev, idx) => (
                              <div
                                key={`${srcName}-${idx}`}
                                style={{
                                  paddingTop: 7,
                                  borderTop: `1px solid ${T.border}`,
                                  fontSize: "0.76rem",
                                  color: T.textSoft,
                                }}
                              >
                                <div style={{ fontWeight: 700, color: T.text }}>{ev.title || srcName}</div>
                                {ev.excerpt && <div style={{ marginTop: 2, color: T.textMuted }}>{ev.excerpt}</div>}
                                {ev.date && (
                                  <div style={{ marginTop: 2, fontSize: "0.71rem", color: "#64748b" }}>
                                    Date: {String(ev.date).slice(0, 10)}
                                  </div>
                                )}
                                {ev.link && (
                                  <a
                                    href={ev.link}
                                    target={ev.link.startsWith("http") ? "_blank" : undefined}
                                    rel="noreferrer"
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 4,
                                      marginTop: 4,
                                      color: "#60a5fa",
                                      textDecoration: "none",
                                      fontWeight: 600,
                                    }}
                                  >
                                    View source <ExternalLink size={11} />
                                  </a>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              </>
            ) : (
              /* Non-Skill Entity Details */
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {Object.entries(selectedNode.properties || {})
                  .filter(([k, v]) => v && typeof v !== "object" && k !== "name")
                  .map(([k, v]) => (
                    <div
                      key={k}
                      style={{
                        padding: "9px 12px",
                        borderRadius: 10,
                        border: `1px solid ${T.border}`,
                        background: T.surfaceAlt,
                      }}
                    >
                      <div style={{ fontSize: "0.7rem", color: T.textMuted, textTransform: "capitalize" }}>
                        {k.replace(/_/g, " ")}
                      </div>
                      {String(v).startsWith("http") ? (
                        <a
                          href={String(v)}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontSize: "0.8rem", color: "#2563eb", wordBreak: "break-all" }}
                        >
                          {String(v)}
                        </a>
                      ) : (
                        <div style={{ fontSize: "0.82rem", color: T.text, marginTop: 2 }}>{String(v)}</div>
                      )}
                    </div>
                  ))}
              </div>
            )}

            {/* Direct Graph Relationships */}
            <div style={{ fontSize: "0.82rem", fontWeight: 800, color: T.text, marginTop: 12, marginBottom: 8 }}>
              Direct Relationships ({selectedNodeConnections.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {selectedNodeConnections.slice(0, 20).map((conn, idx) => (
                <button
                  key={`${conn.node.id}-${idx}`}
                  type="button"
                  onClick={() => {
                    setSelectedNodeId(conn.node.id);
                    if (conn.node.type === "Skill" && onSelectSkill) onSelectSkill(conn.node.name);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "7px 10px",
                    borderRadius: 9,
                    border: `1px solid ${T.border}`,
                    background: T.surfaceAlt,
                    color: T.textSoft,
                    fontSize: "0.76rem",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {conn.node.name}
                  </span>
                  <span style={{ color: isDark ? "#818cf8" : "#4f46e5", fontSize: "0.7rem", fontWeight: 700, flexShrink: 0 }}>
                    {conn.rel}
                  </span>
                </button>
              ))}
            </div>
          </aside>
        )}
      </div>
    </section>
  );
}
