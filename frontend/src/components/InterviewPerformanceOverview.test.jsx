import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import InterviewPerformanceOverview from "./InterviewPerformanceOverview";

const competencyScores = {
  "Database Systems": 8,
  "Backend APIs": 6,
  "Unanswered Area": 9,
  "Unscored Area": null,
};

const questionEvaluations = [
  {
    question_number: 1,
    question: "How do database indexes improve lookup performance?",
    competency_phase: "Database Systems",
    score: 8,
    evaluation_status: "evaluated",
    candidate_answer: "They reduce the records examined during a lookup.",
    assessment: "Correctly identified index lookup trade-offs.",
  },
  {
    question_number: 2,
    question: "How would you make an API retry safe?",
    competency_phase: "Backend APIs",
    score: 6,
    evaluation_status: "evaluated",
    candidate_answer: "I would retry failed requests.",
    score_rationale: "The answer did not explain idempotency or retry limits.",
  },
  {
    question_number: 3,
    question: "Explain transaction isolation.",
    competency_phase: "Database Systems",
    score: null,
    evaluation_status: "unanswered",
    candidate_answer: "",
  },
  {
    question_number: 4,
    question: "Describe the unanswered area.",
    competency_phase: "Unanswered Area",
    score: null,
    evaluation_status: "unanswered",
    candidate_answer: "",
  },
];

describe("InterviewPerformanceOverview", () => {
  it("shows only assessed skills, sorts weakest first, and expands question-level evidence", () => {
    const { container } = render(
      <InterviewPerformanceOverview
        competencyScores={competencyScores}
        questionEvaluations={questionEvaluations}
      />,
    );

    expect([...container.querySelectorAll(".ipo-skill-name")].map((node) => node.textContent)).toEqual([
      "Backend APIs",
      "Database Systems",
    ]);
    expect(screen.getByText("60%")).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();
    expect(screen.getByText("Good")).toBeInTheDocument();
    expect(screen.getByText("Strong")).toBeInTheDocument();
    expect(screen.queryByText("Unanswered Area")).not.toBeInTheDocument();
    expect(screen.queryByText("Unscored Area")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "Sort skills" }), {
      target: { value: "strongest" },
    });
    expect([...container.querySelectorAll(".ipo-skill-name")].map((node) => node.textContent)).toEqual([
      "Database Systems",
      "Backend APIs",
    ]);

    fireEvent.click(screen.getByRole("button", { name: /Database Systems/ }));
    expect(screen.getByText("Question-wise feedback for Database Systems")).toBeInTheDocument();
    expect(screen.getAllByText("Correctly identified index lookup trade-offs.")).toHaveLength(2);
    const unansweredQuestion = screen.getByText("Question 3").closest(".ipo-question");
    expect(within(unansweredQuestion).getByText("Unanswered")).toBeInTheDocument();
    expect(within(unansweredQuestion).queryByText("9/10")).not.toBeInTheDocument();
  });

  it("does not invent skill scores when only unanswered questions or overall interview data exist", () => {
    render(
      <InterviewPerformanceOverview
        competencyScores={{}}
        questionEvaluations={[
          {
            question_number: 1,
            competency_phase: "Unanswered Topic",
            score: null,
            evaluation_status: "unanswered",
            candidate_answer: "",
          },
        ]}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("No assessed skills are available");
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(screen.queryByText("Unanswered Topic")).not.toBeInTheDocument();
  });
});
