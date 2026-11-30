import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { chatWithCyra } from "../services/careerService";
import ConversationalInterview from "./ConversationalInterview";

vi.mock("../services/careerService", async (importOriginal) => ({
  ...(await importOriginal()),
  chatWithCyra: vi.fn(),
}));

const question = {
  question_id: "database-indexes",
  question: "How do database indexes speed up SELECT queries?",
  topic: "Database Indexing",
  expected_concepts: ["B-tree", "Index scan"],
};

function renderInterview(overrides = {}) {
  return render(
    <ConversationalInterview
      role="Backend Engineer"
      session={{ session_id: "session-1", transcript: [] }}
      currentQuestion={question}
      questionTitle="Database Indexing"
      questionText={question.question}
      difficulty="Medium"
      questionCategory="technical"
      activeMode="backend"
      effectiveCoreIndex={1}
      effectiveTotalQuestions={5}
      isFollowUp={false}
      activeFollowUpDepth={0}
      connectedResources={null}
      isAgentSpeaking={false}
      isListening={false}
      toggleListening={vi.fn()}
      micStatus={null}
      loading={false}
      candidateAnswer=""
      setCandidateAnswer={vi.fn()}
      onTriggerSubmit={vi.fn()}
      autoLoadAnswerCoaching={false}
      selectedLanguage="en"
      onProceedToNextQuestion={vi.fn()}
      {...overrides}
    />,
  );
}

