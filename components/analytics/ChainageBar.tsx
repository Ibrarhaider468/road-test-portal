import { useMemo } from "react";
import { cn } from "@/utils/cn";
import { formatChainageRange } from "@/utils/chainage";

export type ChainageMarkerView = {
  id: string;
  testTypeName: string;
  chainageFrom: string;
  chainageTo: string;
  lane: string;
  passFail: "PASS" | "FAIL";
  positionPct: number;
};

type Props = {
  chainageFrom: string;
  chainageTo: string;
  markers: ChainageMarkerView[];
};

export function ChainageBar({ chainageFrom, chainageTo, markers }: Props) {
  const ordered = useMemo(
    () => [...markers].sort((a, b) => a.positionPct - b.positionPct),
    [markers]
  );

  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs text-gray-500">
        <span className="font-mono">{chainageFrom}</span>
        <span>Road section</span>
        <span className="font-mono">{chainageTo}</span>
      </div>
      <div className="relative h-10 rounded-md bg-gradient-to-r from-slate-200 via-slate-100 to-slate-200">
        <div className="absolute inset-y-0 left-0 w-px bg-primary/40" />
        <div className="absolute inset-y-0 right-0 w-px bg-primary/40" />
        {ordered.map((m) => (
          <button
            key={m.id}
            type="button"
            title={`${m.testTypeName} · ${formatChainageRange(m.chainageFrom, m.chainageTo)} · ${m.lane} · ${m.passFail}`}
            className={cn(
              "absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow",
              m.passFail === "PASS" ? "bg-emerald-600" : "bg-red-600"
            )}
            style={{ left: `${m.positionPct}%` }}
            aria-label={`${m.passFail} at ${m.chainageFrom}`}
          />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-xs text-gray-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-600" /> PASS
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-600" /> FAIL
        </span>
        <span>{markers.length} test location{markers.length === 1 ? "" : "s"}</span>
      </div>
    </div>
  );
}
