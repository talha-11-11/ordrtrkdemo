// Runs on every start-up:
//  1. applies database migrations (./drizzle). Already-applied ones are skipped and
//     every migration only ADDS tables/columns, so existing data is never touched.
//  2. creates the first logins from environment variables, only if those usernames
//     don't exist yet (passwords changed later in the app are never overwritten).
// Stored times are UTC (a Windows laptop runs on Pakistan time)
process.env.TZ = "UTC";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { sslFor } from "./ssl.mjs";
import { hashPassword } from "./password.mjs";

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: url, max: 1, ssl: sslFor(url) });

async function ensureUser(username, password, role, name) {
  if (!username || !password) {
    console.warn(`No password set for ${role} login (${username || "no username"}), skipped`);
    return;
  }
  const u = username.trim().toLowerCase();
  const { rows } = await pool.query("select id from users where username = $1", [u]);
  if (rows.length) return;
  await pool.query(
    "insert into users (username, name, password_hash, role) values ($1, $2, $3, $4)",
    [u, name, hashPassword(password), role],
  );
  console.log(`Created ${role} login: ${u}`);
}

/**
 * "Arif Arcade" and "ARIF ARCADE" are the same area: names that differ only in capitals or
 * spaces are merged into the spelling most customers use (its delivery days are kept).
 */
async function mergeAreaSpellings() {
  const { rows } = await pool.query(
    `select society, count(*)::int as n from customers group by society order by n desc, society`);
  const key = (s) => s.trim().replace(/\s+/g, " ").toUpperCase();
  const groups = new Map();
  for (const r of rows) groups.set(key(r.society), [...(groups.get(key(r.society)) ?? []), r.society]);
  for (const names of groups.values()) {
    const main = names[0].trim().replace(/\s+/g, " ");
    const others = names.filter((x) => x !== main);
    if (!others.length) continue;
    await pool.query(`update customers set society = $1 where society = any($2)`, [main, others]);
    const days = await pool.query(`select society, days from area_days where society = any($1)`, [[main, ...others]]);
    const keep = days.rows.find((d) => d.society === main && d.days) ?? days.rows.find((d) => d.days);
    await pool.query(`delete from area_days where society = any($1)`, [others]);
    if (keep) await pool.query(
      `insert into area_days (society, days) values ($1, $2) on conflict (society) do update set days = excluded.days`, [main, keep.days]);
    console.log(`Merged areas ${others.map((o) => `"${o}"`).join(", ")} into "${main}"`);
  }
}

