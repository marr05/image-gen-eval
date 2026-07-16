import { RunDTO } from "@/lib/types";
export function CustomCheckDelta({ delta }: { delta: NonNullable<RunDTO["customCheckDelta"]> }) {
  return (
    <div className={`rounded-md border p-3 text-sm ${delta.regressed ? "border-red-300 bg-red-50" : "border-neutral-200 bg-white"}`}>
      <div className="font-medium">Custom checks: {delta.candidateFailing} of {delta.total} failing <span className="text-neutral-500">(was {delta.baselineFailing} of {delta.total})</span></div>
      {delta.regressed && (
        <div className="mt-1 text-red-700">⚠ Newly failing: {delta.newlyFailing.join(", ")} — flagged even if the composite verdict is a pass.</div>
      )}
    </div>
  );
}
