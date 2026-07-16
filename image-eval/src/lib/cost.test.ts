import { describe, it, expect } from "vitest";
import { estimateRunCost, imageCost } from "./cost";

describe("cost", () => {
  it("estimates N images + N judge calls for a mapped model", () => {
    const est = estimateRunCost(5, "gpt-image-1");
    expect(est.known).toBe(true);
    if (est.known) {
      expect(est.imageUsd).toBeCloseTo((imageCost("gpt-image-1") ?? 0) * 5, 6);
      expect(est.totalUsd).toBeCloseTo(est.imageUsd + est.judgeUsd, 6);
      expect(est.judgeUsd).toBeGreaterThan(0);
    }
  });

  it("returns null for an unmapped model (no fabricated price)", () => {
    expect(imageCost("some-unknown-model")).toBeNull();
  });

  it("marks the estimate unknown for an unmapped model, keeping the judge portion", () => {
    const est = estimateRunCost(5, "some-unknown-model");
    expect(est.known).toBe(false);
    expect(est.judgeUsd).toBeCloseTo(0.01 * 5, 6);
    // No fabricated total on an unknown estimate.
    expect((est as { totalUsd?: number }).totalUsd).toBeUndefined();
  });
});
