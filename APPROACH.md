# Approach

**Live URL:** https://imageeval.up.railway.app/ (Railway; seeded demo, no keys needed).

## What this is, and why

A hosted eval harness for image-generation prompts. A developer versions a prompt, runs it
(generate N images → vision-judge each → aggregate), and gets a **statistically honest
regression verdict** against a pooled baseline.

The problem it takes seriously: an image-gen prompt has **two independent noise sources** —
generation is stochastic, and the judge itself has jitter. A single before/after image pair
tells you almost nothing. So every run produces a *distribution* (N samples), and the
verdict is a claim about distributions, not a point comparison. The whole design is
organized around not overclaiming from noise.

## Key decisions & tradeoffs

**The verdict is a two-sample difference CI — never CI overlap.** We bootstrap the
confidence interval of `(candidate − baseline)` directly and decide from that. Deciding from
whether two per-group CIs *overlap* is a well-known statistical error (it's conservative and
throws away the pairing); the difference CI is the correct object. A **regression** requires
*both* a mean drop ≥ the effect-size threshold **and** the difference CI excluding zero. If
the drop is meaningful but the CI still crosses zero, the verdict is **inconclusive** (raise
N), not a false "regression."

**Bootstrap over a t-test.** At N=5–10 with scores that pile up near the ceiling, normality
is a bad assumption. The bootstrap makes no distributional assumption and degrades honestly:
fewer samples → wider interval → more "inconclusive." Seeded PRNG (mulberry32) makes every CI
reproducible.

**Effect-size threshold (default 1.0 composite point).** Statistical significance ≠ a
regression worth blocking on. A tiny, tight drop can exclude zero yet be operationally
irrelevant. The threshold is a raw 0–10-scale point value (`REGRESSION_EFFECT_SIZE_THRESHOLD`)
so "how much worse is worth caring about" is an explicit product knob, not a p-value.

**Pooled baseline.** The baseline distribution is *all* samples across *all* runs of the
baseline version, so run-to-run generation variance is folded into the comparison rather than
pretended away.

**Band-anchored judge, temperature 0, structured output.** Each 0–10 dimension has explicit
per-band descriptions (0–2 / 3–5 / 6–8 / 9–10) to fight the model's clustering in the 6–8
band, and the judge is forced through a tool schema so output is always parseable. temp 0
minimizes judge jitter.

**Single judge pass — a measured cost tradeoff, not an assumption.** An offline calibration
(`npm run calibrate`) measures both noise sources on the same run. Canonical figure (K=10 on
the product-hero-v1 seed images):

```
judge self-variance sd=±0.219 (10 passes) | generation variance sd=±0.147 (5 images)
JUDGE self-variance dominates (1.49x) | threshold 1.0 pts
```

