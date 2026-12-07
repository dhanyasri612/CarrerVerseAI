import React from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Code2,
  Compass,
  ExternalLink,
  FileText,
  FolderGit2,
  GitBranch,
  GraduationCap,
  Layers,
  Map,
  Mic,
  Network,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  UserRound,
  X,
} from "lucide-react";

export const REPORT_SECTIONS = [
  { id: 1, key: "executive_summary", tab: "overview", shortLabel: "Executive Summary", title: "1. Executive Summary", icon: FileText },
  { id: 2, key: "candidate_profile", tab: "more", shortLabel: "Profile Analysis", title: "2. Candidate Profile Analysis", icon: UserRound },
  { id: 3, key: "technical_skills", tab: "skills", shortLabel: "Technical Skills", title: "3. Technical Skill Assessment", icon: GraduationCap },
  { id: 4, key: "dsa_analysis", tab: "dsa", shortLabel: "DSA Analysis", title: "4. DSA Analysis", icon: Code2 },
  { id: 5, key: "github_projects", tab: "projects", shortLabel: "GitHub & Projects", title: "5. GitHub & Project Intelligence", icon: FolderGit2 },
  { id: 6, key: "interview_readiness", tab: "interviews", shortLabel: "Interview Readiness", title: "6. Interview Readiness", icon: Mic },
  { id: 7, key: "knowledge_graph", tab: "more", shortLabel: "Knowledge Graph", title: "7. Knowledge Graph Insights", icon: Network },
  { id: 8, key: "role_suitability", tab: "roles", shortLabel: "Role Suitability", title: "8. Career Role Suitability", icon: Target },
  { id: 9, key: "skill_gaps", tab: "gaps", shortLabel: "Skill Gaps", title: "9. Skill Gap Analysis", icon: Layers },
  { id: 10, key: "readiness_assessment", tab: "more", shortLabel: "Readiness Assessment", title: "10. Career Readiness Assessment", icon: ShieldCheck },
  { id: 11, key: "learning_roadmap", tab: "roadmap", shortLabel: "Learning Roadmap", title: "11. Learning Roadmap", icon: Map },
  { id: 12, key: "project_recommendations", tab: "more", shortLabel: "Projects", title: "12. Project Recommendations", icon: GitBranch },
  { id: 13, key: "swot_analysis", tab: "more", shortLabel: "SWOT Analysis", title: "13. SWOT Analysis", icon: Compass },
  { id: 14, key: "plan_30_60_90", tab: "more", shortLabel: "30/60/90 Plan", title: "14. 30/60/90-Day Plan", icon: TrendingUp },
  { id: 15, key: "final_recommendations", tab: "more", shortLabel: "Final Recommendations", title: "15. Final Recommendations", icon: Sparkles },
];

export function badgeTone(label) {
  const norm = String(label || "").toLowerCase();
  if (norm.includes("strong") || norm.includes("on track") || norm === "high" || norm === "well-prepared") return "strong";
  if (norm.includes("developing") || norm.includes("moderate") || norm === "medium") return "developing";
  if (norm.includes("needs improvement") || norm.includes("significant") || norm === "low") return "needs";
  return "insufficient";
}

export function normalizeAssessmentLabel(label) {
  const norm = String(label || "").toLowerCase();
  if (norm.includes("strong")) return "Strong Evidence";
  if (norm.includes("developing")) return "Developing";
  if (norm.includes("needs")) return "Needs Improvement";
  return "Insufficient Evidence";
}

function EmptyNote({ children, linkTo, linkLabel }) {
  return (
    <div className="ci-empty-note">
      <AlertTriangle size={15} />
      <span>{children}</span>
      {linkTo && (
        <Link to={linkTo} className="ci-inline-link">
          {linkLabel || "Connect source"} <ArrowRight size={13} />
        </Link>
      )}
    </div>
  );
}

export function SectionContent({
  sectionId,
  reportDetail,
  evidence,
  planProgress = {},
  onTogglePlanTask,
  taskBusyId,
}) {
  const rep = reportDetail?.report || {};
  const ev = rep.profile_evidence || evidence || {};
  const execSum = rep.executive_summary || {};
  const profileAnalysis = rep.candidate_profile_analysis || {};
  const techAssess = rep.technical_skill_assessment || {};
  const dsa = rep.dsa_analysis || ev.dsa_summary || {};
  const gh = rep.github_project_analysis || ev.github_summary || {};
  const iv = rep.interview_assessment || ev.interview_summary || {};
  const kg = rep.knowledge_graph_insights || ev.knowledge_graph || {};
  const roles = rep.role_suitability || (rep.role_readiness && rep.role_readiness.roles) || [];
  const gaps = rep.skill_gaps || [];
  const readiness = rep.readiness_assessment || {};
  const roadmap = rep.learning_roadmap || {};
  const projRecs = rep.project_recommendations || [];
  const swot = rep.swot_analysis || {};
  const plan = rep.plan_30_60_90 || {};
  const finalRecs = rep.final_recommendations || {};
  const recs = rep.recommendations || [];
  const missingInfo = rep.missing_information || [];
  const verifiedSkills = ev.verified_skills || [];
  const allSkills = techAssess.skills?.length ? techAssess.skills : verifiedSkills;

  switch (sectionId) {
    case 1:
      return (
        <div className="ci-section-body">
          <p className="ci-prose">{execSum.overview || "Generate a Career Intelligence report to synthesize verified profile evidence."}</p>
          <div className="ci-two-col">
            <div className="ci-subpanel">
              <h4>Key Verified Strengths</h4>
              <ul className="ci-bullet-list">
                {(execSum.key_strengths || []).map((item, i) => (
                  <li key={i}><CheckCircle2 size={14} className="ci-ico-teal" /> <span>{item}</span></li>
                ))}
              </ul>
            </div>
            <div className="ci-subpanel">
              <h4>Major Development Areas</h4>
              <ul className="ci-bullet-list">
                {(execSum.major_development_areas || []).length ? (
                  execSum.major_development_areas.map((item, i) => (
                    <li key={i}><Target size={14} className="ci-ico-amber" /> <span>{item}</span></li>
                  ))
                ) : (
                  <li><CheckCircle2 size={14} className="ci-ico-teal" /> <span>No critical missing-source gaps detected.</span></li>
                )}
              </ul>
            </div>
          </div>
          {rep.conclusion && (
            <div className="ci-callout-box">
              <strong>Conclusion:</strong> {rep.conclusion}
            </div>
          )}
        </div>
      );

    case 2: {
      const acad = profileAnalysis.academic_background || ev.student || {};
      const techProf = profileAnalysis.technical_profile || {};
      const eduList = profileAnalysis.education || ev.education || [];
      const expList = profileAnalysis.experience || ev.experience || [];
      return (
        <div className="ci-section-body">
          <div className="ci-stat-grid">
            <div className="ci-mini-stat">
              <span>Education Entries</span>
              <strong>{profileAnalysis.education_count ?? eduList.length ?? 0}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Experience Entries</span>
              <strong>{profileAnalysis.experience_count ?? expList.length ?? 0}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Certifications</span>
              <strong>{profileAnalysis.certifications_count ?? ev.certifications_count ?? 0}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Verified Items</span>
              <strong>{ev.verified_items_count ?? 0}</strong>
            </div>
          </div>

          <div className="ci-two-col">
            <div className="ci-subpanel">
              <h4>Academic &amp; Background</h4>
              <p className="ci-meta-line"><strong>Name:</strong> {acad.name || "Not provided"}</p>
              <p className="ci-meta-line"><strong>Degree:</strong> {acad.degree || "Not provided"}</p>
              <p className="ci-meta-line"><strong>Institution:</strong> {acad.college || "Not provided"}</p>
              <p className="ci-meta-line"><strong>Graduation:</strong> {acad.graduation_year || "Not provided"}</p>
              {eduList.length > 0 && (
                <ul className="ci-compact-list">
                  {eduList.slice(0, 3).map((ed, idx) => (
                    <li key={idx}>{ed.degree || ed.field_of_study || "Degree"} — {ed.institution}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="ci-subpanel">
              <h4>Connected Source Audit</h4>
              <div className="ci-source-audit-list">
                {(ev.connected_sources || []).map((src) => (
                  <div key={src.key || src.source} className="ci-source-audit-row">
                    <div>
                      <strong>{src.source}</strong>
                      <small>{src.summary}</small>
                    </div>
                    <span className={`ci-pill ${src.available ? "strong" : "insufficient"}`}>
                      {src.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {Object.keys(techProf).some((k) => (techProf[k] || []).length > 0) && (
            <div className="ci-subpanel">
              <h4>Technical Profile Breakdown</h4>
              <div className="ci-chip-groups">
                {Object.entries(techProf).map(([group, items]) =>
                  Array.isArray(items) && items.length > 0 ? (
                    <div key={group} className="ci-chip-group">
                      <span className="ci-group-label">{group.replace(/_/g, " ")}</span>
                      <div className="ci-chips-wrap">
                        {items.map((item) => <span key={item} className="ci-skill-tag">{item}</span>)}
                      </div>
                    </div>
                  ) : null
                )}
              </div>
            </div>
          )}
        </div>
      );
    }

    case 3:
      return (
        <div className="ci-section-body">
          <div className="ci-stat-grid">
            {["Strong Evidence", "Developing", "Needs Improvement", "Insufficient Evidence"].map((lvl) => (
              <div key={lvl} className="ci-mini-stat">
                <span>{lvl}</span>
                <strong>
                  {techAssess.level_counts?.[lvl] ??
                    allSkills.filter((s) => normalizeAssessmentLabel(s.assessment_level) === lvl).length}
                </strong>
              </div>
            ))}
          </div>

          {allSkills.length > 0 ? (
            <div className="ci-skill-bars-grid">
              {allSkills.slice(0, 18).map((skill) => {
                const pct = Math.min(100, Math.max(8, Math.round(Number(skill.confidence || 0) * 100)));
                const label = normalizeAssessmentLabel(skill.assessment_level);
                const tone = badgeTone(label);
                return (
                  <div key={skill.name} className="ci-skill-bar-card">
                    <div className="ci-skill-bar-top">
                      <div>
                        <strong>{skill.name}</strong>
                        <small>{skill.category || "General"} · {(skill.sources || []).join(", ") || "Profile"}</small>
                      </div>
                      <span className={`ci-level-text ${tone}`}>{label}</span>
                    </div>
                    <div className="ci-progress-track">
                      <div className={`ci-progress-fill ${tone}`} style={{ width: `${pct}%` }} />
                    </div>
                    <p className="ci-skill-ev-note">{skill.evidence_description || "Recorded in CareerVerse profile"}</p>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyNote linkTo="/resume" linkLabel="Upload Resume or Sync GitHub">
              No verified technical skills recorded yet.
            </EmptyNote>
          )}
        </div>
      );

    case 4: {
      const dist = dsa.difficulty_distribution || dsa;
      const totalSolved = (dsa.leetcode_total ?? 0) + (dsa.hackerrank_total ?? 0);
      return (
        <div className="ci-section-body">
          <div className="ci-stat-grid">
            <div className="ci-mini-stat">
              <span>Total Verified Solved</span>
              <strong>{dsa.verified_solved_count ?? totalSolved}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>LeetCode (E / M / H)</span>
              <strong>{dist.easy || 0} / {dist.medium || 0} / {dist.hard || 0}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>HackerRank Solved</span>
              <strong>{dsa.hackerrank_total || 0}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Adaptive DSA Attempts</span>
              <strong>{dsa.adaptive_attempts || 0}</strong>
            </div>
          </div>

          <div className="ci-two-col">
            <div className="ci-subpanel">
              <h4>Strong Topics</h4>
              {(dsa.strong_topics || []).length ? (
                <div className="ci-chips-wrap">
                  {dsa.strong_topics.map((t) => <span key={t} className="ci-skill-tag strong">{t}</span>)}
                </div>
              ) : (
                <EmptyNote linkTo="/dsa-practice/adaptive" linkLabel="Open Adaptive DSA">
                  No strong DSA topic telemetry yet.
                </EmptyNote>
              )}
            </div>
            <div className="ci-subpanel">
              <h4>Weak / Priority Topics</h4>
              {(dsa.weak_topics || []).length ? (
                <div className="ci-chips-wrap">
                  {dsa.weak_topics.map((t) => <span key={t} className="ci-skill-tag needs">{t}</span>)}
                </div>
              ) : (
                <p className="ci-muted">
                  {totalSolved > 0
                    ? "Practice Adaptive DSA topics to measure per-topic confidence gaps."
                    : "Connect LeetCode/HackerRank or solve problems in Adaptive Practice."}
                </p>
              )}
            </div>
          </div>
        </div>
      );
    }

    case 5: {
      const projects = gh.projects || ev.projects || [];
      const langs = gh.top_languages || Object.keys(gh.languages || {});
      return (
        <div className="ci-section-body">
          <div className="ci-stat-grid">
            <div className="ci-mini-stat">
              <span>GitHub Status</span>
              <strong>{gh.connected ? `@${gh.username || "Connected"}` : "Not Connected"}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Total Repositories</span>
              <strong>{gh.total_repositories ?? gh.repository_count ?? projects.length ?? 0}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Top Languages</span>
              <strong>{langs.slice(0, 3).join(", ") || "N/A"}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Tech Diversity</span>
              <strong>{(gh.technology_diversity || []).length}</strong>
            </div>
          </div>

          {projects.length > 0 ? (
            <div className="ci-cards-grid">
              {projects.slice(0, 6).map((p, idx) => (
                <div key={`${p.title}-${idx}`} className="ci-subpanel">
                  <div className="ci-card-row-head">
                    <strong>{p.title}</strong>
                    {p.url && (
                      <a href={p.url} target="_blank" rel="noreferrer" className="ci-inline-link">
                        Repo <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                  <p className="ci-muted">{p.description || "No repository description provided."}</p>
                  <div className="ci-chips-wrap">
                    {(p.technologies || []).slice(0, 5).map((t) => (
                      <span key={t} className="ci-skill-tag">{t}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyNote linkTo="/github" linkLabel="Sync GitHub">
              No GitHub or profile projects found yet.
            </EmptyNote>
          )}
        </div>
      );
    }

    case 6: {
      const count = iv.completed_sessions ?? iv.completed_count ?? 0;
      const strengths = iv.primary_strengths || iv.strengths || [];
      const weaknesses = iv.primary_weaknesses || iv.weaknesses || [];
      const sessions = iv.recent_sessions || [];
      return (
        <div className="ci-section-body">
          <div className="ci-stat-grid">
            <div className="ci-mini-stat">
              <span>Completed Sessions</span>
              <strong>{count}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Average Score</span>
              <strong>{iv.average_score != null ? `${iv.average_score}%` : "Unavailable"}</strong>
            </div>
          </div>

          {count > 0 ? (
            <div className="ci-two-col">
              <div className="ci-subpanel">
                <h4>Observed Interview Strengths</h4>
                <ul className="ci-bullet-list">
                  {strengths.length ? strengths.map((s, i) => (
                    <li key={i}><CheckCircle2 size={14} className="ci-ico-teal" /> <span>{s}</span></li>
                  )) : <li><span className="ci-muted">Complete more interviews to surface detailed strengths.</span></li>}
                </ul>
              </div>
              <div className="ci-subpanel">
                <h4>Interview Improvement Areas</h4>
                <ul className="ci-bullet-list">
                  {weaknesses.length ? weaknesses.map((w, i) => (
                    <li key={i}><Target size={14} className="ci-ico-amber" /> <span>{w}</span></li>
                  )) : <li><span className="ci-muted">No major weaknesses flagged across recorded sessions.</span></li>}
                </ul>
              </div>
            </div>
          ) : (
            <EmptyNote linkTo="/ai/interview" linkLabel="Start Mock Interview">
              No completed mock interviews recorded yet — interview readiness cannot be scored without session evidence.
            </EmptyNote>
          )}

          {sessions.length > 0 && (
            <div className="ci-subpanel">
              <h4>Recent Evaluated Sessions</h4>
              <div className="ci-source-audit-list">
                {sessions.map((s) => (
                  <div key={s.session_id} className="ci-source-audit-row">
                    <div>
                      <strong>{s.target_role || "General"} ({s.interview_mode})</strong>
                      <small>{s.completed_at ? s.completed_at.slice(0, 10) : ""}</small>
                    </div>
                    <span className="ci-pill developing">{s.score != null ? `${s.score}%` : "Completed"}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    case 7: {
      const links = Array.isArray(kg.skills_connected_to_projects) ? kg.skills_connected_to_projects : [];
      return (
        <div className="ci-section-body">
          <div className="ci-stat-grid">
            <div className="ci-mini-stat">
              <span>Graph Engine</span>
              <strong>{kg.source === "neo4j" ? "Neo4j Live" : "SQL Fallback"}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Graph Nodes</span>
              <strong>{kg.total_nodes ?? 0}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Graph Edges</span>
              <strong>{kg.total_edges ?? 0}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Connected Techs</span>
              <strong>{kg.technologies_count ?? 0}</strong>
            </div>
          </div>
          <p className="ci-muted">{kg.note || "Candidate entity connections across skills, projects, certifications, and technologies."}</p>
          {links.length > 0 ? (
            <div className="ci-cards-grid">
              {links.map((item, idx) => (
                <div key={`${item.project}-${idx}`} className="ci-subpanel">
                  <strong>{item.project}</strong>
                  <div className="ci-chips-wrap" style={{ marginTop: 8 }}>
                    {(item.technologies || []).map((t) => <span key={t} className="ci-skill-tag">{t}</span>)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyNote linkTo="/profile" linkLabel="Inspect Profile">
              No project-to-technology knowledge graph connections recorded yet.
            </EmptyNote>
          )}
        </div>
      );
    }

    case 8:
      return (
        <div className="ci-section-body">
          {roles.length > 0 ? (
            <div className="ci-roles-full-grid">
              {roles.map((r) => {
                const tone = badgeTone(r.readiness_label);
                return (
                  <div key={r.role} className={`ci-role-detail-card ${r.is_target_role ? "is-target" : ""}`}>
                    <div className="ci-card-row-head">
                      <div>
                        <h4>{r.role} {r.is_target_role && <span className="ci-target-badge">Target</span>}</h4>
                        <span className={`ci-pill ${tone}`}>{r.readiness_label}</span>
                      </div>
                      <div className="ci-coverage-badge">
                        <strong>~{r.evidence_coverage_pct ?? 0}%</strong>
                        <small>coverage</small>
                      </div>
                    </div>

                    <div className="ci-role-detail-block">
                      <span className="ci-group-label">Existing Strengths</span>
                      <div className="ci-chips-wrap">
                        {(r.matching_skills || []).length ? (
                          r.matching_skills.slice(0, 8).map((s) => <span key={s} className="ci-skill-tag strong">{s}</span>)
                        ) : (
                          <span className="ci-muted">None verified yet</span>
                        )}
                      </div>
                    </div>

                    <div className="ci-role-detail-block">
                      <span className="ci-group-label">Missing Competencies</span>
                      <div className="ci-chips-wrap">
                        {(r.missing_skills || []).length ? (
                          r.missing_skills.slice(0, 6).map((s) => <span key={s} className="ci-skill-tag needs">{s}</span>)
                        ) : (
                          <span className="ci-muted">Core benchmark covered</span>
                        )}
                      </div>
                    </div>

                    <div className="ci-role-detail-block">
                      <span className="ci-group-label">Recommended Next Steps</span>
                      <ul className="ci-compact-list">
                        {(r.recommended_next_steps || []).map((st, idx) => <li key={idx}>{st}</li>)}
                      </ul>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyNote>Generate a report to evaluate role suitability across career benchmarks.</EmptyNote>
          )}
        </div>
      );

    case 9:
      return (
        <div className="ci-section-body">
          {gaps.length > 0 ? (
            <div className="ci-gaps-list">
              {gaps.map((g) => {
                const tone = badgeTone(g.gap_status);
                return (
                  <div key={g.domain} className="ci-gap-row-card">
                    <div className="ci-card-row-head">
                      <div>
                        <strong>{g.domain}</strong>
                        <small>{g.current_evidence}</small>
                      </div>
                      <span className={`ci-pill ${tone}`}>{g.gap_status}</span>
                    </div>
                    <div className="ci-progress-track">
                      <div className={`ci-progress-fill ${tone}`} style={{ width: `${Math.min(100, g.current_level_pct || 0)}%` }} />
                    </div>
                    <div className="ci-gap-meta">
                      <span>Observed: {g.current_level_pct}% / Benchmark: {g.expected_level_pct}%</span>
                      <span>Sources: {(g.sources || []).join(", ")}</span>
                    </div>
                    <p className="ci-muted" style={{ marginTop: 6 }}>{g.recommended_activity}</p>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyNote>Generate a report to compute domain-level skill gaps.</EmptyNote>
          )}
        </div>
      );

    case 10: {
      const confCats = readiness.confidence_by_category || ev.confidence_by_category || [];
      return (
        <div className="ci-section-body">
          <div className="ci-stat-grid">
            <div className="ci-mini-stat">
              <span>Overall Assessment</span>
              <strong>{readiness.overall_category || "Developing"}</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Evidence Coverage</span>
              <strong>{readiness.data_coverage_percentage ?? ev.evidence_coverage_pct ?? 0}%</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Profile Completeness</span>
              <strong>{readiness.profile_completeness_percentage ?? ev.profile_completeness_pct ?? 0}%</strong>
            </div>
            <div className="ci-mini-stat">
              <span>Unverified Items</span>
              <strong>{readiness.unverified_items_count ?? ev.unverified_items_count ?? 0}</strong>
            </div>
          </div>
          {confCats.length > 0 && (
            <div className="ci-source-audit-list">
              {confCats.map((c) => (
                <div key={c.category} className="ci-source-audit-row">
                  <div>
                    <strong>{c.category}</strong>
                    <small>{c.reason}</small>
                  </div>
                  <span className={`ci-pill ${badgeTone(c.confidence)}`}>{c.confidence}</span>
                </div>
              ))}
            </div>
          )}
          {(readiness.methodology_note || ev.confidence_methodology_note) && (
            <p className="ci-muted">{readiness.methodology_note || ev.confidence_methodology_note}</p>
          )}
          {missingInfo.length > 0 && (
            <div className="ci-subpanel">
              <h4>Missing Information &amp; Limitations</h4>
              <ul className="ci-compact-list">
                {missingInfo.map((m, idx) => <li key={idx}>{m}</li>)}
              </ul>
            </div>
          )}
        </div>
      );
    }

    case 11: {
      const milestones = roadmap.milestones || [];
      const objectives = roadmap.learning_objectives || [];
      const links = roadmap.resource_connections || [];
      return (
        <div className="ci-section-body">
          {objectives.length > 0 && (
            <div className="ci-subpanel">
              <h4>Priority Learning Objectives</h4>
              <ul className="ci-bullet-list">
                {objectives.map((obj, idx) => (
                  <li key={idx}><BookOpen size={14} className="ci-ico-blue" /> <span>{obj}</span></li>
                ))}
              </ul>
            </div>
          )}

          {milestones.length > 0 ? (
            <div className="ci-cards-grid">
              {milestones.map((m, idx) => (
                <div key={`${m.title}-${idx}`} className="ci-subpanel">
                  <div className="ci-card-row-head">
                    <strong>{m.title}</strong>
                    <span className={`ci-pill ${m.status === "completed" ? "strong" : "developing"}`}>
                      {m.status || "upcoming"}
                    </span>
                  </div>
                  <small className="ci-muted">{m.category || "Skill Milestone"} {m.estimated_effort ? `· ${m.estimated_effort}` : ""}</small>
                  <div className="ci-progress-track" style={{ marginTop: 8 }}>
                    <div className="ci-progress-fill developing" style={{ width: `${m.progress_pct || 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyNote linkTo="/career-roadmap" linkLabel="Open Learning Roadmap">
              No roadmap milestones created yet.
            </EmptyNote>
          )}

          {links.length > 0 && (
            <div className="ci-subpanel">
              <h4>CareerVerse Practice Connections</h4>
              <div className="ci-chips-wrap">
                {links.map((l) => (
                  <Link key={l.route} to={l.route} className="ci-route-pill">
                    {l.label} <ArrowRight size={12} />
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    case 12:
      return (
        <div className="ci-section-body">
          {projRecs.length > 0 ? (
            <div className="ci-cards-grid">
              {projRecs.map((pr, idx) => (
                <div key={`${pr.title}-${idx}`} className="ci-subpanel">
                  <div className="ci-card-row-head">
                    <strong>{pr.title}</strong>
                    <span className="ci-pill developing">{pr.estimated_effort || "2 weeks"}</span>
                  </div>
                  <p className="ci-muted">{pr.why}</p>
                  <ul className="ci-compact-list">
                    {(pr.deliverables || []).map((d, i) => <li key={i}>{d}</li>)}
                  </ul>
                  {pr.evidence_basis && <small className="ci-ev-caption">Evidence basis: {pr.evidence_basis}</small>}
                </div>
              ))}
            </div>
          ) : (
            <EmptyNote>Generate a report to receive evidence-based project recommendations.</EmptyNote>
          )}
        </div>
      );

    case 13:
      return (
        <div className="ci-section-body">
          <div className="ci-swot-grid">
            <div className="ci-subpanel ci-swot-s">
              <h4>Strengths</h4>
              <ul className="ci-compact-list">
                {(swot.strengths || []).length ? swot.strengths.map((s, i) => <li key={i}>{s}</li>) : <li>No verified strengths yet</li>}
              </ul>
            </div>
            <div className="ci-subpanel ci-swot-w">
              <h4>Weaknesses</h4>
              <ul className="ci-compact-list">
                {(swot.weaknesses || []).length ? swot.weaknesses.map((w, i) => <li key={i}>{w}</li>) : <li>No major weaknesses flagged</li>}
              </ul>
            </div>
            <div className="ci-subpanel ci-swot-o">
              <h4>Opportunities</h4>
              <ul className="ci-compact-list">
                {(swot.opportunities || []).length ? swot.opportunities.map((o, i) => <li key={i}>{o}</li>) : <li>Generate report to inspect role opportunities</li>}
              </ul>
            </div>
            <div className="ci-subpanel ci-swot-r">
              <h4>Risks &amp; Evidence Gaps</h4>
              <ul className="ci-compact-list">
                {(swot.risks || []).length ? swot.risks.map((r, i) => <li key={i}>{r}</li>) : <li>All primary sources connected</li>}
              </ul>
            </div>
          </div>
        </div>
      );

    case 14: {
      const buckets = [
        { key: "30_days", label: "First 30 Days — Foundations & Immediate Gaps" },
        { key: "60_days", label: "Next 60 Days — Projects & System Depth" },
        { key: "90_days", label: "Next 90 Days — Interview Readiness & Reassessment" },
      ];
      return (
        <div className="ci-section-body">
          {buckets.map((b) => {
            const tasks = plan[b.key] || [];
            return (
              <div key={b.key} className="ci-subpanel">
                <h4>{b.label}</h4>
                <div className="ci-plan-tasks">
                  {tasks.map((t) => {
                    const checked = Boolean(planProgress[t.id]);
                    return (
                      <label key={t.id} className={`ci-plan-task ${checked ? "done" : ""}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={taskBusyId === t.id || !onTogglePlanTask}
                          onChange={(e) => onTogglePlanTask?.(t.id, e.target.checked)}
                        />
                        <div>
                          <div className="ci-plan-task-top">
                            <strong>{t.description}</strong>
                            <span className={`ci-pill ${t.priority === "High" ? "needs" : "developing"}`}>{t.priority}</span>
                          </div>
                          <small>{t.related_skill} · {t.expected_outcome}</small>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    case 15:
    default:
      return (
        <div className="ci-section-body">
          <div className="ci-callout-box">
            <strong>Primary Recommended Career Path:</strong>{" "}
            {finalRecs.primary_recommended_career_path || rep.target_role || "Software Engineer"}
          </div>
          <div className="ci-two-col">
            <div className="ci-subpanel">
              <h4>Priority Competencies</h4>
              <div className="ci-chips-wrap">
                {(finalRecs.five_priority_competencies || []).length ? (
                  finalRecs.five_priority_competencies.map((c) => <span key={c} className="ci-skill-tag needs">{c}</span>)
                ) : (
                  <span className="ci-muted">All core role competencies currently covered</span>
                )}
              </div>
              <h4 style={{ marginTop: 14 }}>Interview Preparation Priorities</h4>
              <ul className="ci-compact-list">
                {(finalRecs.interview_preparation_priorities || []).map((p, i) => <li key={i}>{p}</li>)}
              </ul>
            </div>
            <div className="ci-subpanel">
              <h4>Immediate Next Actions</h4>
              <ul className="ci-bullet-list">
                {(finalRecs.immediate_next_actions || []).map((a, i) => (
                  <li key={i}><Sparkles size={14} className="ci-ico-purple" /> <span>{a}</span></li>
                ))}
              </ul>
            </div>
          </div>

          {recs.length > 0 && (
            <div className="ci-cards-grid">
              {recs.map((rec, idx) => (
                <div key={`${rec.title}-${idx}`} className="ci-subpanel">
                  <div className="ci-card-row-head">
                    <strong>{rec.title}</strong>
                    <span className={`ci-pill ${rec.priority === "High" ? "needs" : "developing"}`}>{rec.priority}</span>
                  </div>
                  <p className="ci-muted">{rec.why}</p>
                  <small className="ci-ev-caption">
                    Evidence: {rec.supporting_evidence} ({rec.evidence_source})
                  </small>
                  <p className="ci-next-step"><strong>Next step:</strong> {rec.next_step}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      );
  }
}

export function CompareReportsModal({ reports = [], onClose }) {
  if (!reports || reports.length < 2) return null;
  const [left, right] = reports;
  const leftRep = left?.report || {};
  const rightRep = right?.report || {};
  const leftReadiness = leftRep.readiness_assessment?.overall_category || leftRep.role_readiness?.roles?.[0]?.readiness_label || "—";
  const rightReadiness = rightRep.readiness_assessment?.overall_category || rightRep.role_readiness?.roles?.[0]?.readiness_label || "—";
  const leftGaps = (leftRep.skill_gaps || []).filter((g) => g.gap_status !== "On Track").map((g) => g.domain);
  const rightGaps = (rightRep.skill_gaps || []).filter((g) => g.gap_status !== "On Track").map((g) => g.domain);

  return (
    <div className="ci-modal-backdrop" role="dialog" aria-modal="true" aria-label="Compare Reports">
      <div className="ci-modal-card">
        <div className="ci-modal-header">
          <div>
            <h3>Compare Career Intelligence Reports</h3>
            <p>Side-by-side comparison of readiness, coverage, and skill gaps.</p>
          </div>
          <button type="button" className="ci-icon-btn" onClick={onClose} aria-label="Close comparison">
            <X size={18} />
          </button>
        </div>
        <div className="ci-compare-grid">
          {[
            { label: "Report A", item: left, readiness: leftReadiness, gaps: leftGaps },
            { label: "Report B", item: right, readiness: rightReadiness, gaps: rightGaps },
          ].map(({ label, item, readiness, gaps }) => (
            <div key={item.id} className="ci-subpanel">
              <span className="ci-group-label">{label}</span>
              <h4 style={{ marginTop: 4 }}>{item.title}</h4>
              <p className="ci-meta-line"><strong>Target Role:</strong> {item.target_role}</p>
              <p className="ci-meta-line"><strong>Generated:</strong> {(item.created_at || "").slice(0, 10)}</p>
              <p className="ci-meta-line"><strong>Career Readiness:</strong> {readiness}</p>
              <p className="ci-meta-line"><strong>Evidence Coverage:</strong> {item.evidence_coverage_pct}%</p>
              <p className="ci-meta-line"><strong>Profile Completeness:</strong> {item.profile_completeness_pct}%</p>
              <div style={{ marginTop: 10 }}>
                <span className="ci-group-label">Open Gaps</span>
                <div className="ci-chips-wrap" style={{ marginTop: 6 }}>
                  {gaps.length ? gaps.map((g) => <span key={g} className="ci-skill-tag needs">{g}</span>) : <span className="ci-muted">None</span>}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
