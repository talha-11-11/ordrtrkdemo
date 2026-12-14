"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/session";

/** Owner turns one weekday on/off for an area. */
export async function toggleAreaDay(society: string, day: number) {
  await requireUser("owner");
  if (!society || !Number.isInteger(day) || day < 0 || day > 6) throw new Error("Bad day");
  const [row] = await db.select().from(schema.areaDays).where(eqSoc(society));
  const set = new Set([...(row?.days ?? "")].map(Number));
  if (set.has(day)) set.delete(day); else set.add(day);
  const days = [...set].sort().join("");
  await db.insert(schema.areaDays).values({ society, days, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.areaDays.society, set: { days, updatedAt: new Date() } });
  revalidatePath("/areas");
  revalidatePath("/");
}

const eqSoc = (s: string) => eq(schema.areaDays.society, s);
