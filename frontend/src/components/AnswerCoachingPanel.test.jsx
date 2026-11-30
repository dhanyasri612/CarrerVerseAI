import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AnswerCoachingPanel from "./AnswerCoachingPanel";
import { getInterviewAnswerCoaching } from "../services/careerService";
import { getInterviewTranslations } from "../i18n/interviewTranslations";

vi.mock("../services/careerService", () => ({
  getInterviewAnswerCoaching: vi.fn(),
}));

const coaching = {
  interviewer_expects: "Explain how the chosen structure improves lookup time.",
  answer_structure: [
    "Describe the brute-force baseline.",
    "Explain the map-based approach.",
    "Cover duplicate values.",
  ],
  key_points: ["Hash maps", "Time complexity", "Duplicate values"],
  common_mistakes: ["Ignoring duplicate values."],
  candidate_evidence: "Your repository uses a map for indexed lookup.",
  sample_answer: "I would begin with the baseline, then explain the map.",
  has_grounded_evidence: true,
};

function renderPanel(language = "en") {
  return render(
    <AnswerCoachingPanel
      sessionId="session-1"
      questionId="question-1"
      selectedLanguage={language}
      t={getInterviewTranslations(language)}
      autoLoad
    />,
  );
}

describe("AnswerCoachingPanel", () => {
  beforeEach(() => {
    vi.mocked(getInterviewAnswerCoaching).mockReset().mockResolvedValue(coaching);
  });

  it("loads and shows concise guidance before the detail panel is expanded", async () => {
    renderPanel();

    expect(await screen.findByTestId("coaching-preview")).toBeInTheDocument();
    expect(screen.getByText("Explain how the chosen structure improves lookup time.")).toBeVisible();
    expect(screen.getByText("Describe the brute-force baseline.")).toBeVisible();
    expect(screen.getByText("Explain the map-based approach.")).toBeVisible();
    expect(screen.queryByText("Cover duplicate values.")).not.toBeInTheDocument();
    expect(screen.queryByTestId("coaching-body")).not.toBeInTheDocument();
    expect(getInterviewAnswerCoaching).toHaveBeenCalledWith("session-1", {
      language: "en",
      includeCodeSolution: false,
    });
  });

  it("reveals detailed guidance and the optional sample only after the user expands it", async () => {
    renderPanel();

    const toggle = screen.getByTestId("coaching-toggle-btn");
    await screen.findByTestId("coaching-preview");
    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText("Ignoring duplicate values.")).toBeVisible();
    expect(screen.queryByTestId("coaching-sample-answer")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("show-sample-answer-btn"));
    expect(screen.getByTestId("coaching-sample-answer")).toHaveTextContent(
      "I would begin with the baseline, then explain the map.",
    );
  });

  it("requests guidance in the selected language without making a code-solution request", async () => {
    const { rerender } = renderPanel();
    await waitFor(() => expect(getInterviewAnswerCoaching).toHaveBeenCalledTimes(1));

    rerender(
      <AnswerCoachingPanel
        sessionId="session-1"
        questionId="question-1"
        selectedLanguage="ta"
        t={getInterviewTranslations("ta")}
        autoLoad
      />,
    );

    await waitFor(() => {
      expect(getInterviewAnswerCoaching).toHaveBeenLastCalledWith("session-1", {
        language: "ta",
        includeCodeSolution: false,
      });
    });
    expect(screen.getByText("நேர்காண்பவர் எதிர்பார்ப்பது")).toBeVisible();
  });
});
