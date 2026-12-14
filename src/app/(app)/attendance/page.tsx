import { and, asc, eq, gte, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { myStaff } from "@/app/staff-actions";
import { MyAttendanceButtons } from "@/components/StaffForms";
import { monthLabel, monthOf, monthStart, nextMonthStart, pkToday, shortDate } from "@/lib/dates";
import { pageUser } from "@/lib/session";
import { STATUS, type Status } from "@/lib/staff";

export const dynamic = "force-dynamic";
export const metadata = { title: "My attendance" };

// Staff mark their own day here; the owner approves it on the Staff page.
export default async function MyAttendancePage() {
  const me = await pageUser("self");
  const s = await myStaff(me.id);
  const today = pkToday();
  const month = monthOf(today);

  if (!s) {
    return (
      <div className="card space-y-2 p-6 text-center">
        <h1 className="text-xl font-bold text-brand-dark">My attendance</h1>
        <p className="text-slate-600">Your login is not linked to a staff member yet. Ask the owner to link it on the Staff page.</p>
      </div>
    );
  }

  const rows = await db.select().from(schema.attendance)
    .where(and(eq(schema.attendance.staffId, s.id), gte(schema.attendance.date, monthStart(month)), lt(schema.attendance.date, nextMonthStart(month))))
    .orderBy(asc(schema.attendance.date));
  const todayRow = rows.find((r) => r.date === today);
  const approved = rows.filter((r) => r.approved);
  const count = (k: Status) => approved.filter((r) => r.status === k).length;
  const waiting = rows.length - approved.length;

  return (
    <div className="space-y-4 lg:max-w-2xl">
      <section className="brand-gradient rounded-3xl p-5 text-white shadow-lg shadow-sky-900/15">
        <p className="text-sm text-sky-100">My attendance · {shortDate(today)}</p>
        <h1 className="text-2xl font-extrabold">{s.name}</h1>
        <p className="text-sm text-sky-100">{s.job}</p>
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="font-semibold">Today</h2>
        <MyAttendanceButtons status={todayRow?.status ?? ""} approved={!!todayRow?.approved} />
      </section>

      <section className="card p-4">
        <h2 className="mb-2 font-semibold">{monthLabel(month)}</h2>
        <p className="mb-3 text-sm text-slate-700">
          Present {count("P")} · Absent {count("A")} · Half {count("H")} · Leave {count("L")} · Off {count("O")}
          {waiting ? <span className="text-amber-700"> · {waiting} waiting for approval</span> : null}
        </p>
        {rows.length === 0 ? <p className="text-sm text-slate-600">Nothing marked this month yet.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {[...rows].reverse().map((r) => (
              <li key={r.id} className="flex items-center justify-between py-2">
                <span>{shortDate(r.date)}</span>
                <span className="flex items-center gap-2">
                  <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS[r.status as Status]?.cls ?? ""}`}>{STATUS[r.status as Status]?.label ?? r.status}</span>
                  <span className={`text-xs ${r.approved ? "text-green-700" : "text-amber-700"}`}>{r.approved ? "✓ approved" : "⏳ waiting"}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
