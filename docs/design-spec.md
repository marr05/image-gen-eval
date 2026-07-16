# Design: Image-Gen Eval Harness with Regression Detection

**Date:** 2026-07-02
**Status:** Approved (pending written-spec review)

## Problem

Developers building on image-generation APIs iterate on prompts blindly. They tweak
a prompt, eyeball a couple of outputs, and ship — with no principled way to know
whether a change actually made things *worse*. Both halves of the loop are
stochastic: the same prompt yields a different image every time, and an LLM/vision
judge scores the same image with some jitter. A naive "v2 scored 6, baseline was 8,
regression!" comparison is mostly noise.

This tool is a **hosted eval harness**: submit a prompt + params, it generates N
images, scores each with a vision-model judge on a hybrid rubric, versions the prompt
over time, and flags a regression **only when the score drop is statistically
distinguishable from noise and large enough to matter**.

## The hard part (what we lean into)

Making the eval *trustworthy* in the face of two noise sources. The 80% of effort
goes into: sampling to estimate generation variance, bootstrap confidence intervals,
an effect-size threshold, a CI-of-the-difference regression test, an empirically
calibrated justification for the sampling design, and a UI that shows the *why*
behind every verdict rather than a bare badge.

## Scope & core bets

- **Rigor-first (80/20).** Depth on noise-handling over breadth of features.
- **Providers:** OpenAI for generation (`gpt-image-1`, model configurable, DALL·E 3
  as fallback), Claude for the vision judge.
- **Rubric: hybrid.** Fixed core dimensions scored on every image (prompt adherence,
  visual quality/artifacts, coherence) + optional developer-defined custom checks per
  version (e.g. "logo centered", "text legible", "warm palette").
- **Sampling:** N configurable (1–10), **default 5** — a reasonable floor for a
  non-degenerate generation-variance estimate without blowing up cost/latency.
- **Single judge pass per image** (justified empirically — see Calibration).

## Data model (Prisma + SQLite)

App-level config (image model, default N, rubric weights) lives in a single
`Settings` row — **no Project table** (cut as overhead for a single-flow demo;
Project/workspace is the natural next level up for multi-tenancy — noted in
APPROACH.md). The core is a four-level chain:

- **Prompt** — a named thing being iterated (e.g. "Product on beach"). Has many
  Versions. Tracks which version is the current baseline.
- **PromptVersion** — immutable snapshot: prompt text, generation params (size,
  quality, model, seed if supported), custom criteria, and the pinned rubric +
  weights used. One version per prompt flagged `isBaseline`.
- **Run** — an execution of a version: N images generated + judged, aggregated into
  a score distribution + regression verdict. Immutable. A version can be run multiple
  times (exposes run-to-run stability and feeds the pooled baseline).
- **Sample** — **one generated image plus its judgment** (documented explicitly to
  avoid image-vs-score ambiguity). Generation side: `imageUrl`, `imageLatencyMs`,
  `imageCostUsd`, `seed`. Scored side: `dimensionScores` (JSON), `customCheckResults`
  (JSON), `judgeRationale`, `judgeCostUsd`, `compositeScore`.

## Engine (the heart)

### Run pipeline (async job, in-process worker, DB-tracked with heartbeat)

1. **Generate** — fire N generations via OpenAI with a **small concurrency cap
   (~3-4) + exponential backoff on 429s**. Capture per-image latency + cost. Store
   images on the Railway volume, served via a static path.
2. **Judge** — per image, one Claude vision call at **temperature 0**, forced into a
   **structured output (tool-use / JSON schema)** so scores always parse. Returns:
   per-dimension scores (0–10) for the fixed rubric, pass/fail + note per custom
   criterion, and a short overall rationale that must cite what it saw per dimension.
   **Each dimension's 0–10 scale is anchored with explicit per-band descriptions in
   the rubric prompt** (what a 0–2 / 3–5 / 6–8 / 9–10 looks like for that dimension).
   Vision models are unreliable at fine-grained numeric scoring and cluster in the 6–8
   range without anchors — which both weakens real scores and artificially shrinks the
   calibration variance number. Anchored bands push the judge to use the full range.
3. **Aggregate** — combine N judgments into a per-run distribution: mean, std,
   min/max, **bootstrap 95% CI** on the mean (resample the N composite scores). One
   weighted composite per sample from the rubric weights; custom-check pass rate.

**Why bootstrap over a t-test:** at N=5, normality is shaky; bootstrap CIs assume no
distribution and degrade gracefully. CI width is shown honestly — narrow = trust it,
wide = inconclusive, raise N.

### Judge reliability — calibration artifact

Temperature 0 gives near-determinism for the *same* image judged twice; it does NOT
make N *different* images score identically. The spread across N images is real
generation-variance-as-seen-through-the-judge — exactly the quantity the bootstrap CI
should measure. To justify the single-judge-pass design empirically, an **offline
calibration script** judges a handful of seeded images K=5× each and records judge
self-variance (±X). We then cite: "judge self-variance at temp 0 is ±X; generation
variance is ±Y; Y dominates, so the sampling budget goes to generation and one judge
pass per image suffices." This number is surfaced in the methodology panel and
APPROACH.md — a measured decision, not an assumed one.

