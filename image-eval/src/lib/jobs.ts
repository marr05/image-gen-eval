import { db } from "./db";

// Stalled threshold. Must EXCEED the longest legitimate gap between heartbeats, or the
// reaper kills a healthy run mid-sample. The heartbeat is written once at start and after
// EACH sample completes (runner.ts), so the max gap = one worst-case sample: generate +
// save + judge INCLUDING full retry backoff — a lone final sample has no sibling completion
// to refresh the heartbeat in the meantime. Derivation (retries=3, backoff base·2^attempt,
// jitter factor ≤ 1.0):
//   image: up to 4 calls; backoff 1000·(2^0+2^1+2^2)=7s; slow gen ~60s + ~3×5s failed ≈ 82s
//   judge: up to 4 calls; backoff  800·(2^0+2^1+2^2)=5.6s; slow judge ~30s + ~3×5s failed ≈ 51s
//   save + DB writes ≈ 3s
//   => worst plausible single sample ≈ 136s. Apply ~2.2× margin => 300s.
export const STALE_MS = 300_000; // 5 min — see derivation above

// NOTE: startRunJob lives in runner.ts, NOT here. instrumentation.ts imports THIS module
// for its startup DB sweep; keeping the job launcher (which reaches runner → judge/image →
// the OpenAI/Anthropic SDKs that use node:fs) out of jobs.ts means jobs' only dep is db, so
// instrumentation's Edge-runtime compile never sees a node: builtin (which breaks next-dev's
// webpack). jobs.ts is db-only on purpose.

// Lazy stalled detection — no background timer (nothing to keep alive across App Router
// requests or Railway restarts). Callers invoke this on READ paths (e.g. GET /api/runs/[id]),
// classifying a run stale when now - heartbeatAt > STALE_MS while it is still "running".
//
// Idempotent by construction: a SINGLE conditional updateMany gated on `status: "running"`,
// NOT a read-then-write. Two concurrent readers can both call it — the first flips
// running->failed, the second matches zero rows. It also cannot clobber a run that
// legitimately completed between check and write: a completed run's status is no longer
// "running", so the WHERE excludes it. (SQLite serializes writes => atomic compare-and-set.)
//
// Crash recovery: after a process restart (Railway redeploy / crash) an in-flight run is
// orphaned — its in-process job is gone and heartbeatAt is frozen. This reaper is what
// converts such orphans to "failed"; they are reaped on the next read once frozen > STALE_MS.
export async function reapStalledRuns(now: number = Date.now()): Promise<number> {
  const cutoff = new Date(now - STALE_MS);
  const res = await db.run.updateMany({
    where: { status: "running", heartbeatAt: { lt: cutoff } },
    data: { status: "failed", error: "stalled (no heartbeat)" },
  });
  return res.count;
}

// Eager crash-recovery sweep, run ONCE at process startup (src/instrumentation.ts). In a
// single-process deployment, any run still "pending" or "running" at startup is
// definitionally orphaned — the fire-and-forget job that would advance it did not survive
// the restart, so its heartbeat will never move. Fail these immediately rather than waiting
// up to STALE_MS for lazy detection, so no view shows a phantom in-flight run. Unlike
// reapStalledRuns this is UNCONDITIONAL on heartbeat age; it stays a conditional updateMany
// (status in pending/running) so it never touches completed/failed runs.
export async function failOrphanedRunsOnStartup(): Promise<number> {
  const res = await db.run.updateMany({
    where: { status: { in: ["pending", "running"] } },
    data: { status: "failed", error: "interrupted by process restart" },
  });
  return res.count;
}
