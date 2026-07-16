import { describe, it, expect } from "vitest";
import { DIMENSIONS, DEFAULT_WEIGHTS, buildJudgePrompt } from "./rubric";
import { judgeOutputSchema } from "./schema";

describe("rubric", () => {
  it("defines the three fixed dimensions with band anchors", () => {
    const keys = DIMENSIONS.map((d) => d.key);
    expect(keys).toEqual(["prompt_adherence", "visual_quality", "coherence"]);
    for (const d of DIMENSIONS) {
      expect(d.bands).toMatch(/0.?2/); // mentions the 0-2 band
      expect(d.bands).toMatch(/9.?10/); // mentions the 9-10 band
    }
  });
  it("weights sum to 1", () => {
    const sum = Object.values(DEFAULT_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 6);
  });
  it("embeds the prompt text and custom checks into the judge prompt", () => {
    const p = buildJudgePrompt("a red bicycle", ["frame is red", "two wheels visible"]);
    expect(p).toContain("a red bicycle");
    expect(p).toContain("frame is red");
    expect(p).toContain("two wheels visible");
    expect(p).toContain("0-2"); // band anchoring present
  });
});

describe("judgeOutputSchema", () => {
  it("accepts a well-formed judge response", () => {
    const parsed = judgeOutputSchema.parse({
      dimension_scores: { prompt_adherence: 8, visual_quality: 7, coherence: 9 },
      custom_check_results: [{ criterion: "frame is red", pass: true, note: "clearly red" }],
      rationale: "Matches the prompt well.",
    });
    expect(parsed.dimension_scores.prompt_adherence).toBe(8);
  });
  it("rejects scores out of range", () => {
    expect(() => judgeOutputSchema.parse({
      dimension_scores: { prompt_adherence: 11, visual_quality: 7, coherence: 9 },
      custom_check_results: [], rationale: "x",
    })).toThrow();
  });
});
