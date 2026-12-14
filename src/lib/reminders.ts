import "server-only";
import { and, eq, isNotNull, lte, ne, or } from "drizzle-orm";
import { areasOn, plannedOn } from "@/lib/areadays";
import { db, schema } from "@/db";
import { balances } from "@/lib/data";
import { pkToday } from "@/lib/dates";
import { rs } from "@/lib/format";
import { sendPush, type PushMessage } from "@/lib/push";

const TAG = "aqn-due";

/**
 * Sends today's delivery reminders: one notification per customer due today
 * (or one per colony when many are due). Runs at most ONCE per day: the day is
 * claimed in the database first, so the in-app timer and a cron job can never
 * both send. `force` sends again (testing only).
 */
export async function runReminders({ force = false } = {}) {
  const today = pkToday();
  if (force) {
    await db.update(schema.settings).set({ lastReminderDate: today }).where(eq(schema.settings.id, 1));
  } else {
    const claimed = await db.update(schema.settings)
      .set({ lastReminderDate: today })
      .where(and(eq(schema.settings.id, 1), ne(schema.settings.lastReminderDate, today)))
      .returning({ id: schema.settings.id });
    if (claimed.length === 0) return { today, skipped: "already sent today" };
  }

  const todayAreas = await areasOn(today);
  const [due, doneToday, bal] = await Promise.all([
    db.select().from(schema.customers)
      .where(and(eq(schema.customers.active, true), or(
        and(isNotNull(schema.customers.nextDelivery), lte(schema.customers.nextDelivery, today)),
        plannedOn(today, todayAreas),
      ))),
    db.select({ id: schema.deliveries.customerId }).from(schema.deliveries).where(eq(schema.deliveries.date, today)),
    balances(),
  ]);
  const done = new Set(doneToday.map((d) => d.id));
  const list = due.filter((c) => !done.has(c.id))
    .sort((a, b) => a.society.localeCompare(b.society) || a.address.localeCompare(b.address) || a.name.localeCompare(b.name));
  if (list.length === 0) return { today, due: 0, sent: 0 };

  const late = (d: string) => Math.round((Date.parse(today) - Date.parse(d)) / 86_400_000);
  const bottles = (c: (typeof list)[number]) => {
    const n = c.defaultStd + c.defaultDisp;
    return n ? `${n} ${n === 1 ? "bottle" : "bottles"}` : "";
  };
  let messages: PushMessage[];
  if (list.length <= 6) {
    messages = list.map((c) => {
      const l = c.nextDelivery && c.nextDelivery < today ? late(c.nextDelivery) : 0;
      const owes = bal.get(c.id) ?? 0;
      return {
        title: l > 0 ? `Late ${l} ${l === 1 ? "day" : "days"}: ${c.name}` : `Deliver today: ${c.name}`,
        body: [`${c.society}${c.address ? `, ${c.address}` : ""}`, bottles(c), owes > 0 ? `owes ${rs(owes)}` : ""].filter(Boolean).join(" · "),
        url: "/?s=__due",
        tag: `${TAG}-${c.id}`,
      };
    });
  } else {
    const bySoc = new Map<string, typeof list>();
    for (const c of list) bySoc.set(c.society, [...(bySoc.get(c.society) ?? []), c]);
    messages = [...bySoc.entries()].map(([soc, cs]) => ({
      title: `${soc}: ${cs.length} ${cs.length === 1 ? "delivery" : "deliveries"} today`,
      body: cs.slice(0, 6).map((c) => c.name).join(", ") + (cs.length > 6 ? ` +${cs.length - 6} more` : ""),
      url: "/?s=__due",
      tag: `${TAG}-soc-${soc}`,
    }));
  }
  const r = await sendPush(messages);
  return { today, due: list.length, notifications: messages.length, ...r };
}

