import { and, eq, gte, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSettings } from "@/lib/data";
import { isValidMonth, monthOf, monthStart, nextMonthStart, pkToday } from "@/lib/dates";
import { currentUser, isOwner } from "@/lib/session";
import { salarySheet, type Status } from "@/lib/staff";
import { staffPersonPdf } from "@/lib/staff-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** One staff member's report for a month (owner only). ?m=YYYY-MM */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me || !isOwner(me)) return new Response("Only the owner can download staff reports", { status: 403 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("Bad id", { status: 400 });
  const m = new URL(req.url).searchParams.get("m") ?? "";
  const month = isValidMonth(m) ? m : monthOf(pkToday());
  const [[staff], [row], att, money, settings] = await Promise.all([
    db.select().from(schema.staff).where(eq(schema.staff.id, id)),
    salarySheet(month, id),
    db.select().from(schema.attendance).where(and(eq(schema.attendance.staffId, id), gte(schema.attendance.date, monthStart(month)), lt(schema.attendance.date, nextMonthStart(month)))),
    db.select().from(schema.staffMoney).where(eq(schema.staffMoney.staffId, id)),
    getSettings(),
  ]);
  if (!staff || !row) return new Response("Not found", { status: 404 });
  const pdf = await staffPersonPdf({
    month, row, money, settings, staff,
    att: att.map((a) => ({ date: a.date, status: a.status as Status, approved: a.approved })),
  });
  const name = `Staff-report-${month}-${staff.name.replace(/[^\w]+/g, "-")}.pdf`;
  return new Response(pdf as BodyInit, {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
