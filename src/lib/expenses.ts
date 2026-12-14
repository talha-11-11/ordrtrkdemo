import "server-only";
import { and, desc, gte, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { monthStart, nextMonthStart } from "./dates";
import { EXPENSE_CATEGORIES } from "./expense-types";

export { EXPENSE_CATEGORIES };

/** Staff money from the Staff page that counts as money out (repay comes back in). */
export const STAFF_OUT: Record<string, string> = {
  salary: "Staff salary",
  advance: "Staff advance (udhar)",
  loan: "Staff loan",
  bonus: "Staff bonus",
};

export type MonthMoney = {
  sales: number;        // value of bottles delivered this month
  received: number;     // money collected from customers this month
  bottles: number;
  byCategory: { name: string; amount: number; qty: number }[];
  expenses: number;     // entries on the Expenses page
  staff: { kind: string; label: string; amount: number }[];
  staffOut: number;     // salary + advance + loan + bonus
  staffRepaid: number;  // loan repaid by staff
  spent: number;        // expenses + staffOut - staffRepaid
  profit: number;       // sales - spent
  cashLeft: number;     // received - spent
};

export async function monthMoney(month: string): Promise<MonthMoney> {
  const from = monthStart(month), to = nextMonthStart(month);
  const [[sale], [rec], cats, staffRows] = await Promise.all([
    db.select({
      amount: sql<string>`coalesce(sum(${schema.deliveries.amount}),0)`,
      bottles: sql<string>`coalesce(sum(${schema.deliveries.std} + ${schema.deliveries.disp}),0)`,
    }).from(schema.deliveries).where(and(gte(schema.deliveries.date, from), lt(schema.deliveries.date, to))),
    db.select({ amount: sql<string>`coalesce(sum(${schema.payments.amount}),0)` })
      .from(schema.payments).where(and(gte(schema.payments.date, from), lt(schema.payments.date, to))),
    db.select({
      name: schema.expenses.category,
      amount: sql<string>`sum(${schema.expenses.amount})`,
      qty: sql<string>`coalesce(sum(${schema.expenses.qty}),0)`,
    }).from(schema.expenses).where(and(gte(schema.expenses.date, from), lt(schema.expenses.date, to)))
      .groupBy(schema.expenses.category),
    db.select({ kind: schema.staffMoney.kind, amount: sql<string>`sum(${schema.staffMoney.amount})` })
      .from(schema.staffMoney).where(and(gte(schema.staffMoney.date, from), lt(schema.staffMoney.date, to)))
      .groupBy(schema.staffMoney.kind),
  ]);
  const order = (n: string) => { const i = (EXPENSE_CATEGORIES as readonly string[]).indexOf(n); return i < 0 ? 99 : i; };
  const byCategory = cats.map((c) => ({ name: c.name, amount: Number(c.amount), qty: Number(c.qty) }))
    .sort((a, b) => order(a.name) - order(b.name));
  const expenses = byCategory.reduce((n, c) => n + c.amount, 0);
  const staffMap = new Map(staffRows.map((r) => [r.kind, Number(r.amount)]));
  const staff = Object.entries(STAFF_OUT).map(([kind, label]) => ({ kind, label, amount: staffMap.get(kind) ?? 0 })).filter((x) => x.amount);
  const staffOut = staff.reduce((n, x) => n + x.amount, 0);
  const staffRepaid = staffMap.get("repay") ?? 0;
  const spent = expenses + staffOut - staffRepaid;
  const sales = Number(sale.amount), received = Number(rec.amount);
  return {
    sales, received, bottles: Number(sale.bottles), byCategory, expenses, staff, staffOut, staffRepaid, spent,
    profit: sales - spent, cashLeft: received - spent,
  };
}

export async function expensesForMonth(month: string) {
  return db.select().from(schema.expenses)
    .where(and(gte(schema.expenses.date, monthStart(month)), lt(schema.expenses.date, nextMonthStart(month))))
    .orderBy(desc(schema.expenses.date), desc(schema.expenses.id));
}
