import React, { useState } from "react";
import { Download, FileUp, CheckCircle2, AlertTriangle, X } from "lucide-react";
import { importDsaStudioSolved, previewDsaStudioImport } from "../../services/careerService";
import { getApiError } from "../../services/api";

const LC_CSV_TEMPLATE = `title,slug,id,difficulty,topic_tags,submission_status,submission_date
Two Sum,two-sum,1,Easy,Array;Hash Table,Accepted,2026-10-01
Valid Parentheses,valid-parentheses,20,Easy,String;Stack,Accepted,2026-10-02`;

const HR_CSV_TEMPLATE = `title,challenge_id,domain,difficulty,completion_status,completion_date
Solve Me First,solve-me-first,Algorithms,Easy,Completed,2026-10-01
Simple Array Sum,simple-array-sum,Algorithms,Easy,Completed,2026-10-02`;

const LC_JSON_TEMPLATE = JSON.stringify(
  [
    {
      title: "Two Sum",
      titleSlug: "two-sum",
      id: "1",
      difficulty: "Easy",
      topic_tags: ["Array", "Hash Table"],
      submission_status: "Accepted",
      submission_date: "2026-10-01",
    },
  ],
  null,
  2
);

const HR_JSON_TEMPLATE = JSON.stringify(
  [
    {
      title: "Solve Me First",
      challenge_id: "solve-me-first",
      domain: "Algorithms",
      difficulty: "Easy",
      completion_status: "Completed",
      completion_date: "2026-10-01",
    },
  ],
  null,
  2
);

