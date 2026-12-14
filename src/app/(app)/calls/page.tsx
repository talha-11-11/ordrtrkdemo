import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import CallBoard from "@/components/CallBoard";
import { boardData } from "@/lib/calls";
import { balances, getSettings } from "@/lib/data";
import { isOffice, pageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function CallsPage() {
  const me = await pageUser();
  const [board, cs, bal, s] = await Promise.all([
    boardData(),
    db.select().from(schema.customers).where(eq(schema.customers.active, true)).orderBy(asc(schema.customers.name)),
    balances(),
    getSettings(),
  ]);
  const customers = cs.map((c) => ({
    id: c.id, name: c.name, society: c.society, address: c.address, landmark: c.landmark, phone: c.phone, balance: bal.get(c.id) ?? 0,
  }));
  const areas = [...new Set(cs.map((c) => c.society).filter(Boolean))].sort();
  return (
    <CallBoard initial={board} customers={customers} areas={areas} business={s.businessName}
      me={{ id: me.id, name: me.name || me.username, role: me.role, office: isOffice(me) }} />
  );
}
