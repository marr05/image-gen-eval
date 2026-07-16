import { describe, it, expect } from "vitest";
import { computeVerdict } from "./verdict";
import { mulberry32 } from "../rng";

const opts = { iterations: 4000, effectThreshold: 1.0, rng: mulberry32(11) };

describe("computeVerdict", () => {
  it("flags a regression: big drop AND diff CI excludes zero", () => {
    const v = computeVerdict([9, 9, 8, 9, 9], [4, 5, 4, 3, 5], { ...opts, rng: mulberry32(11) });
    expect(v.label).toBe("regression");
    expect(v.meanDiff).toBeLessThan(0);
    expect(v.diffCI.upper).toBeLessThan(0);
  });
  it("passes when scores are statistically indistinguishable", () => {
    const v = computeVerdict([7, 8, 6, 7, 8], [7, 6, 8, 7, 7], { ...opts, rng: mulberry32(11) });
    expect(v.label).toBe("pass");
  });
  it("passes on a clear improvement", () => {
    const v = computeVerdict([5, 5, 4, 5, 6], [9, 9, 8, 9, 9], { ...opts, rng: mulberry32(11) });
    expect(v.label).toBe("pass");
    expect(v.meanDiff).toBeGreaterThan(0);
  });
  it("is inconclusive: big point drop but CI still crosses zero (high variance)", () => {
    const v = computeVerdict([9, 5, 8, 4, 9], [7, 3, 8, 2, 4], { ...opts, rng: mulberry32(11) });
    expect(v.label).toBe("inconclusive");
  });
  it("passes when the drop is statistically real but below the effect-size threshold", () => {
    // ~0.5pt drop, tight -> CI may exclude zero but drop < 1.0 => not a meaningful regression
    const v = computeVerdict([8, 8, 8, 8, 8], [7.5, 7.5, 7.5, 7.5, 7.5], { ...opts, rng: mulberry32(11) });
    expect(v.label).toBe("pass");
  });
});
