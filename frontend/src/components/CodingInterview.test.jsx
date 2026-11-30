import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CodingInterview from "./CodingInterview";
import { chatWithCyra } from "../services/careerService";

vi.mock("@monaco-editor/react", () => ({ default: () => "Editor" }));
vi.mock("../services/careerService", async (importOriginal) => ({
  ...(await importOriginal()),
  chatWithCyra: vi.fn(),
}));

function makeProps(overrides = {}) {
  return {
    role: "Backend Engineer",
    session: { session_id: "session-1" },
    currentQuestion: {
      question_id: "two-sum",
      title: "Two Sum",
      question: "Return the indices of two values that sum to the target.",
      examples: [{ input: "[2, 7, 11], target=9", output: "[0, 1]" }],
    },
    questionTitle: "Two Sum",
    questionText: "Return the indices of two values that sum to the target.",
    difficulty: "Easy",
    activeMode: "dsa",
    selectedDomainKey: "dsa_py",
    handleDomainChange: vi.fn(),
    codeSnippet: "def two_sum(nums, target):\n    return []",
    setCodeSnippet: vi.fn(),
    handleRunCode: vi.fn().mockResolvedValue(undefined),
    handleResetTemplate: vi.fn(),
    isRunningCode: false,
    executionOutput: "",
    codeExecutionResults: null,
    handleSubmitCodeFromWorkbench: vi.fn().mockResolvedValue(undefined),
    testCasesList: [{ id: 1, input: "[2, 7], 9", expected: "[0, 1]", status: "pending" }],
    effectiveCoreIndex: 1,
    effectiveTotalQuestions: 5,
    isAgentSpeaking: false,
    loading: false,
    selectedLanguage: "ta",
    candidateAnswer: "I would track previously seen values.",
    setCandidateAnswer: vi.fn(),
    isListening: false,
    toggleListening: vi.fn(),
    micStatus: null,
    ...overrides,
  };
}

