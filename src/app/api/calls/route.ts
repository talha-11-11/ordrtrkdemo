import { boardData } from "@/lib/calls";
import { currentUser } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Live board feed: the Calls page asks every few seconds. */
export async function GET() {
  const me = await currentUser();
  if (!me || me.role === "staff") return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json(await boardData(), { headers: { "Cache-Control": "no-store" } });
}
