"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { VerdictBadge } from "@/components/VerdictBadge";
import { VerdictLabel } from "@/lib/types";
import { createVersionSchema } from "@/lib/schema";

interface RunLite { id: string; status: string; meanScore: number | null; ciLower: number | null; ciUpper: number | null; verdict: VerdictLabel | null; sampleCount: number; }
interface VersionLite { id: string; label: string; text: string; isBaseline: boolean; customChecks: string; runs: RunLite[]; }
interface PromptLite { id: string; name: string; versions: VersionLite[]; }

const SIZES = ["1024x1024", "1024x1536", "1536x1024"];
const QUALITIES = ["low", "medium", "high"];
const field = "mt-1 w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500";
const lbl = "block text-xs font-medium text-neutral-600";

export function PromptDetailClient({ prompt }: { prompt: PromptLite }) {
  const router = useRouter();
  const [n, setN] = useState(5);
  const [busy, setBusy] = useState(false);
  // Two-step Run eval: first click fetches the estimate into `confirm`; second click runs.
  const [confirm, setConfirm] = useState<{ versionId: string; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // new-version inline form
  const [showVersion, setShowVersion] = useState(false);
  const [vLabel, setVLabel] = useState("");
  const [vText, setVText] = useState("");
  const [vSize, setVSize] = useState("1024x1024");
  const [vQuality, setVQuality] = useState("medium");
  const [vChecks, setVChecks] = useState("");
  const [vError, setVError] = useState("");
  const [vBusy, setVBusy] = useState(false);

  const hasVerdict = prompt.versions.some((v) => v.runs.some((r) => r.verdict != null));

  async function askRun(versionId: string) {
    const r = await fetch(`/api/versions/${versionId}/estimate?n=${n}`);
    const j = await r.json();
    const text = j.known
      ? `~$${j.totalUsd.toFixed(2)} for ${n} samples`
      : `judge ~$${j.judgeUsd.toFixed(2)} (image price unavailable for "${j.model}")`;
    setConfirm({ versionId, text });
  }
  async function doRun(versionId: string) {
    setBusy(true);
    const r = await fetch(`/api/versions/${versionId}/runs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sampleCount: n }) });
    const run = await r.json();
    setBusy(false);
    setConfirm(null);
    router.push(`/runs/${run.id}`);
  }
  async function setBaseline(versionId: string) { await fetch(`/api/versions/${versionId}/baseline`, { method: "POST" }); router.refresh(); }
  async function deletePrompt() {
    setDeleting(true);
    await fetch(`/api/prompts/${prompt.id}`, { method: "DELETE" });
    router.push("/"); // deleted → back to the list (stays "deleting" until navigation)
  }

  async function submitVersion(e: React.FormEvent) {
    e.preventDefault();
    setVError("");
    const payload = { label: vLabel, text: vText, params: { size: vSize, quality: vQuality }, customChecks: vChecks.split("\n").map((c) => c.trim()).filter(Boolean) };
    const parsed = createVersionSchema.safeParse(payload);
    if (!parsed.success) { setVError(parsed.error.issues.map((i) => `${i.path.join(".") || "field"}: ${i.message}`).join(" · ")); return; }
    setVBusy(true);
    const r = await fetch(`/api/prompts/${prompt.id}/versions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
    setVBusy(false);
    if (r.status === 201) { setShowVersion(false); setVLabel(""); setVText(""); setVChecks(""); router.refresh(); return; }
    const j = await r.json().catch(() => ({}));
    setVError(j.error ?? `failed (HTTP ${r.status})`);
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <Link href="/" className="text-sm text-indigo-600 hover:underline">← All prompts</Link>
      <div className="mt-2 flex items-start justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">{prompt.name}</h1>
        {confirmDelete ? (
          <div className="flex flex-shrink-0 items-center gap-2">
            <span className="text-xs text-neutral-500">Delete this prompt and all its runs?</span>
            <button disabled={deleting} onClick={deletePrompt} className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-red-700 disabled:opacity-50">{deleting ? "Deleting…" : "Confirm delete"}</button>
            <button onClick={() => setConfirmDelete(false)} className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50">Cancel</button>
          </div>
        ) : (
          <button onClick={() => setConfirmDelete(true)} className="flex-shrink-0 rounded-md border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700 transition hover:bg-red-50">Delete prompt</button>
        )}
      </div>

      {!hasVerdict && (
        <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-800">
          <span className="font-medium">Getting a verdict:</span> run the baseline (v1), then add a v2 and run it — the v2 run compares against the pooled baseline and shows a pass/regression verdict. (v1 is the baseline by default; use “Set baseline” to change which version is the reference.)
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
        <label className="text-sm text-neutral-700">Samples (N)
          <input type="number" min={1} max={10} value={n} onChange={(e) => setN(Number(e.target.value))} className="ml-2 w-16 rounded-md border border-neutral-300 px-2 py-1 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500" />
        </label>
        <span className="text-xs text-neutral-400">Run eval shows the cost estimate and asks you to confirm before spending anything.</span>
      </div>

      <div className="mt-6 flex items-center justify-between">
        <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-400">Versions</h2>
        <button onClick={() => setShowVersion((o) => !o)} className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50">{showVersion ? "Cancel" : "+ New version"}</button>
      </div>

      {showVersion && (
        <form onSubmit={submitVersion} className="mt-3 space-y-3 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
          <div className="flex gap-3">
            <div className="w-24">
              <label className={lbl}>Label</label>
              <input value={vLabel} onChange={(e) => setVLabel(e.target.value)} placeholder="v2" className={field} />
            </div>
            <div className="flex-1">
              <label className={lbl}>Prompt text</label>
              <input value={vText} onChange={(e) => setVText(e.target.value)} placeholder="revised prompt…" className={field} />
            </div>
          </div>
          <div className="flex gap-3">
            <div className="flex-1">
              <label className={lbl}>Size</label>
              <select value={vSize} onChange={(e) => setVSize(e.target.value)} className={field}>{SIZES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            </div>
            <div className="flex-1">
              <label className={lbl}>Quality</label>
              <select value={vQuality} onChange={(e) => setVQuality(e.target.value)} className={field}>{QUALITIES.map((q) => <option key={q} value={q}>{q}</option>)}</select>
            </div>
          </div>
          <div>
            <label className={lbl}>Custom checks <span className="text-neutral-400">(one per line, optional)</span></label>
            <textarea value={vChecks} onChange={(e) => setVChecks(e.target.value)} rows={2} className={field} />
          </div>
          {vError && <p className="text-sm text-red-600">{vError}</p>}
          <button type="submit" disabled={vBusy} className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50">{vBusy ? "Adding…" : "Add version"}</button>
        </form>
      )}

      <div className="mt-4 space-y-4">
        {prompt.versions.map((v) => (
          <div key={v.id} className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="font-medium">{v.label}</span>
                {v.isBaseline && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200">baseline</span>}
              </div>
              <div className="flex items-center gap-2">
                {confirm?.versionId === v.id ? (
                  <>
                    <span className="text-xs text-neutral-500">{confirm.text}</span>
                    <button disabled={busy} onClick={() => doRun(v.id)} className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50">Confirm run</button>
                    <button onClick={() => setConfirm(null)} className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50">Cancel</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => askRun(v.id)} className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-indigo-700">Run eval</button>
                    {!v.isBaseline && <button onClick={() => setBaseline(v.id)} className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50">Set baseline</button>}
                  </>
                )}
              </div>
            </div>
            <p className="mt-2 text-sm text-neutral-600">{v.text}</p>
            {/* run-to-run stability */}
            <div className="mt-4">
              <div className="text-xs font-medium uppercase tracking-wide text-neutral-400">Runs · run-to-run stability</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {v.runs.length === 0 && <span className="text-xs text-neutral-400">no runs yet</span>}
                {v.runs.map((r) => (
                  <Link key={r.id} href={`/runs/${r.id}`} className="rounded-lg border border-neutral-200 px-2.5 py-1 text-xs transition hover:border-indigo-300 hover:bg-indigo-50/40">
                    {r.status === "completed" && r.meanScore != null
                      ? <span className="inline-flex items-center gap-1.5">mean {r.meanScore.toFixed(2)} <span className="text-neutral-400">[{r.ciLower?.toFixed(1)},{r.ciUpper?.toFixed(1)}]</span> <VerdictBadge verdict={r.verdict} /></span>
                      : <span className="capitalize text-neutral-500">{r.status}…</span>}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