describe("ConversationalInterview teaching flow", () => {
  beforeEach(() => {
    chatWithCyra.mockReset();
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it("teaches after an uncertainty request, supports contextual follow-ups, and waits for explicit continuation", async () => {
    const user = userEvent.setup();
    const onProceedToNextQuestion = vi.fn();
    chatWithCyra
      .mockResolvedValueOnce({
        reply: "## What the question means\nIt asks why indexes help.\n\n## Complete model answer\nAn index narrows the rows that need reading.\n\n## Check your understanding\nCan you explain it back?",
      })
      .mockResolvedValueOnce({ reply: "A second example is a library catalog." })
      .mockResolvedValueOnce({ reply: "A complete answer should mention the index scan and its trade-off." })
      .mockResolvedValueOnce({ reply: "A B-tree keeps values ordered for efficient lookup." })
      .mockResolvedValueOnce({ reply: "You can continue whenever you are ready." });

    renderInterview({ onProceedToNextQuestion });
    const chatInput = screen.getByRole("textbox", { name: "Ask Cyra in chat" });
    const sendButton = screen.getByRole("button", { name: "Send chat message" });

    await user.type(chatInput, "I don't know");
    await user.click(sendButton);

    expect(await screen.findByRole("heading", { name: "Complete model answer" })).toBeInTheDocument();
    await waitFor(() => expect(
      document.querySelectorAll('[data-testid="ivs-chat-messages"] .ivs-chat-row.cyra'),
    ).toHaveLength(3));
    expect(chatWithCyra).toHaveBeenNthCalledWith(1, expect.objectContaining({
      current_question: question.question,
      teaching_mode: true,
      teaching_step: 1,
      language: "en",
    }));
    expect(onProceedToNextQuestion).not.toHaveBeenCalled();

    await user.clear(chatInput);
    await user.type(chatInput, "Give another example");
    await user.click(sendButton);
    expect(await screen.findByText("A second example is a library catalog.")).toBeInTheDocument();
    expect(chatWithCyra).toHaveBeenNthCalledWith(2, expect.objectContaining({
      teaching_mode: true,
      teaching_step: 2,
      chat_history: expect.arrayContaining([
        expect.objectContaining({ role: "cyra", text: expect.stringContaining("Complete model answer") }),
      ]),
    }));

    await user.clear(chatInput);
    await user.type(chatInput, "Give me the complete answer");
    await user.click(sendButton);
    expect(await screen.findByText("A complete answer should mention the index scan and its trade-off.")).toBeInTheDocument();

    await user.clear(chatInput);
    await user.type(chatInput, "What does B-tree mean?");
    await user.click(sendButton);
    expect(await screen.findByText("A B-tree keeps values ordered for efficient lookup.")).toBeInTheDocument();

    await user.clear(chatInput);
    await user.type(chatInput, "I understand");
    await user.click(sendButton);
    expect(await screen.findByRole("button", { name: "Continue to Next Question" })).toBeInTheDocument();
    expect(onProceedToNextQuestion).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Continue to Next Question" }));
    expect(onProceedToNextQuestion).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["ta", "Tamil (தமிழ்)"],
    ["hi", "Hindi (हिन्दी)"],
    ["tanglish", "Tanglish"],
  ])("keeps the selected %s response language for teaching", async (language) => {
    const user = userEvent.setup();
    chatWithCyra.mockResolvedValue({ reply: "## Explanation\nA short lesson." });
    renderInterview({ selectedLanguage: language });

    await user.type(screen.getByRole("textbox", { name: "Ask Cyra in chat" }), "Please explain");
    await user.click(screen.getByRole("button", { name: "Send chat message" }));

    await waitFor(() => expect(chatWithCyra).toHaveBeenCalledWith(
      expect.objectContaining({ teaching_mode: true, language }),
    ));
  });

  it("keeps follow-up chat available after answer feedback and speaks Cyra's reply in the selected language", async () => {
    const user = userEvent.setup();
    const speakText = vi.fn();
    const onProceedToNextQuestion = vi.fn();
    const reply = "பரவாயில்லை. உங்கள் பதிலில் index scan உள்ளது; அதன் trade-off-ஐயும் சேர்க்கலாம்.";
    chatWithCyra.mockResolvedValue({ reply });

    renderInterview({
      session: {
        session_id: "session-1",
        transcript: [{ candidate_answer: "An index helps find rows faster." }],
      },
      selectedLanguage: "ta",
      isPostAnswerTeaching: true,
      feedback: { summary: "You explained the lookup benefit, but missed the storage trade-off." },
      pendingNextQuestion: { question: "What is a covering index?", language: "ta" },
      speakText,
      onProceedToNextQuestion,
    });

    const chatInput = screen.getByRole("textbox", { name: "Ask Cyra in chat" });
    await user.type(chatInput, "What should I have added?");
    await user.click(screen.getByRole("button", { name: "Send chat message" }));

    expect(await screen.findByText(reply)).toBeInTheDocument();
    expect(chatWithCyra).toHaveBeenCalledWith(expect.objectContaining({
      message: "What should I have added?",
      current_question: question.question,
      candidate_answer: "An index helps find rows faster.",
      evaluation_summary: "You explained the lookup benefit, but missed the storage trade-off.",
      language: "ta",
    }));
    expect(speakText).toHaveBeenCalledWith(reply, "ta", { speechReady: true });
    expect(onProceedToNextQuestion).not.toHaveBeenCalled();
  });

  it("shows measured processing status and lets the candidate retry a truncated response", async () => {
    const user = userEvent.setup();
    let resolvePendingResponse;
    chatWithCyra
      .mockReturnValueOnce(new Promise((resolve) => {
        resolvePendingResponse = resolve;
      }))
      .mockRejectedValueOnce({
        response: { data: { detail: "Cyra's response was cut off before it was complete. Please retry." } },
      })
      .mockResolvedValueOnce({ reply: "Here is the complete explanation." });
    renderInterview();

    const input = screen.getByRole("textbox", { name: "Ask Cyra in chat" });
    const send = screen.getByRole("button", { name: "Send chat message" });
    await user.type(input, "Explain database indexes");
    await user.click(send);
    expect(screen.getByTestId("ivs-interviewer-status")).toHaveTextContent("Cyra is thinking");

    resolvePendingResponse({ reply: "A first response." });
    expect(await screen.findByText("A first response.")).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "Explain again");
    await user.click(send);
    expect(await screen.findByText(/Cyra could not respond: Cyra's response was cut off/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retry message" }));
    expect(await screen.findByText("Here is the complete explanation.")).toBeInTheDocument();
    expect(chatWithCyra).toHaveBeenLastCalledWith(expect.objectContaining({ message: "Explain again" }));
  });

  it("shows an unanswered state on timeout without inventing answer feedback", () => {
    renderInterview({
      isTimeUp: true,
      timeoutNotice: {
        heading: "Time is up — no answer was submitted.",
        detail: "Moving to the next question in 5 seconds.",
      },
    });

    expect(screen.getByTestId("ivs-unanswered-card")).toBeInTheDocument();
    expect(screen.queryByTestId("ivs-teaching-feedback-card")).not.toBeInTheDocument();
    expect(screen.getByTestId("ivs-timeout-countdown")).toHaveTextContent("in 5 seconds");
  });

  it("keeps timeout state visible while an unanswered response is being recorded", () => {
    renderInterview({ isTimeUp: true, loading: true });

    expect(screen.getByTestId("ivs-unanswered-card")).toBeInTheDocument();
    expect(screen.queryByTestId("ivs-evaluating-card")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Saving unanswered response…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Try Again" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ask Cyra to Explain" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Continue to Next Question" })).toBeDisabled();
  });

  it("pauses timeout advancement when the candidate asks Cyra to teach the unanswered question", async () => {
    const user = userEvent.setup();
    const onPauseQuestionTimer = vi.fn();
    chatWithCyra.mockResolvedValue({ reply: "Let's learn the concept together." });
    renderInterview({ isTimeUp: true, onPauseQuestionTimer });

    await user.click(screen.getByRole("button", { name: "Ask Cyra to Explain" }));

    expect(onPauseQuestionTimer).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Let's learn the concept together.")).toBeInTheDocument();
    expect(screen.queryByTestId("ivs-unanswered-card")).not.toBeInTheDocument();
  });

  it("only advances when the candidate explicitly requests the next question", async () => {
    const user = userEvent.setup();
    const onProceedToNextQuestion = vi.fn();
    renderInterview({ onProceedToNextQuestion });

    await user.type(screen.getByRole("textbox", { name: "Ask Cyra in chat" }), "Next question");
    await user.click(screen.getByRole("button", { name: "Send chat message" }));

    expect(onProceedToNextQuestion).toHaveBeenCalledTimes(1);
    expect(chatWithCyra).not.toHaveBeenCalled();
  });
});
