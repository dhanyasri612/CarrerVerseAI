import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import SpeechSectionPlayer from "./SpeechSectionPlayer";

describe("SpeechSectionPlayer", () => {
  const segments = [
    { title: "Simple explanation", speechText: "A hash map stores key and value pairs." },
    { title: "Practical example", speechText: "Use a hash map to remember values already seen." },
  ];

  it("plays and highlights one section at a time with pause, resume, replay, and stop controls", () => {
    const onSpeak = vi.fn();
    const onPause = vi.fn();
    const onResume = vi.fn();
    const onStop = vi.fn();
    const { rerender } = render(
      <SpeechSectionPlayer
        segments={segments}
        language="en"
        onSpeak={onSpeak}
        onPause={onPause}
        onResume={onResume}
        onStop={onStop}
        isSpeaking
      />,
    );

    expect(screen.getByText(/Speaking section 1 of 2: Simple explanation/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pause speaking" }));
    expect(onPause).toHaveBeenCalledOnce();

    rerender(
      <SpeechSectionPlayer
        segments={segments}
        language="en"
        onSpeak={onSpeak}
        onPause={onPause}
        onResume={onResume}
        onStop={onStop}
        isSpeaking
        isPaused
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Resume speaking" }));
    expect(onResume).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: /Continue to next section/ }));
    expect(onSpeak).toHaveBeenLastCalledWith(
      "Use a hash map to remember values already seen.",
      "en",
      { speechReady: true },
    );
    expect(screen.getByText(/Speaking section 2 of 2: Practical example/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Repeat explanation" }));
    expect(onSpeak).toHaveBeenLastCalledWith(
      "A hash map stores key and value pairs.",
      "en",
      { speechReady: true },
    );
    fireEvent.click(screen.getByRole("button", { name: "Stop speaking" }));
    expect(onStop).toHaveBeenCalledOnce();
  });

  it("starts only the first section when a new teaching response arrives", async () => {
    const onSpeak = vi.fn();
    render(
      <SpeechSectionPlayer
        segments={segments}
        language="en"
        onSpeak={onSpeak}
        playRequest={1}
      />,
    );

    await waitFor(() => {
      expect(onSpeak).toHaveBeenCalledWith(
        "A hash map stores key and value pairs.",
        "en",
        { speechReady: true },
      );
    });
    expect(onSpeak).toHaveBeenCalledOnce();
    expect(screen.getByText("Press Play to hear this section.")).toBeInTheDocument();
  });
});
