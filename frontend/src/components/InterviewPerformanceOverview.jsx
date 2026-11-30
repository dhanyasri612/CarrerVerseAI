import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Gauge, ListFilter } from "lucide-react";
import "./InterviewPerformanceOverview.css";

const EXCLUDED_STATUSES = new Set(["unanswered", "failed", "unavailable", "not_evaluated"]);

function normalizeName(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function getNumericScore(value) {
  const score = typeof value === "number" ? value : value?.score;
  return typeof score === "number" && Number.isFinite(score) ? score : null;
}

function getAnswer(question) {
  const answer = question?.candidate_answer ?? question?.answer;
  return typeof answer === "string" ? answer.trim() : "";
}

function getEvaluatedScore(question) {
  const status = String(question?.evaluation_status || "").toLowerCase();
  const score = getNumericScore(question?.score ?? question?.evaluation?.score);
  if (EXCLUDED_STATUSES.has(status) || !getAnswer(question) || score === null) return null;
  return score;
}

function toPercentage(score) {
  const percent = score <= 10 ? score * 10 : score;
  return Math.round(Math.min(100, Math.max(0, percent)));
}

function getQuestionText(question) {
  const value = question?.question;
  if (typeof value === "string") return value;
  return value?.question || value?.text || question?.question_text || "Interview question";
}

function getQuestionReason(question) {
  const candidates = [
    question?.score_rationale,
    question?.assessment,
    question?.evaluation_summary,
    question?.evaluation?.score_rationale,
    question?.evaluation?.assessment,
  ];
  const writtenReason = candidates.find((candidate) => typeof candidate === "string" && candidate.trim());
  if (writtenReason) return writtenReason.trim();

  const strengths = Array.isArray(question?.strengths) ? question.strengths : [];
  const improvements = Array.isArray(question?.improvements) ? question.improvements : [];
  const evidence = [
    strengths[0] ? `Shown well: ${strengths[0]}` : "",
    improvements[0] ? `To improve: ${improvements[0]}` : "",
  ].filter(Boolean);
  return evidence.join(" ") || "";
}

function getPerformanceLabel(percentage) {
  if (percentage >= 80) return "Strong";
  if (percentage >= 60) return "Good";
  return "Needs Improvement";
}

function getSkillId(name) {
  return normalizeName(name) || "skill";
}

function buildInterviewSkillRows(competencyScores = {}, questionEvaluations = []) {
  const scores = competencyScores && typeof competencyScores === "object" ? competencyScores : {};
  const evaluations = Array.isArray(questionEvaluations) ? questionEvaluations : [];
  const skillNames = new Map();

  Object.entries(scores).forEach(([name, value]) => {
    if (getNumericScore(value) !== null) skillNames.set(normalizeName(name), name.trim());
  });

  evaluations.forEach((question) => {
    const name = question?.competency_phase;
    if (typeof name === "string" && name.trim() && getEvaluatedScore(question) !== null) {
      skillNames.set(normalizeName(name), name.trim());
    }
  });

  return [...skillNames.entries()]
    .map(([normalizedName, name]) => {
      const relatedQuestions = evaluations.filter(
        (question) => normalizeName(question?.competency_phase) === normalizedName,
      );
      const evaluatedQuestions = relatedQuestions
        .map((question) => ({ question, score: getEvaluatedScore(question) }))
        .filter((item) => item.score !== null);

      if (relatedQuestions.length > 0 && evaluatedQuestions.length === 0) return null;

      const questionScores = evaluatedQuestions.map((item) => item.score);
      const reportedScore = getNumericScore(scores[name]);
      const score = questionScores.length
        ? questionScores.reduce((total, value) => total + value, 0) / questionScores.length
        : reportedScore;
      if (score === null) return null;

      const percentage = toPercentage(score);
      const reasons = evaluatedQuestions
        .map(({ question }) => getQuestionReason(question))
        .filter(Boolean);
      const uniqueReasons = [...new Set(reasons)];
      const explanation = uniqueReasons.slice(0, 2).join(" ") ||
        "The evaluator recorded this score but did not include a written rationale.";

      return {
        id: normalizedName,
        name,
        score,
        percentage,
        performance: getPerformanceLabel(percentage),
        explanation,
        questions: relatedQuestions,
      };
    })
    .filter(Boolean);
}

export default function InterviewPerformanceOverview({
  competencyScores,
  questionEvaluations,
}) {
  const [sortOrder, setSortOrder] = useState("weakest");
  const [expandedSkill, setExpandedSkill] = useState(null);
  const skills = useMemo(
    () => buildInterviewSkillRows(competencyScores, questionEvaluations),
    [competencyScores, questionEvaluations],
  );
  const sortedSkills = useMemo(() => {
    const rows = [...skills];
    if (sortOrder === "strongest") return rows.sort((a, b) => b.percentage - a.percentage);
    if (sortOrder === "name") return rows.sort((a, b) => a.name.localeCompare(b.name));
    return rows.sort((a, b) => a.percentage - b.percentage);
  }, [skills, sortOrder]);

  return (
    <section className="ipo-card" aria-labelledby="ipo-heading" data-testid="interview-performance-overview">
      <header className="ipo-header">
        <div>
          <span className="ipo-kicker"><Gauge size={14} /> Assessed skills</span>
          <h3 id="ipo-heading">Performance Overview</h3>
          <p>Scores reflect evaluated answers only. Select a skill to review its questions.</p>
        </div>
        {skills.length > 1 && (
          <label className="ipo-sort">
            <ListFilter size={15} aria-hidden="true" />
            <span>Sort by</span>
            <select
              aria-label="Sort skills"
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value)}
            >
              <option value="weakest">Weakest first</option>
              <option value="strongest">Strongest first</option>
              <option value="name">Skill name</option>
            </select>
          </label>
        )}
      </header>

      {sortedSkills.length === 0 ? (
        <div className="ipo-empty" role="status">
          No assessed skills are available for this interview.
        </div>
      ) : (
        <div className="ipo-list">
          {sortedSkills.map((skill) => {
            const isExpanded = expandedSkill === skill.id;
            const feedbackId = `ipo-feedback-${getSkillId(skill.name)}`;
            return (
              <article className={`ipo-skill ${isExpanded ? "is-expanded" : ""}`} key={skill.id}>
                <button
                  type="button"
                  className="ipo-skill-toggle"
                  aria-expanded={isExpanded}
                  aria-controls={feedbackId}
                  onClick={() => setExpandedSkill(isExpanded ? null : skill.id)}
                >
                  <span className="ipo-skill-main">
                    <span className="ipo-skill-name">{skill.name}</span>
                    <span className={`ipo-performance ipo-performance-${skill.performance.toLowerCase().replaceAll(" ", "-")}`}>
                      {skill.performance}
                    </span>
                  </span>
                  <span className="ipo-progress" role="progressbar" aria-label={`${skill.name} score`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={skill.percentage}>
                    <span className="ipo-progress-track">
                      <span className="ipo-progress-fill" style={{ width: `${skill.percentage}%` }} />
                    </span>
                  </span>
                  <span className="ipo-score">{skill.percentage}%</span>
                  <span className="ipo-expand-icon" aria-hidden="true">
                    {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </span>
                  <span className="ipo-explanation">{skill.explanation}</span>
                </button>

                {isExpanded && (
                  <div className="ipo-question-feedback" id={feedbackId}>
                    <h4>Question-wise feedback for {skill.name}</h4>
                    {skill.questions.length === 0 ? (
                      <p className="ipo-no-questions">No question-level feedback was returned for this assessed skill.</p>
                    ) : (
                      <div className="ipo-question-list">
                        {skill.questions.map((question, index) => {
                          const evaluatedScore = getEvaluatedScore(question);
                          const status = String(question?.evaluation_status || "").toLowerCase();
                          const reason = getQuestionReason(question);
                          const answer = getAnswer(question);
                          return (
                            <div className="ipo-question" key={`${question.question_number || index}-${index}`}>
                              <div className="ipo-question-heading">
                                <span>Question {question.question_number || index + 1}</span>
                                {evaluatedScore !== null ? (
                                  <strong>{evaluatedScore}/10</strong>
                                ) : (
                                  <span className="ipo-question-status">
                                    {status === "unanswered" || !answer ? "Unanswered" : "Evaluation unavailable"}
                                  </span>
                                )}
                              </div>
                              <p className="ipo-question-text">{getQuestionText(question)}</p>
                              {answer && <p className="ipo-answer"><strong>Answer:</strong> {answer}</p>}
                              {reason && <p className="ipo-question-reason">{reason}</p>}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
