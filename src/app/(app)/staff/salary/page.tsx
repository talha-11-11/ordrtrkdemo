import Link from "next/link";
import { paySalary } from "@/app/staff-actions";
import { BackIcon } from "@/components/icons";
import { isValidMonth, monthLabel, monthOf, pkToday, prevMonth } from "@/lib/dates";
import { rs } from "@/lib/format";
import { pageUser } from "@/lib/session";
import { salarySheet } from "@/lib/staff";

export const dynamic = "force-dynamic";

export default async function SalarySheet({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await pageUser("owner");
  const { m } = await searchParams;
  const cur = monthOf(pkToday());
  const month = m && isValidMonth(m) ? m : cur;
  const rows = await salarySheet(month);
  const tot = rows.reduce((a, r) => ({ net: a.net + r.net, paid: a.paid + r.paid, rem: a.rem + Math.max(r.remaining, 0), adv: a.adv + r.advances }), { net: 0, paid: 0, rem: 0, adv: 0 });

  return (
    <div className="space-y-4">
      <Link href="/staff" className="inline-flex items-center gap-1 text-sm font-semibold text-brand"><BackIcon /> Staff</Link>
      <h1 className="text-2xl font-bold">Salary sheet · {monthLabel(month)}</h1>
      <div className="flex gap-2">
        {[cur, prevMonth(cur), prevMonth(prevMonth(cur))].map((mm) => (
          <Link key={mm} href={`/staff/salary?m=${mm}`}
            className={`flex h-10 items-center rounded-full border px-4 text-sm font-semibold ${mm === month ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-700"}`}>
            {monthLabel(mm).split(" ")[0]}
          </Link>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["Net salaries", tot.net], ["Advances given", tot.adv], ["Paid", tot.paid], ["Still to pay", tot.rem]].map(([k, v]) => (
          <div key={k as string} className="card p-3"><p className="text-xs text-slate-600">{k}</p><p className="text-xl font-extrabold text-ocean">{rs(v as number)}</p></div>
        ))}
      </div>
      <a href={`/api/staff/report?m=${month}`} download className="btn-primary w-full sm:w-auto">⬇ Download PDF: all staff · {monthLabel(month)}</a>
      <p className="text-xs text-slate-600">Net = salary − advances − loan repayments − deductions + bonus. No salary is cut for absent, half or off days; attendance is kept as a record.</p>

      {rows.length === 0 ? <p className="card p-6 text-center text-slate-600">No staff yet. Add them on the Staff page.</p> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-600">
              <tr>
                <th className="px-3 py-2">Staff</th><th className="px-2 py-2 text-right">Salary</th><th className="px-2 py-2 text-center">P / A / H / L</th>
                <th className="px-2 py-2 text-right">Advance</th><th className="px-2 py-2 text-right">Loan repay</th>
                <th className="px-2 py-2 text-right">Net</th><th className="px-2 py-2 text-right">Paid</th><th className="px-2 py-2 text-right">Remaining</th><th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.staff.id}>
                  <td className="px-3 py-2"><Link href={`/staff/${r.staff.id}?m=${month}`} className="font-semibold text-brand hover:underline">{r.staff.name}</Link><span className="block text-xs text-slate-500">{r.staff.job}{r.loanBalance ? ` · loan left ${rs(r.loanBalance)}` : ""}</span></td>
                  <td className="px-2 py-2 text-right">{rs(r.staff.salary)}</td>
                  <td className="px-2 py-2 text-center text-xs">{r.present} / {r.absent} / {r.half} / {r.leave}{r.pending ? <span className="block text-amber-700">{r.pending} waiting</span> : null}</td>
                  <td className="px-2 py-2 text-right text-red-700">{r.advances ? `− ${rs(r.advances)}` : "–"}</td>
                  <td className="px-2 py-2 text-right text-red-700">{r.repay ? `− ${rs(r.repay)}` : "–"}</td>
                  <td className="px-2 py-2 text-right font-bold">{rs(r.net)}</td>
                  <td className="px-2 py-2 text-right">{rs(r.paid)}</td>
                  <td className="px-2 py-2 text-right font-bold text-ocean">{rs(r.remaining)}</td>
                  <td className="px-3 py-2 text-right">
                    {r.remaining > 0 ? (
                      <form action={paySalary}>
                        <input type="hidden" name="staffId" value={r.staff.id} />
                        <input type="hidden" name="month" value={month} />
                        <input type="hidden" name="amount" value={r.remaining} />
                        <button className="btn-primary h-9 px-3 text-xs">Pay {rs(r.remaining)}</button>
                      </form>
                    ) : <span className="text-xs font-semibold text-green-700">Paid ✓</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
