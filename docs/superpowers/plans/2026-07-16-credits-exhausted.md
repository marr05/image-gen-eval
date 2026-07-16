# Credits Exhausted Elegant Failure — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When OpenAI/Anthropic credits are exhausted (or API keys are missing/invalid), fail live runs immediately with a stable `credits_exhausted` code and a clear UI banner, without retrying or wasting further provider calls; seed demo data stays unaffected.

**Architecture:** Introduce a shared `CreditsExhaustedError` thrown from image/judge adapters (missing key, insufficient quota, Anthropic credit-balance 400, 401). Retry predicates exclude it. `executeRun` rethrows on first hit to short-circuit remaining samples and persists `Run.error = "credits_exhausted"`. Run detail UI branches on that code for the friendly banner.

**Tech Stack:** Next.js 15, TypeScript, Vitest, Prisma/SQLite, OpenAI SDK, Anthropic SDK

**Spec:** `docs/superpowers/specs/2026-07-16-credits-exhausted-design.md`

## Global Constraints

- Persist via `status: "failed"` + `Run.error === "credits_exhausted"` — no schema migration
- Same user-facing banner for missing/invalid keys and true credit exhaustion
- True rate-limit 429 (`rate_limit_exceeded` / non-quota) stays retryable
- Banner copy (verbatim): `API credits are currently used up. The seeded demo below still works. Add your own keys locally to run live.`
- Do not change seed path / committed seed images
- Work inside `image-eval/` (tests: `npm test` from that directory)
- TDD: failing test → implement → pass → commit per task

## File Structure

| File | Responsibility |
|------|----------------|
| Create: `image-eval/src/lib/providers/errors.ts` | `CreditsExhaustedError`, `CREDITS_EXHAUSTED_CODE`, OpenAI/Anthropic classify helpers |
| Create: `image-eval/src/lib/providers/errors.test.ts` | Unit tests for classify helpers + error class |
| Modify: `image-eval/src/lib/providers/image.ts` | Missing-key preflight, map quota/401 → `CreditsExhaustedError`, export `isRetryable` |
| Create: `image-eval/src/lib/providers/image.test.ts` | Retry predicate + mapping tests for OpenAI |
| Modify: `image-eval/src/lib/providers/judge.ts` | Missing-key preflight, map credit/401 → `CreditsExhaustedError`, update retry predicate |
| Modify: `image-eval/src/lib/providers/judge.test.ts` | Extend retry / mapping tests |
| Modify: `image-eval/src/lib/runner.ts` | Rethrow credits errors; persist stable code |
| Modify: `image-eval/src/lib/runner.test.ts` | Short-circuit + persistence test |
| Modify: `image-eval/src/lib/types.ts` | Add optional `error` on `RunDTO` |
| Modify: `image-eval/src/app/runs/[id]/RunDetailClient.tsx` | Credits banner vs generic failed |

---

### Task 1: Shared `CreditsExhaustedError` + classify helpers

**Files:**
- Create: `image-eval/src/lib/providers/errors.ts`
- Create: `image-eval/src/lib/providers/errors.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `CREDITS_EXHAUSTED_CODE: "credits_exhausted"`
  - `class CreditsExhaustedError extends Error` (default `message` = `CREDITS_EXHAUSTED_CODE`, `name` = `"CreditsExhaustedError"`)
  - `isOpenAICreditsOrAuthError(e: unknown): boolean`
  - `isAnthropicCreditsOrAuthError(e: unknown): boolean`

- [ ] **Step 1: Write the failing tests**

Create `image-eval/src/lib/providers/errors.test.ts`:

```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run (from `image-eval/`):

```bash
npm test -- src/lib/providers/errors.test.ts
```

Expected: FAIL — cannot find module `./errors` (or similar).

- [ ] **Step 3: Implement `errors.ts`**

Create `image-eval/src/lib/providers/errors.ts`:

