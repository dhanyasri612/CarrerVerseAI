import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import CyraChatMessage from "./CyraChatMessage";

describe("CyraChatMessage", () => {
  beforeEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  it("renders Markdown structures and syntax-highlighted code without exposing raw markup", () => {
    const { container } = render(
      <CyraChatMessage
        text={"## Core idea\n\n- First step\n- Second step\n\n| Term | Meaning |\n| --- | --- |\n| Index | Lookup structure |\n\n```python\nprint('ready')\n```"}
      />,
    );

    expect(screen.getByRole("heading", { name: "Core idea" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("First step");
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(container.querySelector("code.language-python .hljs-built_in")).toBeInTheDocument();
    expect(container.textContent).not.toContain("## Core idea");
  });

  it("sanitizes raw HTML and copies fenced code", async () => {
    const { container } = render(
      <CyraChatMessage text={'```javascript\nconsole.log("safe")\n```\n\n<script>window.compromised = true</script>'} />,
    );

    expect(container.querySelector("script")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy code block 1" }));
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('console.log("safe")');
    });
    expect(await screen.findByText("Code copied.")).toBeInTheDocument();
  });

  it("collapses long rendered explanations without truncating Markdown source", () => {
    const longText = `## Detailed answer\n\n${"A readable explanation. ".repeat(50)}`;
    const { container } = render(<CyraChatMessage text={longText} />);

    expect(container.querySelector(".ivs-chat-md-content")).toHaveClass("collapsed");
    fireEvent.click(screen.getByRole("button", { name: "Show detailed explanation" }));
    expect(container.querySelector(".ivs-chat-md-content")).not.toHaveClass("collapsed");
    expect(screen.getByText("Show less")).toBeInTheDocument();
  });
});
