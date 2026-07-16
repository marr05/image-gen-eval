import { describe, it, expect } from "vitest";
import { mean, bootstrapMeanCI, bootstrapDiffCI } from "./bootstrap";
import { mulberry32 } from "../rng";

describe("mean", () => {
  it("computes arithmetic mean", () => { expect(mean([2, 4, 6])).toBe(4); });
});

describe("bootstrapMeanCI", () => {
  it("brackets the sample mean and is reproducible with a seeded rng", () => {
    const xs = [7, 8, 6, 9, 7];
    const ci = bootstrapMeanCI(xs, { iterations: 2000, rng: mulberry32(42) });
    expect(ci.lower).toBeLessThanOrEqual(mean(xs));
    expect(ci.upper).toBeGreaterThanOrEqual(mean(xs));
    const ci2 = bootstrapMeanCI(xs, { iterations: 2000, rng: mulberry32(42) });
    expect(ci2.lower).toBeCloseTo(ci.lower, 10);
    expect(ci2.upper).toBeCloseTo(ci.upper, 10);
  });
  it("gives a near-zero-width CI for identical values", () => {
    const ci = bootstrapMeanCI([5, 5, 5, 5, 5], { iterations: 500, rng: mulberry32(1) });
    expect(ci.upper - ci.lower).toBeCloseTo(0, 6);
  });
});

describe("bootstrapDiffCI", () => {
  it("finds a clearly negative difference when candidate is much worse", () => {
    const baseline = [9, 9, 8, 9, 9];
    const candidate = [4, 5, 4, 3, 5];
    const { meanDiff, ci } = bootstrapDiffCI(baseline, candidate, { iterations: 3000, rng: mulberry32(7) });
    expect(meanDiff).toBeLessThan(0);
    expect(ci.upper).toBeLessThan(0); // entirely below zero => significant
  });
  it("straddles zero when the two groups overlap heavily", () => {
    const baseline = [7, 8, 6, 7, 8];
    const candidate = [7, 6, 8, 7, 7];
    const { ci } = bootstrapDiffCI(baseline, candidate, { iterations: 3000, rng: mulberry32(3) });
    expect(ci.lower).toBeLessThan(0);
    expect(ci.upper).toBeGreaterThan(0);
  });
});
