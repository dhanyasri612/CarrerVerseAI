import React, { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Code2,
  FileText,
  GitBranch,
  Target,
  UserCheck,
} from "lucide-react";

export default function EngineeringProfilePanel({
  profileData,
  evidenceReferences = [],
  targetRoleOverride = "",
  loading = false,
}) {
  const [expanded, setExpanded] = useState(true);

  const unified = profileData?.unified || null;
  const basic = profileData?.basic || null;
  const repos = Array.isArray(profileData?.repos) ? profileData.repos : [];
  const leetcode = profileData?.leetcode || null;

  const targetRole =
    targetRoleOverride?.trim() ||
    basic?.target_role ||
    basic?.career_goal ||
    unified?.target_role ||
    null;

  const rawSkills = Array.isArray(unified?.unified_skills)
    ? unified.unified_skills
        .map((s) => s?.skill || s?.name || (typeof s === "string" ? s : ""))
        .filter(Boolean)
    : Array.isArray(basic?.skills)
    ? basic.skills
    : [];

  const skillGapsRef = evidenceReferences.find((r) => r.source_module === "skill_gap");
  const resumeRef = evidenceReferences.find((r) => r.source_module === "resume");
  const dsaRef = evidenceReferences.find((r) => r.source_module === "dsa_practice");
  const interviewRef = evidenceReferences.find((r) =>
    (r.source_module || "").toLowerCase().includes("interview")
  );

  return (
    <section className="cvpb-glass-panel" data-testid="pb-engineering-profile-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          style={{
            background: "transparent",
            border: "none",
            padding: 0,
            color: "inherit",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 8,
            textAlign: "left",
          }}
        >
          {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          <UserCheck size={15} color="var(--pb-accent)" />
          <strong style={{ fontSize: "0.9rem" }}>Personalized Engineering Profile</strong>
          <span className="cvpb-badge cyan">Evidence-Grounded</span>
        </button>

        {loading && (
          <span style={{ fontSize: "0.75rem", color: "var(--cv-text-muted)" }}>
            Syncing platform signals...
          </span>
        )}
      </div>

      {expanded && (
        <div className="cvpb-profile-strip" style={{ marginTop: 12 }}>
          <div className="cvpb-profile-stat">
            <span className="cvpb-field-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <Target size={12} color="var(--pb-accent)" /> Target Role &amp; Goals
            </span>
            <strong style={{ fontSize: "0.86rem" }}>
              {targetRole || "Not specified yet"}
            </strong>
            <span style={{ fontSize: "0.74rem", color: "var(--cv-text-muted)" }}>
              {basic?.career_goal
                ? `Goal: ${basic.career_goal}`
                : "Set target role below to sharpen project fit."}
            </span>
          </div>

          <div className="cvpb-profile-stat">
            <span className="cvpb-field-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <Code2 size={12} color="var(--pb-cyan)" /> Verified &amp; Resume Skills
            </span>
            {rawSkills.length > 0 ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {rawSkills.slice(0, 6).map((sk, i) => (
                  <span key={i} className="cvpb-badge">
                    {sk}
                  </span>
                ))}
                {rawSkills.length > 6 && (
                  <span className="cvpb-badge violet">+{rawSkills.length - 6}</span>
                )}
              </div>
            ) : (
              <span style={{ fontSize: "0.76rem", color: "var(--cv-text-muted)" }}>
                No unified skills recorded yet.
              </span>
            )}
            {resumeRef && (
              <span style={{ fontSize: "0.72rem", color: "var(--cv-text-muted)" }}>
                <FileText size={11} style={{ verticalAlign: "middle", marginRight: 3 }} />
                {resumeRef.summary}
              </span>
            )}
          </div>

          <div className="cvpb-profile-stat">
            <span className="cvpb-field-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <GitBranch size={12} color="var(--pb-blue)" /> GitHub &amp; Coding Signals
            </span>
            <strong style={{ fontSize: "0.84rem" }}>
              {repos.length > 0 ? `${repos.length} synced repository(s)` : "No repositories synced"}
            </strong>
            <span style={{ fontSize: "0.74rem", color: "var(--cv-text-muted)" }}>
              {repos.length > 0
                ? `Top languages: ${Array.from(new Set(repos.map((r) => r.language).filter(Boolean)))
                    .slice(0, 4)
                    .join(", ") || "Mixed"}`
                : "Sync GitHub in Profile to ground code review."}
              {leetcode?.total_solved !== undefined && ` · LeetCode: ${leetcode.total_solved} solved`}
            </span>
          </div>

          <div className="cvpb-profile-stat">
            <span className="cvpb-field-label">Skill Gaps, DSA &amp; Interviews</span>
            <div style={{ fontSize: "0.76rem", color: "var(--cv-text-muted)", lineHeight: 1.45 }}>
              <div>
                <strong>Skill Gaps:</strong> {skillGapsRef?.summary || "Run recommendation discovery to ground gaps"}
              </div>
              <div>
                <strong>DSA:</strong> {dsaRef?.summary || "No adaptive DSA weaknesses recorded"}
              </div>
              <div>
                <strong>Interviews:</strong>{" "}
                {interviewRef?.summary || "Not included in Project Builder evidence feed"}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
