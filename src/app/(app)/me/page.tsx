import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { logout } from "@/app/actions";
import InstallButton from "@/components/InstallButton";
import { ChangePasswordForm } from "@/components/UserForms";
import Reminders from "@/components/Reminders";
import { pkToday, shortDate } from "@/lib/dates";
import { cansText, rs } from "@/lib/format";
import { ROLE_LABEL, pageUser } from "@/lib/session";
import { APP_VERSION } from "@/lib/version";

// "My day": what this login delivered and the cash he must hand over today.
export default async function MyDayPage() {
  const who = await pageUser("self");
  if (who.role === "staff") return <StaffAccount name={who.name || who.username} username={who.username} role={ROLE_LABEL[who.role] ?? who.role} />;
  const me = await pageUser("self");
  const today = pkToday();
  const [dels, pays] = await Promise.all([
    db.select({ d: schema.deliveries, name: schema.customers.name })
      .from(schema.deliveries).innerJoin(schema.customers, eq(schema.customers.id, schema.deliveries.customerId))
      .where(and(eq(schema.deliveries.date, today), eq(schema.deliveries.createdBy, me.username)))
      .orderBy(desc(schema.deliveries.id)),
    db.select({ p: schema.payments, name: schema.customers.name })
      .from(schema.payments).innerJoin(schema.customers, eq(schema.customers.id, schema.payments.customerId))
      .where(and(eq(schema.payments.date, today), eq(schema.payments.createdBy, me.username)))
      .orderBy(desc(schema.payments.id)),
  ]);
  const std = dels.reduce((n, x) => n + x.d.std, 0);
  const disp = dels.reduce((n, x) => n + x.d.disp, 0);
  const cash = pays.filter((x) => x.p.method === "cash").reduce((n, x) => n + x.p.amount, 0);
  const other = pays.filter((x) => x.p.method !== "cash").reduce((n, x) => n + x.p.amount, 0);

  return (
    <div className="space-y-4 lg:max-w-3xl">
      <section className="brand-gradient rounded-3xl p-5 text-white shadow-lg shadow-sky-900/15">
        <p className="text-sm text-sky-100">My day · {shortDate(today)}</p>
        <h1 className="text-2xl font-extrabold">{me.name || me.username}</h1>
        <p className="text-sm text-sky-100">{ROLE_LABEL[me.role] ?? me.role}</p>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <Stat label="Homes" value={String(dels.length)} />
          <Stat label="Bottles" value={String(std + disp)} />
          <Stat label="Cash with me" value={rs(cash)} strong />
        </div>
        {other > 0 && <p className="mt-2 text-xs text-sky-100">+ {rs(other)} received by Easypaisa / bank (not in hand)</p>}
      </section>

      <p className="rounded-xl bg-lime-50 p-3 text-sm text-leaf-ink">Hand over <b>{rs(cash)}</b> cash to the owner at the end of the day.</p>

      <section className="card p-4">
        <h2 className="mb-2 font-semibold">Cash I collected</h2>
        {pays.length === 0 ? <p className="text-sm text-slate-600">No payments yet today.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {pays.map(({ p, name }) => (
              <li key={p.id} className="flex justify-between py-2">
                <span>{name} <span className="text-slate-500">· {p.method}</span></span>
                <b className="text-leaf-ink">{rs(p.amount)}</b>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-4">
        <h2 className="mb-2 font-semibold">Deliveries I made</h2>
        {dels.length === 0 ? <p className="text-sm text-slate-600">No deliveries yet today.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {dels.map(({ d, name }) => (
              <li key={d.id} className="flex justify-between py-2">
                <span>{name} <span className="text-slate-500">· {cansText(d.std, d.disp)}</span></span>
                <span className="font-medium">{rs(d.amount)}</span>
              </li>
            ))}
          </ul>
        )}
        {dels.length > 0 && <p className="mt-2 text-xs text-slate-600">Total: {cansText(std, disp)}</p>}
      </section>

      <Reminders />
      <ChangePasswordForm />
      <InstallButton />
      <form action={logout}>
        <button className="btn-outline w-full">Log out ({me.username})</button>
      </form>
      <p className="pb-2 text-center text-xs text-slate-500">Blue Drop Water · Water Plant Management · version {APP_VERSION} · Powered by PokitBio</p>
    </div>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`rounded-xl px-3 py-2 ${strong ? "bg-leaf text-ocean" : "bg-white/15"}`}>
      <p className={`text-xs ${strong ? "font-semibold" : "text-sky-100"}`}>{label}</p>
      <p className="text-lg font-extrabold">{value}</p>
    </div>
  );
}

/** Staff logins: only password and log out (no route, cash or reminders). */
function StaffAccount({ name, username, role }: { name: string; username: string; role: string }) {
  return (
    <div className="space-y-4 lg:max-w-2xl">
      <section className="brand-gradient rounded-3xl p-5 text-white shadow-lg shadow-sky-900/15">
        <p className="text-sm text-sky-100">My account</p>
        <h1 className="text-2xl font-extrabold">{name}</h1>
        <p className="text-sm text-sky-100">{role}</p>
      </section>
      <ChangePasswordForm />
      <InstallButton />
      <form action={logout}>
        <button className="btn-outline w-full">Log out ({username})</button>
      </form>
      <p className="pb-2 text-center text-xs text-slate-500">Blue Drop Water · Water Plant Management · version {APP_VERSION} · Powered by PokitBio</p>
    </div>
  );
}
