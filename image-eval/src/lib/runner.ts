import { db } from "./db";
import { config } from "./config";
import { compositeScore } from "./stats/composite";
import { computeVerdict } from "./stats/verdict";
import { aggregateCheckPassRates, customCheckDelta, CheckResult } from "./stats/customChecks";
import { bootstrapMeanCI, mean } from "./stats/bootstrap";
import { mapWithConcurrency } from "./concurrency";
import { generateImage as realGenerate } from "./providers/image";
import { judgeImage as realJudge } from "./providers/judge";
import { saveImage as realSaveImage } from "./imageStore";
import { CreditsExhaustedError, CREDITS_EXHAUSTED_CODE } from "./providers/errors";

export interface Deps {
  generateImage: typeof realGenerate;
  judgeImage: typeof realJudge;
  saveImage: typeof realSaveImage;
}

export async function pooledBaselineScores(baselineVersionId: string): Promise<number[]> {
  const samples = await db.sample.findMany({
    where: { run: { versionId: baselineVersionId, status: "completed" } },
    select: { compositeScore: true },
  });
  return samples.map((s) => s.compositeScore);
}

export async function pooledBaselineCheckRates(baselineVersionId: string) {
  const samples = await db.sample.findMany({
    where: { run: { versionId: baselineVersionId, status: "completed" } },
    select: { customCheckResults: true },
  });
  return aggregateCheckPassRates(samples.map((s) => JSON.parse(s.customCheckResults) as CheckResult[]));
}

