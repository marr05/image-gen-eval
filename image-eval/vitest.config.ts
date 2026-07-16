import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    // These are integration tests sharing ONE SQLite file (data/dev.db). The crash-recovery
    // sweep (failOrphanedRunsOnStartup) is INTENTIONALLY a global unconditional update over
    // all pending/running rows — it can't know which runs are "real", that's the point. That
    // is incompatible with parallel test files: the sweep in one file would clobber a run
    // another file is legitimately mid-flight on. We serialize files (tests within a file
    // already run in order) rather than isolate a per-file DB — accepting slower tests for a
    // deterministic suite. TRADE-OFF: this also hides future cross-file collisions, so if this
    // suite grows, revisit per-file DB isolation instead of leaning on serialization.
    // Production request concurrency is covered by the idempotent conditional updates +
    // SQLite single-writer serialization, not by test-runner parallelism.
    fileParallelism: false,
  },
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
});
