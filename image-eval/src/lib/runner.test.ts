import { describe, it, expect, afterAll, vi } from "vitest";
import { db } from "./db";
import { executeRun } from "./runner";
import { CreditsExhaustedError, CREDITS_EXHAUSTED_CODE } from "./providers/errors";

async function makePromptWithBaselineRun() {
  const prompt = await db.prompt.create({
    data: {
      name: `runner-${Date.now()}-${Math.random()}`,
      versions: {
        create: {
          label: "v1", text: "a red bicycle", params: "{}", customChecks: "[\"frame is red\"]",
          rubricWeights: JSON.stringify({ prompt_adherence: 0.4, visual_quality: 0.3, coherence: 0.3 }),
          isBaseline: true,
        },
      },
    },
    include: { versions: true },
  });
  await db.prompt.update({ where: { id: prompt.id }, data: { baselineVersionId: prompt.versions[0].id } });
  return prompt;
}

function mockDeps(scores: number, checkPass: boolean, imageCostUsd: number | null = 0.04) {
  return {
    generateImage: vi.fn(async () => ({ b64: "AAAA", latencyMs: 100, costUsd: imageCostUsd })),
    saveImage: vi.fn(async (_b64: string, id: string) => `/generated/runs/${id}.png`),
    judgeImage: vi.fn(async () => ({
      output: {
        dimension_scores: { prompt_adherence: scores, visual_quality: scores, coherence: scores },
        custom_check_results: [{ criterion: "frame is red", pass: checkPass, note: "" }],
        rationale: "ok",
      },
      latencyMs: 50, costUsd: 0.01,
    })),
  };
}

describe("executeRun", () => {
  afterAll(async () => { await db.$disconnect(); });

  it("generates N samples, aggregates, and completes (baseline run has no verdict)", async () => {
    const prompt = await makePromptWithBaselineRun();
    const version = (await db.promptVersion.findFirstOrThrow({ where: { promptId: prompt.id } }));
    const run = await db.run.create({ data: { versionId: version.id, sampleCount: 3, status: "pending" } });

    await executeRun(run.id, mockDeps(9, true));

    const done = await db.run.findUniqueOrThrow({ where: { id: run.id }, include: { samples: true } });
    expect(done.status).toBe("completed");
    expect(done.samples).toHaveLength(3);
    expect(done.meanScore).toBeCloseTo(9, 3);
    expect(done.verdict).toBeNull(); // this IS the baseline version
    await db.prompt.delete({ where: { id: prompt.id } });
  });

  it("flags a regression when a new version scores far below the pooled baseline", async () => {
    const prompt = await makePromptWithBaselineRun();
    const baseVersion = await db.promptVersion.findFirstOrThrow({ where: { promptId: prompt.id } });
    const baseRun = await db.run.create({ data: { versionId: baseVersion.id, sampleCount: 5, status: "pending" } });
    await executeRun(baseRun.id, mockDeps(9, true));

    const v2 = await db.promptVersion.create({
      data: { promptId: prompt.id, label: "v2", text: "a red bicycle, low quality", params: "{}",
        customChecks: "[\"frame is red\"]", rubricWeights: JSON.stringify({ prompt_adherence: 0.4, visual_quality: 0.3, coherence: 0.3 }) },
    });
    const v2run = await db.run.create({ data: { versionId: v2.id, sampleCount: 5, status: "pending" } });
    await executeRun(v2run.id, mockDeps(4, false));

    const done = await db.run.findUniqueOrThrow({ where: { id: v2run.id } });
    expect(done.status).toBe("completed");
    expect(done.verdict).toBe("regression");
    const delta = JSON.parse(done.customCheckDelta ?? "{}");
    expect(delta.regressed).toBe(true); // check flipped pass->fail
    await db.prompt.delete({ where: { id: prompt.id } });
  });

  it("persists a null image cost and nulls the run total (never a fabricated $0)", async () => {
    const prompt = await makePromptWithBaselineRun();
    const version = await db.promptVersion.findFirstOrThrow({ where: { promptId: prompt.id } });
    const run = await db.run.create({ data: { versionId: version.id, sampleCount: 3, status: "pending" } });

    // Unmapped model => generateImage returns costUsd: null.
    await executeRun(run.id, mockDeps(8, true, null));

    const done = await db.run.findUniqueOrThrow({ where: { id: run.id }, include: { samples: true } });
    expect(done.status).toBe("completed");
    expect(done.samples).toHaveLength(3); // guard against a vacuous per-sample loop below
    expect(done.totalCostUsd).toBeNull(); // total is genuinely unknown, not undercounted
    for (const s of done.samples) expect(s.imageCostUsd).toBeNull(); // stored verbatim, not 0
    await db.prompt.delete({ where: { id: prompt.id } });
  });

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
});