export async function executeRun(runId: string, depsOverride: Partial<Deps> = {}): Promise<void> {
  const deps: Deps = {
    generateImage: depsOverride.generateImage ?? realGenerate,
    judgeImage: depsOverride.judgeImage ?? realJudge,
    saveImage: depsOverride.saveImage ?? realSaveImage,
  };

  const run = await db.run.findUniqueOrThrow({ where: { id: runId }, include: { version: { include: { prompt: true } } } });
  const version = run.version;
  const params = JSON.parse(version.params || "{}") as { size?: string; quality?: string; seed?: number };
  const customChecks = JSON.parse(version.customChecks || "[]") as string[];
  const weights = JSON.parse(version.rubricWeights || "{}") as Record<string, number>;
  const model = await settingsModel();

  try {
    await db.run.update({ where: { id: runId }, data: { status: "running", heartbeatAt: new Date() } });

    const indices = Array.from({ length: run.sampleCount }, (_, i) => i);
    // Per-sample isolation (decided 2026-07-03): a sample that fails ALL retries
    // (bad image gen, or an unrecoverable judge/parse error) is DROPPED, not thrown —
    // one bad sample must not kill the run. mapWithConcurrency stays a generic utility
    // that propagates errors; the try/catch lives HERE so each worker returns a
    // discriminated result instead of rejecting the whole Promise.all. The original
    // index `i` is carried so the persisted sample id keeps matching its image file.
    type SampleOk = { ok: true; i: number; img: Awaited<ReturnType<Deps["generateImage"]>>; imageUrl: string; judged: Awaited<ReturnType<Deps["judgeImage"]>>; composite: number };
    type SampleErr = { ok: false; i: number; error: string };
    const results = await mapWithConcurrency(indices, config.generationConcurrency, async (i): Promise<SampleOk | SampleErr> => {
      try {
        const img = await deps.generateImage({
          prompt: version.text,
          model,
          size: params.size ?? "1024x1024",
          quality: params.quality ?? "medium",
          seed: params.seed,
        });
        const sampleId = `${runId}-${i}`;
        const imageUrl = await deps.saveImage(img.b64, sampleId);
        const judged = await deps.judgeImage({ imageB64: img.b64, promptText: version.text, customChecks });
        const composite = compositeScore(judged.output.dimension_scores as Record<string, number>, weights);
        await db.run.update({ where: { id: runId }, data: { heartbeatAt: new Date() } });
        return { ok: true, i, img, imageUrl, judged, composite };
      } catch (e) {
        if (e instanceof CreditsExhaustedError) throw e;
        return { ok: false, i, error: e instanceof Error ? e.message : String(e) };
      }
    });

    const samples = results.filter((r): r is SampleOk => r.ok);
    // Honesty guard (preserve honesty, NOT maximize safety): require at least ⌈N/2⌉
    // successful samples (absolute floor 2 for N≥2 — a bootstrap on <2 points is
    // meaningless), never more than N. Below that, FAIL the run loudly rather than
    // emit a verdict from too little data. Above it, proceed on the survivors: fewer
    // samples => wider CI => more likely `inconclusive`, the statistically honest
    // outcome. `failed = run.sampleCount - samples.length` is derivable (no DB column);
    // the UI (Task 13) shows "X of N samples succeeded" when they differ.
    // NOTE: passing this guard is NOT "high confidence" — a small-but-complete run (e.g.
    // N=2, both succeed) still bootstraps junk (2 identical scores => ~zero-width CI =>
    // false confidence). We deliberately do NOT persist a confidence flag here; Task 13
    // derives a low-confidence warning from the SURVIVOR count (samples.length), not the
    // failure count, since a zero-failure run can still be low-confidence.
    const minSamples = Math.min(run.sampleCount, Math.max(2, Math.ceil(run.sampleCount / 2)));
    if (samples.length < minSamples) {
      const failed = run.sampleCount - samples.length;
      throw new Error(`only ${samples.length}/${run.sampleCount} samples succeeded (need >= ${minSamples}); ${failed} failed`);
    }

    // Persist samples (survivors only; id uses the carried original index s.i so it
    // matches the image filename written by saveImage above). imageCostUsd is stored
    // verbatim — may be null when the model is unpriced (never coerced to 0).
    await db.sample.createMany({
      data: samples.map((s) => ({
        id: `${runId}-${s.i}`,
        runId,
        imageUrl: s.imageUrl,
        seed: params.seed ?? null,
        imageLatencyMs: s.img.latencyMs,
        imageCostUsd: s.img.costUsd,
        dimensionScores: JSON.stringify(s.judged.output.dimension_scores),
        customCheckResults: JSON.stringify(s.judged.output.custom_check_results),
        judgeRationale: s.judged.output.rationale,
        compositeScore: s.composite,
        judgeCostUsd: s.judged.costUsd,
        judgeLatencyMs: s.judged.latencyMs,
      })),
    });

    const scores = samples.map((s) => s.composite);
    const ci = bootstrapMeanCI(scores, { iterations: config.bootstrapIterations });
    // totalCostUsd is null if ANY surviving sample has an untracked (null) image cost:
    // the total is genuinely unknown, NOT a silent undercount. `s.img.costUsd` is
    // `number | null`, so `a + s.img.costUsd` both trips strictNullChecks AND (in JS)
    // coerces null->0 — reintroducing the fabricated $0 our honesty rule forbids. Do NOT
    // silence the type error with `?? 0`. Null the whole total; only sum when every image
    // cost is known. Judge cost is always a number.
    const totalCost = samples.some((s) => s.img.costUsd === null)
      ? null
      : samples.reduce((a, s) => a + (s.img.costUsd as number) + s.judged.costUsd, 0);

    // Verdict vs pooled baseline. INVARIANT: executeRun is the SINGLE code path for
    // every run — both the seeded runs (Task 11 mirrors this logic) and the live
    // "Run eval" button (Task 10 -> startRunJob -> executeRun). The guard below is
    // therefore the one place that prevents comparing the baseline version against
    // itself: if this run's version IS the baseline (baselineVersionId === version.id),
    // no verdict is computed. Also skipped when the baseline has no samples yet.
    const baselineVersionId = version.prompt.baselineVersionId;
    let verdictData: Record<string, unknown> = {};
    if (baselineVersionId && baselineVersionId !== version.id) {
      const baseScores = await pooledBaselineScores(baselineVersionId);
      if (baseScores.length > 0) {
        const v = computeVerdict(baseScores, scores, {
          effectThreshold: config.effectThreshold,
          iterations: config.bootstrapIterations,
        });
        const baseRates = await pooledBaselineCheckRates(baselineVersionId);
        const candRates = aggregateCheckPassRates(samples.map((s) => s.judged.output.custom_check_results as CheckResult[]));
        const delta = customCheckDelta(baseRates, candRates);
        verdictData = {
          verdict: v.label,
          verdictMeanDiff: v.meanDiff,
          verdictCiLower: v.diffCI.lower,
          verdictCiUpper: v.diffCI.upper,
          customCheckDelta: JSON.stringify(delta),
        };
      }
    }

    await db.run.update({
      where: { id: runId },
      data: {
        status: "completed",
        completedAt: new Date(),
        meanScore: mean(scores),
        ciLower: ci.lower,
        ciUpper: ci.upper,
        totalCostUsd: totalCost,
        ...verdictData,
      },
    });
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
}

// Read the configured image model from Settings, falling back to the config default.
async function settingsModel(): Promise<string> {
  const s = await db.settings.findFirst();
  return s?.imageModel ?? config.imageModel;
}

// Fire-and-forget job launcher. Lives HERE (beside executeRun) rather than in jobs.ts on
// purpose: instrumentation.ts imports jobs.ts for its startup DB sweep, so jobs must stay
// db-only. Putting startRunJob here keeps the runner → judge/image → OpenAI/Anthropic SDK
// graph (which uses node:fs) out of instrumentation's Edge-runtime compile, which next-dev's
// webpack cannot bundle. executeRun records failure on the run row itself.
export function startRunJob(runId: string): void {
  void executeRun(runId).catch((e) => {
    console.error(`run ${runId} failed:`, e);
  });
}
