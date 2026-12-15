import "server-only";
import { and, desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { balances, getSettings, pricesFor } from "./data";
import { pkToday } from "./dates";
import { messagesToCheck } from "./intake";
import { readerSeen } from "./wa-live";

export type BoardCall = {
  id: number; status: "open" | "going" | "delivered" | "cancelled"; source: string;
  customerId: number; name: string; phone: string; society: string; address: string; landmark: string;
  std: number; disp: number; b15: number; b05: number; note: string;
  price: { std: number; disp: number; b15: number; b05: number };
  balance: number;
  riderId: number | null; riderName: string;
  createdAt: string; takenAt: string | null; deliveredAt: string | null;
  amount: number; cash: number; createdBy: string;
};
export type BoardRider = {
  id: number; name: string; username: string;
  going: { callId: number; name: string; where: string; since: string }[];
  doneToday: number;
};
export type BoardCheck = { id: number; text: string; fromName: string; fromPhone: string; source: string; createdAt: string; std: number; disp: number; b15: number; b05: number };
export type Board = { calls: BoardCall[]; riders: BoardRider[]; checks: BoardCheck[]; wa: { status: string; group: string; seenAt: string | null }; now: string; today: string };

/** Start of today in Pakistan, as a UTC Date (timestamps are stored in UTC). */
function pkDayStartUtc(today: string) {
  return new Date(`${today}T00:00:00+05:00`);
}

/** Everything the live board needs: open + going orders, today's delivered/cancelled ones, and every rider's status. */
export async function boardData(): Promise<Board> {
  const today = pkToday();
  const since = pkDayStartUtc(today);
  const [rows, riders, s, bal, checks] = await Promise.all([
    db.select({ c: schema.calls, cu: schema.customers }).from(schema.calls)
      .innerJoin(schema.customers, eq(schema.customers.id, schema.calls.customerId))
      .where(or(inArray(schema.calls.status, ["open", "going"]), gte(schema.calls.createdAt, since), gte(schema.calls.deliveredAt, since)))
      .orderBy(desc(schema.calls.createdAt)).limit(300),
    db.select({ id: schema.users.id, name: schema.users.name, username: schema.users.username }).from(schema.users)
      .where(and(eq(schema.users.role, "rider"), eq(schema.users.active, true))).orderBy(schema.users.name),
    getSettings(),
    balances(),
    messagesToCheck(),
  ]);
  const calls: BoardCall[] = rows.map(({ c, cu }) => ({
    id: c.id, status: c.status as BoardCall["status"], source: c.source,
    customerId: cu.id, name: cu.name, phone: cu.phone, society: cu.society, address: cu.address, landmark: cu.landmark,
    std: c.std, disp: c.disp, b15: c.b15, b05: c.b05, note: c.note,
    price: pricesFor(cu, s), balance: bal.get(cu.id) ?? 0,
    riderId: c.riderId, riderName: c.riderName,
    createdAt: c.createdAt.toISOString(), takenAt: c.takenAt?.toISOString() ?? null, deliveredAt: c.deliveredAt?.toISOString() ?? null,
    amount: c.amount, cash: c.cash, createdBy: c.createdBy,
  }));
  const board: BoardRider[] = riders.map((r) => ({
    id: r.id, name: r.name || r.username, username: r.username,
    going: calls.filter((c) => c.status === "going" && c.riderId === r.id)
      .map((c) => ({ callId: c.id, name: c.name, where: [c.address, c.society].filter(Boolean).join(", "), since: c.takenAt ?? c.createdAt })),
    doneToday: calls.filter((c) => c.status === "delivered" && c.riderId === r.id && c.deliveredAt && c.deliveredAt >= since.toISOString()).length,
  }));
  return {
    calls, riders: board, now: new Date().toISOString(), today,
    checks: checks.map((m) => ({ id: m.id, text: m.text, fromName: m.fromName, fromPhone: m.fromPhone, source: m.source, createdAt: m.createdAt.toISOString(), std: m.std, disp: m.disp, b15: m.b15, b05: m.b05 })),
    wa: { status: s.waStatus, group: s.waGroup, seenAt: readerSeen(s.waSeenAt)?.toISOString() ?? null },
  };
}

/** Count of orders waiting for a rider (for the nav badge). */
export async function openCount() {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.calls).where(eq(schema.calls.status, "open"));
  return r?.n ?? 0;
}
