import "server-only";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db, schema } from "@/db";
import type { User } from "@/db/schema";
import { SESSION_COOKIE, readSession } from "./auth";

/** The logged-in user, checked against the database (active + not logged out). */
export const currentUser = cache(async (): Promise<User | null> => {
  const jar = await cookies();
  const s = await readSession(jar.get(SESSION_COOKIE)?.value);
  if (!s) return null;
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, s.u));
  if (!u || !u.active || u.sessionVersion !== s.v) return null;
  return u;
});

/**
 * Roles: superadmin (PokitBio), admin (the owner: everything), manager (office work:
 * route, customers, payments, bills, dashboard, attendance), rider (today's route + cash only),
 * staff (only marks own attendance, which the owner approves).
 * "self" = any login, staff included (own attendance, password). No need = any login except staff.
 */
export type Need = "superadmin" | "owner" | "office" | "self";
export const ROLE_LABEL: Record<string, string> = { superadmin: "Super admin", admin: "Owner", manager: "Manager", rider: "Rider", staff: "Staff" };
export const STAFF_HOME = "/attendance";
export const isOwner = (u: Pick<User, "role">) => u.role === "admin" || u.role === "superadmin";
export const isOffice = (u: Pick<User, "role">) => isOwner(u) || u.role === "manager";

function allowed(u: User, need?: Need) {
  if (need === "self") return true;
  if (u.role === "staff") return false; // staff logins: own attendance only
  if (!need) return true;
  if (need === "superadmin") return u.role === "superadmin";
  if (need === "office") return isOffice(u);
  return isOwner(u);
}

/** For server actions: throws if not logged in or not allowed. */
export async function requireUser(need?: Need): Promise<User> {
  const u = await currentUser();
  if (!u) throw new Error("Please log in again");
  if (!allowed(u, need)) throw new Error(u.role === "staff" ? "Staff logins can only mark their own attendance" : need === "superadmin" ? "Only PokitBio super admin can do this" : need === "office" ? "Only the owner or manager can do this" : "Only the owner can do this");
  return u;
}

/** For pages: redirects to login (or home) instead of throwing. */
export async function pageUser(need?: Need): Promise<User> {
  const u = await currentUser();
  if (!u) redirect("/login");
  if (!allowed(u, need)) redirect(u.role === "staff" ? STAFF_HOME : "/");
  return u;
}