```ts
export const CREDITS_EXHAUSTED_CODE = "credits_exhausted";

export class CreditsExhaustedError extends Error {
  constructor(message = CREDITS_EXHAUSTED_CODE) {
    super(message);
    this.name = "CreditsExhaustedError";
  }
}

export function isOpenAICreditsOrAuthError(e: unknown): boolean {
  const status = (e as { status?: number })?.status;
  const code = (e as { code?: string })?.code;
  if (status === 401) return true;
  if (status === 429 && code === "insufficient_quota") return true;
  return false;
}

export function isAnthropicCreditsOrAuthError(e: unknown): boolean {
  const status = (e as { status?: number })?.status;
  const message =
    e instanceof Error
      ? e.message
      : String((e as { message?: string })?.message ?? "");
  if (status === 401) return true;
  if (status === 400 && /credit balance is too low/i.test(message)) return true;
  return false;
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test -- src/lib/providers/errors.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add image-eval/src/lib/providers/errors.ts image-eval/src/lib/providers/errors.test.ts
git commit -m "$(cat <<'EOF'
Add CreditsExhaustedError and provider credit/auth classifiers.

EOF
)"
```

---

### Task 2: OpenAI image adapter — fail-fast, no retry on quota

**Files:**
- Modify: `image-eval/src/lib/providers/image.ts`
- Create: `image-eval/src/lib/providers/image.test.ts`

**Interfaces:**
- Consumes: `CreditsExhaustedError`, `isOpenAICreditsOrAuthError` from `./errors`
- Produces:
  - exported `isRetryable(e: unknown): boolean` — false for `CreditsExhaustedError` and OpenAI credits/auth shapes; true for other 429 and 5xx
  - `generateImage` throws `CreditsExhaustedError` when key missing/empty, or when the SDK error is credits/auth (after mapping inside the retried call)

- [ ] **Step 1: Write the failing tests**

Create `image-eval/src/lib/providers/image.test.ts`:

```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm test -- src/lib/providers/image.test.ts
```

Expected: FAIL — `isRetryable` not exported and/or missing-key behavior not implemented.

- [ ] **Step 3: Implement image adapter changes**

Update `image-eval/src/lib/providers/image.ts` to match this shape (preserve existing comments about response format / cost nullability):

```ts
import OpenAI from "openai";
import { imageCost } from "../cost";
import { retryWithBackoff } from "../concurrency";
import { CreditsExhaustedError, isOpenAICreditsOrAuthError } from "./errors";

export function isRetryable(e: unknown): boolean {
  if (e instanceof CreditsExhaustedError) return false;
  if (isOpenAICreditsOrAuthError(e)) return false;
  const status = (e as { status?: number })?.status;
  return status === 429 || (typeof status === "number" && status >= 500);
}

function mapOpenAIError(e: unknown): never {
  if (e instanceof CreditsExhaustedError) throw e;
  if (isOpenAICreditsOrAuthError(e)) throw new CreditsExhaustedError();
  throw e;
}

export async function generateImage(opts: {
  prompt: string;
  model: string;
  size: string;
  quality: string;
  seed?: number;
}): Promise<{ b64: string; latencyMs: number; costUsd: number | null }> {
  if (!process.env.OPENAI_API_KEY?.trim()) throw new CreditsExhaustedError();

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const started = Date.now();
  const res = await retryWithBackoff(
    async () => {
      try {
        return await client.images.generate({
          model: opts.model,
          prompt: opts.prompt,
          size: opts.size as never,
          n: 1,
          output_format: "png" as never,
        });
      } catch (e) {
        mapOpenAIError(e);
      }
    },
    { retries: 3, baseMs: 1000, isRetryable },
  );
  const b64 = res.data?.[0]?.b64_json;
  if (!b64) throw new Error("image provider returned no b64 data");
  return { b64, latencyMs: Date.now() - started, costUsd: imageCost(opts.model) };
}
```

Keep the existing long comment block about `output_format` / PNG / cost nullability when editing — do not delete project history comments; only insert the credits logic around them.

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test -- src/lib/providers/image.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add image-eval/src/lib/providers/image.ts image-eval/src/lib/providers/image.test.ts
git commit -m "$(cat <<'EOF'
Fail fast on OpenAI credit exhaustion and missing keys.

