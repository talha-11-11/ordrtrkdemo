import "server-only";
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { monthStart, nextMonthStart } from "./dates";

export const STATUS = {
  P: { label: "Present", short: "P", cls: "bg-green-600 text-white" },
  A: { label: "Absent", short: "A", cls: "bg-red-600 text-white" },
  H: { label: "Half day", short: "H", cls: "bg-amber-500 text-white" },
  L: { label: "Paid leave", short: "L", cls: "bg-sky-600 text-white" },
  O: { label: "Off day", short: "O", cls: "bg-slate-500 text-white" },
} as const;
export type Status = keyof typeof STATUS;

export const KIND = {
  advance: { label: "Advance", note: "cut from that month's salary", sign: -1 },
  loan: { label: "Loan given", note: "repaid over time", sign: 0 },
  repay: { label: "Loan repayment", note: "cut from that month's salary", sign: -1 },
  bonus: { label: "Bonus", note: "added to that month's salary", sign: 1 },
  deduction: { label: "Deduction", note: "fine / damage, cut from salary", sign: -1 },
  salary: { label: "Salary paid", note: "money handed over", sign: 0 },
} as const;
export type Kind = keyof typeof KIND;

export const daysInMonth = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();

export type SalaryRow = {
  staff: typeof schema.staff.$inferSelect;
  present: number; absent: number; half: number; leave: number; off: number; marked: number;
  pending: number; advances: number; repay: number; bonus: number; deduction: number;
  net: number; paid: number; remaining: number; loanBalance: number;
};

/**
 * Salary sheet for a month. Attendance is a record only: no salary is cut for
 * absent, half or off days. Net = salary − advances − loan repayments − deductions + bonus.
 * Counts use approved attendance; staff's own marks waiting for approval are counted apart.
 */
export async function salarySheet(month: string, onlyId?: number): Promise<SalaryRow[]> {
  const from = monthStart(month), to = nextMonthStart(month);
  const [people, att, money] = await Promise.all([
    db.select().from(schema.staff).orderBy(asc(schema.staff.name)),
    db.select().from(schema.attendance).where(and(gte(schema.attendance.date, from), lt(schema.attendance.date, to))),
    db.select().from(schema.staffMoney),
  ]);
  return people
    .filter((p) => (onlyId ? p.id === onlyId : p.active || money.some((x) => x.staffId === p.id && x.month === month)))
    .map((p) => {
      const mineAtt = att.filter((x) => x.staffId === p.id);
      const a = mineAtt.filter((x) => x.approved);
      const count = (s: Status) => a.filter((x) => x.status === s).length;
      const mine = money.filter((x) => x.staffId === p.id);
      const sum = (k: Kind, m?: string) => mine.filter((x) => x.kind === k && (!m || x.month === m)).reduce((n, x) => n + x.amount, 0);
      const advances = sum("advance", month), repay = sum("repay", month), bonus = sum("bonus", month), deduction = sum("deduction", month);
      const net = p.salary - advances - repay - deduction + bonus;
      const paid = sum("salary", month);
      return {
        staff: p, present: count("P"), absent: count("A"), half: count("H"), leave: count("L"), off: count("O"), marked: a.length,
        pending: mineAtt.length - a.length, advances, repay, bonus, deduction, net, paid, remaining: net - paid,
        loanBalance: sum("loan") - sum("repay"),
      };
    });
}

export type Mark = { status: Status; approved: boolean; markedBy: string };

export async function attendanceOn(date: string) {
  const rows = await db.select().from(schema.attendance).where(eq(schema.attendance.date, date));
  return new Map<number, Mark>(rows.map((r) => [r.staffId, { status: r.status as Status, approved: r.approved, markedBy: r.markedBy }]));
}

/** How many self-marked days are waiting for the owner. */
export async function pendingAttendance() {
  const rows = await db.select({ id: schema.attendance.id }).from(schema.attendance).where(eq(schema.attendance.approved, false));
  return rows.length;
}

export { JOBS, roleForJob, accessForJob } from "./jobs";