Judge jitter is comparable to (slightly exceeds) generation variance — so a second judge pass
*would* measurably reduce per-sample noise; it isn't redundant. We still take one pass as a
deliberate cost tradeoff, tolerated honestly because the bootstrap difference-CI propagates
the combined per-sample variance, and "inconclusive" fires when that noise makes the interval
cross zero. (Note: both sds are lower bounds — measured on high-quality images bunched near
9–10, where there's little room to vary.) This is why the harness argues from the *interval*,
not from "0.219 ≪ 1.0."

**Custom checks are tracked separately and never masked by a green composite.** A prompt can
carry pass/fail criteria ("logo centered", "warm lighting"). Their pass-rate delta is
surfaced on its own and can raise a flag even when the composite verdict passes — a composite
average shouldn't be allowed to hide a specific broken requirement.

**The UI shows the decision, honestly.** The difference-CI plot's color and caption come from
the engine's actual verdict label — never re-derived from geometry — with a dev-only tripwire
that throws if the plot and the verdict ever disagree. Cost is shown per call and per run;
when a model isn't in the price map the total renders "not tracked", never a fabricated $0.
Runs with too few surviving samples are flagged low-confidence (a bootstrap on 2 points can
collapse to a deceptively tight interval).

**SQLite via Prisma.** One-command portability for a single-instance deployment,
WAL mode for read/write concurrency. Prisma makes Postgres a near-one-line swap when
multi-tenancy demands it. Data model is `Prompt → PromptVersion → Run → Sample`; a Sample is
one generated image plus its judgment.

## Interactive use & guardrails

Beyond the seeded demo, the deployed tool is fully usable from the browser — you can
drive the whole loop end to end, which is what makes it a hosted *tool* and not just a
rendered report:

- **Create → version → run → delete.** Create a prompt (inline form, deliberately not a modal
  so the list stays in view); v1 is set as the baseline automatically. Add versions (v2, …) to
  compare against it. Delete a prompt (cascades its versions/runs/samples and unlinks its
  image files). Empty states are handled: a run-less prompt shows a "new" chip + "no runs yet"
  (no misleading verdict badge), and the detail page guides the sequence — run the baseline,
  add a v2, run it, and a verdict appears.
- **Cost guardrail on live runs.** A run spends real OpenAI + Anthropic credits, so **Run eval
  is a two-step confirm** that shows the estimate first ("~$X for N samples — Confirm run").
  No one spends credits by accident. Estimates are honest — an unpriced model shows the
  known judge cost and says the image price is unavailable rather than inventing a figure.
- **Soft prompt cap.** `POST /api/prompts` enforces a server-side cap (default 20,
  `MAX_PROMPTS`) and returns **409** when full — a ceiling to protect credits on a public URL.
  It's a count-then-create (race-tolerant, not a transaction): a soft ceiling by design, with
  a comment noting the strict `$transaction` alternative.
- **Shared validation.** The create/version forms and their API routes validate with the
  *same* Zod schemas, so client and server can't disagree on what's valid; bad input is a
  clean 400, not an unhandled 500.
- **Product-grade UI.** A consistent app shell (header + nav), a soft accent palette, a card
  grid, and a stat row on the run page — enough polish that it reads as a product, while the
  verdict colors (pass/regression/inconclusive) stay strictly semantic.

## Intentionally left out

- **Multi-tenancy / auth** — single-tenant tool; a `Project`/workspace table is the natural
  next level up.
- **Provider comparison** — one gen provider (OpenAI) + one judge (Claude); no A/B across
  providers.
- **Repeated judge passes** — see calibration above; single pass by choice.
- **Full job resumability** — jobs are in-process fire-and-forget with heartbeat + reaper,
  not a durable queue.

## What breaks first

- **A process restart kills in-flight runs.** Mitigated, not solved: a heartbeat + lazy
  stalled-run reaper + an eager startup orphan sweep (`instrumentation.ts`) flip orphaned
  runs to `failed` so nothing shows a phantom "running" — but the run itself is lost, not
  resumed.
- **Provider rate limits at high N / many concurrent runs.** There's a concurrency cap +
  jittered exponential backoff, but sustained load needs a real queue/worker.
- **The judge is only as good as its rubric.** Band anchors help calibration but the ceiling
  is the judge model's vision judgment.
- **Local-filesystem image storage isn't multi-instance safe.** Live-run images are written
  under the `/app/data` volume (`run-images/`) and served by a dynamic API route
  (`/api/run-images/<file>`) — NOT Next's static `/public`, because the standalone server only
  serves build-time `/public` assets, so runtime-written files there 404. On the volume they
  persist across redeploys and render correctly; but a single local volume doesn't scale to
  multiple instances. The fix is object storage (S3/R2), which also decouples images from the
  container filesystem. (Seeded demo images are baked into the image and served statically.)

## What's next

- Postgres + a queue/worker for durable, resumable jobs.
- Provider comparison (same prompt, multiple gen models, judged identically).
- Adaptive N — auto-raise the sample count until the difference CI resolves out of
  "inconclusive."
- More measurable axes: safety, brand-palette adherence, OCR text legibility.

## Architecture notes worth calling out

- **The statistics engine (`src/lib/stats/`) is pure and unit-tested** — composite score,
  bootstrap mean/diff CIs, the verdict decision, custom-check deltas. It's the tested heart;
  providers and DB are thin around it.
- **One code path for every verdict.** Both seeded runs and live runs go through the same
  `executeRun`, so the "don't compare the baseline to itself" guard and the honesty rules
  live in exactly one place.
- **Cost honesty is threaded end to end** — an unpriced model propagates `null` (not a
  fabricated 0) from the adapter through persistence to the UI's "not tracked."

## Deploy

The image is a standalone Next.js build. `docker compose up --build` runs everything locally
(migrate → seed-if-empty → serve) with no keys needed for the demo.

For Railway (dashboard, no CLI needed): New Project → Deploy from repo, then in the service
settings set **Root Directory = `image-eval`** (the Dockerfile and build context live there),
add **one Volume mounted at `/app/data`** (Railway allows one volume per service; this is the
one that matters — SQLite persistence across redeploys), and set
`DATABASE_URL=file:/app/data/prod.db` (+ `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` only for live
runs). Port routing is automatic — the standalone server honors Railway's injected `PORT` (the
`EXPOSE 3000` is only documentation) and binds `0.0.0.0` via the Dockerfile's `ENV HOSTNAME=0.0.0.0`
(a container auto-sets `HOSTNAME` to its ID, which Next would otherwise bind to instead of all
interfaces — the proxy then can't reach it; no manual variable is needed because it's baked in).
The demo images are baked into the image at `/app/public/generated/seed` and served
statically. **Live-run images** are written under the same `/app/data` volume
(`run-images/`) and served by a dynamic API route (`/api/run-images/<file>`) — deliberately
NOT via static `/public`, because the standalone server only serves build-time `/public`
assets, so runtime-written files there 404. On the volume they persist across redeploys, so
one volume covers everything. On boot the app logs `[startup] orphan sweep ran`, confirming
the crash-recovery hook fired.
