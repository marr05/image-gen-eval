// Next.js startup hook (stable in 15). Runs once when the server process boots.
export async function register() {
  // Only the Node.js runtime can touch Prisma/SQLite — skip the Edge runtime invocation.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Dynamic import so Prisma is never pulled into a non-Node runtime bundle.
  const { failOrphanedRunsOnStartup } = await import("./lib/jobs");
  try {
    const n = await failOrphanedRunsOnStartup();
    // ALWAYS log (even when n === 0) so this line is proof the hook fired. A register()
    // that silently doesn't run (wrong runtime, instrumentation not picked up) leaves
    // crash recovery dead in prod while unit tests stay green — grep this in the deploy
    // logs to confirm the wiring (Task 14 deploy check).
    console.log(`[startup] orphan sweep ran (Node runtime); reaped ${n} orphaned run(s)`);
  } catch (e) {
    // Never let startup recovery crash the server boot.
    console.error("[startup] orphan sweep failed:", e);
  }
}
