"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { RunDTO, SampleDTO } from "@/lib/types";
import { CREDITS_EXHAUSTED_CODE } from "@/lib/providers/errors";
import { LOW_CONFIDENCE_MAX_SAMPLES } from "@/lib/config";
import { VerdictBadge } from "@/components/VerdictBadge";
import { DifferenceCIPlot } from "@/components/DifferenceCIPlot";
import { DistributionDots } from "@/components/DistributionDots";
import { CustomCheckDelta } from "@/components/CustomCheckDelta";
import { SampleCard } from "@/components/SampleCard";

interface RunFull extends RunDTO {
  samples: SampleDTO[];
  baselineScores: number[];
  effectThreshold: number; // from server config — same threshold the verdict was computed with
  version: { prompt: { id: string; name: string } };
}

export function RunDetailClient({ runId }: { runId: string }) {
  const [run, setRun] = useState<RunFull | null>(null);

  useEffect(() => {
    let active = true;
    async function poll() {
      const r = await fetch(`/api/runs/${runId}`);
      const j: RunFull = await r.json();
      if (!active) return;
      setRun(j);
      if (j.status === "pending" || j.status === "running") setTimeout(poll, 1500);
    }
    poll();
    return () => { active = false; };
  }, [runId]);

  if (!run) return <main className="mx-auto max-w-5xl px-6 py-8 text-sm text-neutral-500">Loading…</main>;
  const candidateScores = run.samples.map((s) => s.compositeScore);
  // Low-confidence is derived from the SURVIVOR count, not the failure count: a
  // zero-failure N=2 run still has a junk CI. Only meaningful once completed.
  const lowConfidence = run.status === "completed" && run.samples.length <= LOW_CONFIDENCE_MAX_SAMPLES;
  const someFailed = run.samples.length < run.sampleCount;
  // Never render a null total as $0 (that would fabricate "free"); say so explicitly.
  const costLabel = run.totalCostUsd != null ? `$${run.totalCostUsd.toFixed(2)}` : "not tracked (unpriced model)";

  const Stat = ({ label, value }: { label: string; value: string }) => (
    <div className="rounded-lg border border-neutral-200 bg-white px-3 py-2">
      <div className="text-xs uppercase tracking-wide text-neutral-400">{label}</div>
      <div className="mt-0.5 text-sm font-medium text-neutral-800">{value}</div>
    </div>
  );

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <Link href={`/prompts/${run.version.prompt.id}`} className="text-sm text-indigo-600 hover:underline">← {run.version.prompt.name}</Link>
      <div className="mt-2 flex items-center gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Run</h1>
        <VerdictBadge verdict={run.verdict} />
        <Link href="/methodology" className="text-xs text-indigo-600 hover:underline">why? (methodology)</Link>
      </div>

      {(run.status === "pending" || run.status === "running") && (
        <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-800">
          Generating &amp; judging {run.sampleCount} samples… this page updates live.
        </div>
      )}
      {run.status === "failed" && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {run.error === CREDITS_EXHAUSTED_CODE
            ? "API credits are currently used up. The seeded demo below still works. Add your own keys locally to run live."
            : "Run failed."}
        </div>
      )}

      {run.status === "completed" && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Composite mean" value={run.meanScore?.toFixed(2) ?? "—"} />
            <Stat label="95% CI" value={`[${run.ciLower?.toFixed(2)}, ${run.ciUpper?.toFixed(2)}]`} />
            <Stat label="Cost" value={costLabel} />
            <Stat label="Samples" value={`${run.samples.length} of ${run.sampleCount}`} />
          </div>

          {someFailed && (
            <div className="mt-3 text-sm text-amber-700">{run.samples.length} of {run.sampleCount} samples succeeded — the rest failed and were dropped.</div>
          )}
          {lowConfidence && (
            <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
              <span className="font-medium">Low confidence:</span> only {run.samples.length} sample{run.samples.length === 1 ? "" : "s"}. A bootstrap CI on so few points is unreliable — a couple of near-identical scores can collapse to a deceptively tight interval. Raise N and re-run before trusting this verdict.
            </div>
          )}

          {run.verdict && run.verdictMeanDiff != null && (
            <div className="mt-4 grid gap-4 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm md:grid-cols-2">
              <DifferenceCIPlot verdict={run.verdict} meanDiff={run.verdictMeanDiff} ciLower={run.verdictCiLower!} ciUpper={run.verdictCiUpper!} threshold={run.effectThreshold} />
              <DistributionDots baseline={run.baselineScores} candidate={candidateScores} />
            </div>
          )}
          {run.customCheckDelta && <div className="mt-4"><CustomCheckDelta delta={run.customCheckDelta} /></div>}

          <h2 className="mt-8 text-sm font-medium uppercase tracking-wide text-neutral-400">Samples</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {run.samples.map((s) => <SampleCard key={s.id} s={s} />)}
          </div>
        </>
      )}
    </main>
  );
}
