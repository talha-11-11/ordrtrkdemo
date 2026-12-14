import Link from "next/link";
import { WEEKDAYS_LONG, weekdayOf } from "@/lib/areadays";
import { addDays, isValidDate, pkToday, shortDate } from "@/lib/dates";
import { displayPhone, rs } from "@/lib/format";
import { daySummaryData } from "@/lib/reports";
import { pageUser } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Day summary" };

const bal = (x: number) => (x > 0 ? rs(x) : x < 0 ? `adv ${rs(-x)}` : "Clear");

/** One day at a glance: delivered, pending, money; with View / Download PDF. */
export default async function SummaryPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  await pageUser("office");
  const sp = await searchParams;
  const today = pkToday();
  const date = sp.date && isValidDate(sp.date) && sp.date <= today ? sp.date : today;
  const d = await daySummaryData(date);
  const label = date === today ? "Today" : `${WEEKDAYS_LONG[weekdayOf(date)]}, ${shortDate(date)}`;
  const pdf = `/api/reports/day?date=${date}`;

  const tiles: [string, string, string?][] = [
    ["Bottles delivered", d.bottles.toLocaleString("en-US"), `${d.dels.length} homes`],
    ["Homes delivered", `${d.dels.length}${d.planned.length ? ` / ${d.planned.length}` : ""}`, d.planned.length ? "of planned" : "no plan for this day"],
    ["Pending", String(d.missing.length), d.missing.length ? "planned, no entry yet" : "nobody pending"],
    ["Sales", rs(d.sales), "bottles × rate"],
    ["Cash received", rs(d.cash), "cash payments"],
    ["Online / bank", rs(d.other), "EasyPaisa, bank, online"],
  ];

  return (
    <div className="space-y-4">
      <section className="brand-gradient rounded-2xl p-4 text-white shadow-lg shadow-sky-900/15">
        <p className="text-sm text-sky-100">Day summary</p>
        <h1 className="text-2xl font-bold">{label}</h1>
        <div className="mt-3 flex items-center gap-2">
          <Link href={`/summary?date=${addDays(date, -1)}`} aria-label="Previous day" className="flex h-11 items-center rounded-xl bg-white/20 px-3 text-lg font-bold">‹</Link>
          <form className="flex flex-1 items-center gap-2">
            <label htmlFor="date" className="sr-only">Date</label>
            <input id="date" type="date" name="date" defaultValue={date} max={today} className="h-11 min-w-0 flex-1 rounded-xl bg-white px-2 text-sm text-slate-900" />
            <button className="h-11 rounded-xl bg-brand-dark px-3 text-sm font-semibold">Open</button>
          </form>
          {date < today && <Link href={`/summary?date=${addDays(date, 1)}`} aria-label="Next day" className="flex h-11 items-center rounded-xl bg-white/20 px-3 text-lg font-bold">›</Link>}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <a href={pdf} target="_blank" className="flex h-11 items-center justify-center gap-2 rounded-xl bg-white text-sm font-bold text-ocean">👁 View PDF</a>
          <a href={`${pdf}&download=1`} download className="flex h-11 items-center justify-center gap-2 rounded-xl bg-white/20 text-sm font-bold hover:bg-white/30">⬇ Download PDF</a>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {tiles.map(([l, v, sub], i) => (
          <div key={l} className={`card p-3 ${i === 2 && d.missing.length ? "border-red-200 bg-red-50" : ""}`}>
            <p className="text-xs font-medium text-slate-600">{l}</p>
            <p className={`text-xl font-extrabold ${i === 2 && d.missing.length ? "text-red-700" : "text-slate-900"}`}>{v}</p>
            {sub && <p className="truncate text-xs text-slate-500">{sub}</p>}
          </div>
        ))}
      </div>

      {d.missing.length > 0 && (
        <section className="card p-4">
          <h2 className="mb-2 font-semibold text-red-800">Pending · {d.missing.length} planned customers with no entry</h2>
          <ul className="grid gap-1.5 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {d.missing.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                <span className="min-w-0"><Link href={`/customers/${c.id}`} className="block truncate font-medium hover:underline">{c.name}</Link>
                  <span className="text-xs text-slate-500">{c.society}{c.phone ? ` · ${displayPhone(c.phone)}` : ""}</span></span>
                <span className="shrink-0 text-xs font-semibold text-slate-700">{bal(d.after.get(c.id) ?? 0)}</span>
              </li>
            ))}
          </ul>
          <Link href={`/?date=${date}&s=__due&missing=1`} className="btn-outline mt-3 h-10">Enter them on the Route</Link>
        </section>
      )}

      <section className="card p-0">
        <h2 className="p-4 pb-2 font-semibold">Delivered · {d.dels.length} homes · {d.bottles} bottles</h2>
        {d.dels.length === 0 ? <p className="px-4 pb-4 text-sm text-slate-600">No deliveries on this day.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] whitespace-nowrap text-sm">
              <thead className="bg-ocean text-left text-xs text-white">
                <tr>
                  <th className="sticky left-0 bg-ocean px-3 py-2">Customer</th><th className="px-2 py-2">Area</th>
                  <th className="px-2 py-2 text-center">Bottles</th><th className="px-2 py-2 text-right">Amount</th>
                  <th className="px-2 py-2 text-right">Cash</th><th className="px-2 py-2 text-right">Online/bank</th>
                  <th className="px-2 py-2 text-right">Balance now</th><th className="px-2 py-2">By</th><th className="px-3 py-2">WhatsApp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {d.dels.map(({ d: x, c }) => (
                  <tr key={x.id} className="odd:bg-white even:bg-slate-50">
                    <td className="sticky left-0 max-w-[200px] truncate bg-inherit px-3 py-2"><Link href={`/customers/${c.id}`} className="font-medium hover:underline">{c.name}</Link></td>
                    <td className="px-2 py-2 text-xs text-slate-600">{c.society}</td>
                    <td className="px-2 py-2 text-center font-semibold">{x.std + x.disp}</td>
                    <td className="px-2 py-2 text-right">{rs(x.amount)}</td>
                    <td className="px-2 py-2 text-right text-green-700">{d.cashBy.get(c.id) ? rs(d.cashBy.get(c.id)!) : "–"}</td>
                    <td className="px-2 py-2 text-right text-green-700">{d.otherBy.get(c.id) ? rs(d.otherBy.get(c.id)!) : "–"}</td>
                    <td className="px-2 py-2 text-right">{bal(d.after.get(c.id) ?? 0)}</td>
                    <td className="px-2 py-2 text-xs">{d.who.get(x.createdBy) ?? x.createdBy}</td>
                    <td className="px-3 py-2 text-xs">{x.msg === "sent" ? "Sent" : x.msg === "skip" ? "Entered later" : <span className="text-amber-700">Not sent</span>}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-aqua-soft font-bold text-ocean">
                <tr>
                  <td className="sticky left-0 bg-aqua-soft px-3 py-2">Total</td><td />
                  <td className="px-2 py-2 text-center">{d.bottles}</td><td className="px-2 py-2 text-right">{rs(d.sales)}</td>
                  <td className="px-2 py-2 text-right">{rs(d.dels.reduce((t, x) => t + (d.cashBy.get(x.c.id) ?? 0), 0))}</td>
                  <td className="px-2 py-2 text-right">{rs(d.dels.reduce((t, x) => t + (d.otherBy.get(x.c.id) ?? 0), 0))}</td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {d.payOnly.length > 0 && (
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">Payments from customers with no delivery this day</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {d.payOnly.map(({ p, c }) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0"><span className="block truncate font-medium">{c.name}</span><span className="text-xs text-slate-500">{c.society} · {p.method}{p.note ? ` · ${p.note}` : ""}</span></span>
                <span className="shrink-0 font-semibold text-green-700">{rs(p.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.byRider.size > 0 && (
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">By staff</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {[...d.byRider.entries()].map(([u, r]) => (
              <li key={u} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-medium">{d.who.get(u) ?? u}</span>
                <span className="text-slate-700">{r.homes} homes · {r.bottles} bottles · {rs(r.amount)}{r.cash ? ` · cash ${rs(r.cash)}` : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
