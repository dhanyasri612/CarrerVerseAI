const SUPPORTED_PROBLEM_IDS = [
  "two-sum",
  "reverse-linked-list",
  "longest-substring-without-repeating-characters",
];

const normalize = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .trim();

export const resolveCodingProblemId = (question = {}) => {
  const ids = [
    question.problem_id,
    question.id,
    question.question_id,
    question.concept_key,
  ].map(normalize);

  const supportedId = SUPPORTED_PROBLEM_IDS.find((problemId) =>
    ids.some((id) => id === problemId || id.endsWith(`-${problemId}`)),
  );
  if (supportedId) return supportedId;

  const title = normalize(question.title || question.topic).replace(/-/g, " ");
  return SUPPORTED_PROBLEM_IDS.find((problemId) => title === problemId.replace(/-/g, " ")) || null;
};
