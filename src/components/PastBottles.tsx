"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { savePastDeliveries } from "@/app/actions";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const rs = (n: number) => `Rs ${n.toLocaleString("en-US")}`;

/**
 * Bottles for every day of one month for one customer, entered by the owner later
 * (e.g. 1–9 December for a customer added on the 10th, or a day that was missed).
 * No WhatsApp is sent for these days.
 */
export default function PastBottles({ customerId, month, label, prev, next, prevLabel, nextLabel, today, price, initial }: {
  customerId: number; month: string; label: string; prev: string; next: string | null; prevLabel: string; nextLabel: string; today: string; price: number;
  initial: Record<string, number>;
}) {
  const router = useRouter();
  const [vals, setVals] = useState<Record<string, number>>(initial);
  const [base, setBase] = useState<Record<string, number>>(initial); // what is saved
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  const days = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const out: string[] = [];
    for (let d = 1; d <= last; d++) {
      const iso = `${month}-${String(d).padStart(2, "0")}`;
      if (iso <= today) out.push(iso);
    }
    return out;
  }, [month, today]);

  const changed = days.filter((d) => (vals[d] ?? 0) !== (base[d] ?? 0));
  const total = days.reduce((n, d) => n + (vals[d] ?? 0), 0);
  const set = (d: string, n: number) => { setMsg(""); setVals((v) => ({ ...v, [d]: Math.max(0, Math.min(50, n)) })); };

  const save = () => start(async () => {
    try {
      const r = await savePastDeliveries({ customerId, days: changed.map((d) => ({ date: d, std: vals[d] ?? 0 })) });
      setBase({ ...vals });
      setMsg(`Saved: ${r.saved} ${r.saved === 1 ? "day" : "days"} with bottles${r.removed ? `, ${r.removed} removed` : ""}. No WhatsApp sent.`);
      router.refresh();
    } catch (e) { setMsg((e as Error).message || "Not saved. Check internet and try again."); }
  });

  return (
    <section className="card space-y-3 p-4" id="past">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Bottles day by day · {label}</h2>
        <div className="flex gap-1.5 text-sm">
          <Link href={`?pm=${prev}#past`} className="btn-outline h-9 px-3" scroll={false}>‹ {prevLabel}</Link>
          {next && <Link href={`?pm=${next}#past`} className="btn-outline h-9 px-3" scroll={false}>{nextLabel} ›</Link>}
        </div>
      </div>
      <p className="text-xs text-slate-600">Enter bottles for days already gone, for a new customer or a missed day. Leave 0 for no delivery. These days don&apos;t send a WhatsApp message.</p>

      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {days.map((d) => {
          const v = vals[d] ?? 0;
          const dirty = v !== (base[d] ?? 0);
          const wd = WD[new Date(`${d}T12:00:00Z`).getUTCDay()];
          return (
            <li key={d} className={`flex items-center justify-between gap-1 rounded-xl border px-2 py-1.5 ${dirty ? "border-amber-400 bg-amber-50" : v ? "border-green-200 bg-green-50" : "border-slate-200"}`}>
              <span className="text-xs leading-tight"><b className="text-sm">{Number(d.slice(8))}</b> {wd}{d === today ? <span className="block text-brand">today</span> : null}</span>
              <span className="flex items-center">
                <button type="button" aria-label={`One less bottle on ${d}`} onClick={() => set(d, v - 1)} className="size-8 rounded-lg bg-white text-lg leading-none text-slate-700 shadow-sm">−</button>
                <label className="sr-only" htmlFor={`pb-${d}`}>Bottles on {d}</label>
                <input id={`pb-${d}`} inputMode="numeric" value={v || ""} placeholder="0"
                  onChange={(e) => set(d, Number(e.target.value.replace(/\D/g, "")) || 0)}
                  className="w-9 bg-transparent text-center font-bold outline-none" />
                <button type="button" aria-label={`One more bottle on ${d}`} onClick={() => set(d, v + 1)} className="size-8 rounded-lg bg-white text-lg leading-none text-slate-700 shadow-sm">+</button>
              </span>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
        <span>{label}: <b>{total} {total === 1 ? "bottle" : "bottles"}</b> · {rs(total * price)}</span>
        {changed.length > 0 && <span className="text-amber-800">{changed.length} {changed.length === 1 ? "day" : "days"} changed</span>}
      </div>
      {msg && <p role="status" className="text-sm text-green-800">{msg}</p>}
      <button className="btn-primary w-full" onClick={save} disabled={pending || changed.length === 0}>
        {pending ? "Saving…" : changed.length ? `Save ${changed.length} ${changed.length === 1 ? "day" : "days"}` : "No changes"}
      </button>
    </section>
  );
}
