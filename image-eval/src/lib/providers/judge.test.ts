import { describe, it, expect } from "vitest";
import { ZodError } from "zod";
import { APIConnectionError } from "@anthropic-ai/sdk";
import { parseJudgeToolUse, JudgeParseError, isTransientOrParseError } from "./judge";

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
});
