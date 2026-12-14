import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { deleteStaffMoney, removeStaffLogin, setStaffActive } from "@/app/staff-actions";
import { ResetPasswordForm } from "@/components/UserForms";
import { accessForJob } from "@/lib/jobs";
import { BackIcon } from "@/components/icons";
import { MoneyForm, StaffForm, StaffLoginForm } from "@/components/StaffForms";
import { isValidMonth, monthLabel, monthOf, monthStart, nextMonthStart, pkToday, prevMonth, shortDate } from "@/lib/dates";
import { rs } from "@/lib/format";
import { pageUser } from "@/lib/session";
import { KIND, STATUS, daysInMonth, salarySheet, type Kind, type Status } from "@/lib/staff";

export const dynamic = "force-dynamic";

export default async function StaffDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> }) {
  await pageUser("owner");
  const id = Number((await params).id);
  const { m } = await searchParams;
  const today = pkToday();
  const month = m && isValidMonth(m) ? m : monthOf(today);
  const [p] = await db.select().from(schema.staff).where(eq(schema.staff.id, id));
  if (!p) notFound();
  const [[row], att, money] = await Promise.all([
    salarySheet(month, id),
    db.select().from(schema.attendance).where(and(eq(schema.attendance.staffId, id), gte(schema.attendance.date, monthStart(month)), lt(schema.attendance.date, nextMonthStart(month)))),
    db.select().from(schema.staffMoney).where(eq(schema.staffMoney.staffId, id)).orderBy(desc(schema.staffMoney.date), desc(schema.staffMoney.id)).limit(60),
  ]);
  const byDay = new Map(att.map((a) => [Number(a.date.slice(8, 10)), { s: a.status as Status, ok: a.approved }]));
  const [login] = p.userId ? await db.select().from(schema.users).where(eq(schema.users.id, p.userId)) : [];
  const D = daysInMonth(month);
  const firstDow = new Date(`${monthStart(month)}T12:00:00Z`).getUTCDay();

  return (
    <div className="space-y-4 lg:max-w-4xl">
      <Link href="/staff" className="inline-flex items-center gap-1 text-sm font-semibold text-brand"><BackIcon /> Staff</Link>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">{p.name}</h1>
          <p className="text-sm text-slate-600">{p.job} · salary {rs(p.salary)}/month{p.joinDate ? ` · joined ${shortDate(p.joinDate)}` : ""}{p.active ? "" : " · left"}</p>
        </div>
        <form action={setStaffActive}>
          <input type="hidden" name="id" value={p.id} />
          <input type="hidden" name="active" value={p.active ? "false" : "true"} />
          <button className={p.active ? "btn-outline" : "btn-primary"}>{p.active ? "Mark as left" : "Mark as working"}</button>
        </form>
      </div>

      <div className="flex gap-2">
        {[monthOf(today), prevMonth(monthOf(today)), prevMonth(prevMonth(monthOf(today)))].map((mm) => (
          <Link key={mm} href={`/staff/${id}?m=${mm}`}
            className={`flex h-10 items-center rounded-full border px-4 text-sm font-semibold ${mm === month ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-700"}`}>
            {monthLabel(mm).split(" ")[0]}
          </Link>
        ))}
      </div>

      {row && (
        <section className="card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Salary · {monthLabel(month)}</h2>
            <a href={`/api/staff/${id}/report?m=${month}`} download className="btn-outline h-9 px-3 text-xs">⬇ Download PDF report</a>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                <tr><td className="py-1.5">Monthly salary</td><td className="text-right">{rs(p.salary)}</td></tr>
                <tr><td className="py-1.5">Advances</td><td className="text-right text-red-700">− {rs(row.advances)}</td></tr>
                <tr><td className="py-1.5">Loan repayment</td><td className="text-right text-red-700">− {rs(row.repay)}</td></tr>
                {row.deduction > 0 && <tr><td className="py-1.5">Deductions</td><td className="text-right text-red-700">− {rs(row.deduction)}</td></tr>}
                {row.bonus > 0 && <tr><td className="py-1.5">Bonus</td><td className="text-right text-leaf-ink">+ {rs(row.bonus)}</td></tr>}
                <tr className="font-bold"><td className="py-1.5">Net salary</td><td className="text-right">{rs(row.net)}</td></tr>
                <tr><td className="py-1.5">Paid</td><td className="text-right">{rs(row.paid)}</td></tr>
                <tr className="font-bold text-ocean"><td className="py-1.5">Remaining</td><td className="text-right">{rs(row.remaining)}</td></tr>
                <tr><td className="py-1.5">Loan balance (all time)</td><td className="text-right font-semibold">{rs(row.loanBalance)}</td></tr>
              </tbody>
            </table>
            <div>
              <p className="mb-1 text-xs font-semibold text-slate-600">Attendance</p>
              <div className="grid grid-cols-7 gap-1 text-center text-[11px]">
                {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i} className="font-semibold text-slate-500">{d}</span>)}
                {Array.from({ length: firstDow }, (_, i) => <span key={`e${i}`} />)}
                {Array.from({ length: D }, (_, i) => {
                  const x = byDay.get(i + 1);
                  return <span key={i} title={x ? `${STATUS[x.s].label}${x.ok ? "" : " (waiting for approval)"}` : "Not marked"}
                    className={`rounded py-1 ${x ? `${STATUS[x.s].cls} ${x.ok ? "" : "opacity-50 outline-2 outline-dashed outline-amber-500"}` : "bg-slate-100 text-slate-500"}`}>{i + 1}</span>;
                })}
              </div>
              <p className="mt-2 text-[11px] text-slate-600">P {row.present} · A {row.absent} · H {row.half} · L {row.leave} · O {row.off} · grey = not marked · faded = waiting for approval{row.pending ? ` (${row.pending})` : ""}</p>
              <p className="mt-1 text-[11px] text-slate-500">No salary cut for absent, half or off days.</p>
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <MoneyForm staffId={p.id} today={today} month={month} />
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">Advances, loans &amp; payments</h2>
          {money.length === 0 ? <p className="text-sm text-slate-600">Nothing yet.</p> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {money.map((x) => (
                <li key={x.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <b>{KIND[x.kind as Kind]?.label ?? x.kind}</b> · {rs(x.amount)}
                    <span className="block text-xs text-slate-600">{shortDate(x.date)} · for {monthLabel(x.month)}{x.note ? ` · ${x.note}` : ""}</span>
                  </span>
                  <form action={deleteStaffMoney}>
                    <input type="hidden" name="id" value={x.id} />
                    <button className="h-9 rounded-lg px-2 text-xs font-semibold text-red-700 hover:bg-red-50" aria-label={`Delete ${x.kind} of ${rs(x.amount)}`}>Delete</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">App login</h2>
        {login ? (
          <div className="space-y-3 text-sm">
            <p>Username <b>{login.username}</b>{login.active ? "" : " (blocked)"} · as a {p.job}: <b>{accessForJob(p.job)}</b>. Attendance he marks waits for your approval.</p>
            <ResetPasswordForm id={login.id} username={login.username} />
            <form action={removeStaffLogin}>
              <input type="hidden" name="staffId" value={p.id} />
              <button className="btn-outline h-9 px-3 text-xs">Remove login</button>
            </form>
          </div>
        ) : <StaffLoginForm staffId={p.id} job={p.job} />}
      </section>

      <StaffForm staff={p} />
    </div>
  );
}
