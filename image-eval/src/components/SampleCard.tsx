import { SampleDTO } from "@/lib/types";
import { shortDimLabel } from "@/lib/rubric";
export function SampleCard({ s }: { s: SampleDTO }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-3 shadow-sm">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={s.imageUrl} alt="sample" className="mb-2 aspect-square w-full rounded object-cover bg-neutral-100" />
      <div className="text-sm font-medium">Composite {s.compositeScore.toFixed(2)}</div>
      <div className="mt-1 flex flex-wrap gap-1">
        {Object.entries(s.dimensionScores).map(([k, v]) => (
          <span key={k} className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs" title={k}>{shortDimLabel(k)} {v}</span>
        ))}
      </div>
      <div className="mt-1 flex flex-wrap gap-1">
        {s.customCheckResults.map((c) => (
          <span key={c.criterion} className={`rounded px-1.5 py-0.5 text-xs ${c.pass ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`} title={c.note}>{c.pass ? "✓" : "✗"} {c.criterion}</span>
        ))}
      </div>
      <p className="mt-2 text-xs text-neutral-600">{s.judgeRationale}</p>
    </div>
  );
}
