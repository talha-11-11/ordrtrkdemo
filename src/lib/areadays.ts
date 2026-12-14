import "server-only";
import { and, eq, inArray, like, or } from "drizzle-orm";
import { db, schema } from "@/db";

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
/** Week shown Monday first, the way people plan it. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** Weekday (0 = Sunday) of a YYYY-MM-DD date. */
export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Map area → set of weekdays it is delivered on. */
export async function areaDaysMap(): Promise<Map<string, Set<number>>> {
  const rows = await db.select().from(schema.areaDays);
  return new Map(rows.map((r) => [r.society, new Set([...r.days].map(Number).filter((n) => n >= 0 && n <= 6))]));
}

/** Areas planned for the weekday of this date. */
export async function areasOn(date: string): Promise<string[]> {
  const wd = weekdayOf(date);
  return [...(await areaDaysMap()).entries()].filter(([, d]) => d.has(wd)).map(([s]) => s).sort();
}

export const daysLabel = (d: Set<number> | undefined) =>
  d && d.size ? WEEK_ORDER.filter((n) => d.has(n)).map((n) => WEEKDAYS[n]).join(", ") : "";

/**
 * Customers planned for this date: their own days include this weekday, or they follow
 * their area (days = "") and the area is planned for it.
 */
export function plannedOn(date: string, todayAreas: string[]) {
  const wd = String(weekdayOf(date));
  return or(
    like(schema.customers.days, `%${wd}%`),
    todayAreas.length ? and(eq(schema.customers.days, ""), inArray(schema.customers.society, todayAreas)) : undefined,
  );
}
