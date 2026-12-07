import api, { getApiError } from "./api";
import { AI_REQUEST_TIMEOUT_MS, getGithubRepositories } from "./careerService";

const PROJECT_AI_CONFIG = { timeout: AI_REQUEST_TIMEOUT_MS };

export async function generateProjectRecommendations({
  targetRole = null,
  difficulty = null,
  domain = null,
  focusSkills = [],
  preferredTechnologies = [],
  excludeTitles = [],
  generateMore = false,
  count = 8,
} = {}) {
  const payload = {
    count,
    focus_skills: focusSkills,
    preferred_technologies: preferredTechnologies,
    exclude_titles: excludeTitles,
    generate_more: generateMore,
  };
  if (targetRole) payload.target_role = targetRole;
  if (difficulty && difficulty !== "all") payload.difficulty = difficulty;
  if (domain && domain !== "all") payload.domain = domain;
  const res = await api.post("/api/v1/project-builder/recommendations", payload, PROJECT_AI_CONFIG);
  return res.data;
}

export async function listProjects() {
  const res = await api.get("/api/v1/project-builder/projects");
  return res.data;
}

export async function createProject(payload) {
  const res = await api.post("/api/v1/project-builder/projects", payload);
  return res.data;
}

export async function getProjectDetail(projectId) {
  const res = await api.get(`/api/v1/project-builder/projects/${encodeURIComponent(projectId)}`);
  return res.data;
}

export async function updateProjectStatus(projectId, payload) {
  const res = await api.patch(
    `/api/v1/project-builder/projects/${encodeURIComponent(projectId)}/status`,
    payload
  );
  return res.data;
}

export async function generateProjectPlan(
  projectId,
  { regenerate = false, additionalConstraints = null } = {}
) {
  const payload = { regenerate };
  if (additionalConstraints) payload.additional_constraints = additionalConstraints;
  const res = await api.post(
    `/api/v1/project-builder/projects/${encodeURIComponent(projectId)}/plan`,
    payload,
    PROJECT_AI_CONFIG
  );
  return res.data;
}

export async function createMilestone(projectId, payload) {
  const res = await api.post(
    `/api/v1/project-builder/projects/${encodeURIComponent(projectId)}/milestones`,
    payload
  );
  return res.data;
}

export async function updateMilestone(projectId, milestoneId, payload) {
  const res = await api.patch(
    `/api/v1/project-builder/projects/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(
      milestoneId
    )}`,
    payload
  );
  return res.data;
}

export async function createTask(projectId, milestoneId, payload) {
  const res = await api.post(
    `/api/v1/project-builder/projects/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(
      milestoneId
    )}/tasks`,
    payload
  );
  return res.data;
}

export async function updateTask(projectId, taskId, payload) {
  const res = await api.patch(
    `/api/v1/project-builder/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,
    payload
  );
  return res.data;
}

export async function sendMentorMessage(projectId, payload) {
  const res = await api.post(
    `/api/v1/project-builder/projects/${encodeURIComponent(projectId)}/mentor/chat`,
    payload,
    PROJECT_AI_CONFIG
  );
  return res.data;
}

export async function getMentorHistory(projectId, conversationId = null) {
  const params = conversationId ? { conversation_id: conversationId } : {};
  const res = await api.get(
    `/api/v1/project-builder/projects/${encodeURIComponent(projectId)}/mentor/history`,
    { params }
  );
  return res.data;
}

export async function runGithubProjectReview(projectId, payload) {
  const res = await api.post(
    `/api/v1/project-builder/projects/${encodeURIComponent(projectId)}/reviews/github`,
    payload,
    PROJECT_AI_CONFIG
  );
  return res.data;
}

export async function listGithubProjectReviews(projectId) {
  const res = await api.get(
    `/api/v1/project-builder/projects/${encodeURIComponent(projectId)}/reviews`
  );
  return res.data;
}

export { getApiError, getGithubRepositories };
