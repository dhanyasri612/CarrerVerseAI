import React, { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { ErrorState, LoadingState } from "../components/AsyncState";
import ProjectBuilderLayout from "../components/projectBuilder/ProjectBuilderLayout";
import RecommendationRoom from "../components/projectBuilder/RecommendationRoom";
import MyProjectsView from "../components/projectBuilder/MyProjectsView";
import PlanRoom from "../components/projectBuilder/PlanRoom";
import BuildRoom from "../components/projectBuilder/BuildRoom";
import GitHubReviewRoom from "../components/projectBuilder/GitHubReviewRoom";
import ProgressRoom from "../components/projectBuilder/ProgressRoom";
import ShowcaseRoom from "../components/projectBuilder/ShowcaseRoom";
import {
  createProject,
  generateProjectPlan,
  generateProjectRecommendations,
  getApiError,
  getGithubRepositories,
  getProjectDetail,
  listProjects,
  updateProjectStatus,
} from "../services/projectBuilderService";
import {
  getLeetCodeProfile,
  getProfileSnapshot,
} from "../services/careerService";
import "../styles/projectBuilder.css";

export default function ProjectBuilderPage() {
  // Active journey view:
  // "recommendation" | "my-projects" | "plan" | "build" | "review" | "progress" | "showcase"
  const [activeRoom, setActiveRoom] = useState("recommendation");

  // Projects list & platform profile signals
  const [projects, setProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [projectsError, setProjectsError] = useState(null);
  const [repos, setRepos] = useState([]);
  const [profileData, setProfileData] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);

  // Selected project workspace state (persists across Plan, Build, Review, Progress, Showcase)
  const [selectedProject, setSelectedProject] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState(null);

  // Persistent Mentor drawer state across Plan & Build Rooms
  const [mentorOpen, setMentorOpen] = useState(false);
  const [mentorSeedPrompt, setMentorSeedPrompt] = useState("");

  // Custom project creation modal/drawer
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [creatingProject, setCreatingProject] = useState(false);
  const [createError, setCreateError] = useState(null);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newTargetRole, setNewTargetRole] = useState("");
  const [newDifficulty, setNewDifficulty] = useState("intermediate");
  const [newTechStackText, setNewTechStackText] = useState("");
  const [newRepoId, setNewRepoId] = useState("");

  // Room 1: Recommendation Discovery state
  const [recRole, setRecRole] = useState("");
  const [recDifficulty, setRecDifficulty] = useState("mixed");
  const [recDomain, setRecDomain] = useState("all");
  const [recFocusSkills, setRecFocusSkills] = useState("");
  const [recLoading, setRecLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [recError, setRecError] = useState(null);
  const [recMeta, setRecMeta] = useState(null);
  const [allRecommendations, setAllRecommendations] = useState([]);
  const [startingRecKey, setStartingRecKey] = useState(null);

  const initialDiscoveryTriggered = useRef(false);
  const discoveryInFlightRef = useRef(false);

  const loadWorkspaceBootstrap = useCallback(async () => {
    setLoadingProjects(true);
    setLoadingProfile(true);
    setProjectsError(null);
    try {
      const [projList, ghRepos, snap, leet] = await Promise.all([
        listProjects(),
        getGithubRepositories().catch(() => []),
        getProfileSnapshot().catch(() => null),
        getLeetCodeProfile().catch(() => null),
      ]);
      const safeRepos = Array.isArray(ghRepos) ? ghRepos : [];
      setProjects(Array.isArray(projList) ? projList : []);
      setRepos(safeRepos);
      setProfileData({
        unified: snap?.unified || null,
        basic: snap?.basic || null,
        repos: safeRepos,
        leetcode: leet || null,
      });
      const defaultRole = snap?.basic?.target_role || snap?.unified?.target_role || "";
      if (defaultRole) {
        setRecRole((prev) => prev || defaultRole);
      }
    } catch (err) {
      setProjectsError(getApiError(err, "Unable to load your projects."));
    } finally {
      setLoadingProjects(false);
      setLoadingProfile(false);
    }
  }, []);

  const runDiscovery = useCallback(
    async ({ append = false } = {}) => {
      if (discoveryInFlightRef.current || recLoading || loadingMore) return;
      discoveryInFlightRef.current = true;
      if (append) setLoadingMore(true);
      else setRecLoading(true);
      setRecError(null);

      try {
        const skills = recFocusSkills
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const existingTitles = allRecommendations.map((r) => r.title);
        const data = await generateProjectRecommendations({
          targetRole: recRole.trim() || null,
          difficulty: recDifficulty === "mixed" ? null : recDifficulty,
          domain: recDomain === "all" ? null : recDomain,
          focusSkills: skills,
          excludeTitles: append ? existingTitles : [],
          generateMore: append,
          count: append ? 6 : 8,
        });
        const incoming = Array.isArray(data?.recommendations) ? data.recommendations : [];
        setRecMeta(data);
        if (append) {
          const seen = new Set(existingTitles.map((t) => (t || "").toLowerCase()));
          const uniqueNew = incoming.filter((r) => !seen.has((r.title || "").toLowerCase()));
          setAllRecommendations((prev) => [...prev, ...uniqueNew]);
        } else {
          setAllRecommendations(incoming);
        }
      } catch (err) {
        setRecError(getApiError(err, "Could not generate project recommendations."));
      } finally {
        discoveryInFlightRef.current = false;
        setRecLoading(false);
        setLoadingMore(false);
      }
    },
    [recLoading, loadingMore, recFocusSkills, allRecommendations, recRole, recDifficulty, recDomain]
  );

  useEffect(() => {
    loadWorkspaceBootstrap();
  }, [loadWorkspaceBootstrap]);

  // Enter Room 1 cleanly once profile bootstrap completes (avoids StrictMode duplicate LLM hits)
  useEffect(() => {
    if (!loadingProfile && !initialDiscoveryTriggered.current) {
      initialDiscoveryTriggered.current = true;
      runDiscovery({ append: false });
    }
  }, [loadingProfile, runDiscovery]);

  const handleProjectUpdated = useCallback(
    async (updatedDetail, { refreshSilent = false } = {}) => {
      if (refreshSilent && updatedDetail?.id) {
        try {
          const fresh = await getProjectDetail(updatedDetail.id);
          setSelectedProject(fresh);
          setProjects((prev) =>
            prev.map((p) =>
              p.id === fresh.id
                ? {
                    ...p,
                    status: fresh.status,
                    github_repository_id: fresh.github_repository_id,
                    progress: fresh.progress,
                    updated_at: fresh.updated_at || new Date().toISOString(),
                  }
                : p
            )
          );
        } catch {
          // Keep current active pane intact
        }
        return;
      }

      setSelectedProject(updatedDetail);
      setProjects((prev) =>
        prev.map((p) =>
          p.id === updatedDetail.id
            ? {
                ...p,
                status: updatedDetail.status,
                github_repository_id: updatedDetail.github_repository_id,
                progress: updatedDetail.progress,
                updated_at: updatedDetail.updated_at || new Date().toISOString(),
              }
            : p
        )
      );
    },
    []
  );

  const openProjectInRoom = useCallback(async (projectId, targetRoom = "plan") => {
    setLoadingDetail(true);
    setDetailError(null);
    setActiveRoom(targetRoom);
    try {
      const detail = await getProjectDetail(projectId);
      setSelectedProject(detail);
    } catch (err) {
      setDetailError(getApiError(err, "Unable to load project workspace details."));
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const handleEnterPlanFromRec = async (rec) => {
    if (startingRecKey !== null) return;
    setStartingRecKey(rec.title);
    setRecError(null);
    try {
      const created = await createProject({
        title: rec.title,
        description: rec.description,
        problem_statement: rec.problem_being_solved || rec.problem_statement,
        target_role: recMeta?.target_role || recRole.trim() || null,
        difficulty: rec.expected_difficulty || "intermediate",
        tech_stack: rec.recommended_tech_stack || [],
        learning_objectives: rec.learning_objectives || [],
        required_skills: rec.required_prerequisites || rec.required_skills || [],
        expected_deliverables: rec.expected_deliverables || [],
        estimated_effort: rec.estimated_effort || null,
        why_relevant: rec.why_valuable || rec.why_relevant || null,
      });
      const planned = await generateProjectPlan(created.id, { regenerate: false });
      await loadWorkspaceBootstrap();
      setSelectedProject(planned);
      setActiveRoom("plan");
    } catch (err) {
      setRecError(getApiError(err, "Could not create project and enter Plan Room."));
    } finally {
      setStartingRecKey(null);
    }
  };

  const handleCreateProject = async (e) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDescription.trim() || creatingProject) return;
    setCreatingProject(true);
    setCreateError(null);
    try {
      const techList = newTechStackText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const detail = await createProject({
        title: newTitle.trim(),
        description: newDescription.trim(),
        target_role: newTargetRole.trim() || null,
        difficulty: newDifficulty,
        tech_stack: techList,
        github_repository_id: newRepoId ? Number(newRepoId) : null,
      });
      setShowCreateForm(false);
      setNewTitle("");
      setNewDescription("");
      setNewTargetRole("");
      setNewTechStackText("");
      setNewRepoId("");
      await loadWorkspaceBootstrap();
      setSelectedProject(detail);
      setActiveRoom("plan");
    } catch (err) {
      setCreateError(getApiError(err, "Could not create project."));
    } finally {
      setCreatingProject(false);
    }
  };

  const handleStatusChange = async (nextStatus) => {
    if (!selectedProject) return;
    try {
      const updated = await updateProjectStatus(selectedProject.id, { status: nextStatus });
      handleProjectUpdated(updated);
    } catch (err) {
      setDetailError(getApiError(err, "Could not update project status."));
    }
  };

  const jumpToPlanMentor = useCallback((promptText) => {
    setMentorSeedPrompt(promptText);
    setMentorOpen(true);
    setActiveRoom("plan");
  }, []);

  const renderActiveRoom = () => {
    if (loadingDetail) {
      return (
        <div className="cvpb-room-container">
          <LoadingState label="Entering project room..." />
        </div>
      );
    }

    if (activeRoom === "my-projects") {
      return (
        <MyProjectsView
          projects={projects}
          loading={loadingProjects}
          error={projectsError}
          onRetry={loadWorkspaceBootstrap}
          onContinueProject={(id) => openProjectInRoom(id, "plan")}
          onOpenDiscover={() => setActiveRoom("recommendation")}
          onOpenCreate={() => setShowCreateForm(true)}
        />
      );
    }

    if (activeRoom === "recommendation" || !selectedProject) {
      return (
        <RecommendationRoom
          profileData={profileData}
          loadingProfile={loadingProfile}
          recRole={recRole}
          setRecRole={setRecRole}
          recDifficulty={recDifficulty}
          setRecDifficulty={setRecDifficulty}
          recDomain={recDomain}
          setRecDomain={setRecDomain}
          recFocusSkills={recFocusSkills}
          setRecFocusSkills={setRecFocusSkills}
          recLoading={recLoading}
          loadingMore={loadingMore}
          recError={recError}
          recMeta={recMeta}
          allRecommendations={allRecommendations}
          onGenerate={runDiscovery}
          onEnterPlanRoom={handleEnterPlanFromRec}
          startingRecKey={startingRecKey}
        />
      );
    }

    if (activeRoom === "plan") {
      return (
        <PlanRoom
          project={selectedProject}
          onProjectUpdated={handleProjectUpdated}
          mentorOpen={mentorOpen}
          onOpenMentor={() => setMentorOpen(true)}
          onCloseMentor={() => setMentorOpen(false)}
          mentorSeedPrompt={mentorSeedPrompt}
          onConsumeMentorSeed={() => setMentorSeedPrompt("")}
          onTriggerMentorPrompt={(text) => setMentorSeedPrompt(text)}
          onEnterBuildRoom={() => setActiveRoom("build")}
        />
      );
    }

    if (activeRoom === "build") {
      return (
        <BuildRoom
          project={selectedProject}
          onProjectUpdated={handleProjectUpdated}
          mentorOpen={mentorOpen}
          onOpenMentor={() => setMentorOpen(true)}
          onCloseMentor={() => setMentorOpen(false)}
          mentorSeedPrompt={mentorSeedPrompt}
          onConsumeMentorSeed={() => setMentorSeedPrompt("")}
          onTriggerMentorPrompt={(text) => setMentorSeedPrompt(text)}
          onEnterReviewRoom={() => setActiveRoom("review")}
        />
      );
    }

    if (activeRoom === "review") {
      return (
        <GitHubReviewRoom
          project={selectedProject}
          onReviewComplete={() => handleProjectUpdated(selectedProject, { refreshSilent: true })}
          onAskMentorAboutReview={jumpToPlanMentor}
        />
      );
    }

    if (activeRoom === "progress") {
      return (
        <ProgressRoom
          project={selectedProject}
          onProjectUpdated={handleProjectUpdated}
        />
      );
    }

    if (activeRoom === "showcase") {
      return (
        <ShowcaseRoom
          project={selectedProject}
          repos={repos}
          onAskMentorShowcase={jumpToPlanMentor}
        />
      );
    }

    return null;
  };

  return (
    <ProjectBuilderLayout
      activeRoom={activeRoom}
      onSelectRoom={(roomId) => {
        if (roomId !== "recommendation" && !selectedProject) return;
        setDetailError(null);
        setActiveRoom(roomId);
      }}
      selectedProject={selectedProject}
      projectsCount={projects.length}
      onOpenMyProjects={() => setActiveRoom("my-projects")}
      onOpenDiscover={() => setActiveRoom("recommendation")}
      onToggleCreateForm={() => setShowCreateForm((v) => !v)}
      onStatusChange={handleStatusChange}
    >
      {detailError && (
        <div className="cvpb-room-container" style={{ paddingBottom: 0 }}>
          <ErrorState
            message={detailError}
            onRetry={() => selectedProject && openProjectInRoom(selectedProject.id, activeRoom)}
          />
        </div>
      )}

      {/* Custom Project Creation Drawer */}
      {showCreateForm && (
        <div className="cvpb-room-container" style={{ paddingBottom: 0 }}>
          <form
            onSubmit={handleCreateProject}
            className="cvpb-panel"
            style={{ display: "flex", flexDirection: "column", gap: 11 }}
            data-testid="pb-create-form"
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: "0.94rem" }}>Create Custom Project Workspace</strong>
              <button
                type="button"
                className="cvpb-btn-secondary"
                style={{ padding: "4px 8px" }}
                onClick={() => setShowCreateForm(false)}
              >
                <X size={13} />
              </button>
            </div>

            {createError && <ErrorState message={createError} />}

            <div className="cvpb-spec-grid">
              <div>
                <label className="cvpb-field-label">Project Title *</label>
                <input
                  type="text"
                  className="cvpb-input"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., Citation-Verified RAG Evaluation Harness"
                  required
                  data-testid="pb-create-title"
                />
              </div>
              <div>
                <label className="cvpb-field-label">Target Role</label>
                <input
                  type="text"
                  className="cvpb-input"
                  value={newTargetRole}
                  onChange={(e) => setNewTargetRole(e.target.value)}
                  placeholder="e.g., AI / ML Engineer"
                />
              </div>
              <div>
                <label className="cvpb-field-label">Difficulty</label>
                <select
                  className="cvpb-select"
                  value={newDifficulty}
                  onChange={(e) => setNewDifficulty(e.target.value)}
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>
            </div>

            <div>
              <label className="cvpb-field-label">Description *</label>
              <textarea
                rows={2}
                className="cvpb-textarea"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Describe the engineering problem, architecture direction, and target deliverables..."
                required
                data-testid="pb-create-description"
              />
            </div>

            <div className="cvpb-spec-grid">
              <div>
                <label className="cvpb-field-label">Tech Stack (comma separated)</label>
                <input
                  type="text"
                  className="cvpb-input"
                  value={newTechStackText}
                  onChange={(e) => setNewTechStackText(e.target.value)}
                  placeholder="Python, FastAPI, PostgreSQL"
                />
              </div>
              <div>
                <label className="cvpb-field-label">Link GitHub Repository (Optional)</label>
                <select
                  className="cvpb-select"
                  value={newRepoId}
                  onChange={(e) => setNewRepoId(e.target.value)}
                >
                  <option value="">None linked yet</option>
                  {repos.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.full_name || r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="cvpb-btn-secondary" onClick={() => setShowCreateForm(false)}>
                Cancel
              </button>
              <button
                type="submit"
                className="cvpb-btn-primary"
                disabled={creatingProject || !newTitle.trim() || !newDescription.trim()}
                data-testid="pb-create-submit"
              >
                {creatingProject ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
                <span>{creatingProject ? "Creating..." : "Create & Enter Plan Room"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {renderActiveRoom()}
    </ProjectBuilderLayout>
  );
}