### Regression verdict

Computed on run completion. Baseline distribution = **pooled samples across ALL runs
of the baseline version** (more samples → tighter baseline CI → more sensitive and
honest), not just the latest run. Baseline version is user-designatable.

**The verdict is a two-sample difference test.** We bootstrap the CI of the
difference `(new − baseline)` directly (resample both groups, recompute the mean
difference) — the verdict comes from *this difference interval*, NOT from whether the
two per-group CIs happen to overlap (overlapping per-group CIs is a weaker, misleading
test). The two per-group distributions are shown only as context.

- **Effect-size threshold** — raw composite points on the 0–10 scale, a single config
  constant (`REGRESSION_EFFECT_SIZE_THRESHOLD`, default **1.0**). A regression
  requires the mean to drop **at least 1.0 point** AND the difference CI to exclude 0.
- **`regression`** — mean drop ≥ threshold AND the bootstrap CI of the difference
  excludes 0.
- **`pass`** — no meaningful drop, or an improvement. (But see custom-check flags
  below — a composite `pass` must never hide a custom-check regression.)
- **`inconclusive`** — difference CI too wide relative to the effect (small N / high
  variance); UI nudges "raise N to decide." Honesty over false confidence.

### Custom-check regressions (separate from the statistical verdict)

The bootstrap verdict stays on the composite score only — custom checks are NOT
folded into it. Instead, the run detail surfaces a **separate custom-check delta**
against baseline (e.g. "2 of 3 checks now failing, was 0 of 3"). A check flipping
pass→fail raises **its own flag**. Critically: a composite `pass` must never render as
a clean green when a custom check has regressed — the UI shows a distinct custom-check
warning alongside the statistical verdict.

### Cost / latency

Upfront cost estimate before a run (N × image price + N × judge price) and recorded
actuals per run. Parallel (capped) generation keeps wall-clock near a single image's
latency at N=5; **effective parallelism is bounded by the provider's rate limit, not
our code** — N=10 will serialize somewhat (noted in APPROACH.md).

## UX (Next.js App Router, TypeScript — minimal but polished)

1. **Prompts list** — each prompt with baseline composite score, latest verdict badge
   (pass / regression / inconclusive), trend sparkline across versions.
2. **Prompt detail** — version timeline; per version: composite + CI error bar,
   verdict vs baseline, cost/latency. Actions: "New version" (edit text/params/
   criteria), "Run eval" (with upfront cost estimate).
3. **Run detail / verdict** — the centerpiece. N sample images in a grid, each with
   per-dimension scores, custom-check chips, and judge rationale. The **comparison
   viz** is built so the *deciding* quantity is unambiguous:
   - The **difference CI** (new − baseline) is shown as **a single interval plotted
     against a zero line, with the effect-size threshold marked** — this is presented
     as *the thing that decides* the verdict.
   - The two per-group distributions (baseline vs new dot plots with their CIs) are
     shown as **context only**, explicitly not as the decision mechanism (avoids
     implying the verdict comes from CI overlap).
   - Plus the **custom-check delta** (see custom-check flags) rendered distinctly so a
     check regression is never masked by a green composite verdict.
4. **Run-to-run stability** — surfaced on the prompt detail (and/or version) view:
   when a version has multiple runs, show each run's composite + CI side by side so a
   viewer can see whether repeated runs were consistent or noisy. Makes the multi-run
   structure visible rather than silent.
5. **Methodology / trust panel** — the calibration number, rubric + weights + band
   anchors, and how verdicts are decided. **Linked one click from every verdict
   badge.**

## Deployment & data

- **Stack:** Next.js full-stack (App Router, TS), Prisma + **SQLite** (WAL mode).
  SQLite chosen over Postgres: it's a file not a service — no second container, no
  connection string, truly one-command in a fresh Linux container; single-instance
  low-write workload gains nothing from Postgres. Prisma makes the Postgres swap a
  one-line change for the multi-tenant future (noted in APPROACH.md).
- **`docker-compose.yml`** — one app container + mounted volume for the SQLite file
  and generated images. One-command local setup.
- **Railway** — persistent container (no meaningful cold starts; dominant latency is
  the image API, absorbed by the async job model) + volume for the live URL.
- **Seed script** — pre-baked prompts/versions/runs/samples including one clear,
  statistically-real regression, so the demo is instant and burns zero API calls.

## What breaks first (for APPROACH.md)

- Container restart kills an in-flight job (mitigated by `running` status + heartbeat
  + stalled-job detection; not full resumability).
- Provider rate limits at high N (parallelism serializes).
- Judge is only as good as the rubric.
- Single-volume image storage isn't multi-instance safe.

## What we intentionally leave out

- Multi-tenancy / auth / Projects (config is app-level).
- Multiple image providers / provider comparison.
- Repeated judge passes per image (justified away by calibration).
- Full job resumability.
