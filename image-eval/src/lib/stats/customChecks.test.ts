import { describe, it, expect } from "vitest";
import { aggregateCheckPassRates, customCheckDelta } from "./customChecks";

describe("aggregateCheckPassRates", () => {
  it("computes pass rate per criterion across samples", () => {
    const rates = aggregateCheckPassRates([
      [{ criterion: "text legible", pass: true, note: "" }, { criterion: "logo centered", pass: false, note: "" }],
      [{ criterion: "text legible", pass: true, note: "" }, { criterion: "logo centered", pass: true, note: "" }],
    ]);
    expect(rates["text legible"]).toBeCloseTo(1.0);
    expect(rates["logo centered"]).toBeCloseTo(0.5);
  });
});

describe("customCheckDelta", () => {
  it("flags a check that regressed from passing to failing", () => {
    const baseline = { "text legible": 1.0, "logo centered": 1.0 };
    const candidate = { "text legible": 1.0, "logo centered": 0.2 };
    const d = customCheckDelta(baseline, candidate);
    expect(d.regressed).toBe(true);
    expect(d.newlyFailing).toContain("logo centered");
    expect(d.candidateFailing).toBe(1);
    expect(d.baselineFailing).toBe(0);
  });
  it("does not flag when nothing regressed", () => {
    const d = customCheckDelta({ a: 1.0 }, { a: 1.0 });
    expect(d.regressed).toBe(false);
  });
});
