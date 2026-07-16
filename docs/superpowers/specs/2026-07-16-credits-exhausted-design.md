# Credits / API Unavailable — Elegant Failure

**Date:** 2026-07-16  
**Status:** Approved for planning  
**Scope:** Live OpenAI image + Anthropic judge runs in `image-eval/`

## Problem

The live app can hit provider failures when API credits are exhausted (or keys are absent). Today:

- OpenAI credit exhaustion returns **429** with `code: insufficient_quota`. All 429s are treated as retryable, so the runner burns backoff attempts before failing.
- Anthropic credit exhaustion returns **400** (`invalid_request_error`) with a message about credit balance being too low.
- Per-sample errors in `executeRun` are swallowed; the run only fails via the min-samples guard, so remaining samples may still spend Vision/image calls after credits are gone.
- The UI shows a static “Run failed.” and never surfaces a useful reason.
- Seeded demo data never calls providers and must keep working.

## Goals

1. Fail immediately (no pointless retries) on credit exhaustion.
2. Short-circuit the whole run on first credits/unavailable failure so remaining samples are not attempted.
3. Persist a stable failure code on the run so the UI can show a specific banner.
4. Use the **same** user-facing banner when keys are missing/invalid (Railway demo with keys removed) and when credits are truly exhausted.
5. Leave seed/demo browsing clean; the banner appears only on a live run that failed this way.
6. When keys are re-added to the live deployment later, no backend code changes are required.

## Non-goals

- Schema migration / new `failureReason` column.
- Global app-wide “credits down” banner on every page.
- Changing seed generation scripts or committed seed images.
- Distinguishing missing keys from true quota exhaustion in the UI (intentionally unified).

## Decisions

| Decision | Choice |
|----------|--------|
| Persistence | Keep `status: "failed"`; set `Run.error` to stable code `"credits_exhausted"` |
| Short-circuit | On first `CreditsExhaustedError` from any sample (image or judge), fail the whole run |
| Missing keys | Same error + same banner as credits exhaustion |
| True rate limits | OpenAI 429 with `rate_limit_exceeded` (or any non-quota 429) stays retryable |
| Approach | Typed error in providers + runner rethrow; no DB migration |

## Design

### 1. Shared error type

Add `CreditsExhaustedError` (e.g. `image-eval/src/lib/providers/errors.ts`), following the existing `JudgeParseError` pattern.

Stable persistence code (string written to `Run.error`):

```text
credits_exhausted
```

### 2. Provider adapters — detect and fail-fast

**OpenAI (`providers/image.ts`):**

- Before / around the generate call: if `OPENAI_API_KEY` is missing/empty, throw `CreditsExhaustedError`.
- On caught API errors: if `status === 429` and `code === "insufficient_quota"`, throw `CreditsExhaustedError`.
- Update `isRetryable` so credit-exhaustion errors are **not** retryable; other 429s and 5xx remain retryable.
- Auth failures that indicate unavailable credentials (e.g. 401) also map to `CreditsExhaustedError` so invalid/removed keys get the same path as missing keys.

**Anthropic (`providers/judge.ts`):**

- If `ANTHROPIC_API_KEY` is missing/empty, throw `CreditsExhaustedError`.
- On caught API errors: if `status === 400` and message matches `/credit balance is too low/i`, throw `CreditsExhaustedError`.
- Update `isTransientOrParseError` so these are **not** retryable.
- Auth failures (e.g. 401) also map to `CreditsExhaustedError`, same as OpenAI.

### 3. Runner — short-circuit and persist

In `executeRun` (`lib/runner.ts`):

- Per-sample `catch`: if `e instanceof CreditsExhaustedError`, **rethrow** (do not return `{ ok: false }`).
- That aborts `mapWithConcurrency` so remaining samples are not started/continued.
- Outer catch: if the error is `CreditsExhaustedError`, persist:

  - `status: "failed"`
  - `error: "credits_exhausted"`

- Other failures keep current behavior (sample drop + min-samples guard; generic failed messages for stall/restart/etc.).

Seed path is unchanged: `prisma/seed.ts` never calls providers.

### 4. Serialization & types

- `serializeRun` already spreads Prisma fields including `error`.
- Expose `error` on `RunDTO` (or equivalent client type) so the UI can branch safely.

### 5. UI

On run detail (`RunDetailClient`):

- When `run.status === "failed"` and `run.error === "credits_exhausted"`, show:

  > API credits are currently used up. The seeded demo below still works. Add your own keys locally to run live.

- Other failures: keep generic “Run failed.”
- No global banner; prompt list may continue to show `failed…` without the long copy.
- Seeded / completed runs are unaffected.

### 6. Deployment note

- Keys do **not** need to be present on Railway for this feature to be correct.
- Without keys: new live runs fail as `credits_exhausted` (via missing-key preflight / auth mapping); seed browsing stays clean.
- With keys: live runs work until quota; then the same path engages — no further backend changes required.

## Testing

- Unit: OpenAI `insufficient_quota` 429 is not retryable; `rate_limit_exceeded` 429 is.
- Unit: Anthropic credit-balance 400 maps to `CreditsExhaustedError` / not retryable.
- Unit / integration-style with deps override: `executeRun` short-circuits on first `CreditsExhaustedError` and persists `error: "credits_exhausted"`.
- Missing key preflight throws `CreditsExhaustedError` without calling the SDK when possible.

## Out of scope follow-ups

- Friendlier handling for unrelated 4xx (content policy, bad request, etc.).
- Surfacing raw provider messages for non-credits failures.
- Canceling in-flight concurrent samples mid-flight beyond “don’t start more / don’t continue the map” (best-effort within existing `mapWithConcurrency` semantics).
