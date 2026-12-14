import { isValidDate, pkToday } from "@/lib/dates";
import { daySummaryPdf } from "@/lib/reports";
import { currentUser, isOffice } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Day summary PDF (owner / manager). ?date=YYYY-MM-DD, default today. */
export async function GET(req: Request) {
  const me = await currentUser();
  if (!me || !isOffice(me)) return new Response("Only the owner or manager can see the day summary", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const d = sp.get("date") ?? "";
  const download = sp.get("download") === "1";
  const date = isValidDate(d) ? d : pkToday();
  const pdf = await daySummaryPdf(date);
  return new Response(pdf as BodyInit, {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `${download ? "attachment" : "inline"}; filename="Blue-Drop-day-summary-${date}.pdf"`, "Cache-Control": "no-store" },
  });
}
