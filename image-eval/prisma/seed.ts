import { db } from "../src/lib/db";
import { DEFAULT_WEIGHTS } from "../src/lib/rubric";
import { compositeScore } from "../src/lib/stats/composite";
import { bootstrapMeanCI, mean } from "../src/lib/stats/bootstrap";
import { computeVerdict } from "../src/lib/stats/verdict";
import { aggregateCheckPassRates, customCheckDelta, CheckResult } from "../src/lib/stats/customChecks";
import { imageCost, JUDGE_COST_PER_CALL_USD } from "../src/lib/cost";
import { config } from "../src/lib/config";

// Seed costs are DERIVED from the same functions the runner uses (imageCost /
// JUDGE_COST_PER_CALL_USD) — never hardcoded literals. This keeps the cost-honesty
// thread (Tasks 6-8) intact: a seeded row carries the real mapped rate, not an
// invented 0.05. One sample per demo prompt is deliberately given a NULL image cost
// (nullImageCostAt below) to exercise the "not tracked for this model" UI state — the
// honesty feature shown working, not contradicted.
const IMAGE_COST = imageCost(config.imageModel); // 0.04 for gpt-image-1; number | null

// Real, committed seed images live under public/generated/seed/<slug>.png (see Step 2).
// Each version has a set of 5 stable filenames; a version's runs reuse that version's set.
// NO gray placeholder — the good (v1) and regressed (v2) rows must be visibly different images.
const SEED_IMG = (slug: string) => `/generated/seed/${slug}.png`;

type SampleSpec = { dims: { prompt_adherence: number; visual_quality: number; coherence: number }; checkPass: boolean; rationale: string };

function makeSamples(specs: SampleSpec[], checks: string[]) {
  return specs.map((s) => ({
    dimensionScores: s.dims,
    customCheckResults: checks.map((c) => ({ criterion: c, pass: s.checkPass, note: s.checkPass ? "satisfied" : "not satisfied" })) as CheckResult[],
    rationale: s.rationale,
    composite: compositeScore(s.dims, DEFAULT_WEIGHTS),
  }));
}

// imageSlugs[i] maps sample i to its committed PNG under public/generated/seed/.
// Length must equal specs.length. nullImageCostAt (optional): index of ONE sample whose
// imageCostUsd is stored as null to demo the "not tracked" UI — when set, the run total
// is also null (mirrors the runner's honesty rule: any untracked image cost => null total).
async function seedRun(versionId: string, specs: SampleSpec[], checks: string[], baselineVersionId: string | null, isBaselineVersion: boolean, imageSlugs: string[], nullImageCostAt?: number) {
  if (imageSlugs.length !== specs.length) throw new Error(`seedRun: imageSlugs length ${imageSlugs.length} != specs length ${specs.length}`);
  const samples = makeSamples(specs, checks);
  const scores = samples.map((s) => s.composite);
  const ci = bootstrapMeanCI(scores, { iterations: config.bootstrapIterations });

  // Per-sample image cost: the real mapped rate, or null for the deliberately-untracked
  // demo sample (and whenever the model itself is unmapped). Judge cost is always known.
  const imageCostAt = (i: number): number | null => (i === nullImageCostAt ? null : IMAGE_COST);
  const hasNullImageCost = specs.some((_, i) => imageCostAt(i) === null);
  // Total mirrors runner.ts: null if ANY surviving sample has a null image cost (genuinely
  // unknown, not a silent undercount); otherwise the derived sum. Never a hardcoded literal.
  const totalCostUsd = hasNullImageCost
    ? null
    : specs.reduce((a, _s, i) => a + (imageCostAt(i) as number) + JUDGE_COST_PER_CALL_USD, 0);

  let verdictData: Record<string, unknown> = {};
  if (baselineVersionId && !isBaselineVersion) {
    const baseSamples = await db.sample.findMany({ where: { run: { versionId: baselineVersionId, status: "completed" } }, select: { compositeScore: true, customCheckResults: true } });
    const baseScores = baseSamples.map((s) => s.compositeScore);
    if (baseScores.length) {
      const v = computeVerdict(baseScores, scores, { effectThreshold: config.effectThreshold, iterations: config.bootstrapIterations });
      const baseRates = aggregateCheckPassRates(baseSamples.map((s) => JSON.parse(s.customCheckResults) as CheckResult[]));
      const candRates = aggregateCheckPassRates(samples.map((s) => s.customCheckResults));
      const delta = customCheckDelta(baseRates, candRates);
      verdictData = { verdict: v.label, verdictMeanDiff: v.meanDiff, verdictCiLower: v.diffCI.lower, verdictCiUpper: v.diffCI.upper, customCheckDelta: JSON.stringify(delta) };
    }
  }

  const run = await db.run.create({
    data: {
      versionId, sampleCount: specs.length, status: "completed", completedAt: new Date(),
      meanScore: mean(scores), ciLower: ci.lower, ciUpper: ci.upper, totalCostUsd,
      ...verdictData,
      samples: {
        create: samples.map((s, i) => ({
          imageUrl: SEED_IMG(imageSlugs[i]), imageLatencyMs: 12000, imageCostUsd: imageCostAt(i),
          dimensionScores: JSON.stringify(s.dimensionScores), customCheckResults: JSON.stringify(s.customCheckResults),
          judgeRationale: s.rationale, compositeScore: s.composite, judgeCostUsd: JUDGE_COST_PER_CALL_USD, judgeLatencyMs: 900, seed: 1000 + i,
        })),
      },
    },
  });
  return run;
}

