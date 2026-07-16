import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { CreditsExhaustedError } from "./errors";

// Import after we will export isRetryable from image.ts
import { isRetryable, generateImage } from "./image";

describe("isRetryable (image)", () => {
  it("retries real rate-limit 429 and 5xx", () => {
    expect(isRetryable({ status: 429, code: "rate_limit_exceeded" })).toBe(true);
    expect(isRetryable({ status: 503 })).toBe(true);
  });
  it("does NOT retry insufficient_quota, 401, or CreditsExhaustedError", () => {
    expect(isRetryable({ status: 429, code: "insufficient_quota" })).toBe(false);
    expect(isRetryable({ status: 401 })).toBe(false);
    expect(isRetryable(new CreditsExhaustedError())).toBe(false);
  });
});

describe("generateImage missing key", () => {
  const prev = process.env.OPENAI_API_KEY;
  beforeEach(() => {
    delete process.env.OPENAI_API_KEY;
  });
  afterEach(() => {
    if (prev === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prev;
  });
  it("throws CreditsExhaustedError without calling the SDK when key is missing", async () => {
    await expect(
      generateImage({ prompt: "x", model: "gpt-image-1", size: "1024x1024", quality: "medium" }),
    ).rejects.toBeInstanceOf(CreditsExhaustedError);
  });
});
