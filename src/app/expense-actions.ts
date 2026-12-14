"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { isValidDate, pkToday } from "@/lib/dates";
import { requireUser } from "@/lib/session";

type FormState = { error?: string; ok?: boolean } | undefined;

const expenseSchema = z.object({
  date: z.string().trim(),
  category: z.string().trim().min(1, "Pick an expense type").max(60),
  other: z.string().trim().max(60).default(""),
  amount: z.coerce.number().int("Amount must be whole rupees").min(1, "Enter the amount").max(100_000_000),
  qty: z.string().trim().default(""),
  note: z.string().trim().max(200).default(""),
});

/** Add one expense (owner only: expenses and profit are private). */
export async function addExpense(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireUser("owner");
  const p = expenseSchema.safeParse(Object.fromEntries(form.entries()));
  if (!p.success) return { error: p.error.issues[0]?.message || "Invalid input" };
  const { date, amount, note } = p.data;
  if (!isValidDate(date)) return { error: "Pick a date" };
  if (date > pkToday()) return { error: "Date can't be in the future" };
  const category = p.data.category === "Other" && p.data.other ? p.data.other : p.data.category;
  const qty = p.data.qty ? Math.max(0, Math.round(Number(p.data.qty))) || null : null;
  await db.insert(schema.expenses).values({ date, category, amount, qty, note, createdBy: me.name || me.username });
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function deleteExpense(form: FormData) {
  await requireUser("owner");
  const id = Number(form.get("id"));
  if (id) await db.delete(schema.expenses).where(eq(schema.expenses.id, id));
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
}
