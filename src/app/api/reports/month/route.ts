import { isValidMonth, monthOf, pkToday } from "@/lib/dates";
import { monthReportPdf } from "@/lib/reports";
import { currentUser, isOffice, isOwner } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Monthly report PDF (owner / manager). ?m=YYYY-MM, &download=1 to save. */
export async function GET(req: Request) {
  const me = await currentUser();
  if (!me || !isOffice(me)) return new Response("Only the owner or manager can see the monthly report", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const m = sp.get("m") ?? "";
  const month = isValidMonth(m) ? m : monthOf(pkToday());
  const pdf = await monthReportPdf(month, isOwner(me));
  return new Response(pdf as BodyInit, {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `${sp.get("download") === "1" ? "attachment" : "inline"}; filename="Blue-Drop-monthly-report-${month}.pdf"`, "Cache-Control": "no-store" },
  });
}
