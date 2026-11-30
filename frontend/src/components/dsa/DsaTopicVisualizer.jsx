import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from "lucide-react";

/**
 * Interactive Step-by-Step Algorithm & Data Structure Visualizer
 * Supports custom inputs, Play/Pause, Step Forward/Back, Reset, pointer highlights, and variable traces.
 */
export default function DsaTopicVisualizer({
  visualType = "array_cells",
  topicId = "",
  isDark = true,
  palette = {},
  onInteract,
}) {
  const borderCol = palette.border || (isDark ? "#262b42" : "#e2e8f0");
  const panelAlt = palette.panelAlt || (isDark ? "#15192b" : "#f1f5f9");
  const cardBg = isDark ? "#0e1222" : "#ffffff";
  const accent = "#8b5cf6";
  const accentSoft = "rgba(139, 92, 246, 0.22)";
  const muted = palette.muted || (isDark ? "#94a3b8" : "#64748b");
  const textCol = palette.text || (isDark ? "#f1f5f9" : "#0f172a");

  // Shared step-player state
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  // Array / String interactive state
  const [arrayOp, setArrayOp] = useState("insert");
  const [arrayInputIdx, setArrayInputIdx] = useState(2);
  const [arrayInputVal, setArrayInputVal] = useState(25);
  const [baseArr, setBaseArr] = useState(() =>
    visualType === "string_chars" ? ["C", "O", "D", "E", "R"] : [10, 20, 30, 40, 50]
  );

  // Sliding Window / Two Pointers state
  const [windowK, setWindowK] = useState(3);
  const [windowInput, setWindowInput] = useState("2, 1, 5, 1, 3, 2");

  // Stack / Queue / Linked List state
  const [stackItems, setStackItems] = useState([10, 20, 30]);
  const [queueItems, setQueueItems] = useState([10, 20, 30]);
  const [linkedItems, setLinkedItems] = useState([10, 20, 30, 40]);
  const [dsInputVal, setDsInputVal] = useState(40);
  const [dsLog, setDsLog] = useState("Ready. Try pushing or popping elements.");

  // Tree / Graph / Search state
  const [traversalMode, setTraversalMode] = useState("bfs");
  const [searchTarget, setSearchTarget] = useState(23);

  // Reset when visualType or topicId changes
  useEffect(() => {
    setStepIdx(0);
    setPlaying(false);
    setBaseArr(visualType === "string_chars" ? ["C", "O", "D", "E", "R"] : [10, 20, 30, 40, 50]);
  }, [visualType, topicId]);

  const notifyInteract = () => {
    if (onInteract) onInteract();
  };

  /* ────────────────────────────────────────────────────────────
     1. ARRAY / STRING OPERATIONS (Matches screenshot Before/After + Step-by-step)
     ──────────────────────────────────────────────────────────── */
  const arrayTrace = useMemo(() => {
    const arr = [...baseArr];
    const safeIdx = Math.max(0, Math.min(arr.length - (arrayOp === "insert" ? 0 : 1), Number(arrayInputIdx) || 0));
    const val = visualType === "string_chars" ? String(arrayInputVal || "X").slice(0, 2).toUpperCase() : Number(arrayInputVal) || 0;

    if (arrayOp === "insert") {
      const after = [...arr];
      after.splice(safeIdx, 0, val);
      return {
        before: arr,
        after,
        highlightIdx: safeIdx,
        caption: `After Insertion (${val} at index ${safeIdx})`,
        complexity: "O(n) worst-case (shifts elements right)",
        steps: [
          `Choose insertion at index ${safeIdx}`,
          `Shift ${Math.max(0, arr.length - safeIdx)} element(s) to the right`,
          `Insert value ${val} at arr[${safeIdx}]`,
          `Update array size to ${after.length}`,
        ],
      };
    }
    if (arrayOp === "delete") {
      const after = arr.filter((_, i) => i !== safeIdx);
      return {
        before: arr,
        after,
        highlightIdx: Math.min(safeIdx, Math.max(0, after.length - 1)),
        caption: `After Deletion (removed index ${safeIdx})`,
        complexity: "O(n) worst-case (shifts elements left)",
        steps: [
          `Locate element ${arr[safeIdx]} at index ${safeIdx}`,
          `Remove element at index ${safeIdx}`,
          `Shift ${Math.max(0, arr.length - safeIdx - 1)} element(s) left`,
          `Update array size to ${after.length}`,
        ],
      };
    }
    if (arrayOp === "update") {
      const after = [...arr];
      after[safeIdx] = val;
      return {
        before: arr,
        after,
        highlightIdx: safeIdx,
        caption: `After Update (arr[${safeIdx}] = ${val})`,
        complexity: "O(1) constant time in-place write",
        steps: [
          `Compute address: base + ${safeIdx} * size`,
          `Overwrite slot ${safeIdx} with ${val}`,
          `Array size remains ${after.length}`,
        ],
      };
    }
    // access
    return {
      before: arr,
      after: arr,
      highlightIdx: safeIdx,
      caption: `Direct Access (arr[${safeIdx}] = ${arr[safeIdx]})`,
      complexity: "O(1) random access via index",
      steps: [
        `Compute address: base + ${safeIdx} * size`,
        `Read value ${arr[safeIdx]} directly`,
        `No elements shifted`,
      ],
    };
  }, [baseArr, arrayOp, arrayInputIdx, arrayInputVal, visualType]);

  /* ────────────────────────────────────────────────────────────
     2. SLIDING WINDOW / TWO POINTERS STEPS
     ──────────────────────────────────────────────────────────── */
  const windowNums = useMemo(() => {
    const parsed = windowInput
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => !Number.isNaN(n));
    return parsed.length >= 3 ? parsed.slice(0, 10) : [2, 1, 5, 1, 3, 2];
  }, [windowInput]);

  const windowSteps = useMemo(() => {
    const k = Math.max(1, Math.min(windowNums.length, Number(windowK) || 3));
    const steps = [];
    if (visualType === "two_pointers") {
      const sorted = [...windowNums].sort((a, b) => a - b);
      let l = 0;
      let r = sorted.length - 1;
      const target = sorted[0] + sorted[sorted.length - 1];
      while (l < r) {
        const s = sorted[l] + sorted[r];
        steps.push({
          arr: sorted,
          left: l,
          right: r,
          sum: s,
          note: s === target ? `Found pair (${sorted[l]} + ${sorted[r]} = ${target})` : s < target ? `Sum ${s} < ${target}, move L →` : `Sum ${s} > ${target}, move ← R`,
        });
        if (s === target) break;
        if (s < target) l++;
        else r--;
      }
      return steps.length ? steps : [{ arr: sorted, left: 0, right: sorted.length - 1, sum: 0, note: "Ready" }];
    }
    let best = -Infinity;
    for (let i = 0; i <= windowNums.length - k; i++) {
      const sum = windowNums.slice(i, i + k).reduce((a, b) => a + b, 0);
      best = Math.max(best, sum);
      steps.push({
        arr: windowNums,
        left: i,
        right: i + k - 1,
        sum,
        maxSum: best,
        note: `Window [${i}..${i + k - 1}] sum = ${sum}, maxSum = ${best}`,
      });
    }
    return steps;
  }, [windowNums, windowK, visualType]);

  /* ────────────────────────────────────────────────────────────
     3. TREE / GRAPH / BINARY SEARCH STEPS
     ──────────────────────────────────────────────────────────── */
  const treeSteps = useMemo(() => {
    const isBst = visualType === "bst";
    const labels = isBst
      ? ["8", "3", "10", "1", "6", "14"]
      : visualType === "heap_tree"
      ? ["90", "70", "50", "30", "40", "20"]
      : ["1", "2", "3", "4", "5", "6"];
    const order = traversalMode === "preorder" ? [0, 1, 3, 4, 2, 5] : traversalMode === "inorder" ? [3, 1, 4, 0, 2, 5] : [0, 1, 2, 3, 4, 5];
    return order.map((nodeIdx, i) => ({
      labels,
      current: nodeIdx,
      visited: order.slice(0, i + 1),
      note: `Visit node ${labels[nodeIdx]} (${traversalMode.toUpperCase()} step ${i + 1}/${order.length})`,
    }));
  }, [visualType, traversalMode]);

  const graphSteps = useMemo(() => {
    const order = traversalMode === "dfs" ? [0, 1, 3, 2] : [0, 1, 2, 3];
    return order.map((node, i) => ({
      current: node,
      visited: order.slice(0, i + 1),
      frontier: order.slice(i + 1),
      note: `${traversalMode.toUpperCase()}: visiting node ${node} | visited = {${order.slice(0, i + 1).join(", ")}}`,
    }));
  }, [traversalMode]);

  const binarySearchSteps = useMemo(() => {
    const arr = [2, 5, 8, 12, 16, 23, 38, 56, 72];
    const tgt = Number(searchTarget) || 23;
    const steps = [];
    let low = 0;
    let high = arr.length - 1;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      if (arr[mid] === tgt) {
        steps.push({ arr, low, mid, high, found: true, note: `Found ${tgt} at index ${mid}!` });
        break;
      } else if (arr[mid] < tgt) {
        steps.push({ arr, low, mid, high, found: false, note: `arr[${mid}] = ${arr[mid]} < ${tgt} → search right half (low = ${mid + 1})` });
        low = mid + 1;
      } else {
        steps.push({ arr, low, mid, high, found: false, note: `arr[${mid}] = ${arr[mid]} > ${tgt} → search left half (high = ${mid - 1})` });
        high = mid - 1;
      }
    }
    if (steps.length === 0 || (!steps[steps.length - 1].found && low > high)) {
      steps.push({ arr, low, mid: -1, high, found: false, note: `${tgt} not found in array (low > high).` });
    }
    return steps;
  }, [searchTarget]);

  const activeStepsLength = useMemo(() => {
    if (visualType === "array_cells" || visualType === "string_chars") return arrayTrace.steps.length;
    if (visualType === "sliding_window" || visualType === "two_pointers") return windowSteps.length;
    if (visualType === "binary_tree" || visualType === "bst" || visualType === "heap_tree" || visualType === "trie_prefix") return treeSteps.length;
    if (visualType === "graph_network" || visualType === "union_find") return graphSteps.length;
    if (visualType === "linked_list") return linkedItems.length;
    return binarySearchSteps.length;
  }, [visualType, arrayTrace.steps.length, windowSteps.length, treeSteps.length, graphSteps.length, linkedItems.length, binarySearchSteps.length]);

  // Auto-play timer
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      setStepIdx((prev) => {
        if (prev + 1 >= activeStepsLength) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 950);
    return () => clearInterval(timer);
  }, [playing, activeStepsLength]);

  const clampedStep = Math.min(stepIdx, Math.max(0, activeStepsLength - 1));

  const renderPlayerControls = () => (
    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      <button
        type="button"
        onClick={() => {
          setPlaying(false);
          setStepIdx((s) => Math.max(0, s - 1));
          notifyInteract();
        }}
        disabled={clampedStep <= 0}
        className="cv-dsa-vis-btn"
        style={{ backgroundColor: cardBg, border: `1px solid ${borderCol}`, opacity: clampedStep <= 0 ? 0.45 : 1 }}
        title="Step Backward"
      >
        <SkipBack size={13} />
      </button>
      <button
        type="button"
        onClick={() => {
          if (clampedStep >= activeStepsLength - 1) setStepIdx(0);
          setPlaying((p) => !p);
          notifyInteract();
        }}
        className="cv-dsa-vis-btn"
        style={{ backgroundColor: accent, color: "#fff", border: `1px solid ${accent}` }}
      >
        {playing ? <Pause size={13} /> : <Play size={13} />}
        <span>{playing ? "Pause" : "Run Step"}</span>
      </button>
      <button
        type="button"
        onClick={() => {
          setPlaying(false);
          setStepIdx((s) => Math.min(activeStepsLength - 1, s + 1));
          notifyInteract();
        }}
        disabled={clampedStep >= activeStepsLength - 1}
        className="cv-dsa-vis-btn"
        style={{ backgroundColor: cardBg, border: `1px solid ${borderCol}`, opacity: clampedStep >= activeStepsLength - 1 ? 0.45 : 1 }}
        title="Step Forward"
      >
        <SkipForward size={13} />
      </button>
      <button
        type="button"
        onClick={() => {
          setPlaying(false);
          setStepIdx(0);
          notifyInteract();
        }}
        className="cv-dsa-vis-btn"
        style={{ backgroundColor: cardBg, border: `1px solid ${borderCol}` }}
        title="Reset"
      >
        <RotateCcw size={13} />
      </button>
      <span style={{ fontSize: 11.5, color: muted, fontFamily: "monospace", marginLeft: 4 }}>
        Step {clampedStep + 1} / {Math.max(1, activeStepsLength)}
      </span>
    </div>
  );

  /* ── 1. ARRAY & STRING VISUALIZER ── */
  if (visualType === "array_cells" || visualType === "string_chars") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {/* Controls bar */}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <label style={{ fontSize: 12, color: muted }}>
              Operation:{" "}
              <select
                value={arrayOp}
                onChange={(e) => {
                  setArrayOp(e.target.value);
                  setStepIdx(0);
                  notifyInteract();
                }}
                className="cv-dsa-vis-input"
                style={{ backgroundColor: cardBg, border: `1px solid ${borderCol}`, color: textCol }}
              >
                <option value="insert">Insertion</option>
                <option value="delete">Deletion</option>
                <option value="update">Update</option>
                <option value="access">Access</option>
              </select>
            </label>
            <label style={{ fontSize: 12, color: muted }}>
              Index:{" "}
              <input
                type="number"
                min={0}
                max={baseArr.length}
                value={arrayInputIdx}
                onChange={(e) => {
                  setArrayInputIdx(Number(e.target.value));
                  setStepIdx(0);
                }}
                className="cv-dsa-vis-input"
                style={{ width: 54, backgroundColor: cardBg, border: `1px solid ${borderCol}`, color: textCol }}
              />
            </label>
            {(arrayOp === "insert" || arrayOp === "update") && (
              <label style={{ fontSize: 12, color: muted }}>
                Value:{" "}
                <input
                  type={visualType === "string_chars" ? "text" : "number"}
                  value={arrayInputVal}
                  onChange={(e) => {
                    setArrayInputVal(e.target.value);
                    setStepIdx(0);
                  }}
                  className="cv-dsa-vis-input"
                  style={{ width: 64, backgroundColor: cardBg, border: `1px solid ${borderCol}`, color: textCol }}
                />
              </label>
            )}
          </div>
          {renderPlayerControls()}
        </div>

        {/* Before -> After + Step-by-step */}
        <div className="cv-dsa-vis-split">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "center",
              gap: 14,
              padding: 14,
              borderRadius: 10,
              backgroundColor: cardBg,
              border: `1px solid ${borderCol}`,
            }}
          >
            {/* Before */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 11.5, color: muted, fontWeight: 600 }}>Before</span>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {arrayTrace.before.map((v, i) => (
                  <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                    <div
                      style={{
                        width: 38,
                        height: 36,
                        borderRadius: 6,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontFamily: "monospace",
                        fontWeight: 600,
                        fontSize: 13,
                        backgroundColor: panelAlt,
                        border: `1px solid ${borderCol}`,
                      }}
                    >
                      {v}
                    </div>
                    <span style={{ fontSize: 10.5, fontFamily: "monospace", color: muted }}>{i}</span>
                  </div>
                ))}
              </div>
            </div>

            <span style={{ fontSize: 18, color: accent, fontWeight: 700 }}>→</span>

            {/* After */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 11.5, color: "#a78bfa", fontWeight: 600 }}>{arrayTrace.caption}</span>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {arrayTrace.after.map((v, i) => {
                  const hi = i === arrayTrace.highlightIdx && clampedStep >= 1;
                  return (
                    <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                      <div
                        style={{
                          width: 38,
                          height: 36,
                          borderRadius: 6,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontFamily: "monospace",
                          fontWeight: 700,
                          fontSize: 13,
                          backgroundColor: hi ? accentSoft : panelAlt,
                          border: `1.5px solid ${hi ? accent : borderCol}`,
                          color: hi ? (isDark ? "#ede9fe" : "#5b21b6") : textCol,
                          transition: "all 0.2s ease",
                        }}
                      >
                        {v}
                      </div>
                      <span style={{ fontSize: 10.5, fontFamily: "monospace", color: hi ? "#a78bfa" : muted }}>{i}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Step by step checklist */}
          <div style={{ padding: 12, borderRadius: 10, backgroundColor: cardBg, border: `1px solid ${borderCol}`, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: textCol }}>Step by Step</div>
            {arrayTrace.steps.map((st, idx) => {
              const done = idx < clampedStep;
              const curr = idx === clampedStep;
              return (
                <div
                  key={idx}
                  onClick={() => setStepIdx(idx)}
                  style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, cursor: "pointer", color: curr ? textCol : done ? "#34d399" : muted, fontWeight: curr ? 600 : 400 }}
                >
                  {done ? <CheckCircle2 size={14} style={{ color: "#10b981", flexShrink: 0 }} /> : <Circle size={14} style={{ color: curr ? accent : muted, flexShrink: 0 }} />}
                  <span>{st}</span>
                </div>
              );
            })}
            <div style={{ marginTop: "auto", fontSize: 11, color: "#a78bfa", fontFamily: "monospace" }}>
              {arrayTrace.complexity}
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ── 2. SLIDING WINDOW / TWO POINTERS ── */
  if (visualType === "sliding_window" || visualType === "two_pointers") {
    const cur = windowSteps[clampedStep] || windowSteps[0];
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <label style={{ fontSize: 12, color: muted }}>
              Array:{" "}
              <input
                type="text"
                value={windowInput}
                onChange={(e) => {
                  setWindowInput(e.target.value);
                  setStepIdx(0);
                }}
                className="cv-dsa-vis-input"
                style={{ width: 150, backgroundColor: cardBg, border: `1px solid ${borderCol}`, color: textCol }}
              />
            </label>
            {visualType === "sliding_window" && (
              <label style={{ fontSize: 12, color: muted }}>
                k:{" "}
                <input
                  type="number"
                  min={1}
                  max={windowNums.length}
                  value={windowK}
                  onChange={(e) => {
                    setWindowK(Number(e.target.value));
                    setStepIdx(0);
                  }}
                  className="cv-dsa-vis-input"
                  style={{ width: 48, backgroundColor: cardBg, border: `1px solid ${borderCol}`, color: textCol }}
                />
              </label>
            )}
          </div>
          {renderPlayerControls()}
        </div>

        <div style={{ display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap", padding: 14, borderRadius: 10, backgroundColor: cardBg, border: `1px solid ${borderCol}` }}>
          {cur.arr.map((n, idx) => {
            const isL = idx === cur.left;
            const isR = idx === cur.right;
            const inWin = visualType === "sliding_window" ? idx >= cur.left && idx <= cur.right : isL || isR;
            return (
              <div key={idx} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                <div
                  style={{
                    width: 44,
                    height: 40,
                    borderRadius: 7,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: "monospace",
                    fontWeight: 700,
                    backgroundColor: inWin ? accentSoft : panelAlt,
                    border: `1.5px solid ${inWin ? accent : borderCol}`,
                  }}
                >
                  {n}
                </div>
                <span style={{ fontSize: 10.5, fontFamily: "monospace", color: isL || isR ? "#a78bfa" : muted }}>
                  {isL && isR ? "L,R" : isL ? "L" : isR ? "R" : idx}
                </span>
              </div>
            );
          })}
        </div>
        <div style={{ textAlign: "center", fontSize: 12.5, fontFamily: "monospace", color: "#a78bfa" }}>{cur.note}</div>
      </div>
    );
  }

  /* ── 3. LINKED LIST ── */
  if (visualType === "linked_list") {
    const activeNode = clampedStep % Math.max(1, linkedItems.length);
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <input
              type="number"
              value={dsInputVal}
              onChange={(e) => setDsInputVal(Number(e.target.value))}
              className="cv-dsa-vis-input"
              style={{ width: 64, backgroundColor: cardBg, border: `1px solid ${borderCol}`, color: textCol }}
            />
            <button
              type="button"
              onClick={() => {
                if (linkedItems.length < 6) {
                  setLinkedItems((l) => [...l, dsInputVal]);
                  setDsLog(`Inserted ${dsInputVal} at tail.`);
                  notifyInteract();
                }
              }}
              className="cv-dsa-vis-btn"
              style={{ backgroundColor: accent, color: "#fff" }}
            >
              Insert Tail
            </button>
            <button
              type="button"
              onClick={() => {
                if (linkedItems.length > 1) {
                  setLinkedItems((l) => l.slice(0, -1));
                  setDsLog("Deleted tail node.");
                  notifyInteract();
                }
              }}
              className="cv-dsa-vis-btn"
              style={{ backgroundColor: cardBg, border: `1px solid ${borderCol}` }}
            >
              Delete Tail
            </button>
          </div>
          {renderPlayerControls()}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 8, padding: 14, borderRadius: 10, backgroundColor: cardBg, border: `1px solid ${borderCol}` }}>
          <span style={{ fontFamily: "monospace", fontSize: 12, color: "#a78bfa" }}>head →</span>
          {linkedItems.map((n, i) => (
            <React.Fragment key={i}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                <div style={{ display: "flex", border: `1.5px solid ${i === activeNode ? accent : borderCol}`, borderRadius: 6, overflow: "hidden" }}>
                  <span style={{ padding: "6px 12px", fontFamily: "monospace", fontWeight: 700, backgroundColor: i === activeNode ? accentSoft : panelAlt }}>{n}</span>
                  <span style={{ padding: "6px 8px", fontFamily: "monospace", fontSize: 11, backgroundColor: cardBg, color: muted }}>next</span>
                </div>
                <span style={{ fontSize: 10, fontFamily: "monospace", color: i === activeNode ? "#a78bfa" : "transparent" }}>curr</span>
              </div>
              <span style={{ color: muted }}>→</span>
            </React.Fragment>
          ))}
          <span style={{ fontFamily: "monospace", fontSize: 12, color: muted }}>null</span>
        </div>
        <div style={{ textAlign: "center", fontSize: 12, color: muted }}>
          {dsLog} • Traversing node index {activeNode} (value = {linkedItems[activeNode]})
        </div>
      </div>
    );
  }

  /* ── 4. STACK & QUEUE ── */
  if (visualType === "stack_lifo") {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        <div style={{ display: "flex", flexDirection: "column-reverse", gap: 4, minHeight: 120, justifyContent: "flex-start" }}>
          {stackItems.map((item, idx) => (
            <div
              key={idx}
              style={{
                width: 126,
                padding: "7px 0",
                textAlign: "center",
                borderRadius: 6,
                fontFamily: "monospace",
                fontWeight: 700,
                backgroundColor: idx === stackItems.length - 1 ? accentSoft : cardBg,
                border: `1.5px solid ${idx === stackItems.length - 1 ? accent : borderCol}`,
              }}
            >
              {item} {idx === stackItems.length - 1 ? "← TOP" : ""}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            type="number"
            value={dsInputVal}
            onChange={(e) => setDsInputVal(Number(e.target.value))}
            className="cv-dsa-vis-input"
            style={{ width: 64, backgroundColor: cardBg, border: `1px solid ${borderCol}`, color: textCol }}
          />
          <button
            type="button"
            onClick={() => {
              if (stackItems.length < 5) {
                setStackItems((s) => [...s, dsInputVal]);
                setDsLog(`Pushed ${dsInputVal} onto stack (O(1)).`);
                notifyInteract();
              }
            }}
            className="cv-dsa-vis-btn"
            style={{ backgroundColor: accent, color: "#fff" }}
          >
            Push
          </button>
          <button
            type="button"
            onClick={() => {
              if (stackItems.length > 1) {
                const popped = stackItems[stackItems.length - 1];
                setStackItems((s) => s.slice(0, -1));
                setDsLog(`Popped ${popped} from stack (O(1)).`);
                notifyInteract();
              }
            }}
            className="cv-dsa-vis-btn"
            style={{ backgroundColor: cardBg, border: `1px solid ${borderCol}` }}
          >
            Pop
          </button>
        </div>
        <div style={{ fontSize: 12, color: muted }}>{dsLog}</div>
      </div>
    );
  }

  if (visualType === "queue_fifo") {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", padding: 14, borderRadius: 10, backgroundColor: cardBg, border: `1px solid ${borderCol}` }}>
          <span style={{ fontSize: 11, color: "#a78bfa", fontFamily: "monospace" }}>FRONT →</span>
          {queueItems.map((item, idx) => (
            <div
              key={idx}
              style={{
                padding: "7px 14px",
                borderRadius: 6,
                fontFamily: "monospace",
                fontWeight: 700,
                backgroundColor: idx === 0 ? accentSoft : panelAlt,
                border: `1.5px solid ${idx === 0 ? accent : borderCol}`,
              }}
            >
              {item}
            </div>
          ))}
          <span style={{ fontSize: 11, color: muted, fontFamily: "monospace" }}>← REAR</span>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            type="number"
            value={dsInputVal}
            onChange={(e) => setDsInputVal(Number(e.target.value))}
            className="cv-dsa-vis-input"
            style={{ width: 64, backgroundColor: cardBg, border: `1px solid ${borderCol}`, color: textCol }}
          />
          <button
            type="button"
            onClick={() => {
              if (queueItems.length < 6) {
                setQueueItems((q) => [...q, dsInputVal]);
                setDsLog(`Enqueued ${dsInputVal} at rear (O(1)).`);
                notifyInteract();
              }
            }}
            className="cv-dsa-vis-btn"
            style={{ backgroundColor: accent, color: "#fff" }}
          >
            Enqueue
          </button>
          <button
            type="button"
            onClick={() => {
              if (queueItems.length > 1) {
                setQueueItems((q) => q.slice(1));
                setDsLog(`Dequeued ${queueItems[0]} from front (O(1)).`);
                notifyInteract();
              }
            }}
            className="cv-dsa-vis-btn"
            style={{ backgroundColor: cardBg, border: `1px solid ${borderCol}` }}
          >
            Dequeue
          </button>
        </div>
        <div style={{ fontSize: 12, color: muted }}>{dsLog}</div>
      </div>
    );
  }

  /* ── 5. TREES / BST / HEAP / TRIE ── */
  if (visualType === "binary_tree" || visualType === "bst" || visualType === "heap_tree" || visualType === "trie_prefix") {
    const cur = treeSteps[clampedStep] || treeSteps[0];
    const coords = [
      [160, 26],
      [90, 76],
      [230, 76],
      [50, 128],
      [128, 128],
      [270, 128],
    ];
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", width: "100%", gap: 8 }}>
          <div style={{ display: "flex", gap: 6 }}>
            {["bfs", "preorder", "inorder"].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setTraversalMode(m);
                  setStepIdx(0);
                }}
                className="cv-dsa-vis-btn"
                style={{
                  backgroundColor: traversalMode === m ? accent : cardBg,
                  color: traversalMode === m ? "#fff" : muted,
                  border: `1px solid ${borderCol}`,
                  textTransform: "uppercase",
                }}
              >
                {m}
              </button>
            ))}
          </div>
          {renderPlayerControls()}
        </div>

        <svg width="320" height="160" viewBox="0 0 320 160">
          <line x1="160" y1="26" x2="90" y2="76" stroke={borderCol} strokeWidth="2" />
          <line x1="160" y1="26" x2="230" y2="76" stroke={borderCol} strokeWidth="2" />
          <line x1="90" y1="76" x2="50" y2="128" stroke={borderCol} strokeWidth="2" />
          <line x1="90" y1="76" x2="128" y2="128" stroke={borderCol} strokeWidth="2" />
          <line x1="230" y1="76" x2="270" y2="128" stroke={borderCol} strokeWidth="2" />
          {coords.map(([cx, cy], idx) => {
            const isCurr = cur.current === idx;
            const isVis = cur.visited.includes(idx);
            return (
              <g key={idx}>
                <circle
                  cx={cx}
                  cy={cy}
                  r="18"
                  fill={isCurr ? "rgba(139,92,246,0.45)" : isVis ? "rgba(16,185,129,0.22)" : cardBg}
                  stroke={isCurr ? "#a78bfa" : isVis ? "#10b981" : borderCol}
                  strokeWidth="2"
                />
                <text x={cx} y={cy + 4} textAnchor="middle" fill={textCol} fontSize="12" fontFamily="monospace" fontWeight="700">
                  {cur.labels[idx]}
                </text>
              </g>
            );
          })}
        </svg>
        <div style={{ fontSize: 12, fontFamily: "monospace", color: "#a78bfa" }}>
          {cur.note} • Order: [{cur.visited.map((i) => cur.labels[i]).join(" → ")}]
        </div>
      </div>
    );
  }

  /* ── 6. GRAPH NETWORK ── */
  if (visualType === "graph_network" || visualType === "union_find") {
    const cur = graphSteps[clampedStep] || graphSteps[0];
    const nodes = [
      [65, 75, "0"],
      [155, 30, "1"],
      [155, 120, "2"],
      [255, 75, "3"],
    ];
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", width: "100%", gap: 8 }}>
          <div style={{ display: "flex", gap: 6 }}>
            {["bfs", "dfs"].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setTraversalMode(m);
                  setStepIdx(0);
                }}
                className="cv-dsa-vis-btn"
                style={{
                  backgroundColor: traversalMode === m ? accent : cardBg,
                  color: traversalMode === m ? "#fff" : muted,
                  border: `1px solid ${borderCol}`,
                  textTransform: "uppercase",
                }}
              >
                {m}
              </button>
            ))}
          </div>
          {renderPlayerControls()}
        </div>

        <svg width="320" height="150" viewBox="0 0 320 150">
          <line x1="65" y1="75" x2="155" y2="30" stroke={accent} strokeWidth="2" />
          <line x1="65" y1="75" x2="155" y2="120" stroke={borderCol} strokeWidth="2" />
          <line x1="155" y1="30" x2="255" y2="75" stroke={accent} strokeWidth="2" />
          <line x1="155" y1="120" x2="255" y2="75" stroke={borderCol} strokeWidth="2" />
          <line x1="155" y1="30" x2="155" y2="120" stroke={borderCol} strokeWidth="1.5" strokeDasharray="4 3" />
          {nodes.map(([cx, cy, lbl], idx) => {
            const isCurr = cur.current === idx;
            const isVis = cur.visited.includes(idx);
            return (
              <g key={idx}>
                <circle
                  cx={cx}
                  cy={cy}
                  r="18"
                  fill={isCurr ? "rgba(139,92,246,0.45)" : isVis ? "rgba(16,185,129,0.22)" : cardBg}
                  stroke={isCurr ? "#a78bfa" : isVis ? "#10b981" : borderCol}
                  strokeWidth="2"
                />
                <text x={cx} y={cy + 4} textAnchor="middle" fill={textCol} fontSize="12" fontFamily="monospace" fontWeight="700">
                  {lbl}
                </text>
              </g>
            );
          })}
        </svg>
        <div style={{ fontSize: 12, fontFamily: "monospace", color: "#a78bfa" }}>{cur.note}</div>
      </div>
    );
  }

  /* ── 7. INTERACTIVE BINARY SEARCH + BIG-O FALLBACK ── */
  const bs = binarySearchSteps[clampedStep] || binarySearchSteps[0];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <label style={{ fontSize: 12, color: muted }}>
          Target:{" "}
          <input
            type="number"
            value={searchTarget}
            onChange={(e) => {
              setSearchTarget(Number(e.target.value));
              setStepIdx(0);
            }}
            className="cv-dsa-vis-input"
            style={{ width: 64, backgroundColor: cardBg, border: `1px solid ${borderCol}`, color: textCol }}
          />
        </label>
        {renderPlayerControls()}
      </div>

      <div style={{ display: "flex", justifyContent: "center", gap: 6, flexWrap: "wrap", padding: 14, borderRadius: 10, backgroundColor: cardBg, border: `1px solid ${borderCol}` }}>
        {bs.arr.map((v, i) => {
          const inRange = i >= bs.low && i <= bs.high;
          const isMid = i === bs.mid;
          return (
            <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
              <div
                style={{
                  width: 38,
                  height: 36,
                  borderRadius: 6,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontFamily: "monospace",
                  fontWeight: 700,
                  fontSize: 13,
                  opacity: inRange || isMid ? 1 : 0.35,
                  backgroundColor: isMid ? (bs.found ? "rgba(16,185,129,0.28)" : accentSoft) : panelAlt,
                  border: `1.5px solid ${isMid ? (bs.found ? "#10b981" : accent) : borderCol}`,
                }}
              >
                {v}
              </div>
              <span style={{ fontSize: 10, fontFamily: "monospace", color: isMid ? "#a78bfa" : muted }}>
                {isMid ? "mid" : i === bs.low ? "L" : i === bs.high ? "H" : i}
              </span>
            </div>
          );
        })}
      </div>
      <div style={{ textAlign: "center", fontSize: 12, fontFamily: "monospace", color: bs.found ? "#10b981" : "#a78bfa" }}>
        {bs.note}
      </div>
    </div>
  );
}
