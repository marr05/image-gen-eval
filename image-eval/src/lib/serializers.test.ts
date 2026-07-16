import { describe, it, expect } from "vitest";
import { serializeRun } from "./serializers";

// A minimal run row shaped like what Prisma returns to the run-detail route.
function runRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "run-1",
    status: "completed",
    sampleCount: 5,
    meanScore: 7.2,
    ciLower: 6.5,
    ciUpper: 7.9,
    verdict: null as string | null,
    verdictMeanDiff: null as number | null,
    verdictCiLower: null as number | null,
    verdictCiUpper: null as number | null,
    totalCostUsd: null as number | null,
    customCheckDelta: null as string | null,
    samples: [] as Array<{ dimensionScores: string; customCheckResults: string }>,
    ...overrides,
  };
}

describe("serializeRun (canonical outbound run shape)", () => {
  it("null image cost stays null — not 0, not absent", () => {
    const out = serializeRun(runRow({ totalCostUsd: null }));
    expect(out.totalCostUsd).toBeNull();
    expect(out.totalCostUsd).not.toBe(0);
    expect("totalCostUsd" in out).toBe(true); // present, explicitly null (distinguishable from "unset")
  });

  it("null verdict stays null — never defaulted to \"inconclusive\"", () => {
    const out = serializeRun(runRow({ verdict: null }));
    expect(out.verdict).toBeNull();
    expect(out.verdict).not.toBe("inconclusive");
  });

  it("the three real verdict states pass through distinct", () => {
    expect(serializeRun(runRow({ verdict: "pass" })).verdict).toBe("pass");
    expect(serializeRun(runRow({ verdict: "regression" })).verdict).toBe("regression");
    expect(serializeRun(runRow({ verdict: "inconclusive" })).verdict).toBe("inconclusive");
  });

  it("parses customCheckDelta from JSON (or null when absent, not \"{}\")", () => {
    expect(serializeRun(runRow({ customCheckDelta: null })).customCheckDelta).toBeNull();
    const delta = { total: 2, baselineFailing: 0, candidateFailing: 1, newlyFailing: ["warm light"], regressed: true };
    const out = serializeRun(runRow({ customCheckDelta: JSON.stringify(delta) }));
    expect(out.customCheckDelta).toEqual(delta);
  });

  it("passes error through for failed runs", () => {
    expect(serializeRun(runRow({ status: "failed", error: "credits_exhausted" })).error).toBe("credits_exhausted");
  });

  it("parses each sample's JSON-string columns into objects", () => {
    const out = serializeRun(runRow({
      samples: [{ dimensionScores: JSON.stringify({ prompt_adherence: 8 }), customCheckResults: JSON.stringify([{ criterion: "c", pass: true, note: "" }]) }],
    }));
    expect(out.samples[0].dimensionScores).toEqual({ prompt_adherence: 8 });
    expect(out.samples[0].customCheckResults[0].pass).toBe(true);
  });
});