EOF
)"
```

---

### Task 3: Anthropic judge adapter — fail-fast on credit balance / auth

**Files:**
- Modify: `image-eval/src/lib/providers/judge.ts`
- Modify: `image-eval/src/lib/providers/judge.test.ts`

**Interfaces:**
- Consumes: `CreditsExhaustedError`, `isAnthropicCreditsOrAuthError` from `./errors`
- Produces:
  - `isTransientOrParseError` returns false for `CreditsExhaustedError` and Anthropic credits/auth shapes
  - `judgeImage` throws `CreditsExhaustedError` when key missing/empty or after mapping SDK errors

- [ ] **Step 1: Write the failing tests**

Add to `image-eval/src/lib/providers/judge.test.ts` (keep existing tests; extend imports):

```ts
import { CreditsExhaustedError } from "./errors";
import { parseJudgeToolUse, JudgeParseError, isTransientOrParseError, judgeImage } from "./judge";

// inside describe("isTransientOrParseError"):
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
```

Add `beforeEach` / `afterEach` to the vitest import at the top of the file.

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm test -- src/lib/providers/judge.test.ts
```

Expected: FAIL on the new cases (predicate still true for nothing-credits-specific if only status 400 already false — the missing-key and `CreditsExhaustedError` / credit-message cases should drive the failure; if 400 already returns false, the `CreditsExhaustedError` instance case and missing-key test are the failing ones).

- [ ] **Step 3: Implement judge adapter changes**

In `judge.ts`:

1. Import `CreditsExhaustedError`, `isAnthropicCreditsOrAuthError` from `./errors`.
2. Update `isTransientOrParseError` at the top:

```ts
export function isTransientOrParseError(e: unknown): boolean {
  if (e instanceof CreditsExhaustedError) return false;
  if (isAnthropicCreditsOrAuthError(e)) return false;
  const status = (e as { status?: number })?.status;
  if (typeof status === "number") return status === 429 || status >= 500;
  if (e instanceof APIConnectionError) return true;
  if (e instanceof ZodError) return true;
  if (e instanceof JudgeParseError) return true;
  return false;
}
```

3. Add mapper + preflight in `judgeImage`:

```ts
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
  const output = await retryWithBackoff(
    async () => {
      try {
        const message = await client.messages.create({
          // ... existing create args unchanged ...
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
```

Keep the existing `messages.create` body and comments intact; only wrap with try/catch + key preflight.

**Important:** Anthropic SDK errors are typically `Error` subclasses with `.status` and `.message`. `isAnthropicCreditsOrAuthError` must read `message` from both plain objects (tests) and real `Error` instances — already handled in Task 1.

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test -- src/lib/providers/judge.test.ts
```

Expected: PASS (all existing + new)

- [ ] **Step 5: Commit**

```bash
git add image-eval/src/lib/providers/judge.ts image-eval/src/lib/providers/judge.test.ts
git commit -m "$(cat <<'EOF'
Fail fast on Anthropic credit exhaustion and missing keys.

EOF
)"
```

---

### Task 4: Runner short-circuit + persist `credits_exhausted`

**Files:**
- Modify: `image-eval/src/lib/runner.ts`
- Modify: `image-eval/src/lib/runner.test.ts`

**Interfaces:**
- Consumes: `CreditsExhaustedError`, `CREDITS_EXHAUSTED_CODE` from `./providers/errors`
- Produces: `executeRun` rethrows `CreditsExhaustedError` from the per-sample worker; outer catch writes `error: CREDITS_EXHAUSTED_CODE` when `e instanceof CreditsExhaustedError`

- [ ] **Step 1: Write the failing test**

Add to `image-eval/src/lib/runner.test.ts`:

```ts
import { CreditsExhaustedError, CREDITS_EXHAUSTED_CODE } from "./providers/errors";

