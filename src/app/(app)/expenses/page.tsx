import Link from "next/link";
import { deleteExpense } from "@/app/expense-actions";
import ExpenseForm from "@/components/ExpenseForm";
import { addMonths, isValidMonth, monthLabel, monthOf, pkToday, shortDate } from "@/lib/dates";
import { expensesForMonth, monthMoney } from "@/lib/expenses";
import { rs } from "@/lib/format";
import { pageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await pageUser("owner");
  const { m } = await searchParams;
  const today = pkToday();
  const current = monthOf(today);
  const month = m && isValidMonth(m) && m <= current ? m : current;
  const [mm, rows] = await Promise.all([monthMoney(month), expensesForMonth(month)]);
  const isCurrent = month === current;
  const prev = addMonths(month, -1), next = addMonths(month, 1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Expenses</h1>
        <div className="flex items-center gap-2">
          <Link href={`/expenses?m=${prev}`} className="btn-outline h-9 px-3">‹ {monthLabel(prev).split(" ")[0]}</Link>
          <span className="rounded-xl bg-aqua-soft px-3 py-1.5 text-sm font-bold text-brand-ink">{monthLabel(month)}</span>
          {!isCurrent && <Link href={`/expenses?m=${next}`} className="btn-outline h-9 px-3">{monthLabel(next).split(" ")[0]} ›</Link>}
        </div>
      </div>

      {/* Profit card */}
      <section className="card overflow-hidden">
        <div className={`flex flex-wrap items-end justify-between gap-2 p-4 text-white ${mm.profit >= 0 ? "bg-gradient-to-r from-emerald-700 to-emerald-500" : "bg-gradient-to-r from-red-700 to-red-500"}`}>
          <div>
            <p className="text-sm font-semibold opacity-90">{monthLabel(month)} {mm.profit >= 0 ? "profit" : "loss"}{isCurrent ? " so far" : ""}</p>
            <p className="text-3xl font-bold">{rs(Math.abs(mm.profit))}</p>
          </div>
          <p className="text-xs opacity-90">Sales − everything spent</p>
        </div>
        <dl className="grid grid-cols-2 gap-px bg-slate-200 sm:grid-cols-4">
          <Stat label="Sales (bottles delivered)" value={rs(mm.sales)} sub={`${mm.bottles.toLocaleString("en-US")} bottles`} />
          <Stat label="Cash received" value={rs(mm.received)} sub="from customers" />
          <Stat label="Total spent" value={rs(mm.spent)} sub="expenses + staff" tone="text-red-700" />
          <Stat label="Cash left" value={rs(mm.cashLeft)} sub="received − spent" tone={mm.cashLeft >= 0 ? "text-emerald-700" : "text-red-700"} />
        </dl>
      </section>

      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <ExpenseForm today={today} />

        {/* Where the money went */}
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">Where the money went</h2>
          <table className="w-full text-sm">
            <tbody>
              {mm.byCategory.map((c) => (
                <tr key={c.name} className="border-b border-slate-100">
                  <td className="py-2">{c.name}{c.qty ? <span className="text-slate-500"> · {c.qty.toLocaleString("en-US")}</span> : null}</td>
                  <td className="py-2 text-right font-semibold">{rs(c.amount)}</td>
                </tr>
              ))}
              {mm.staff.map((x) => (
                <tr key={x.kind} className="border-b border-slate-100">
                  <td className="py-2">{x.label} <span className="text-xs text-slate-500">(Staff page)</span></td>
                  <td className="py-2 text-right font-semibold">{rs(x.amount)}</td>
                </tr>
              ))}
              {mm.staffRepaid > 0 && (
                <tr className="border-b border-slate-100">
                  <td className="py-2">Staff loan repaid <span className="text-xs text-slate-500">(comes back)</span></td>
                  <td className="py-2 text-right font-semibold text-emerald-700">− {rs(mm.staffRepaid)}</td>
                </tr>
              )}
              {!mm.byCategory.length && !mm.staff.length && (
                <tr><td className="py-6 text-center text-slate-500" colSpan={2}>No expenses for {monthLabel(month)} yet.</td></tr>
              )}
            </tbody>
            <tfoot>
              <tr><td className="pt-3 font-bold">Total spent</td><td className="pt-3 text-right text-lg font-bold text-red-700">{rs(mm.spent)}</td></tr>
            </tfoot>
          </table>
          <p className="mt-3 text-xs text-slate-500">Staff salary, advances (udhar) and loans are added automatically from the <Link href="/staff" className="font-semibold text-brand underline">Staff</Link> page.</p>
        </section>
      </div>

      {/* Entries */}
      <section className="card p-4">
        <h2 className="mb-2 font-semibold">{monthLabel(month)} entries ({rows.length})</h2>
        {rows.length === 0 ? <p className="py-4 text-center text-sm text-slate-500">Nothing added yet.</p> : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2.5">
                <span className="w-16 shrink-0 text-sm text-slate-500">{shortDate(r.date)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{r.category}{r.qty ? ` · ${r.qty}` : ""}</span>
                  {r.note && <span className="block truncate text-xs text-slate-500">{r.note}</span>}
                </span>
                <span className="shrink-0 font-semibold">{rs(r.amount)}</span>
                <form action={deleteExpense}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50" aria-label={`Delete ${r.category} ${r.amount}`}>Delete</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, sub, tone = "text-slate-900" }: { label: string; value: string; sub: string; tone?: string }) {
  return (
    <div className="bg-white p-3">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className={`text-lg font-bold ${tone}`}>{value}</dd>
      <dd className="text-xs text-slate-500">{sub}</dd>
    </div>
  );
}