async function main() {
  // Idempotent: wipe demo prompts by known names.
  await db.prompt.deleteMany({ where: { name: { in: ["Product hero on beach", "Coffee brand logo scene"] } } });
  await db.settings.upsert({ where: { id: 1 }, update: {}, create: { id: 1, imageModel: config.imageModel, defaultN: config.defaultN } });

  // Prompt 1: a clear regression story (v2 tanks quality + breaks a custom check).
  const checks1 = ["product is centered", "warm golden-hour lighting"];
  const p1 = await db.prompt.create({
    data: {
      name: "Product hero on beach",
      versions: {
        create: [
          { label: "v1", text: "A premium water bottle on a beach at golden hour, product centered, warm cinematic lighting, photorealistic", params: JSON.stringify({ size: "1024x1024", quality: "high" }), customChecks: JSON.stringify(checks1), rubricWeights: JSON.stringify(DEFAULT_WEIGHTS), isBaseline: true },
          { label: "v2", text: "water bottle beach photo", params: JSON.stringify({ size: "1024x1024", quality: "medium" }), customChecks: JSON.stringify(checks1), rubricWeights: JSON.stringify(DEFAULT_WEIGHTS) },
        ],
      },
    },
    include: { versions: true },
  });
  const v1 = p1.versions.find((v) => v.label === "v1")!;
  const v2 = p1.versions.find((v) => v.label === "v2")!;
  await db.prompt.update({ where: { id: p1.id }, data: { baselineVersionId: v1.id } });

  // v1 baseline: two runs (shows run-to-run stability), high scores, checks pass.
  await seedRun(v1.id, [
    { dims: { prompt_adherence: 9, visual_quality: 9, coherence: 8 }, checkPass: true, rationale: "Bottle centered, warm light, crisp." },
    { dims: { prompt_adherence: 8, visual_quality: 9, coherence: 9 }, checkPass: true, rationale: "Strong adherence, golden tones." },
    { dims: { prompt_adherence: 9, visual_quality: 8, coherence: 9 }, checkPass: true, rationale: "Clean composition." },
    { dims: { prompt_adherence: 8, visual_quality: 9, coherence: 8 }, checkPass: true, rationale: "Good." },
    { dims: { prompt_adherence: 9, visual_quality: 9, coherence: 9 }, checkPass: true, rationale: "Excellent." },
  ], checks1, v1.id, true, ["product-hero-v1-1", "product-hero-v1-2", "product-hero-v1-3", "product-hero-v1-4", "product-hero-v1-5"]);
  await seedRun(v1.id, [
    { dims: { prompt_adherence: 8, visual_quality: 8, coherence: 9 }, checkPass: true, rationale: "Consistent with run 1." },
    { dims: { prompt_adherence: 9, visual_quality: 9, coherence: 8 }, checkPass: true, rationale: "Warm and centered." },
    { dims: { prompt_adherence: 9, visual_quality: 8, coherence: 9 }, checkPass: true, rationale: "Good." },
    { dims: { prompt_adherence: 8, visual_quality: 9, coherence: 9 }, checkPass: true, rationale: "Good." },
    { dims: { prompt_adherence: 9, visual_quality: 9, coherence: 8 }, checkPass: true, rationale: "Good." },
  ], checks1, v1.id, true, ["product-hero-v1-1", "product-hero-v1-2", "product-hero-v1-3", "product-hero-v1-4", "product-hero-v1-5"]);

  // v2: clear regression — off-center, flat lighting, artifacts, warm-light check fails.
  await seedRun(v2.id, [
    { dims: { prompt_adherence: 5, visual_quality: 4, coherence: 5 }, checkPass: false, rationale: "Bottle off to the side, flat daylight, minor artifacts." },
    { dims: { prompt_adherence: 4, visual_quality: 5, coherence: 4 }, checkPass: false, rationale: "Cool flat light, not golden hour." },
    { dims: { prompt_adherence: 5, visual_quality: 4, coherence: 5 }, checkPass: false, rationale: "Composition weak." },
    { dims: { prompt_adherence: 4, visual_quality: 4, coherence: 5 }, checkPass: false, rationale: "Artifacts on label." },
    { dims: { prompt_adherence: 5, visual_quality: 5, coherence: 4 }, checkPass: false, rationale: "Not centered." },
  ], checks1, v1.id, false, ["product-hero-v2-1", "product-hero-v2-2", "product-hero-v2-3", "product-hero-v2-4", "product-hero-v2-5"]);

  // Prompt 2: a passing iteration (v2 ~ v1) to show a green verdict.
  const checks2 = ["mug visible", "steam rising"];
  const p2 = await db.prompt.create({
    data: {
      name: "Coffee brand logo scene",
      versions: {
        create: [
          { label: "v1", text: "A cozy ceramic coffee mug with steam, on a wooden table, morning light, brand-friendly", params: JSON.stringify({ size: "1024x1024", quality: "high" }), customChecks: JSON.stringify(checks2), rubricWeights: JSON.stringify(DEFAULT_WEIGHTS), isBaseline: true },
          { label: "v2", text: "A cozy ceramic coffee mug with visible steam on a rustic wooden table, soft morning light, shallow depth of field", params: JSON.stringify({ size: "1024x1024", quality: "high" }), customChecks: JSON.stringify(checks2), rubricWeights: JSON.stringify(DEFAULT_WEIGHTS) },
        ],
      },
    },
    include: { versions: true },
  });
  const p2v1 = p2.versions.find((v) => v.label === "v1")!;
  const p2v2 = p2.versions.find((v) => v.label === "v2")!;
  await db.prompt.update({ where: { id: p2.id }, data: { baselineVersionId: p2v1.id } });
  await seedRun(p2v1.id, [
    { dims: { prompt_adherence: 8, visual_quality: 8, coherence: 8 }, checkPass: true, rationale: "Mug + steam, warm." },
    { dims: { prompt_adherence: 7, visual_quality: 8, coherence: 8 }, checkPass: true, rationale: "Good." },
    { dims: { prompt_adherence: 8, visual_quality: 7, coherence: 8 }, checkPass: true, rationale: "Good." },
    { dims: { prompt_adherence: 8, visual_quality: 8, coherence: 7 }, checkPass: true, rationale: "Good." },
    { dims: { prompt_adherence: 7, visual_quality: 8, coherence: 8 }, checkPass: true, rationale: "Good." },
  ], checks2, p2v1.id, true, ["coffee-v1-1", "coffee-v1-2", "coffee-v1-3", "coffee-v1-4", "coffee-v1-5"]);
  await seedRun(p2v2.id, [
    { dims: { prompt_adherence: 8, visual_quality: 9, coherence: 8 }, checkPass: true, rationale: "Slightly better DoF." },
    { dims: { prompt_adherence: 8, visual_quality: 8, coherence: 8 }, checkPass: true, rationale: "Good." },
    { dims: { prompt_adherence: 7, visual_quality: 8, coherence: 9 }, checkPass: true, rationale: "Good." },
    { dims: { prompt_adherence: 8, visual_quality: 8, coherence: 8 }, checkPass: true, rationale: "Good." },
    { dims: { prompt_adherence: 8, visual_quality: 9, coherence: 8 }, checkPass: true, rationale: "Good." },
  ], checks2, p2v1.id, false, ["coffee-v2-1", "coffee-v2-2", "coffee-v2-3", "coffee-v2-4", "coffee-v2-5"], 2);
  // ^ nullImageCostAt=2: sample #3 has a null image cost => that run's totalCostUsd is
  // null too, so the demo exercises the "not tracked for this model" UI (Task 13) on a
  // real completed run — proving the cost-honesty path, not contradicting it.

  console.log("Seeded demo data.");
}

main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });
