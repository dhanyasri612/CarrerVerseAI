import React, { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Code2,
  FileText,
  FolderGit2,
  GraduationCap,
  Sparkles,
} from "lucide-react";
import "../pages/selection/SelectionPages.css";

export default function TeachingStudioSelectionView({
  loading = false,
  error = "",
  onRetry = null,
  hubLeetcode = null,
  hubRepos = [],
  hubResumes = [],
  hubSnapshotData = null,
  hubProgressData = null,
}) {
  const navigate = useNavigate();

  // ── 1. LeetCode Learning telemetry ───────────────────────────────────────
  const isLeetCodeConnected = Boolean(
    hubLeetcode &&
      (hubLeetcode.total_solved != null ||
        hubLeetcode.username ||
        hubLeetcode.ranking != null)
  );
  const lcSolvedCount = hubLeetcode?.total_solved ?? 0;
  const lcEasyCount = hubLeetcode?.easy_solved ?? 0;
  const lcMediumCount = hubLeetcode?.medium_solved ?? 0;
  const lcHardCount = hubLeetcode?.hard_solved ?? 0;
  const lcWeakTopics = Array.isArray(hubLeetcode?.weak_topics)
    ? hubLeetcode.weak_topics.filter(Boolean)
    : [];
  const lcRecommendedTopic =
    hubLeetcode?.recommended_topic || (lcWeakTopics.length > 0 ? lcWeakTopics[0] : null);

  // ── 2. GitHub Learning telemetry ─────────────────────────────────────────
  const repoList = useMemo(() => (Array.isArray(hubRepos) ? hubRepos : []), [hubRepos]);
  const isGithubConnected = repoList.length > 0 || Boolean(hubSnapshotData?.unified?.github_summary?.connected);
  const ghRepoCount = repoList.length;
  const ghLanguages = useMemo(() => {
    const langSet = new Set();
    repoList.forEach((r) => {
      if (r?.language) langSet.add(r.language);
      if (Array.isArray(r?.languages)) {
        r.languages.forEach((l) => langSet.add(l));
      }
    });
    return Array.from(langSet).slice(0, 4);
  }, [repoList]);
  const ghRecommendedRepo = repoList[0]?.name || repoList[0]?.full_name || null;
  const ghImprovementArea = repoList[0]?.improvement_area || null;

  // ── 3. Resume Skill Learning telemetry ───────────────────────────────────
  const resumeSkillsList = useMemo(() => {
    const rawSkills =
      hubSnapshotData?.unified?.unified_skills ||
      hubSnapshotData?.unified?.skills ||
      hubSnapshotData?.basic?.skills ||
      [];
    if (!Array.isArray(rawSkills)) return [];
    return rawSkills
      .map((s) => (typeof s === "string" ? s : s?.name))
      .filter(Boolean);
  }, [hubSnapshotData]);

  const hasResume = Boolean(
    (Array.isArray(hubResumes) && hubResumes.length > 0) ||
      hubSnapshotData?.unified?.resume_summary?.uploaded ||
      resumeSkillsList.length > 0
  );
  const resumeSkillsCount = resumeSkillsList.length;
  const topResumeSkills = resumeSkillsList.slice(0, 4);
  const resumeWeakSkill =
    hubSnapshotData?.unified?.skill_gaps?.[0] ||
    hubSnapshotData?.unified?.weak_skills?.[0] ||
    null;
  const resumeLessonsCompleted = hubProgressData?.completed_lessons?.length || 0;
  const resumeLessonsMastered = hubProgressData?.mastered_lessons?.length || 0;

  // ── 4. Real Backend-Grounded Next Learning Recommendation (never fabricated)
  const recommendedNextStep = useMemo(() => {
    if (lcRecommendedTopic) {
      return {
        topic: lcRecommendedTopic,
        reason:
          lcWeakTopics.length > 0
            ? "Flagged from your LeetCode topic performance to strengthen weaker algorithmic patterns."
            : "Suggested from your connected LeetCode activity.",
        evidence: isLeetCodeConnected
          ? `LeetCode${hubLeetcode?.username ? ` (@${hubLeetcode.username})` : ""}: ${lcSolvedCount} problems solved`
          : "LeetCode profile",
        route: "/ai/teaching/coding-profile",
        cta: "Practice in LeetCode Learning",
      };
    }
    if (resumeWeakSkill) {
      return {
        topic: resumeWeakSkill,
        reason: "Identified as a skill gap against your target career profile.",
        evidence: `Resume profile: ${resumeSkillsCount} verified skills`,
        route: "/ai/teaching/resume-skills",
        cta: "Learn in Resume Skill Learning",
      };
    }
    if (ghImprovementArea && ghRecommendedRepo) {
      return {
        topic: `${ghRecommendedRepo} — ${ghImprovementArea}`,
        reason: "Detected as a focus area in your connected repository analysis.",
        evidence: `GitHub: ${ghRepoCount} ${ghRepoCount === 1 ? "repository" : "repositories"}`,
        route: "/ai/teaching/repositories",
        cta: "Explore in GitHub Learning",
      };
    }
    return null;
  }, [
    lcRecommendedTopic,
    lcWeakTopics.length,
    isLeetCodeConnected,
    hubLeetcode?.username,
    lcSolvedCount,
    resumeWeakSkill,
    resumeSkillsCount,
    ghImprovementArea,
    ghRecommendedRepo,
    ghRepoCount,
  ]);

  return (
    <div className="cvs-page" data-testid="teaching-studio-selection">
      {/* A. COMPACT PAGE INTRODUCTION (Single clear page title, zero duplicates) */}
      <div className="cvs-header">
        <div className="cvs-header-copy">
          <h1 className="cvs-title">Choose Your Learning Path</h1>
          <p className="cvs-subtitle">
            Build practical skills through personalized lessons based on your coding activity, repositories and verified experience.
          </p>
        </div>

        <div className="cvs-header-actions">
          <Link to="/profile" className="cvs-action-link">
            <span>Manage Connections</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </div>

      {/* C. COMPACT PROFILE CONNECTION STATUS */}
      {!loading && (
        <section className="cvs-status-strip" aria-label="Profile Connection Status">
          <div className="cvs-status-item" data-testid="status-leetcode">
            <div className="cvs-status-left">
              <Code2 size={16} color="var(--cv-accent)" />
              <div>
                <div className="cvs-status-label">LeetCode</div>
                <div className="cvs-status-detail">
                  {isLeetCodeConnected ? `${lcSolvedCount} problems solved` : "No account linked"}
                </div>
              </div>
            </div>
            <span className={`cvs-status-pill ${isLeetCodeConnected ? "connected" : "disconnected"}`}>
              {isLeetCodeConnected ? "Connected" : "Not connected"}
            </span>
          </div>

          <div className="cvs-status-item" data-testid="status-github">
            <div className="cvs-status-left">
              <FolderGit2 size={16} color="var(--cv-accent)" />
              <div>
                <div className="cvs-status-label">GitHub</div>
                <div className="cvs-status-detail">
                  {isGithubConnected
                    ? `${ghRepoCount} ${ghRepoCount === 1 ? "repository" : "repositories"}`
                    : "No repositories linked"}
                </div>
              </div>
            </div>
            <span className={`cvs-status-pill ${isGithubConnected ? "connected" : "disconnected"}`}>
              {isGithubConnected ? "Connected" : "Not connected"}
            </span>
          </div>

          <div className="cvs-status-item" data-testid="status-resume">
            <div className="cvs-status-left">
              <FileText size={16} color="var(--cv-accent)" />
              <div>
                <div className="cvs-status-label">Resume</div>
                <div className="cvs-status-detail">
                  {hasResume ? `${resumeSkillsCount} skills verified` : "Upload in Profile"}
                </div>
              </div>
            </div>
            <span className={`cvs-status-pill ${hasResume ? "connected" : "disconnected"}`}>
              {hasResume ? "Uploaded" : "Not uploaded"}
            </span>
          </div>
        </section>
      )}

      {/* ERROR STATE (if telemetry request failed completely) */}
      {error && !loading && (
        <div className="cvs-section-card" role="alert" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "0.86rem" }}>
            <AlertCircle size={18} color="var(--cv-warning)" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button type="button" onClick={onRetry} className="cvs-action-link">
              Retry
            </button>
          )}
        </div>
      )}

      {/* B. LEARNING PATH CARDS */}
      {loading ? (
        <div className="cvs-learn-grid" aria-busy="true" aria-label="Loading learning paths">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="cvs-skeleton">
              <div className="cvs-skel-bar" style={{ width: "42px", height: "42px", borderRadius: "10px" }} />
              <div className="cvs-skel-bar" style={{ width: "60%", height: "20px" }} />
              <div className="cvs-skel-bar" style={{ width: "100%" }} />
              <div className="cvs-skel-bar" style={{ width: "80%" }} />
              <div className="cvs-skel-bar" style={{ width: "100%", height: "90px", marginTop: "auto" }} />
            </div>
          ))}
        </div>
      ) : (
        <section className="cvs-learn-grid" aria-label="Learning Paths">
          {/* CARD 1: LeetCode Learning */}
          <article className="cvs-learn-card" data-testid="hub-card-leetcode">
            <div>
              <div className="cvs-learn-card-top">
                <span className="cvs-learn-icon">
                  <Code2 size={20} />
                </span>
                <span className={`cvs-status-pill ${isLeetCodeConnected ? "connected" : "disconnected"}`}>
                  {isLeetCodeConnected ? "Connected" : "Not connected"}
                </span>
              </div>

              <h2 className="cvs-learn-title">LeetCode Learning</h2>
              <p className="cvs-learn-desc">
                Master data structures, algorithms, and problem-solving patterns grounded in your coding activity.
              </p>

              <ul className="cvs-learn-highlights">
                <li><CheckCircle2 size={13} color="var(--cv-accent)" /> DSA &amp; algorithm learning</li>
                <li><CheckCircle2 size={13} color="var(--cv-accent)" /> Problem-solving patterns &amp; weak-topic focus</li>
              </ul>

              <div className="cvs-learn-stats">
                {isLeetCodeConnected ? (
                  <>
                    <div className="cvs-learn-metric">
                      <strong>{lcSolvedCount}</strong>
                      <span>Problems Solved</span>
                    </div>

                    <div className="cvs-mini-pills">
                      <span className="cvs-mini-pill">Easy {lcEasyCount}</span>
                      <span className="cvs-mini-pill">Med {lcMediumCount}</span>
                      <span className="cvs-mini-pill">Hard {lcHardCount}</span>
                    </div>

                    {lcWeakTopics.length > 0 && (
                      <div className="cvs-learn-kv">
                        <span className="cvs-learn-kv-label">Weak Topics</span>
                        <div className="cvs-mini-pills">
                          {lcWeakTopics.slice(0, 3).map((topic) => (
                            <span key={topic} className="cvs-mini-pill">{topic}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {lcRecommendedTopic && (
                      <div className="cvs-learn-kv">
                        <span className="cvs-learn-kv-label">Recommended Topic</span>
                        <span className="cvs-learn-kv-val accent">{lcRecommendedTopic}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="cvs-learn-empty">
                    <AlertCircle size={16} color="var(--cv-text-muted)" style={{ flexShrink: 0, marginTop: "2px" }} />
                    <span>
                      Connect your LeetCode account to analyze solved problems, identify weak patterns, and personalize practice.
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="cvs-learn-footer">
              <button
                type="button"
                className={isLeetCodeConnected ? "cvs-primary-btn" : "cvs-secondary-btn"}
                onClick={() => navigate("/ai/teaching/coding-profile")}
              >
                <span>{isLeetCodeConnected ? "Start Learning" : "Connect LeetCode"}</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </article>

          {/* CARD 2: GitHub Learning */}
          <article className="cvs-learn-card" data-testid="hub-card-github">
            <div>
              <div className="cvs-learn-card-top">
                <span className="cvs-learn-icon secondary">
                  <FolderGit2 size={20} />
                </span>
                <span className={`cvs-status-pill ${isGithubConnected ? "connected" : "disconnected"}`}>
                  {isGithubConnected ? "Connected" : "Not connected"}
                </span>
              </div>

              <h2 className="cvs-learn-title">GitHub Learning</h2>
              <p className="cvs-learn-desc">
                Understand your repositories, strengthen code quality and architecture, and practice real engineering concepts.
              </p>

              <ul className="cvs-learn-highlights">
                <li><CheckCircle2 size={13} color="var(--cv-secondary)" /> Repository architecture &amp; code walkthroughs</li>
                <li><CheckCircle2 size={13} color="var(--cv-secondary)" /> Code quality &amp; practical engineering concepts</li>
              </ul>

              <div className="cvs-learn-stats">
                {isGithubConnected ? (
                  <>
                    <div className="cvs-learn-metric">
                      <strong>{ghRepoCount}</strong>
                      <span>Connected {ghRepoCount === 1 ? "Repository" : "Repositories"}</span>
                    </div>

                    {ghLanguages.length > 0 && (
                      <div className="cvs-learn-kv">
                        <span className="cvs-learn-kv-label">Detected Tech</span>
                        <div className="cvs-mini-pills">
                          {ghLanguages.map((lang) => (
                            <span key={lang} className="cvs-mini-pill">{lang}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {ghRecommendedRepo && (
                      <div className="cvs-learn-kv">
                        <span className="cvs-learn-kv-label">Primary Repository</span>
                        <span className="cvs-learn-kv-val accent">{ghRecommendedRepo}</span>
                      </div>
                    )}

                    {ghImprovementArea && (
                      <div className="cvs-learn-kv">
                        <span className="cvs-learn-kv-label">Focus Area</span>
                        <span className="cvs-learn-kv-val">{ghImprovementArea}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="cvs-learn-empty">
                    <AlertCircle size={16} color="var(--cv-text-muted)" style={{ flexShrink: 0, marginTop: "2px" }} />
                    <span>
                      Connect your GitHub profile to index repositories, explore code architecture, and learn from your projects.
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="cvs-learn-footer">
              <button
                type="button"
                className={isGithubConnected ? "cvs-primary-btn" : "cvs-secondary-btn"}
                onClick={() => navigate("/ai/teaching/repositories")}
              >
                <span>{isGithubConnected ? "Start Learning" : "Connect GitHub"}</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </article>

          {/* CARD 3: Resume Skill Learning */}
          <article className="cvs-learn-card" data-testid="hub-card-resume">
            <div>
              <div className="cvs-learn-card-top">
                <span className="cvs-learn-icon">
                  <GraduationCap size={20} />
                </span>
                <span className={`cvs-status-pill ${hasResume ? "connected" : "disconnected"}`}>
                  {hasResume ? "Uploaded" : "Not uploaded"}
                </span>
              </div>

              <h2 className="cvs-learn-title">Resume Skill Learning</h2>
              <p className="cvs-learn-desc">
                Strengthen skills listed in your resume, study relevant technologies, and close identified skill gaps.
              </p>

              <ul className="cvs-learn-highlights">
                <li><CheckCircle2 size={13} color="var(--cv-accent)" /> Verified resume skills &amp; core technologies</li>
                <li><CheckCircle2 size={13} color="var(--cv-accent)" /> Targeted lessons for identified skill gaps</li>
              </ul>

              <div className="cvs-learn-stats">
                {hasResume ? (
                  <>
                    <div className="cvs-learn-metric">
                      <strong>{resumeSkillsCount}</strong>
                      <span>Verified Skills Extracted</span>
                    </div>

                    {topResumeSkills.length > 0 && (
                      <div className="cvs-learn-kv">
                        <span className="cvs-learn-kv-label">Verified Skills</span>
                        <div className="cvs-mini-pills">
                          {topResumeSkills.map((skill) => (
                            <span key={skill} className="cvs-mini-pill">{skill}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {resumeWeakSkill && (
                      <div className="cvs-learn-kv">
                        <span className="cvs-learn-kv-label">Identified Skill Gap</span>
                        <span className="cvs-learn-kv-val accent">{resumeWeakSkill}</span>
                      </div>
                    )}

                    {(resumeLessonsCompleted > 0 || resumeLessonsMastered > 0) && (
                      <div className="cvs-learn-kv">
                        <span className="cvs-learn-kv-label">Progress</span>
                        <span className="cvs-learn-kv-val">
                          {resumeLessonsMastered > 0
                            ? `${resumeLessonsMastered} mastered · ${resumeLessonsCompleted} completed`
                            : `${resumeLessonsCompleted} lessons completed`}
                        </span>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="cvs-learn-empty">
                    <AlertCircle size={16} color="var(--cv-text-muted)" style={{ flexShrink: 0, marginTop: "2px" }} />
                    <span>
                      Upload your resume to extract verified skills, identify skill gaps, and build targeted learning modules.
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="cvs-learn-footer">
              <button
                type="button"
                className={hasResume ? "cvs-primary-btn" : "cvs-secondary-btn"}
                onClick={() => navigate(hasResume ? "/ai/teaching/resume-skills" : "/profile")}
              >
                <span>{hasResume ? "Start Learning" : "Upload Resume"}</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </article>
        </section>
      )}

      {/* D. RECOMMENDED NEXT LEARNING STEP (only when backed by real profile/backend data) */}
      {!loading && recommendedNextStep && (
        <section className="cvs-next-step-card" data-testid="recommended-next-step">
          <div className="cvs-next-step-body">
            <span className="cvs-rec-label">
              <Sparkles size={12} /> Recommended Next Learning Step
            </span>
            <strong style={{ fontSize: "1rem", color: "var(--cv-text)" }}>
              {recommendedNextStep.topic}
            </strong>
            <div className="cvs-next-step-meta">
              <span><strong>Why:</strong> {recommendedNextStep.reason}</span>
              <span><strong>Evidence:</strong> {recommendedNextStep.evidence}</span>
            </div>
          </div>
          <button
            type="button"
            className="cvs-primary-btn"
            style={{ width: "auto", padding: "10px 18px" }}
            onClick={() => navigate(recommendedNextStep.route)}
          >
            <span>{recommendedNextStep.cta}</span>
            <ArrowRight size={15} />
          </button>
        </section>
      )}
    </div>
  );
}
