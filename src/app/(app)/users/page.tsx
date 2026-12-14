import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { setUserActive } from "@/app/actions";
import { BackIcon } from "@/components/icons";
import { NewUserForm, ResetPasswordForm } from "@/components/UserForms";
import { accessForJob } from "@/lib/jobs";
import { ROLE_LABEL, pageUser } from "@/lib/session";

// App logins. Owners are added here. Riders, managers and all other staff are
// added on the Staff page: their job decides what their login can do.
export default async function LoginsPage() {
  const me = await pageUser("owner");
  const rows = await db.select({ u: schema.users, staffId: schema.staff.id, staffName: schema.staff.name, job: schema.staff.job })
    .from(schema.users).leftJoin(schema.staff, eq(schema.staff.userId, schema.users.id))
    .orderBy(asc(schema.users.username));
  const visible = me.role === "superadmin" ? rows : rows.filter((r) => r.u.role !== "superadmin");
  const owners = visible.filter((r) => r.u.role === "admin" || r.u.role === "superadmin");
  const staff = visible.filter((r) => r.u.role !== "admin" && r.u.role !== "superadmin");

  const card = (r: (typeof rows)[number]) => {
    const u = r.u;
    return (
      <li key={u.id} className="card space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-semibold">{r.staffName || u.name || u.username} {u.id === me.id && <span className="text-xs text-slate-600">(you)</span>}</p>
            <p className="text-sm text-slate-600">@{u.username}{r.job ? ` · ${r.job}: ${accessForJob(r.job)}` : ""}</p>
            {r.staffId && <Link href={`/staff/${r.staffId}`} className="text-xs font-semibold text-brand hover:underline">Staff details ›</Link>}
          </div>
          <div className="flex flex-wrap justify-end gap-1.5">
            <span className="rounded-full bg-sky-100 px-2.5 py-1 text-xs font-semibold text-ocean">{r.job || (ROLE_LABEL[u.role] ?? u.role)}</span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${u.active ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-700"}`}>
              {u.active ? "Active" : "Blocked"}
            </span>
          </div>
        </div>
        <ResetPasswordForm id={u.id} username={u.username} />
        {u.id !== me.id && (
          <form action={setUserActive}>
            <input type="hidden" name="id" value={u.id} />
            <input type="hidden" name="active" value={u.active ? "false" : "true"} />
            <button className={u.active ? "btn-danger w-full" : "btn-outline w-full"}>{u.active ? "Block this login" : "Unblock this login"}</button>
          </form>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-4 lg:max-w-3xl">
      <Link href="/settings" className="inline-flex items-center gap-1 text-sm font-semibold text-brand"><BackIcon /> Settings</Link>
      <h1 className="text-2xl font-bold">App logins</h1>

      <h2 className="font-semibold text-brand-dark">Owner</h2>
      <ul className="space-y-3">{owners.map(card)}</ul>
      <NewUserForm allowSuper={me.role === "superadmin"} />

      <div className="flex flex-wrap items-end justify-between gap-2 pt-2">
        <h2 className="font-semibold text-brand-dark">Staff logins</h2>
        <Link href="/staff" className="text-sm font-semibold text-brand hover:underline">Add staff on the Staff page ›</Link>
      </div>
      <p className="card p-3 text-sm text-slate-700">
        Riders, managers, helpers: everyone is <b>staff</b>. Add them on the Staff page and give a login there.
        The job decides the access: <b>Rider</b> route + cash, <b>Manager</b> office work, every other job attendance only.
        Everyone marks their own attendance and you approve it.
      </p>
      {staff.length === 0 ? <p className="text-sm text-slate-600">No staff logins yet.</p> : <ul className="space-y-3">{staff.map(card)}</ul>}
    </div>
  );
}
