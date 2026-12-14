import { isValidDate, pkToday } from "@/lib/dates";
import { routeSheetPdf } from "@/lib/reports";
import { currentUser, isOffice } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Printable route sheet for a day (owner / manager). ?date=YYYY-MM-DD&area=... */
export async function GET(req: Request) {
  const me = await currentUser();
  if (!me || !isOffice(me)) return new Response("Only the owner or manager can print the route sheet", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const d = sp.get("date") ?? "";
  const date = isValidDate(d) ? d : pkToday();
  const area = sp.get("area") || undefined;
  const pdf = await routeSheetPdf(date, area);
  return new Response(pdf as BodyInit, {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Route-sheet-${date}${area ? `-${area.replace(/[^\w]+/g, "-")}` : ""}.pdf"`, "Cache-Control": "no-store" },
  });
}
