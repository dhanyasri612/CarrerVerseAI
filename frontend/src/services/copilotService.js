import api, { getApiError } from "./api";
import { AI_REQUEST_TIMEOUT_MS } from "./careerService";

const COPILOT_REQUEST_CONFIG = { timeout: AI_REQUEST_TIMEOUT_MS };

export async function sendCopilotChat({
  message,
  conversationId = null,
  language = "en",
  contextPreferences = null,
}) {
  const payload = {
    message,
    language: language || "en",
  };
  if (conversationId) {
    payload.conversation_id = conversationId;
  }
  if (contextPreferences) {
    payload.context_preferences = contextPreferences;
  }
  const res = await api.post("/api/v1/career-copilot/chat", payload, COPILOT_REQUEST_CONFIG);
  return res.data;
}

export async function listCopilotConversations(limit = 30, offset = 0) {
  const res = await api.get("/api/v1/career-copilot/conversations", {
    params: { limit, offset },
  });
  return res.data;
}

export async function getCopilotConversation(conversationId) {
  const res = await api.get(
    `/api/v1/career-copilot/conversations/${encodeURIComponent(conversationId)}`
  );
  return res.data;
}

export async function deleteCopilotConversation(conversationId) {
  const res = await api.delete(
    `/api/v1/career-copilot/conversations/${encodeURIComponent(conversationId)}`
  );
  return res.data;
}

export async function sendCopilotConversationMessage(
  conversationId,
  { message, language = "en", contextPreferences = null }
) {
  const payload = {
    message,
    language: language || "en",
  };
  if (contextPreferences) {
    payload.context_preferences = contextPreferences;
  }
  const res = await api.post(
    `/api/v1/career-copilot/conversations/${encodeURIComponent(conversationId)}/messages`,
    payload,
    COPILOT_REQUEST_CONFIG
  );
  return res.data;
}

export { getApiError };
