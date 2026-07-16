import { describe, it, expect, afterAll } from "vitest";
import { db } from "./db";
import { reapStalledRuns, failOrphanedRunsOnStartup, STALE_MS } from "./jobs";

describe("reapStalledRuns", () => {
  afterAll(async () => { await db.$disconnect(); });
  it("fails runs whose heartbeat is stale, leaves fresh ones", async () => {
    const prompt = await db.prompt.create({
      data: { name: `jobs-${Date.now()}`, versions: { create: { label: "v1", text: "x", params: "{}", customChecks: "[]", rubricWeights: "{}", isBaseline: true } } },
      include: { versions: true },
    });
    const vId = prompt.versions[0].id;
    const stale = await db.run.create({ data: { versionId: vId, sampleCount: 3, status: "running", heartbeatAt: new Date(Date.now() - STALE_MS - 1000) } });
    const fresh = await db.run.create({ data: { versionId: vId, sampleCount: 3, status: "running", heartbeatAt: new Date() } });

    const reaped = await reapStalledRuns();
    expect(reaped).toBeGreaterThanOrEqual(1);
    expect((await db.run.findUniqueOrThrow({ where: { id: stale.id } })).status).toBe("failed");
    expect((await db.run.findUniqueOrThrow({ where: { id: fresh.id } })).status).toBe("running");
    await db.prompt.delete({ where: { id: prompt.id } });
  });

  it("is idempotent and never clobbers a completed run (conditional gate)", async () => {
    // Keyed to specific run ids so it stays robust when vitest runs files in parallel
    // against the shared SQLite file (a global reap count would be flaky).
    const prompt = await db.prompt.create({
      data: { name: `jobs-idem-${Date.now()}`, versions: { create: { label: "v1", text: "x", params: "{}", customChecks: "[]", rubricWeights: "{}", isBaseline: true } } },
      include: { versions: true },
    });
    const vId = prompt.versions[0].id;
    const staleRun = await db.run.create({ data: { versionId: vId, sampleCount: 3, status: "running", heartbeatAt: new Date(Date.now() - STALE_MS - 1000) } });
    // A run that legitimately COMPLETED (its heartbeat happens to be old) must survive:
    // the WHERE gate requires status:"running", so a completion between check and write is safe.
    const completedRun = await db.run.create({ data: { versionId: vId, sampleCount: 3, status: "completed", heartbeatAt: new Date(Date.now() - STALE_MS - 1000) } });

    await reapStalledRuns();
    expect((await db.run.findUniqueOrThrow({ where: { id: staleRun.id } })).status).toBe("failed");
    expect((await db.run.findUniqueOrThrow({ where: { id: completedRun.id } })).status).toBe("completed"); // not clobbered

    // Second fire: the already-failed run stays failed (no double-fire), completed stays completed.
    await reapStalledRuns();
    expect((await db.run.findUniqueOrThrow({ where: { id: staleRun.id } })).status).toBe("failed");
    expect((await db.run.findUniqueOrThrow({ where: { id: completedRun.id } })).status).toBe("completed");
    await db.prompt.delete({ where: { id: prompt.id } });
  });
});

describe("failOrphanedRunsOnStartup", () => {
  afterAll(async () => { await db.$disconnect(); });
  it("fails orphaned pending/running runs regardless of heartbeat age, leaving finished runs alone", async () => {
    const prompt = await db.prompt.create({
      data: { name: `jobs-orphan-${Date.now()}`, versions: { create: { label: "v1", text: "x", params: "{}", customChecks: "[]", rubricWeights: "{}", isBaseline: true } } },
      include: { versions: true },
    });
    const vId = prompt.versions[0].id;
    // A running run with a FRESH heartbeat (stale reaper would spare it) is still orphaned
    // at startup — no job survived the restart. And a pending run never got picked up.
    const running = await db.run.create({ data: { versionId: vId, sampleCount: 3, status: "running", heartbeatAt: new Date() } });
    const pending = await db.run.create({ data: { versionId: vId, sampleCount: 3, status: "pending" } });
    const completed = await db.run.create({ data: { versionId: vId, sampleCount: 3, status: "completed" } });

    await failOrphanedRunsOnStartup();
    expect((await db.run.findUniqueOrThrow({ where: { id: running.id } })).status).toBe("failed");
    expect((await db.run.findUniqueOrThrow({ where: { id: pending.id } })).status).toBe("failed");
    expect((await db.run.findUniqueOrThrow({ where: { id: completed.id } })).status).toBe("completed"); // untouched
    await db.prompt.delete({ where: { id: prompt.id } });
  });
});
