import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { ZodError } from "zod";
import { APIConnectionError } from "@anthropic-ai/sdk";
import { CreditsExhaustedError } from "./errors";
import { parseJudgeToolUse, JudgeParseError, isTransientOrParseError, judgeImage } from "./judge";

describe("parseJudgeToolUse", () => {
  it("extracts and validates the tool input from Anthropic content blocks", () => {
    const content = [
      { type: "text", text: "Here is my judgment" },
      {
        type: "tool_use",
        name: "submit_judgment",
        input: {
          dimension_scores: { prompt_adherence: 8, visual_quality: 7, coherence: 9 },
          custom_check_results: [{ criterion: "red frame", pass: true, note: "clearly red" }],
          rationale: "Good adherence.",
        },
      },
    ];
    const out = parseJudgeToolUse(content);
    expect(out.dimension_scores.coherence).toBe(9);
    expect(out.custom_check_results[0].pass).toBe(true);
  });
  it("throws JudgeParseError when no tool_use block is present", () => {
    expect(() => parseJudgeToolUse([{ type: "text", text: "nope" }])).toThrow(JudgeParseError);
  });
  it("throws ZodError when the tool input is malformed", () => {
    const content = [{ type: "tool_use", name: "submit_judgment", input: { dimension_scores: { prompt_adherence: 99 } } }];
    expect(() => parseJudgeToolUse(content)).toThrow(ZodError);
  });
});

describe("isTransientOrParseError", () => {
  it("retries 429 and 5xx from the HTTP layer, fails fast on 4xx", () => {
    expect(isTransientOrParseError({ status: 429 })).toBe(true);
    expect(isTransientOrParseError({ status: 503 })).toBe(true);
    expect(isTransientOrParseError({ status: 400 })).toBe(false);
    expect(isTransientOrParseError({ status: 401 })).toBe(false);
    expect(isTransientOrParseError({ status: 403 })).toBe(false);
  });
  it("retries temp-0-self-correcting parse failures on a 200", () => {
    expect(isTransientOrParseError(new JudgeParseError("no block"))).toBe(true);
    // a real ZodError as thrown by judgeOutputSchema.parse on bad input
    let zodErr: unknown;
    try {
      parseJudgeToolUse([{ type: "tool_use", name: "submit_judgment", input: { dimension_scores: { prompt_adherence: 99 } } }]);
    } catch (e) {
      zodErr = e;
    }
    expect(zodErr).toBeInstanceOf(ZodError);
    expect(isTransientOrParseError(zodErr)).toBe(true);
  });
  it("retries a network blip (APIConnectionError, undefined status)", () => {
    expect(isTransientOrParseError(new APIConnectionError({ message: "socket hang up" }))).toBe(true);
  });
  it("does NOT retry a genuine logic bug (TypeError has no status)", () => {
    expect(isTransientOrParseError(new TypeError("cannot read property of undefined"))).toBe(false);
    expect(isTransientOrParseError(new Error("some unexpected error"))).toBe(false);
  });
  it("does NOT retry CreditsExhaustedError or Anthropic credit-balance 400", () => {
    expect(isTransientOrParseError(new CreditsExhaustedError())).toBe(false);
    expect(
      isTransientOrParseError({
        status: 400,
        message: "Your credit balance is too low to access the Anthropic API.",
      }),
    ).toBe(false);
    expect(isTransientOrParseError({ status: 401 })).toBe(false);
  });
});

describe("judgeImage missing key", () => {
  const prev = process.env.ANTHROPIC_API_KEY;
  beforeEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
  });
  afterEach(() => {
    if (prev === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = prev;
  });
  it("throws CreditsExhaustedError when key is missing", async () => {
    await expect(
      judgeImage({ imageB64: "AAAA", promptText: "x", customChecks: [] }),
    ).rejects.toBeInstanceOf(CreditsExhaustedError);
  });
});
