import api from "./api";

const _memoryCache = new Map();
const _inFlight = new Map();
let _lastRefreshAt = 0;
const REFRESH_DEBOUNCE_MS = 2500;

function normRoleKey(role) {
  return String(role || "Full Stack Developer").trim().toLowerCase() || "full stack developer";
}

export function clearSkillIntelligenceCache() {
  _memoryCache.clear();
}

/**
 * Shared, single-flight, cache-first Skill Intelligence loader.
 * Prevents duplicate API calls across StrictMode remounts, Dashboard, and SkillGapPage.
 */
export async function getSkillIntelligence(targetRole = null, { refresh = false } = {}) {
  const effectiveRole =
    targetRole ||
    (typeof window !== "undefined" ? sessionStorage.getItem("careerverse_target_role") : null) ||
    "Full Stack Developer";
  const key = normRoleKey(effectiveRole);

  // Guard against unauthenticated pre-login calls
  if (typeof window !== "undefined" && !localStorage.getItem("cv_token")) {
    return null;
  }

  if (refresh) {
    const now = Date.now();
    if (now - _lastRefreshAt < REFRESH_DEBOUNCE_MS && _memoryCache.has(key)) {
      return _memoryCache.get(key);
    }
    _lastRefreshAt = now;
  } else if (_memoryCache.has(key)) {
    return _memoryCache.get(key);
  }

  if (_inFlight.has(key)) {
    return _inFlight.get(key);
  }

  const promise = (async () => {
    try {
      const res = refresh
        ? await api.post(`/ai/skill-intelligence/refresh?target_role=${encodeURIComponent(effectiveRole)}`)
        : await api.get(`/ai/skill-intelligence?target_role=${encodeURIComponent(effectiveRole)}`);
      const data = res.data;
      _memoryCache.set(key, data);
      return data;
    } finally {
      _inFlight.delete(key);
    }
  })();

  _inFlight.set(key, promise);
  return promise;
}

export async function addSkillToIntelligence(skillName, targetRole = "Full Stack Developer") {
  const res = await api.post("/ai/skill-intelligence/add-skill", {
    skill_name: skillName,
    target_role: targetRole,
  });
  const data = res.data;
  _memoryCache.set(normRoleKey(targetRole), data);
  return data;
}

export async function discoverCareerRoles() {
  const res = await api.get("/ai/skill-intelligence/discover-roles");
  return res.data;
}
