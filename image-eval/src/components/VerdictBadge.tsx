import { VerdictLabel } from "@/lib/types";
const STYLES: Record<string, string> = {
  pass: "bg-green-100 text-green-800 border-green-300",
  regression: "bg-red-100 text-red-800 border-red-300",
  inconclusive: "bg-amber-100 text-amber-800 border-amber-300",
  none: "bg-neutral-100 text-neutral-500 border-neutral-300",
};
export function VerdictBadge({ verdict }: { verdict: VerdictLabel | null }) {
  const key = verdict ?? "none";
  const label = verdict ?? "baseline";
  return <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${STYLES[key]}`}>{label}</span>;
}
