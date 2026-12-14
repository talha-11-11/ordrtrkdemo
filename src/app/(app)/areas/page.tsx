import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import AreaDayButtons from "@/components/AreaDayButtons";
import { WEEKDAYS_LONG, WEEK_ORDER, areaDaysMap, weekdayOf } from "@/lib/areadays";
import { societies } from "@/lib/data";
import { pkToday } from "@/lib/dates";
import { pageUser } from "@/lib/session";

export const metadata = { title: "Delivery days" };

export default async function AreasPage() {
  await pageUser("owner");
  const today = weekdayOf(pkToday());
  const [areas, plan, active] = await Promise.all([
    societies(), areaDaysMap(),
    db.select({ society: schema.customers.society, days: schema.customers.days }).from(schema.customers).where(eq(schema.customers.active, true)),
  ]);
  const homes = new Map<string, number>();
  const own = new Map<string, number>();
  for (const c of active) {
    homes.set(c.society, (homes.get(c.society) ?? 0) + 1);
    if (c.days) own.set(c.society, (own.get(c.society) ?? 0) + 1);
  }

  return (
    <div className="space-y-4">
      <div>
        <Link href="/settings" className="text-sm font-semibold text-brand">‹ Settings</Link>
        <h1 className="text-2xl font-bold text-brand-dark">Delivery days</h1>
        <p className="text-sm text-slate-600">Tap the days each area gets its delivery. On that day the Route opens on <b>Today&apos;s delivery</b> with all those customers, area by area, and the riders get a reminder in the morning.</p>
      </div>

      <section className="card p-4">
        <h2 className="mb-2 font-semibold text-brand-dark">This week</h2>
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {WEEK_ORDER.map((d) => {
            const list = areas.filter((a) => plan.get(a)?.has(d));
            const n = list.reduce((s, a) => s + (homes.get(a) ?? 0), 0);
            return (
              <li key={d} className={`flex gap-2 rounded-lg px-2 py-1.5 ${d === today ? "bg-amber-50 font-semibold" : ""}`}>
                <span className="w-24 shrink-0">{WEEKDAYS_LONG[d]}{d === today ? " (today)" : ""}</span>
                <span className="text-slate-700">{list.length ? `${list.join(", ")} · ${n} ${n === 1 ? "home" : "homes"}` : <span className="text-slate-400">—</span>}</span>
              </li>
            );
          })}
        </ul>
      </section>

      {areas.length === 0 && (
        <p className="card p-6 text-center text-slate-600">No areas yet. Add customers first: each customer&apos;s area / society shows up here by itself.</p>
      )}

      <ul className="grid gap-3 lg:grid-cols-2">
        {areas.map((a) => (
          <li key={a} className="card space-y-2 p-4">
            <div className="flex items-baseline justify-between">
              <h3 className="font-semibold text-brand-dark">{a}</h3>
              <span className="text-xs text-slate-500">{homes.get(a) ?? 0} {homes.get(a) === 1 ? "home" : "homes"}{own.get(a) ? ` · ${own.get(a)} with own days` : ""}</span>
            </div>
            <AreaDayButtons society={a} days={[...(plan.get(a) ?? [])]} today={today} />
          </li>
        ))}
      </ul>
    </div>
  );
}
