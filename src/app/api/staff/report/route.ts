import { getSettings } from "@/lib/data";
import { isValidMonth, monthOf, pkToday } from "@/lib/dates";
import { currentUser, isOwner } from "@/lib/session";
import { salarySheet } from "@/lib/staff";
import { staffTeamPdf } from "@/lib/staff-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Whole staff report for a month (owner only: salaries are private). ?m=YYYY-MM */
export async function GET(req: Request) {
  const me = await currentUser();
  if (!me || !isOwner(me)) return new Response("Only the owner can download staff reports", { status: 403 });
  const m = new URL(req.url).searchParams.get("m") ?? "";
  const month = isValidMonth(m) ? m : monthOf(pkToday());
  const [rows, settings] = await Promise.all([salarySheet(month), getSettings()]);
  const pdf = await staffTeamPdf({ month, rows, settings });
  return new Response(pdf as BodyInit, {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="Staff-report-${month}.pdf"`, "Cache-Control": "no-store" },
  });
}
