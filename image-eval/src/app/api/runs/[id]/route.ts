import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { reapStalledRuns } from "@/lib/jobs";
import { serializeRun } from "@/lib/serializers";
import { pooledBaselineScores } from "@/lib/runner";
import { config } from "@/lib/config";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await reapStalledRuns(); // lazy stalled detection: classify orphaned/stalled runs on read
  const run = await db.run.findUnique({
    where: { id },
    include: { samples: true, version: { include: { prompt: true } } },
  });
  // A guard-failed run is a successful REQUEST (200) reporting an unsuccessful run
  // (status:"failed" in the body). Only a genuinely missing run is 404. We never 500
  // a failed run — that would conflate "request errored" with "run failed loudly".
  if (!run) return NextResponse.json({ error: "not found" }, { status: 404 });

  // Pooled baseline scores feed the context dot-plot; only when this run's version is a
  // NON-baseline candidate (same guard the runner uses before computing a verdict).
  let baselineScores: number[] = [];
  const baseId = run.version.prompt.baselineVersionId;
  if (baseId && baseId !== run.versionId) baselineScores = await pooledBaselineScores(baseId);

  // effectThreshold is sent from SERVER config (not a NEXT_PUBLIC env) so the plot's
  // −threshold line and its dev-only verdict tripwire use the SAME threshold the verdict
  // was computed with. A client/server threshold mismatch would otherwise draw a wrong
  // line and could false-trip the tripwire. serializeRun owns sample/delta parsing; we
  // only merge the async + config fields onto its canonical shape.
  return NextResponse.json({ ...serializeRun(run), baselineScores, effectThreshold: config.effectThreshold });
}
