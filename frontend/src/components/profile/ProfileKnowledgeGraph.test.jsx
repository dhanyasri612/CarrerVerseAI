import { fireEvent, render, screen } from "@testing-library/react";
import ProfileKnowledgeGraph from "./ProfileKnowledgeGraph";

describe("ProfileKnowledgeGraph", () => {
  it("uses profile skills when graph data is unavailable", () => {
    render(
      <ProfileKnowledgeGraph
        graphData={null}
        skills={[{ name: "Python" }, { name: "FastAPI" }]}
        error="The graph service is unavailable."
      />,
    );

    expect(screen.getByText(/Showing 3 of 3 entities and 2 of 2 relationships/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Showing available profile skills.");
  });

  it("keeps the initial graph readable while preserving access to every node", () => {
    const skills = Array.from({ length: 20 }, (_, index) => ({
      id: `skill:${index}`,
      type: "Skill",
      name: `Skill ${index}`,
      properties: {},
    }));
    const concepts = Array.from({ length: 20 }, (_, index) => ({
      id: `concept:${index}`,
      type: "Concept",
      name: `Concept ${index}`,
      properties: {},
    }));
    const graphData = {
      nodes: [{ id: "candidate:1", type: "Candidate", name: "Candidate", properties: {} }, ...skills, ...concepts],
      edges: [
        ...skills.map((skill) => ({
          source: "candidate:1",
          target: skill.id,
          type: "HAS_SKILL",
        })),
        ...concepts.map((concept, index) => ({
          source: concept.id,
          target: skills[index].id,
          type: "DEMONSTRATES",
        })),
      ],
    };

    render(<ProfileKnowledgeGraph graphData={graphData} />);

    expect(screen.getByText(/Showing 21 of 41 entities and 20 of 40 relationships/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show All (41)" }));
    expect(screen.getByText(/Showing 41 of 41 entities and 40 of 40 relationships/)).toBeInTheDocument();
  });

  it("enables canvas panning after the graph appears following loading", async () => {
    const graphData = {
      nodes: [
        { id: "candidate:1", type: "Candidate", name: "Candidate", properties: {} },
        { id: "skill:python", type: "Skill", name: "Python", properties: {} },
      ],
      edges: [{ source: "candidate:1", target: "skill:python", type: "HAS_SKILL" }],
    };
    const props = { graphData, skills: [], loading: true };
    const { rerender } = render(<ProfileKnowledgeGraph {...props} graphData={null} />);

    rerender(<ProfileKnowledgeGraph {...props} loading={false} />);
    const svg = screen.getByTestId("kg-svg-canvas");

    expect(svg.__on?.some((listener) => listener.type === "mousedown")).toBe(true);
  });
});
