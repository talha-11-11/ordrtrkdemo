import { currentUser } from "@/lib/session";
import { sendPush } from "@/lib/push";

export const dynamic = "force-dynamic";

/** "Send test" button: a sample reminder to this user's own phones. */
export async function POST() {
  const me = await currentUser();
  if (!me) return Response.json({ error: "Login needed" }, { status: 401 });
  const r = await sendPush([{
    title: "Blue Drop Water · test reminder",
    body: "Reminders are working. Har subah 8:30 baje aaj ki deliveries ka notification aaye ga.",
    url: "/", tag: "ppp-test",
  }], [me.id]);
  return Response.json(r);
}
