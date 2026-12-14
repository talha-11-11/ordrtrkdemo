import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { PlusIcon } from "@/components/icons";
import { balances, deliveryTotals } from "@/lib/data";
import { monthLabel, monthOf, monthStart, pkToday } from "@/lib/dates";
import { displayPhone, rs } from "@/lib/format";
import { isOffice, pageUser } from "@/lib/session";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const owner = isOffice(await pageUser());
  const today = pkToday();
  const mon = monthLabel(monthOf(today)).split(" ")[0].slice(0, 3);
  const [all, bal, month] = await Promise.all([
    db.select().from(schema.customers).orderBy(asc(schema.customers.society), asc(schema.customers.name)),
    balances(),
    deliveryTotals(monthStart(monthOf(today)), today),
  ]);
  const needle = q.trim().toLowerCase();
  const list = needle
    ? all.filter((c) => `${c.name} ${c.address} ${c.society} ${c.phone}`.toLowerCase().includes(needle))
    : all;
  const groups = new Map<string, typeof list>();
  for (const c of list) groups.set(c.society, [...(groups.get(c.society) ?? []), c]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Customers <span className="text-base font-medium text-slate-600">({all.length})</span></h1>
        {owner && <Link href="/customers/new" className="btn-primary"><PlusIcon /> Add</Link>}
      </div>
      {owner && (
        <a href="/api/customers/export" download className="card lift flex items-center gap-3 p-3 text-sm font-semibold text-ocean">
          <span className="flex size-9 items-center justify-center rounded-xl bg-aqua/15 text-lg" aria-hidden="true">⬇</span>
          <span className="flex-1"><span className="block">Download customer data (Excel)</span>
            <span className="block text-xs font-normal text-slate-600">Every customer: number, address, area, days, rate, empty bottles, deposit, previous, this month, paid, balance, bills not sent</span></span>
        </a>
      )}
      <form>
        <label htmlFor="q" className="sr-only">Search</label>
        <input id="q" name="q" defaultValue={q} className="input" placeholder="Search name, house, phone…" />
      </form>
      {[...groups.entries()].map(([society, cs]) => (
        <section key={society} className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">{society}</h2>
          <ul className="card divide-y divide-slate-100">
            {cs.map((c) => {
              const b = bal.get(c.id) ?? 0;
              const mt = month.get(c.id);
              const mCans = (mt?.std ?? 0) + (mt?.disp ?? 0);
              return (
                <li key={c.id}>
                  <Link href={`/customers/${c.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-slate-50">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{c.name}{!c.active && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">inactive</span>}</p>
                      <p className="truncate text-sm text-slate-600">{c.address || "—"} · {c.phone ? displayPhone(c.phone) : "no number"}{c.startingCans ? ` · ${c.startingCans} empty` : ""}</p>
                      <p className="text-xs font-semibold text-brand-ink">{mon}: {mCans} {mCans === 1 ? "bottle" : "bottles"} so far</p>
                    </div>
                    <span className={`shrink-0 text-sm font-semibold ${b > 0 ? "text-red-700" : "text-green-700"}`}>
                      {b > 0 ? rs(b) : b < 0 ? `+${rs(-b)}` : "Clear"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {list.length === 0 && <p className="card p-6 text-center text-slate-600">No customers found.</p>}
    </div>
  );
}