it("short-circuits the run and persists credits_exhausted when image gen is out of credits", async () => {
  const prompt = await makePromptWithBaselineRun();
  const version = await db.promptVersion.findFirstOrThrow({ where: { promptId: prompt.id } });
  const run = await db.run.create({ data: { versionId: version.id, sampleCount: 5, status: "pending" } });

  const deps = {
    generateImage: vi.fn(async () => {
      throw new CreditsExhaustedError();
    }),
    saveImage: vi.fn(async () => "/generated/runs/x.png"),
    judgeImage: vi.fn(async () => {
      throw new Error("judge should not be called");
    }),
  };

  await expect(executeRun(run.id, deps)).rejects.toBeInstanceOf(CreditsExhaustedError);

  const done = await db.run.findUniqueOrThrow({ where: { id: run.id }, include: { samples: true } });
  expect(done.status).toBe("failed");
  expect(done.error).toBe(CREDITS_EXHAUSTED_CODE);
  expect(done.samples).toHaveLength(0);
  // Best-effort: do not keep spending — with concurrency, at most generationConcurrency calls
  expect(deps.generateImage.mock.calls.length).toBeLessThan(5);
  expect(deps.judgeImage).not.toHaveBeenCalled();

  await db.prompt.delete({ where: { id: prompt.id } });
});

it("short-circuits when the judge reports credits exhausted", async () => {
  const prompt = await makePromptWithBaselineRun();
  const version = await db.promptVersion.findFirstOrThrow({ where: { promptId: prompt.id } });
  const run = await db.run.create({ data: { versionId: version.id, sampleCount: 3, status: "pending" } });

  const deps = {
    generateImage: vi.fn(async () => ({ b64: "AAAA", latencyMs: 10, costUsd: 0.04 })),
    saveImage: vi.fn(async (_b64: string, id: string) => `/generated/runs/${id}.png`),
    judgeImage: vi.fn(async () => {
      throw new CreditsExhaustedError();
    }),
  };

  await expect(executeRun(run.id, deps)).rejects.toBeInstanceOf(CreditsExhaustedError);
  const done = await db.run.findUniqueOrThrow({ where: { id: run.id } });
  expect(done.status).toBe("failed");
  expect(done.error).toBe(CREDITS_EXHAUSTED_CODE);

  await db.prompt.delete({ where: { id: prompt.id } });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- src/lib/runner.test.ts
```

Expected: FAIL — run likely ends `failed` with a generic message or completes min-samples path; `error` is not `credits_exhausted`, and/or `judgeImage` may still be invoked across samples without short-circuit semantics.

- [ ] **Step 3: Implement runner changes**

In `image-eval/src/lib/runner.ts`:

1. Import:

```ts
import { CreditsExhaustedError, CREDITS_EXHAUSTED_CODE } from "./providers/errors";
```

2. In the per-sample `catch` (currently returns `{ ok: false, ... }`):

```ts
} catch (e) {
  if (e instanceof CreditsExhaustedError) throw e;
  return { ok: false, i, error: e instanceof Error ? e.message : String(e) };
}
```

3. In the outer `catch`:

```ts
} catch (e) {
  await db.run.update({
    where: { id: runId },
    data: {
      status: "failed",
      error: e instanceof CreditsExhaustedError
        ? CREDITS_EXHAUSTED_CODE
        : e instanceof Error
          ? e.message
          : String(e),
    },
  });
  throw e;
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test -- src/lib/runner.test.ts
```

Expected: PASS (all existing + new)

- [ ] **Step 5: Commit**

```bash
git add image-eval/src/lib/runner.ts image-eval/src/lib/runner.test.ts
git commit -m "$(cat <<'EOF'
Short-circuit runs on CreditsExhaustedError with stable error code.

EOF
)"
```

---

### Task 5: Thread `error` to the UI banner

**Files:**
- Modify: `image-eval/src/lib/types.ts`
- Modify: `image-eval/src/app/runs/[id]/RunDetailClient.tsx`
- Optional small assertion: `image-eval/src/lib/serializers.test.ts` (error passthrough)

**Interfaces:**
- Consumes: `error` already present on Prisma rows and spread by `serializeRun` via `...rest`
- Produces: `RunDTO.error?: string | null`; UI shows credits copy when `status === "failed" && error === "credits_exhausted"`

- [ ] **Step 1: Extend `RunDTO`**

In `image-eval/src/lib/types.ts`, add to `RunDTO`:

```ts
error?: string | null;
```

Full interface becomes:

```ts
export interface RunDTO {
  id: string; status: string; sampleCount: number; meanScore: number | null;
  ciLower: number | null; ciUpper: number | null; verdict: VerdictLabel | null;
  verdictMeanDiff: number | null; verdictCiLower: number | null; verdictCiUpper: number | null;
  customCheckDelta: { total: number; baselineFailing: number; candidateFailing: number; newlyFailing: string[]; regressed: boolean } | null;
  totalCostUsd: number | null; createdAt: string;
  error?: string | null;
}
```

- [ ] **Step 2: Update the failed banner in `RunDetailClient.tsx`**

Replace the single failed banner line (~65):

```tsx
{run.status === "failed" && (
  <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
    {run.error === "credits_exhausted"
      ? "API credits are currently used up. The seeded demo below still works. Add your own keys locally to run live."
      : "Run failed."}
  </div>
)}
```

Prefer importing the constant if the client bundle can import a tiny server-free module:

```ts
import { CREDITS_EXHAUSTED_CODE } from "@/lib/providers/errors";
// ...
run.error === CREDITS_EXHAUSTED_CODE
```

`errors.ts` has no Node/SDK imports — safe for a client component. Prefer the constant over a magic string.

- [ ] **Step 3: (Optional) serializer passthrough assertion**

If `serializers.test.ts` uses a `runRow` helper, add:

```ts
it("passes error through for failed runs", () => {
  expect(serializeRun(runRow({ status: "failed", error: "credits_exhausted" })).error).toBe("credits_exhausted");
});
```

Only if `runRow` already accepts arbitrary Prisma fields; otherwise skip — `...rest` already spreads `error`.

- [ ] **Step 4: Run relevant tests**

```bash
npm test -- src/lib/serializers.test.ts src/lib/runner.test.ts src/lib/providers/
```

Expected: PASS

- [ ] **Step 5: Manual smoke (optional, local)**

1. With keys unset in `.env`, start app, trigger a new run → failed banner shows credits copy.
2. Open a seeded completed run → no failed banner.
3. Do **not** require live Railway keys for verification.

- [ ] **Step 6: Commit**

```bash
git add image-eval/src/lib/types.ts image-eval/src/app/runs/[id]/RunDetailClient.tsx image-eval/src/lib/serializers.test.ts
git commit -m "$(cat <<'EOF'
Show credits-exhausted banner on failed live runs.

