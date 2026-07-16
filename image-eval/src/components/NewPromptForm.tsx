"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createPromptSchema } from "@/lib/schema";

const SIZES = ["1024x1024", "1024x1536", "1536x1024"];
const QUALITIES = ["low", "medium", "high"];
const field = "mt-1 w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500";
const label = "block text-xs font-medium text-neutral-600";

// Inline (non-modal) new-prompt form: a toggle button + a panel that expands ABOVE the grid,
// so the prompt list stays in view while creating. Validates with the SAME Zod schema the
// route uses (createPromptSchema) so client and server can't disagree on what's valid.
export function NewPromptForm({ promptCount, maxPrompts }: { promptCount: number; maxPrompts: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [size, setSize] = useState("1024x1024");
  const [quality, setQuality] = useState("medium");
  const [checks, setChecks] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const atCap = promptCount >= maxPrompts;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const payload = { name, text, params: { size, quality }, customChecks: checks.split("\n").map((c) => c.trim()).filter(Boolean) };
    const parsed = createPromptSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => `${i.path.join(".") || "field"}: ${i.message}`).join(" · "));
      return;
    }
    setBusy(true);
    const r = await fetch("/api/prompts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
    setBusy(false);
    if (r.status === 201) {
      const p = await r.json();
      router.push(`/prompts/${p.id}`); // land on the new prompt — its guidance walks the run→v2→verdict sequence
      return;
    }
    const j = await r.json().catch(() => ({}));
    setError(j.error ?? `failed (HTTP ${r.status})`); // 409 => "prompt limit reached (N)"
  }

  return (
    <div>
      <div className="flex justify-end">
        <button
          onClick={() => setOpen((o) => !o)}
          disabled={atCap && !open}
          title={atCap ? `prompt limit reached (${maxPrompts})` : undefined}
          className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {open ? "Cancel" : atCap ? `Limit reached (${maxPrompts})` : "+ New prompt"}
        </button>
      </div>
      {open && (
        <form onSubmit={submit} className="mt-3 space-y-3 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
          <div>
            <label className={label}>Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Product hero on beach" className={field} />
          </div>
          <div>
            <label className={label}>Prompt text</label>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="A premium water bottle on a beach at golden hour, product centered, warm cinematic lighting…" className={field} />
          </div>
          <div className="flex gap-3">
            <div className="flex-1">
              <label className={label}>Size</label>
              <select value={size} onChange={(e) => setSize(e.target.value)} className={field}>{SIZES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            </div>
            <div className="flex-1">
              <label className={label}>Quality</label>
              <select value={quality} onChange={(e) => setQuality(e.target.value)} className={field}>{QUALITIES.map((q) => <option key={q} value={q}>{q}</option>)}</select>
            </div>
          </div>
          <div>
            <label className={label}>Custom checks <span className="text-neutral-400">(one per line, optional)</span></label>
            <textarea value={checks} onChange={(e) => setChecks(e.target.value)} rows={2} placeholder={"product is centered\nwarm golden-hour lighting"} className={field} />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex items-center gap-2">
            <button type="submit" disabled={busy} className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50">{busy ? "Creating…" : "Create prompt"}</button>
            <span className="text-xs text-neutral-400">Creates v1 (baseline). Running it later costs API credits.</span>
          </div>
        </form>
      )}
    </div>
  );
}
