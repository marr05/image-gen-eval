import Anthropic, { APIConnectionError } from "@anthropic-ai/sdk";
import { ZodError } from "zod";
import { buildJudgePrompt } from "../rubric";
import { judgeToolSchema, judgeOutputSchema, JudgeOutput } from "../schema";
import { JUDGE_COST_PER_CALL_USD } from "../cost";
import { retryWithBackoff } from "../concurrency";
import { CreditsExhaustedError, isAnthropicCreditsOrAuthError } from "./errors";

const JUDGE_MODEL = "claude-sonnet-4-6";

// Thrown when a 200 response lacks the forced submit_judgment tool_use block. A
// distinct class (not a bare Error) so the retry predicate can single it out as
// "temp-0 re-call may comply" WITHOUT also treating arbitrary logic bugs as retryable.
export class JudgeParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JudgeParseError";
  }
}

export function parseJudgeToolUse(content: unknown[]): JudgeOutput {
  const block = (content as Array<{ type: string; name?: string; input?: unknown }>).find(
    (b) => b.type === "tool_use" && b.name === "submit_judgment",
  );
  if (!block) throw new JudgeParseError("judge returned no submit_judgment tool_use block");
  return judgeOutputSchema.parse(block.input); // throws ZodError on malformed input
}

// Retry predicate that keys off WHERE the error originated (decided 2026-07-03):
//   - Errors carrying a numeric HTTP `status` came from messages.create() itself
//     (the request was rejected). Verified against @anthropic-ai/sdk: APIError.status
//     is the property (RateLimitError=429, InternalServerError=5xx, BadRequest=400,
//     Authentication=401, PermissionDenied=403). Retry ONLY 429 / 5xx; FAIL FAST on
//     4xx — a re-call cannot fix a bad request or bad key.
//   - Errors with NO numeric status: retry ONLY the known transient / temp-0-self-
//     correcting cases — a network blip (APIConnectionError, whose status is undefined),
//     a schema-invalid 200 body (ZodError), or a missing tool_use block (JudgeParseError,
//     which a temp-0 re-call may comply with). Everything else with no status (a
//     TypeError/ReferenceError — a genuine logic bug) is NOT retried: re-calling can't
//     fix it and would just burn calls.
// parseJudgeToolUse runs INSIDE the retried fn (see judgeImage) so a ZodError/JudgeParseError
// on an otherwise-200 triggers a fresh model call, preserving strict validation.
export function isTransientOrParseError(e: unknown): boolean {
  if (e instanceof CreditsExhaustedError) return false;
  if (isAnthropicCreditsOrAuthError(e)) return false;
  const status = (e as { status?: number })?.status;
  if (typeof status === "number") return status === 429 || status >= 500; // HTTP layer
  if (e instanceof APIConnectionError) return true; // network blip / timeout (status undefined)
  if (e instanceof ZodError) return true; // schema-invalid 200 body; re-call may comply
  if (e instanceof JudgeParseError) return true; // no submit_judgment block; re-call may comply
  return false; // logic bug (TypeError, etc.) — re-calling won't help
}

function mapAnthropicError(e: unknown): never {
  if (e instanceof CreditsExhaustedError) throw e;
  if (isAnthropicCreditsOrAuthError(e)) throw new CreditsExhaustedError();
  throw e;
}

export async function judgeImage(opts: {
  imageB64: string;
  promptText: string;
  customChecks: string[];
}): Promise<{ output: JudgeOutput; latencyMs: number; costUsd: number }> {
  if (!process.env.ANTHROPIC_API_KEY?.trim()) throw new CreditsExhaustedError();

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const started = Date.now();
  // The WHOLE closure is retried, so every attempt is a fresh messages.create() call
  // (not a re-parse of stale bytes). parseJudgeToolUse is inside it so a malformed/
  // invalid response (ZodError/JudgeParseError on a 200) triggers a new model call.
  const output = await retryWithBackoff(
    async () => {
      try {
        const message = await client.messages.create({
          model: JUDGE_MODEL,
          max_tokens: 1024,
          temperature: 0,
          tools: [{ name: "submit_judgment", description: "Submit the structured image judgment.", input_schema: judgeToolSchema as never }],
          tool_choice: { type: "tool", name: "submit_judgment" },
          messages: [
            {
              role: "user",
              content: [
                { type: "image", source: { type: "base64", media_type: "image/png", data: opts.imageB64 } },
                { type: "text", text: buildJudgePrompt(opts.promptText, opts.customChecks) },
              ],
            },
          ],
        });
        return parseJudgeToolUse(message.content as unknown[]);
      } catch (e) {
        // parse errors (Zod/JudgeParseError) must still propagate for retry —
        // only map HTTP credit/auth shapes
        if (e instanceof ZodError || e instanceof JudgeParseError) throw e;
        mapAnthropicError(e);
      }
    },
    { retries: 3, baseMs: 800, isRetryable: isTransientOrParseError },
  );
  return { output, latencyMs: Date.now() - started, costUsd: JUDGE_COST_PER_CALL_USD };
}