EOF
)"
```

---

### Task 6: Full regression check

**Files:** none new

- [ ] **Step 1: Run the full test suite**

```bash
cd image-eval && npm test
```

Expected: all tests PASS

- [ ] **Step 2: Confirm no accidental seed/provider coupling**

Quick grep (should find no `CreditsExhaustedError` / `generateImage` / `judgeImage` in seed):

```bash
rg "CreditsExhaustedError|generateImage|judgeImage" prisma/seed.ts || true
```

Expected: no matches (or only unrelated).

- [ ] **Step 3: Final commit only if Task 6 produced fixes**

If any fix commits were needed, message them clearly; otherwise stop — feature complete.

---

## Spec coverage checklist (self-review)

| Spec requirement | Task |
|------------------|------|
| `CreditsExhaustedError` shared type | Task 1 |
| OpenAI `insufficient_quota` not retryable; rate limit still is | Task 2 |
| OpenAI missing key / 401 → credits error | Task 1 + 2 |
| Anthropic credit-balance 400 / missing key / 401 | Task 1 + 3 |
| Runner short-circuit on first credits error | Task 4 |
| Persist `error: "credits_exhausted"` | Task 4 |
| `serializeRun` / `RunDTO` expose `error` | Task 5 |
| UI banner verbatim copy | Task 5 |
| Seed unaffected | Task 6 grep + no seed edits |
| Same banner for missing keys and quota | Tasks 1–5 (unified error code) |
