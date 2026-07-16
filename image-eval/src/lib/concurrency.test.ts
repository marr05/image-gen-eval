import { describe, it, expect } from "vitest";
import { mapWithConcurrency, retryWithBackoff } from "./concurrency";

describe("mapWithConcurrency", () => {
  it("preserves order and never exceeds the limit", async () => {
    let active = 0, maxActive = 0;
    const items = [1, 2, 3, 4, 5, 6];
    const out = await mapWithConcurrency(items, 2, async (n) => {
      active++; maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 5));
      active--; return n * 10;
    });
    expect(out).toEqual([10, 20, 30, 40, 50, 60]);
    expect(maxActive).toBeLessThanOrEqual(2);
  });
});

describe("retryWithBackoff", () => {
  it("retries retryable errors then succeeds", async () => {
    let calls = 0;
    const result = await retryWithBackoff(
      async () => { calls++; if (calls < 3) throw new Error("429"); return "ok"; },
      { retries: 3, baseMs: 1, isRetryable: () => true, sleep: async () => {} },
    );
    expect(result).toBe("ok");
    expect(calls).toBe(3);
  });
  it("gives up after retries on persistent failure", async () => {
    let calls = 0;
    await expect(retryWithBackoff(
      async () => { calls++; throw new Error("boom"); },
      { retries: 2, baseMs: 1, isRetryable: () => true, sleep: async () => {} },
    )).rejects.toThrow("boom");
    expect(calls).toBe(3); // initial + 2 retries
  });

  it("applies injectable jitter to the backoff delay (no lockstep thundering herd)", async () => {
    const delays: number[] = [];
    await expect(retryWithBackoff(
      async () => { throw new Error("429"); },
      {
        retries: 2, baseMs: 100, isRetryable: () => true,
        random: () => 0.5,                       // seeded => jitter multiplier = 0.5 + 0.5*0.5 = 0.75
        sleep: async (ms) => { delays.push(ms); },
      },
    )).rejects.toThrow("429");
    // 3 attempts => 2 backoffs. delay = baseMs * 2^attempt * 0.75
    expect(delays).toEqual([100 * 1 * 0.75, 100 * 2 * 0.75]); // [75, 150]
  });

  it("varies delay with the random draw (jitter actually depends on random)", async () => {
    const draws = [0, 1];                         // min-jitter then max-jitter
    let i = 0;
    const delays: number[] = [];
    await expect(retryWithBackoff(
      async () => { throw new Error("429"); },
      {
        retries: 2, baseMs: 100, isRetryable: () => true,
        random: () => draws[i++],
        sleep: async (ms) => { delays.push(ms); },
      },
    )).rejects.toThrow("429");
    // attempt0: 100*1*(0.5+0*0.5)=50 ; attempt1: 100*2*(0.5+1*0.5)=200
    expect(delays).toEqual([50, 200]);
  });
});