function downloadTemplate(filename, content) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function DsaImportHistoryModal({ open, onClose, onImported, palette, platforms }) {
  const [platform, setPlatform] = useState("LeetCode");
  const [rawText, setRawText] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState(null);
  const [importRes, setImportRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  if (!open) return null;

  const pInfo = platform === "LeetCode" ? platforms?.leetcode : platforms?.hackerrank;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setPreview(null);
    setImportRes(null);
    setErrMsg("");
    const reader = new FileReader();
    reader.onload = (ev) => {
      setRawText(String(ev.target?.result || ""));
    };
    reader.readAsText(file);
  };

  const handlePreview = async () => {
    if (!rawText.trim()) return;
    setBusy(true);
    setErrMsg("");
    setImportRes(null);
    try {
      const res = await previewDsaStudioImport({ platform, raw_input: rawText });
      setPreview(res);
      if (!res.valid && res.errors?.length) {
        setErrMsg(res.errors.join(" "));
      }
    } catch (err) {
      setErrMsg(getApiError(err, "Validation failed."));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!rawText.trim()) return;
    setBusy(true);
    setErrMsg("");
    try {
      const res = await importDsaStudioSolved({ platform, raw_input: rawText });
      setImportRes(res);
      setPreview(null);
      if (onImported) onImported(res);
    } catch (err) {
      setErrMsg(getApiError(err, "Import failed."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 70,
        backgroundColor: "rgba(0,0,0,0.65)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        style={{
          width: 740,
          maxWidth: "100%",
          maxHeight: "90vh",
          overflowY: "auto",
          borderRadius: 12,
          padding: 20,
          backgroundColor: palette.panel,
          border: `1px solid ${palette.border}`,
          color: palette.text,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
        role="dialog"
        aria-label="Import Solved Problem History"
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Import Solved Problem History</h2>
            <p style={{ fontSize: 12, color: palette.muted, margin: "3px 0 0" }}>
              Upload CSV/JSON exports or paste solved problem slugs to reconcile against the full catalogue.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Import Dialog">
            <X size={16} />
          </button>
        </div>

        {/* Separate Platform Sections */}
        <div style={{ display: "flex", gap: 8 }}>
          {["LeetCode", "HackerRank"].map((p) => {
            const active = platform === p;
            return (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setPlatform(p);
                  setPreview(null);
                  setImportRes(null);
                  setErrMsg("");
                }}
                className="cv-studio-pill"
                style={{
                  backgroundColor: active ? palette.accent : palette.panelAlt,
                  color: active ? "#ffffff" : palette.muted,
                  border: `1px solid ${active ? palette.accent : palette.border}`,
                }}
              >
                {p}
              </button>
            );
          })}
        </div>

        {/* Reconciliation Status + Where to Export */}
        <div style={{ padding: 12, borderRadius: 8, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, fontSize: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginBottom: 6 }}>
            <span>Platform Reported Solved: <strong>{pInfo?.reported_solved ?? 0}</strong></span>
            <span>Verified IDs in Studio: <strong style={{ color: "#34d399" }}>{pInfo?.verified_solved ?? 0}</strong></span>
            <span>Catalogue Size: <strong>{pInfo?.catalogue_count ?? 0}</strong></span>
          </div>
          <div style={{ color: palette.muted, lineHeight: 1.5 }}>
            {platform === "LeetCode"
              ? "How to export: Open leetcode.com/progress/ or export your accepted submissions as CSV/JSON (columns: title, slug, id, difficulty, topic_tags, submission_status, submission_date)."
              : "How to export: Open hackerrank.com/settings/account -> Export Data, or upload a CSV/JSON of completed challenges (columns: title, challenge_id, domain, difficulty, completion_status, completion_date)."}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            <button
              type="button"
              onClick={() =>
                downloadTemplate(
                  `${platform.toLowerCase()}_solved_template.csv`,
                  platform === "LeetCode" ? LC_CSV_TEMPLATE : HR_CSV_TEMPLATE
                )
              }
              className="cv-studio-pill"
              style={{ border: `1px solid ${palette.border}`, backgroundColor: palette.bg, fontSize: 11.5 }}
            >
              <Download size={12} />
              <span>CSV Template</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTemplate(
                  `${platform.toLowerCase()}_solved_template.json`,
                  platform === "LeetCode" ? LC_JSON_TEMPLATE : HR_JSON_TEMPLATE
                )
              }
              className="cv-studio-pill"
              style={{ border: `1px solid ${palette.border}`, backgroundColor: palette.bg, fontSize: 11.5 }}
            >
              <Download size={12} />
              <span>JSON Template</span>
            </button>
          </div>
        </div>

        {/* File Upload + Paste */}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 12px",
              borderRadius: 7,
              backgroundColor: palette.panelAlt,
              border: `1px solid ${palette.border}`,
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            <FileUp size={13} />
            <span>{fileName || `Upload ${platform} CSV / JSON`}</span>
            <input type="file" accept=".csv,.json,.txt" onChange={handleFileChange} style={{ display: "none" }} />
          </label>
        </div>

        <textarea
          rows={5}
          value={rawText}
          onChange={(e) => {
            setRawText(e.target.value);
            setPreview(null);
          }}
          placeholder={`Paste ${platform} CSV, JSON, slugs, or URLs here...`}
          style={{
            width: "100%",
            padding: 10,
            borderRadius: 8,
            fontSize: 12,
            fontFamily: "monospace",
            backgroundColor: palette.bg,
            border: `1px solid ${palette.border}`,
            color: palette.text,
          }}
        />

        {errMsg && (
          <div style={{ padding: 10, borderRadius: 6, backgroundColor: "rgba(239,68,68,0.12)", color: "#f87171", fontSize: 12 }}>
            {errMsg}
          </div>
        )}

        {/* Preview Results */}
        {preview && preview.valid && (
          <div style={{ padding: 12, borderRadius: 8, backgroundColor: palette.panelAlt, border: `1px solid ${palette.border}`, fontSize: 12, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontWeight: 600 }}>Validation Preview ({platform})</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
              <span>Parsed: <strong>{preview.total_parsed}</strong></span>
              <span style={{ color: "#34d399" }}>Matched (New): <strong>{preview.matched_new_count}</strong></span>
              <span style={{ color: palette.muted }}>Duplicates Skipped: <strong>{preview.duplicates_skipped_count}</strong></span>
              <span style={{ color: "#fbbf24" }}>Unmatched: <strong>{preview.unmatched_count}</strong></span>
              <span style={{ color: "#f87171" }}>Manual Review: <strong>{preview.manual_review_count}</strong></span>
            </div>
            {preview.preview_rows?.length > 0 && (
              <div style={{ maxHeight: 150, overflowY: "auto", fontFamily: "monospace", fontSize: 11.5 }}>
                {preview.preview_rows.map((r) => (
                  <div key={r.problem_id}>
                    ✓ {r.title} ({r.topic} • {r.difficulty})
                  </div>
                ))}
              </div>
            )}
            {preview.unmatched_samples?.length > 0 && (
              <div style={{ fontSize: 11.5, color: "#fbbf24" }}>
                Unmatched sample: {preview.unmatched_samples.map((u) => u.raw).slice(0, 5).join(", ")}
              </div>
            )}
          </div>
        )}

        {/* Final Import Summary */}
        {importRes && importRes.valid && (
          <div style={{ padding: 12, borderRadius: 8, backgroundColor: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.35)", fontSize: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, color: "#34d399", marginBottom: 4 }}>
              <CheckCircle2 size={15} />
              <span>Import Complete ({importRes.platform})</span>
            </div>
            <div>
              Imported New: <strong>{importRes.imported_count}</strong> • Matched Total: <strong>{importRes.matched_count}</strong> • Duplicates Skipped: <strong>{importRes.duplicates_skipped_count}</strong> • Unmatched: <strong>{importRes.unmatched_count}</strong> • Manual Review: <strong>{importRes.manual_review_count}</strong>
            </div>
          </div>
        )}

        {/* Actions */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button
            type="button"
            disabled={busy || !rawText.trim()}
            onClick={handlePreview}
            className="cv-studio-pill"
            style={{ border: `1px solid ${palette.border}`, backgroundColor: palette.panelAlt }}
          >
            {busy ? "Validating..." : "Validate & Preview"}
          </button>
          <button
            type="button"
            disabled={busy || !rawText.trim()}
            onClick={handleConfirmImport}
            className="cv-studio-pill"
            style={{ backgroundColor: palette.accent, color: "#ffffff" }}
          >
            {busy ? "Importing..." : "Confirm & Import"}
          </button>
        </div>
      </div>
    </div>
  );
}
