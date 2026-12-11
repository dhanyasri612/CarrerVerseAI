import api from "./api";

export const COMMUNICATION_CATEGORIES = [
  {
    id: "self_introduction",
    label: "Self Introduction",
    icon: "👤",
    description: "Practice introducing yourself professionally in interviews and networking",
    questionCount: 3,
  },
  {
    id: "project_explanation",
    label: "Project Explanation",
    icon: "📁",
    description: "Learn to explain your projects clearly to technical and non-technical audiences",
    questionCount: 3,
  },
  {
    id: "hr_communication",
    label: "HR Communication",
    icon: "🤝",
    description: "Master behavioral and situational interview questions using STAR method",
    questionCount: 3,
  },
  {
    id: "technical_explanation",
    label: "Technical Explanation",
    icon: "⚙️",
    description: "Practice explaining complex technical concepts with clarity and structure",
    questionCount: 3,
  },
  {
    id: "general_speaking",
    label: "General Speaking Practice",
    icon: "💬",
    description: "Improve everyday professional communication and impromptu speaking",
    questionCount: 3,
  },
  {
    id: "presentation_practice",
    label: "Presentation Practice",
    icon: "🎤",
    description: "Develop presentation skills for demos, pitches, and technical talks",
    questionCount: 3,
  },
];

export const createCommunicationSession = async (category, language = "en") => {
  const response = await api.post("/communication/session", { category, language });
  return response.data;
};

export const getCommunicationSessions = async (limit = 50, offset = 0) => {
  const response = await api.get("/communication/sessions", { params: { limit, offset } });
  return response.data;
};

export const getCommunicationSession = async (sessionId) => {
  const response = await api.get(`/communication/session/${sessionId}`);
  return response.data;
};

export const getPracticeQuestions = async (category, language = "en") => {
  const response = await api.get(`/communication/questions/${category}`, { params: { language } });
  return response.data;
};

export const submitPracticeAttempt = async (sessionId, questionId, transcription, audioDurationSeconds = null) => {
  const response = await api.post(`/communication/session/${sessionId}/attempt`, {
    session_id: sessionId,
    question_id: questionId,
    transcription,
    audio_duration_seconds: audioDurationSeconds,
  });
  return response.data;
};

export const submitPracticeAttemptWithAudio = async (sessionId, questionId, audioFile) => {
  const formData = new FormData();
  formData.append("question_id", questionId);
  formData.append("audio_file", audioFile);
  
  const response = await api.post(`/communication/session/${sessionId}/attempt-with-audio`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
};

export const getNextPracticeQuestion = async (sessionId) => {
  const response = await api.post(`/communication/session/${sessionId}/next-question`);
  return response.data;
};

export const completeCommunicationSession = async (sessionId) => {
  const response = await api.post(`/communication/session/${sessionId}/complete`);
  return response.data;
};

export const deleteCommunicationSession = async (sessionId) => {
  const response = await api.delete(`/communication/session/${sessionId}`);
  return response.data;
};

export const analyzeSpeech = async (transcription, audioDurationSeconds = null, question = "", category = "general_speaking", language = "en") => {
  const response = await api.post("/communication/analyze-speech", {
    transcription,
    audio_duration_seconds: audioDurationSeconds,
    question,
    category,
    language,
  });
  return response.data;
};

export const uploadAudio = async (audioFile) => {
  const formData = new FormData();
  formData.append("file", audioFile);
  
  const response = await api.post("/communication/upload-audio", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
};

export const transcribeAudio = async (audioFilePath, language = null, prompt = null) => {
  const response = await api.post("/communication/transcribe-audio", {
    audio_file_path: audioFilePath,
    language,
    prompt,
  });
  return response.data;
};

export const getProjectPresentationQuestions = async (projectId = null, repositoryId = null, focusAreas = [], language = "en") => {
  const response = await api.post("/communication/project-questions", {
    project_id: projectId,
    repository_id: repositoryId,
    focus_areas: focusAreas,
    language,
  });
  return response.data;
};

export const getCommunicationProgress = async (limit = 30) => {
  const response = await api.get("/communication/progress", { params: { limit } });
  return response.data;
};

export const getCommunicationCategories = async () => {
  const response = await api.get("/communication/categories");
  return response.data;
};

export const compareAttempts = async (attemptId1, attemptId2) => {
  const formData = new FormData();
  formData.append("attempt_id_1", attemptId1);
  formData.append("attempt_id_2", attemptId2);
  
  const response = await api.post("/communication/attempts/compare", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
};

export const getPracticeRecommendation = async () => {
  const response = await api.get("/communication/recommendation");
  return response.data;
};
