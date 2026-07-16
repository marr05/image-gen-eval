# Image-Gen Eval Harness

**Live:** https://imageeval.up.railway.app/ (seeded demo needs no keys)

A hosted eval harness for image-generation prompts. You version a prompt, run it (generate
N images → vision-judge each on a band-anchored rubric → aggregate), and get a
**statistically honest regression verdict** against a pooled baseline: a bootstrap
confidence interval of the *difference* (candidate − baseline), gated by an effect-size
threshold. The UI shows the *why* behind every verdict — the deciding interval, per-sample
scores and rationales, custom-check deltas, and cost/latency.

## Run it (one command, no API keys)

```bash
docker compose up --build
```

Open <http://localhost:3000>. The container migrates the DB and seeds a demo (a baked
**regression** story + a **pass** story) using committed images — **no API keys required**
to see the full UI and verdicts. Live "Run eval" needs keys (below).

## Using it (interactive)

Beyond the seeded demo: **+ New prompt** creates a prompt (v1 becomes the baseline);
**+ New version** adds a v2 to compare; **Run eval** generates + judges live (a two-step
confirm shows the cost first, since it spends OpenAI + Anthropic credits); **Delete prompt**
removes it and its runs. A soft cap (`MAX_PROMPTS`, default 20) limits creation on the public
deploy. The flow to a verdict: run the baseline, add a v2, run it — the v2 run shows a
pass/regression verdict vs the pooled baseline.

## Local development

```bash
npm install
cp .env.example .env            # add real keys only if you want live runs
npm run db:migrate              # create the SQLite DB + schema
npm run db:seed                 # load the demo data (no API calls)
npm run dev                     # http://localhost:3000
```

## Tests & calibration

```bash
npm test                         # Vitest — the statistics engine is the tested heart
npm run calibrate -- <image.png> # judge self-variance vs generation variance (see APPROACH.md)
```

## Environment variables

| Var | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `file:./data/dev.db` | SQLite path (forced absolute at startup) |
| `OPENAI_API_KEY` | — | image generation (live runs only) |
| `ANTHROPIC_API_KEY` | — | vision judge (live runs only) |
| `IMAGE_MODEL` | `gpt-image-1` | generation model (locked default; see APPROACH.md) |
| `DEFAULT_SAMPLE_COUNT` | `5` | N images per run (1–10) |
| `REGRESSION_EFFECT_SIZE_THRESHOLD` | `1.0` | min composite-point drop for a regression |
| `GENERATION_CONCURRENCY` | `3` | parallel generation cap |
| `MAX_PROMPTS` | `20` | soft cap on user-created prompts (`POST /api/prompts` → 409 when full) |

Only **live runs** call OpenAI/Claude. The seeded demo, all pages, and the full test suite
need no keys.

## What's where

- `src/lib/stats/` — composite score, bootstrap CIs, the difference-CI verdict (pure, unit-tested)
- `src/lib/rubric.ts`, `src/lib/schema.ts` — band-anchored dimensions + judge output schema
- `src/lib/providers/` — OpenAI image + Claude judge adapters (temp 0, structured, backoff)
- `src/lib/runner.ts` — the pipeline: generate → judge → aggregate → pooled-baseline verdict
- `src/app/` — Next.js App Router pages + REST API
- `../APPROACH.md` — design decisions, tradeoffs, and what breaks first
