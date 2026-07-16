# Image-Gen Eval Harness

A hosted eval harness for **image-generation prompts**. You version a prompt, run it
(generate N images → vision-judge each on a band-anchored rubric → aggregate), and get a
**statistically honest regression verdict** against a pooled baseline — a bootstrap
confidence interval of the *difference* (candidate − baseline), gated by an effect-size
threshold. The UI shows the *why* behind every verdict: the deciding interval, per-sample
scores and rationales, custom-check deltas, and cost/latency.

**🌐 Live demo:** https://imageeval.up.railway.app/ — the seeded demo renders with **no API
keys**. You can also create and run your own prompt live (keys are set on the deployment).

## Why this exists

Developers iterate on image-gen prompts blindly: tweak the prompt, eyeball a couple of
outputs, ship — with no principled way to tell whether a change made things *worse*. The
loop has **two independent noise sources**: generation is stochastic, and the vision judge
itself has jitter. A single before/after image pair tells you almost nothing. So every run
produces a *distribution* (N samples), and the verdict is a claim about distributions, not a
point comparison. The whole design is organized around not overclaiming from noise.

## Run it locally (one command, no API keys)

```bash
cd image-eval
docker compose up --build     # then open http://localhost:3000
```

The container migrates the DB and seeds a demo (a baked **regression** story + a **pass**
story) using committed images — **no API keys required** to see the full UI and verdicts.
Live "Run eval" spends OpenAI + Anthropic credits, so add keys to `image-eval/.env` (copy
`image-eval/.env.example`) only if you want to generate and judge live.

## Local development

```bash
cd image-eval
npm install
cp .env.example .env          # add OPENAI_API_KEY + ANTHROPIC_API_KEY for live runs
npm run db:migrate
npm run db:seed               # seeds the keyless demo
npm run dev                   # http://localhost:3000
npm test                      # unit tests (statistics engine, rubric, concurrency, …)
```

Offline judge self-variance calibration: `npm run calibrate -- <path-to-png>`.

## How the verdict works (short version)

- **Two-sample difference CI, never CI overlap.** We bootstrap the confidence interval of
  `(candidate − baseline)` directly. A **regression** requires *both* a mean drop ≥ the
  effect-size threshold (default 1.0 composite point) **and** the difference CI excluding
  zero. If the drop is meaningful but the CI still crosses zero → **inconclusive** (raise N).
- **Bootstrap over a t-test** — no normality assumption at small N; degrades honestly
  (fewer samples → wider interval). Seeded PRNG makes every CI reproducible.
- **Pooled baseline** — the baseline distribution is all samples across all runs of the
  baseline version, folding run-to-run generation variance into the comparison.
- **Band-anchored judge, temperature 0, structured output** — each 0–10 dimension has
  per-band anchors, and the judge is forced through a tool schema so output always parses.
- **Custom checks tracked separately** — pass/fail criteria ("logo centered", "warm
  lighting") raise their own flag and are never masked by a green composite verdict.
- **Cost honesty end to end** — per-call and per-run cost is shown; an unpriced model renders
  "not tracked", never a fabricated $0.

Full write-up (decisions, tradeoffs, what breaks first, what's next) is in
[`APPROACH.md`](APPROACH.md). App-level details are in
[`image-eval/README.md`](image-eval/README.md). Original design notes are in
[`docs/design-spec.md`](docs/design-spec.md).

## Tech stack

Next.js 15 (App Router) · React 19 · TypeScript · Prisma 6 + SQLite (WAL) · Vitest ·
Tailwind CSS · Zod · `openai` (image generation) · `@anthropic-ai/sdk` (vision judge) ·
Docker Compose (local) · Railway (deploy).

## Repository layout

```
image-eval/         # the Next.js full-stack app (see its README)
  src/lib/stats/    # pure, unit-tested statistics engine — the tested heart
  src/lib/          # providers, rubric, cost model, run pipeline, jobs
  src/app/          # UI pages + REST API routes
  prisma/           # schema + seed (baked regression demo)
APPROACH.md         # design decisions & tradeoffs
docs/design-spec.md # original design write-up
```
