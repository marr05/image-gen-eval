import { describe, it, expect } from "vitest";
import { compositeScore } from "./composite";

describe("compositeScore", () => {
  it("weights dimensions and normalizes by weight sum", () => {
    const s = compositeScore({ a: 10, b: 0 }, { a: 0.5, b: 0.5 });
    expect(s).toBeCloseTo(5, 6);
  });
  it("handles unnormalized weights", () => {
    const s = compositeScore({ a: 8, b: 6 }, { a: 3, b: 1 });
    expect(s).toBeCloseTo((8 * 3 + 6 * 1) / 4, 6);
  });
  it("ignores dimensions with no weight", () => {
    const s = compositeScore({ a: 10, extra: 0 }, { a: 1 });
    expect(s).toBeCloseTo(10, 6);
  });
});
