import { describe, expect, it } from "vitest";
import { resolveCodingProblemId } from "./codingProblemId";

describe("resolveCodingProblemId", () => {
  it("resolves only supported canonical IDs and exact titles", () => {
    expect(resolveCodingProblemId({ question_id: "two-sum" })).toBe("two-sum");
    expect(resolveCodingProblemId({ title: "Longest Substring Without Repeating Characters" }))
      .toBe("longest-substring-without-repeating-characters");
    expect(resolveCodingProblemId({ title: "Hash Map – Storing Multiple Indices for Two-Sum Variants" }))
      .toBeNull();
    expect(resolveCodingProblemId({ title: "Sliding Window with Hash Map for At-Most-K-Distinct Elements" }))
      .toBeNull();
  });
});
