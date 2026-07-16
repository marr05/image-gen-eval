import { describe, it, expect } from "vitest";
import {
  CREDITS_EXHAUSTED_CODE,
  CreditsExhaustedError,
  isOpenAICreditsOrAuthError,
  isAnthropicCreditsOrAuthError,
} from "./errors";

describe("CreditsExhaustedError", () => {
  it("defaults message to the stable persistence code", () => {
    const e = new CreditsExhaustedError();
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe("CreditsExhaustedError");
    expect(e.message).toBe(CREDITS_EXHAUSTED_CODE);
    expect(CREDITS_EXHAUSTED_CODE).toBe("credits_exhausted");
  });
});

describe("isOpenAICreditsOrAuthError", () => {
  it("detects insufficient_quota 429 and 401", () => {
    expect(isOpenAICreditsOrAuthError({ status: 429, code: "insufficient_quota" })).toBe(true);
    expect(isOpenAICreditsOrAuthError({ status: 401, code: "invalid_api_key" })).toBe(true);
  });
  it("does NOT treat rate_limit_exceeded 429 or other errors as credits", () => {
    expect(isOpenAICreditsOrAuthError({ status: 429, code: "rate_limit_exceeded" })).toBe(false);
    expect(isOpenAICreditsOrAuthError({ status: 500 })).toBe(false);
    expect(isOpenAICreditsOrAuthError({ status: 400 })).toBe(false);
  });
});

describe("isAnthropicCreditsOrAuthError", () => {
  it("detects credit-balance 400 and 401", () => {
    expect(
      isAnthropicCreditsOrAuthError({
        status: 400,
        message: "Your credit balance is too low to access the Anthropic API.",
      }),
    ).toBe(true);
    expect(isAnthropicCreditsOrAuthError(Object.assign(new Error("auth"), { status: 401 }))).toBe(true);
  });
  it("does NOT treat unrelated 400s or rate limits as credits", () => {
    expect(isAnthropicCreditsOrAuthError({ status: 400, message: "invalid request" })).toBe(false);
    expect(isAnthropicCreditsOrAuthError({ status: 429 })).toBe(false);
  });
});