describe("CodingInterview workspace", () => {
  beforeEach(() => {
    chatWithCyra.mockReset();
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it("keeps an editable verbal explanation and starts speech recognition without discarding it", async () => {
    const user = userEvent.setup();
    const props = makeProps();
    render(<CodingInterview {...props} />);

    await user.click(screen.getByRole("button", { name: "Approach" }));
    const answer = screen.getByRole("textbox", { name: "Explain your approach" });
    expect(answer).toHaveValue("I would track previously seen values.");
    expect(screen.getByText("Speech language: ta")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Record explanation" }));
    expect(props.toggleListening).toHaveBeenCalledWith({ preserveExisting: true });

    fireEvent.change(answer, { target: { value: "Use a hash map and explain O(n) time." } });
    expect(props.setCandidateAnswer).toHaveBeenLastCalledWith("Use a hash map and explain O(n) time.");
  });

  it("sends the current explanation and selected language with Cyra's DSA context", async () => {
    const user = userEvent.setup();
    chatWithCyra.mockResolvedValue({ reply: "A hash map gives constant-time lookups." });
    render(<CodingInterview {...makeProps()} />);

    await user.type(screen.getByRole("textbox", { name: "Ask Cyra about code" }), "Explain the approach");
    await user.click(screen.getByRole("button", { name: "Send DSA chat message" }));

    expect(await screen.findByText("A hash map gives constant-time lookups.")).toBeInTheDocument();
    expect(chatWithCyra).toHaveBeenCalledWith(expect.objectContaining({
      message: "Explain the approach",
      current_question: "Return the indices of two values that sum to the target.",
      candidate_answer: "I would track previously seen values.",
      language: "ta",
      programming_language: "Python 3",
    }));
  });

  it("records the actual sandbox result, not a success-shaped pre-submit status, and resizes output accessibly", async () => {
    const user = userEvent.setup();
    const props = makeProps();
    const { rerender } = render(<CodingInterview {...props} />);

    const separator = screen.getByRole("separator", { name: "Resize test results panel" });
    expect(separator).toHaveAttribute("aria-valuenow", "210");
    fireEvent.keyDown(separator, { key: "ArrowUp" });
    expect(separator).toHaveAttribute("aria-valuenow", "226");

    await user.click(screen.getByTestId("dsa-submit-btn"));
    await user.click(screen.getByRole("button", { name: /Submission History/ }));
    expect(screen.getByText("No submissions yet in this session.")).toBeInTheDocument();

    rerender(
      <CodingInterview
        {...props}
        codeExecutionResults={{
          operation: "submit",
          status: "Accepted",
          passedCount: 1,
          totalCount: 1,
          hidden_summary: { status: "Passed", all_passed: true },
          results: [],
        }}
      />,
    );

    expect(await screen.findByText(/Accepted ·/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Test Results/ }));
    expect(screen.getByTestId("dsa-hidden-test-summary")).toHaveTextContent("Hidden test suite: Passed");
  });

  it("renders runner result counts and cases rather than prompt example counts", async () => {
    render(
      <CodingInterview
        {...makeProps({
          testCasesList: [{ id: 1, input: "Prompt example", expected: "Example output", status: "pending" }],
          codeExecutionResults: {
            operation: "run",
            status: "Accepted",
            passedCount: 2,
            totalCount: 2,
            results: [
              { caseNumber: 1, input: "stdin one", expected: "answer one", actual: "answer one", passed: true },
              { caseNumber: 2, input: "stdin two", expected: "answer two", actual: "answer two", passed: true },
            ],
          },
        })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Test Results/ }));

    await waitFor(() => {
      expect(screen.getByTestId("dsa-test-results")).toHaveTextContent("stdin one");
      expect(screen.getByTestId("dsa-test-results")).toHaveTextContent("stdin two");
    });
    expect(screen.getByRole("button", { name: "Test Results (2/2)" })).toBeInTheDocument();
    expect(screen.queryByText("Prompt example")).not.toBeInTheDocument();
  });

  it("does not present prompt examples as executed cases when the runner returns no results", async () => {
    render(
      <CodingInterview
        {...makeProps({
          testCasesList: [{ id: 1, input: "Prompt example", expected: "Example output", status: "pending" }],
          codeExecutionResults: {
            operation: "run",
            status: "Execution Error",
            passedCount: 0,
            totalCount: 0,
            errorMessage: "No matching sandbox test suite is configured.",
            results: [],
          },
        })}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Test Results" }));

    expect(screen.getByTestId("dsa-test-results")).toHaveTextContent(
      "No matching sandbox test suite is configured.",
    );
    expect(screen.getByTestId("dsa-test-results")).not.toHaveTextContent("Prompt example");
  });

  it("keeps the submitted-question feedback available until the candidate continues", async () => {
    const user = userEvent.setup();
    const onProceedToNextQuestion = vi.fn();
    chatWithCyra.mockResolvedValue({ reply: "A map stores values and their indices." });
    render(
      <CodingInterview
        {...makeProps({
          feedback: {
            score: 6,
            strengths: ["Used a map for lookups."],
            missing_elements: ["Explain duplicate handling."],
            ideal_answer: "I would store each value and index in a map.",
          },
          pendingNextQuestion: { question: { question: "Next prompt" } },
          onProceedToNextQuestion,
        })}
      />,
    );

    expect(screen.getByTestId("dsa-evaluation-feedback")).toHaveTextContent("Used a map for lookups.");
    expect(screen.getByTestId("dsa-evaluation-feedback")).toHaveTextContent("Explain duplicate handling.");
    expect(screen.getByTestId("dsa-evaluation-feedback")).toHaveTextContent("Stronger model answer");
    expect(screen.getByTestId("dsa-next-question-prompt")).toBeInTheDocument();

    await user.type(screen.getByRole("textbox", { name: "Ask Cyra about code" }), "What should I improve?");
    await user.click(screen.getByRole("button", { name: "Send DSA chat message" }));
    await screen.findByText("A map stores values and their indices.");
    expect(chatWithCyra).toHaveBeenCalledWith(expect.objectContaining({
      evaluation_summary: expect.stringContaining("Explain duplicate handling."),
    }));

    await user.click(screen.getByRole("button", { name: "Next question" }));
    expect(onProceedToNextQuestion).toHaveBeenCalledOnce();
  });

  it("treats an explicit next-question chat request as consent to continue", async () => {
    const user = userEvent.setup();
    const onProceedToNextQuestion = vi.fn();
    render(
      <CodingInterview
        {...makeProps({
          pendingNextQuestion: { question: { question: "Next prompt" } },
          onProceedToNextQuestion,
        })}
      />,
    );

    await user.type(screen.getByRole("textbox", { name: "Ask Cyra about code" }), "Next question");
    await user.click(screen.getByRole("button", { name: "Send DSA chat message" }));

    expect(onProceedToNextQuestion).toHaveBeenCalledOnce();
    expect(chatWithCyra).not.toHaveBeenCalled();
  });
});
