import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import InterviewSetupWizard from "./InterviewSetupWizard";

vi.mock("./ThemeSelector", () => ({ default: () => <button type="button">Theme</button> }));

describe("InterviewSetupWizard", () => {
  const resourceMeta = {
    connected_resources: {
      resume: { connected: true, parsed: true, skills_count: 4 },
      github: {
        connected: true,
        repositories: [{ id: 12, name: "career-app", language: "TypeScript" }],
      },
      leetcode: { connected: true, username: "candidate", total_solved: 30 },
      hackerrank: null,
    },
  };

  it("keeps all nine tracks, filters categories, and retains personalized settings through review", async () => {
    const onStartInterview = vi.fn();
    render(
      <MemoryRouter>
        <InterviewSetupWizard resourceMeta={resourceMeta} onStartInterview={onStartInterview} />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getAllByText(/GitHub connected/).length).toBeGreaterThan(0));
    const trackGroup = screen.getByRole("group", { name: "Interview tracks" });
    expect(within(trackGroup).getAllByRole("button")).toHaveLength(9);

    fireEvent.click(screen.getByRole("tab", { name: "Coding & DSA" }));
    expect(within(trackGroup).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(within(trackGroup).getByRole("button", { name: /DSA & Coding/ }));
    fireEvent.click(screen.getByRole("button", { name: /Personalize session/ }));

    fireEvent.change(screen.getByLabelText("Target role"), { target: { value: "Backend Engineer" } });
    fireEvent.click(screen.getByRole("button", { name: /^Hard/ }));
    fireEvent.click(screen.getByRole("button", { name: /45 min/ }));
    fireEvent.change(screen.getByLabelText("Question count"), { target: { value: "8" } });
    fireEvent.change(screen.getByLabelText("Interview language"), { target: { value: "ta" } });
    fireEvent.change(screen.getByLabelText("Question source"), { target: { value: "question_bank" } });
    fireEvent.change(screen.getByLabelText("Follow-up depth"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Feedback frequency"), { target: { value: "final_summary" } });
    fireEvent.click(screen.getByRole("switch", { name: "Voice interaction" }));
    fireEvent.click(screen.getByRole("button", { name: /Challenging/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /GitHub/ }));
    fireEvent.change(screen.getByLabelText("Coding language"), { target: { value: "javascript" } });

    const preview = screen.getByRole("complementary", { name: "Live session preview" });
    expect(within(preview).getByText("Question bank first")).toBeInTheDocument();
    expect(within(preview).getByText("2", { selector: "dd" })).toBeInTheDocument();
    expect(within(preview).getByText("End-of-session summary")).toBeInTheDocument();
    expect(within(preview).getByText("Off")).toBeInTheDocument();
    expect(within(preview).getByText("JavaScript")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Review session/ }));
    const review = screen.getByRole("region", { name: "Review your interview" });
    expect(within(review).getByText("Backend Engineer")).toBeInTheDocument();
    expect(within(review).getByText("Hard")).toBeInTheDocument();
    expect(within(review).getByText("45 minutes")).toBeInTheDocument();
    expect(within(review).getByText("8 questions")).toBeInTheDocument();
    expect(within(review).getByText("Tamil (தமிழ்)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Back to settings/ }));
    expect(screen.getByLabelText("Target role")).toHaveValue("Backend Engineer");
    expect(screen.getByRole("button", { name: /^Hard/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /Review session/ }));
    fireEvent.click(screen.getByTestId("start-interview-btn"));

    expect(onStartInterview).toHaveBeenCalledWith(
      "dsa",
      "DSA & Coding",
      "Backend Engineer",
      null,
      "fresh",
      8,
      45,
      "ta",
      null,
      expect.objectContaining({
        difficulty: "hard",
        experienceLevel: "mid",
        questionSource: "question_bank",
        personality: "challenging",
        followUpDepth: 2,
        feedbackFrequency: "final_summary",
        voiceInteraction: false,
        codingLanguage: "javascript",
        profileSources: ["resume", "leetcode"],
      }),
      "dsa_js",
    );
  });

  it("does not pass a selected repository after GitHub grounding is disabled", async () => {
    const onStartInterview = vi.fn();
    render(
      <MemoryRouter>
        <InterviewSetupWizard resourceMeta={resourceMeta} onStartInterview={onStartInterview} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Personalize session/ }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: /GitHub/ })).toBeChecked());
    fireEvent.change(screen.getByLabelText("GitHub repository"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /GitHub/ }));
    fireEvent.click(screen.getByRole("button", { name: /Review session/ }));
    fireEvent.click(screen.getByTestId("start-interview-btn"));

    expect(onStartInterview.mock.calls[0][3]).toBeNull();
    expect(onStartInterview.mock.calls[0][9].profileSources).not.toContain("github");
  });
});
