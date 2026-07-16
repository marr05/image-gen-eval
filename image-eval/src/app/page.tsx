import Link from "next/link";
import { db } from "@/lib/db";
import { config } from "@/lib/config";
import { VerdictBadge } from "@/components/VerdictBadge";
import { Sparkline } from "@/components/Sparkline";
import { NewPromptForm } from "@/components/NewPromptForm";
import { VerdictLabel } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Home() {
  const prompts = await db.prompt.findMany({
    orderBy: { createdAt: "desc" },
    include: { versions: { orderBy: { createdAt: "asc" }, include: { runs: { orderBy: { createdAt: "asc" } } } } },
  });
  const totalRuns = prompts.reduce((n, p) => n + p.versions.reduce((m, v) => m + v.runs.length, 0), 0);
  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <div className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight">Prompts</h1>
        <p className="mt-0.5 text-sm text-neutral-500">
          {prompts.length} prompt{prompts.length === 1 ? "" : "s"} · {totalRuns} run{totalRuns === 1 ? "" : "s"} — versioned image-gen eval with a statistically honest regression verdict.
        </p>
      </div>

      <NewPromptForm promptCount={prompts.length} maxPrompts={config.maxPrompts} />

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {prompts.map((p) => {
          const allRuns = p.versions.flatMap((v) => v.runs);
          const completed = allRuns.filter((r) => r.status === "completed");
          const latest = completed.at(-1);
          const trend = completed.filter((r) => r.meanScore != null).map((r) => r.meanScore as number);
          const hasRuns = completed.length > 0;
          return (
            <Link key={p.id} href={`/prompts/${p.id}`} className="group block rounded-xl border border-neutral-200 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:shadow-md">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-medium text-neutral-900 group-hover:text-indigo-700">{p.name}</div>
                  <div className="mt-0.5 text-sm text-neutral-500">{p.versions.length} version{p.versions.length === 1 ? "" : "s"}</div>
                </div>
                {hasRuns
                  ? <VerdictBadge verdict={(latest?.verdict as VerdictLabel) ?? null} />
                  : <span className="rounded-full border border-neutral-300 bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-500">new</span>}
              </div>
              <div className="mt-4 flex items-center justify-between">
                {hasRuns ? (
                  <>
                    <div className="text-sm text-neutral-500">latest mean <span className="font-medium text-neutral-800">{latest?.meanScore?.toFixed(2) ?? "—"}</span></div>
                    <Sparkline points={trend} />
                  </>
                ) : (
                  <div className="text-sm text-neutral-400">no runs yet</div>
                )}
              </div>
            </Link>
          );
        })}
        {prompts.length === 0 && (
          <p className="text-neutral-500 sm:col-span-2">No prompts yet. Create one above, or seed the demo with <code>npm run db:seed</code>.</p>
        )}
      </div>
    </main>
  );
}