/** Demo data on an empty database, so the app can be shown straight away. DEMO_DATA=0 turns it off. */
async function seedDemo() {
  if (process.env.DEMO_DATA === "0") return;
  const { rows: [{ n }] } = await pool.query("select count(*)::int as n from customers");
  if (n > 0) return;
  const pk = (d = 0) => { const t = new Date(Date.now() + 5 * 3600e3 + d * 86400e3); return t.toISOString().slice(0, 10); };
  const areas = ["Gulberg", "Madina Town", "Peoples Colony", "Jinnah Colony", "Susan Road"];
  const first = ["Ahmed", "Bilal", "Hassan", "Imran", "Kamran", "Nadeem", "Rizwan", "Saad", "Tariq", "Usman", "Waqas", "Zeeshan", "Faisal", "Asif", "Junaid",
    "Shahid", "Naveed", "Adeel", "Haris", "Omer", "Arslan", "Fahad", "Salman", "Yasir", "Danish", "Moeen", "Qasim", "Rehan", "Talal", "Zubair"];
  const last = ["Khan", "Butt", "Sheikh", "Malik", "Chaudhry", "Raza", "Iqbal", "Anwar"];
  const marks = ["near Jamia Masjid", "opposite park", "behind Al-Fatah store", "near school gate", "corner house, green gate", "above medical store"];
  const ids = [];
  for (let i = 0; i < 30; i++) {
    const regular = i < 12; // these have a fixed cycle; the rest only order on call
    const r = await pool.query(
      `insert into customers (name, phone, society, address, landmark, days, next_delivery, cycle_days, starting_cans, opening_balance)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
      [i % 7 === 3 ? `${first[i]} General Store` : `${first[i]} ${last[i % last.length]}`, `92300${String(1234500 + i * 37).padStart(7, "0")}`, areas[i % areas.length],
        `House ${10 + i * 3}, Street ${1 + (i % 9)}`, marks[i % marks.length], regular ? "" : "-",
        regular ? pk(i % 3 === 0 ? 0 : 1) : null, regular ? 3 : 0, regular ? 2 : 1, i % 5 === 0 ? 650 : 0]);
    ids.push(r.rows[0].id);
  }
  const { rows: [st] } = await pool.query("select price_std, price_disp, price_15, price_05 from settings where id = 1");
  const riders = (await pool.query("select id, username, name from users where role = 'rider' order by username")).rows;
  // Past 14 days of deliveries + some cash
  let seed = 7; const rnd = (k) => { seed = (seed * 9301 + 49297) % 233280; return Math.floor((seed / 233280) * k); };
  for (let d = -14; d < 0; d++) {
    for (const id of ids) {
      if (rnd(3) !== 0) continue;
      const q = { std: 1 + rnd(2), disp: rnd(4) === 0 ? 1 : 0, b15: rnd(5) === 0 ? 6 : 0, b05: rnd(6) === 0 ? 12 : 0 };
      const amount = q.std * st.price_std + q.disp * st.price_disp + q.b15 * st.price_15 + q.b05 * st.price_05;
      const rider = riders[rnd(Math.max(1, riders.length))];
      await pool.query(
        `insert into deliveries (customer_id, date, std, disp, b15, b05, price_std, price_disp, price_15, price_05, amount, created_by, msg)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'skip') on conflict do nothing`,
        [id, pk(d), q.std, q.disp, q.b15, q.b05, st.price_std, st.price_disp, st.price_15, st.price_05, amount, rider?.username ?? "owner"]);
      if (rnd(2) === 0) await pool.query(`insert into payments (customer_id, date, amount, method, created_by, note) values ($1,$2,$3,'cash',$4,'At delivery')`,
        [id, pk(d), amount, rider?.username ?? "owner"]);
    }
  }
  // Today's calls: waiting, on the way, delivered
  const mins = (m) => new Date(Date.now() - m * 60000).toISOString(); // UTC, like the app
  const call = (cid, q, status, rider, ageMin, extra = {}) => pool.query(
    `insert into calls (customer_id, std, disp, b15, b05, note, source, status, rider_id, rider_name, taken_at, delivered_at, amount, cash, created_by, created_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [cid, q.std ?? 0, q.disp ?? 0, q.b15 ?? 0, q.b05 ?? 0, extra.note ?? "", extra.source ?? "call", status, rider?.id ?? null, rider ? (rider.name || rider.username) : "",
      status === "open" ? null : mins(ageMin - 3), status === "delivered" ? mins(ageMin - 20) : null, extra.amount ?? 0, extra.cash ?? 0, "office", mins(ageMin)]);
  await call(ids[14], { std: 2 }, "open", null, 4, { note: "2nd floor, ring twice" });
  await call(ids[17], { std: 1, b05: 12 }, "open", null, 9, { source: "whatsapp" });
  await call(ids[22], { disp: 1 }, "open", null, 16);
  if (riders[0]) await call(ids[19], { std: 3 }, "going", riders[0], 12);
  if (riders[2]) await call(ids[25], { std: 1, b15: 6 }, "going", riders[2], 7, { source: "whatsapp" });
  for (const [k, r] of [[13, 1], [16, 3], [20, 4], [27, 0]]) {
    if (!riders[r]) continue;
    const amount = 2 * st.price_std;
    await call(ids[k], { std: 2 }, "delivered", riders[r], 120 + k * 5, { amount, cash: k % 2 ? amount : 0 });
    await pool.query(
      `insert into deliveries (customer_id, date, std, disp, b15, b05, price_std, price_disp, price_15, price_05, amount, created_by, msg)
       values ($1,$2,2,0,0,0,$3,$4,$5,$6,$7,$8,'pending') on conflict do nothing`,
      [ids[k], pk(0), st.price_std, st.price_disp, st.price_15, st.price_05, amount, riders[r].username]);
    if (k % 2) await pool.query(`insert into payments (customer_id, date, amount, method, created_by, note) values ($1,$2,$3,'cash',$4,'At delivery (call order)')`,
      [ids[k], pk(0), amount, riders[r].username]);
  }
  // Riders as staff (attendance / salary), a few expenses
  for (const r of riders) {
    await pool.query(`insert into staff (name, phone, job, salary, user_id) values ($1,'','Rider',30000,$2)`, [r.name || r.username, r.id]);
  }
  for (const [d, cat, amt, qty, note] of [[-10, "Water vendor bill", 18000, 300, "RO plant supply"], [-7, "Petrol", 4500, 15, ""], [-5, "Staff chai pani", 900, null, ""],
    [-3, "Cans / bottles stock", 6000, 15, "New 19L cans"], [-1, "Electricity bill", 7200, null, ""]]) {
    await pool.query(`insert into expenses (date, category, amount, qty, note, created_by) values ($1,$2,$3,$4,$5,'owner')`, [pk(d), cat, amt, qty, note]);
  }
  await pool.query(`insert into wa_messages (source, chat, from_name, text, status, std, created_at) values ('group', 'Blue Drop Orders', 'Owner', 'Canal road H# 77 nayi customer hai, 2 bottle', 'check', 2, $1)`, [mins(6)]);
  console.log(`Demo data added: 30 customers, ${riders.length} riders, today's calls`);
}

try {
  await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  console.log("Database ready");
  await ensureUser(process.env.SUPERADMIN_USERNAME || "pokitbio", process.env.SUPERADMIN_PASSWORD, "superadmin", "PokitBio");
  // Demo logins (change the passwords in Settings → Logins, or with env vars before first start)
  await ensureUser(process.env.ADMIN_USERNAME || "owner", process.env.ADMIN_PASSWORD || "owner123", "admin", "Owner");
  await ensureUser("office", process.env.OFFICE_PASSWORD || "office123", "manager", "Office");
  const riderNames = ["Ali", "Bilal", "Usman", "Hamza", "Zubair"];
  for (let i = 0; i < riderNames.length; i++) await ensureUser(`rider${i + 1}`, process.env.RIDER_PASSWORD || "rider123", "rider", riderNames[i]);
  await pool.query(
    `insert into settings (id, business_name, price_std, price_disp, price_15, price_05, payment_info, owner_phone,
       easypaisa_number, easypaisa_title, bank_name, bank_account, bank_title, pay_before_day, bill_note, cash_notify_phone)
     values (1, $1, 150, 180, 70, 40, '', '923001234567', '0300-1234567', 'Blue Drop Water', 'Meezan Bank', '0123-4567890123',
       'Blue Drop Water', 5, '', '0300 1234567') on conflict (id) do nothing`,
    [process.env.BUSINESS_NAME || "Blue Drop Water"],
  );
  await mergeAreaSpellings();
  await seedDemo();
} catch (e) {
  console.error("Start-up database step failed:", e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
