"use client";

import { useOptimistic, useTransition } from "react";
import { toggleAreaDay } from "@/app/area-actions";

const NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default function AreaDayButtons({ society, days, today }: { society: string; days: number[]; today: number }) {
  const [on, flip] = useOptimistic(new Set(days), (s: Set<number>, d: number) => {
    const n = new Set(s); if (n.has(d)) n.delete(d); else n.add(d); return n;
  });
  const [pending, start] = useTransition();
  return (
    <div className="grid grid-cols-7 gap-1" aria-busy={pending}>
      {ORDER.map((d) => (
        <button key={d} type="button" aria-pressed={on.has(d)} aria-label={`${society} on ${NAMES[d]}`}
          onClick={() => start(async () => { flip(d); await toggleAreaDay(society, d); })}
          className={`h-10 rounded-lg border text-xs font-semibold transition ${on.has(d)
            ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"} ${d === today ? "ring-2 ring-amber-400 ring-offset-1" : ""}`}>
          {NAMES[d]}
        </button>
      ))}
    </div>
  );
}
