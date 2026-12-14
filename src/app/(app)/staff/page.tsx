import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { approveAllAttendance } from "@/app/staff-actions";
import { AttendanceButtons, StaffForm } from "@/components/StaffForms";
import { addDays, isValidDate, monthLabel, monthOf, pkToday, shortDate } from "@/lib/dates";
import { displayPhone, rs } from "@/lib/format";
import { isOwner, pageUser } from "@/lib/session";
import { attendanceOn, pendingAttendance, salarySheet } from "@/lib/staff";

export const dynamic = "force-dynamic";

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const me = await pageUser("office");
  const owner = isOwner(me);
  const today = pkToday();
  const { d } = await searchParams;
  const date = d && isValidDate(d) && d <= today ? d : today;
  const month = monthOf(today);
  const [people, att, sheet, waitingAll] = await Promise.all([
    db.select().from(schema.staff).where(eq(schema.staff.active, true)).orderBy(asc(schema.staff.name)),
    attendanceOn(date),
    owner ? salarySheet(month) : Promise.resolve([]),
    pendingAttendance(),
  ]);
  const byId = new Map(sheet.map((r) => [r.staff.id, r]));
  const counts = { P: 0, A: 0, H: 0, L: 0, O: 0 } as Record<string, number>;
  for (const m of att.values()) counts[m.status] = (counts[m.status] ?? 0) + 1;
  const waitingToday = [...att.values()].filter((m) => !m.approved).length;

  return (
    <div className="space-y-4 lg:max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Staff</h1>
        {owner && (
          <div className="flex flex-wrap gap-2">
            <a href={`/api/staff/report?m=${month}`} download className="btn-outline">⬇ Staff report PDF</a>
            <Link href="/staff/salary" className="btn-outline">Salary sheet · {monthLabel(month).split(" ")[0]}</Link>
          </div>
        )}
      </div>

      {me.role === "manager" && (
        <Link href="/attendance" className="btn-outline w-full">My attendance (owner approves)</Link>
      )}

      {owner && waitingAll > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <span>⏳ <b>{waitingAll}</b> attendance {waitingAll === 1 ? "mark" : "marks"} from staff waiting for approval{waitingToday ? ` (${waitingToday} today, below)` : ""}.</span>
          <form action={approveAllAttendance}><button className="h-9 rounded-lg bg-green-600 px-3 text-xs font-semibold text-white">Approve all</button></form>
        </div>
      )}

      <section className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Attendance · {shortDate(date)}{date === today ? " (today)" : ""}</h2>
          <div className="flex gap-2 text-sm">
            <Link href={`/staff?d=${addDays(date, -1)}`} className="btn-outline h-9 px-3">← Prev day</Link>
            {date < today && <Link href="/staff" className="btn-outline h-9 px-3">Today</Link>}
          </div>
        </div>
        <p className="text-xs text-slate-600">
          {counts.P} present · {counts.A} absent · {counts.H} half day · {counts.L} leave · {counts.O} off ·{" "}
          {people.length - att.size} not marked · no salary cut for any of these
        </p>
        {people.length === 0 ? <p className="text-sm text-slate-600">No staff added yet.</p> : (
          <ul className="space-y-3">
            {people.map((p) => (
              <li key={p.id} className="space-y-2 rounded-xl border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span><b>{p.name}</b> <span className="text-slate-600">· {p.job}</span></span>
                  {owner && <Link href={`/staff/${p.id}`} className="text-xs font-semibold text-brand hover:underline">Details ›</Link>}
                </div>
                <AttendanceButtons key={`${p.id}-${date}-${att.get(p.id)?.status ?? ""}-${att.get(p.id)?.approved ?? ""}`}
                  staffId={p.id} date={date} status={att.get(p.id)?.status ?? ""}
                  waiting={att.get(p.id)?.approved === false} by={att.get(p.id)?.markedBy}
                  canApprove={owner} locked={!owner && p.userId === me.id} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {owner && people.length > 0 && (
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">This month · {monthLabel(month)}</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {people.map((p) => {
              const r = byId.get(p.id);
              return (
                <li key={p.id}>
                  <Link href={`/staff/${p.id}`} className="flex items-center justify-between gap-2 py-2.5 hover:bg-slate-50">
                    <span className="min-w-0">
                      <b>{p.name}</b> <span className="text-slate-600">· {p.job}{p.phone ? ` · ${displayPhone(p.phone)}` : ""}</span>
                      <span className="block text-xs text-slate-600">
                        Salary {rs(p.salary)} · {r?.absent ?? 0} absent{r?.half ? ` · ${r.half} half` : ""}{r?.pending ? ` · ${r.pending} waiting` : ""}
                        {r?.advances ? ` · advance ${rs(r.advances)}` : ""}{r?.loanBalance ? ` · loan left ${rs(r.loanBalance)}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-xs text-slate-600">payable<b className="block text-sm text-ocean">{rs(r?.remaining ?? p.salary)}</b></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {owner && <StaffForm />}
      {!owner && <p className="text-center text-xs text-slate-500">Salaries, advances and loans are visible to the owner only.</p>}
    </div>
  );
}
