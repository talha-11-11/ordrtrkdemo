import {
  pgTable, serial, integer, text, boolean, timestamp, date, uniqueIndex, index,
} from "drizzle-orm/pg-core";

// Single row (id = 1) holding business settings
export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  businessName: text("business_name").notNull().default("Blue Drop Water"),
  priceStd: integer("price_std").notNull().default(130), // Rs per 19L bottle
  priceDisp: integer("price_disp").notNull().default(0), // 19L dispenser can
  price15: integer("price_15").notNull().default(70), // 1.5L bottle
  price05: integer("price_05").notNull().default(40), // 500ml bottle
  paymentInfo: text("payment_info").notNull().default("JazzCash / Easypaisa: 03XX-XXXXXXX"),
  ownerPhone: text("owner_phone").notNull().default(""),
  // Payment accounts printed on bills (v2)
  jazzcashNumber: text("jazzcash_number").notNull().default(""),
  jazzcashTitle: text("jazzcash_title").notNull().default(""),
  easypaisaNumber: text("easypaisa_number").notNull().default(""),
  easypaisaTitle: text("easypaisa_title").notNull().default(""),
  // Phone notifications (v5): keys are created automatically on first use
  vapidPublic: text("vapid_public").notNull().default(""),
  vapidPrivate: text("vapid_private").notNull().default(""),
  lastReminderDate: text("last_reminder_date").notNull().default(""),
  // Blue Drop Water: bank account, bill rules and the note printed on every bill
  bankName: text("bank_name").notNull().default(""),
  bankAccount: text("bank_account").notNull().default(""),
  bankTitle: text("bank_title").notNull().default(""),
  payBeforeDay: integer("pay_before_day").notNull().default(5),
  billNote: text("bill_note").notNull().default(""),
  cashNotifyPhone: text("cash_notify_phone").notNull().default(""), // customers who pay the rider in cash should WhatsApp this number
  // WhatsApp group reader (laptop bridge reports here)
  waStatus: text("wa_status").notNull().default(""), // "" | qr | connecting | connected | no_group | logged_out
  waQr: text("wa_qr").notNull().default(""),
  waGroup: text("wa_group").notNull().default(""),   // group subject being read
  waGroups: text("wa_groups").notNull().default(""), // groups the linked phone is in (when the name doesn't match)
  waPhone: text("wa_phone").notNull().default(""),
  waSeenAt: timestamp("wa_seen_at"),
});

// App logins (v2). role: "superadmin" (PokitBio) | "admin" (business owner) | "rider" (v4: route + cash only)
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull(),
  name: text("name").notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("admin"), // superadmin | admin (owner) | manager | rider | staff (own attendance only)
  active: boolean("active").notNull().default(true),
  sessionVersion: integer("session_version").notNull().default(1), // bump to log the user out everywhere
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("users_username_uq").on(t.username)]);

export const customers = pgTable("customers", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(), // 923001234567 (no +), "" = no number yet
  society: text("society").notNull(),
  address: text("address").notNull().default(""),
  defaultStd: integer("default_std").notNull().default(0),
  defaultDisp: integer("default_disp").notNull().default(0),
  priceStd: integer("price_std"), // null = use settings price
  priceDisp: integer("price_disp"),
  price15: integer("price_15"),
  price05: integer("price_05"),
  landmark: text("landmark").notNull().default(""), // "near Jamia masjid", for riders on call orders
  openingBalance: integer("opening_balance").notNull().default(0),
  startingCans: integer("starting_cans").notNull().default(0), // empty bottles given to the customer at start (v2)
  deposit: integer("deposit").notNull().default(0), // bottle security deposit received at start (PKR)
  active: boolean("active").notNull().default(true),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  // Delivery cycle (v5): rider picks the next date at each delivery; reminder at 8:30 AM PKT
  nextDelivery: date("next_delivery", { mode: "string" }),
  cycleDays: integer("cycle_days").notNull().default(0), // last gap chosen, pre-selects next time
  // Own delivery days: "" = follow the area's days; weekday digits 0 = Sun … 6 = Sat (e.g. "25" = Tue + Fri);
  // "-" = on call (no fixed days)
  days: text("days").notNull().default(""),
}, (t) => [index("customers_society_idx").on(t.society)]);

export const deliveries = pgTable("deliveries", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  date: date("date").notNull(), // 'YYYY-MM-DD' in Pakistan time
  std: integer("std").notNull().default(0),
  disp: integer("disp").notNull().default(0),
  priceStd: integer("price_std").notNull(), // snapshot
  priceDisp: integer("price_disp").notNull(),
  b15: integer("b15").notNull().default(0), // 1.5L bottles
  b05: integer("b05").notNull().default(0), // 500ml bottles
  price15: integer("price_15").notNull().default(0),
  price05: integer("price_05").notNull().default(0),
  amount: integer("amount").notNull(),
  createdBy: text("created_by").notNull().default(""), // username who entered it (v4)
  // WhatsApp delivery message: pending (rider saved it, owner sends in the evening) |
  // sent | skip (entered later for a past day: no message needed)
  msg: text("msg").notNull().default("pending"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  uniqueIndex("deliveries_customer_date_uq").on(t.customerId, t.date),
  index("deliveries_date_idx").on(t.date),
]);

export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  amount: integer("amount").notNull(),
  method: text("method").notNull().default("cash"), // cash | jazzcash | easypaisa | bank
  note: text("note").notNull().default(""),
  createdBy: text("created_by").notNull().default(""), // username who entered it (v4)
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("payments_date_idx").on(t.date)]);

export const bills = pgTable("bills", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  month: text("month").notNull(), // '2026-11'
  std: integer("std").notNull(),
  disp: integer("disp").notNull(),
  charges: integer("charges").notNull(),
  previousBalance: integer("previous_balance").notNull(),
  paymentsInMonth: integer("payments_in_month").notNull(),
  totalDue: integer("total_due").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  sentAt: timestamp("sent_at"),
}, (t) => [uniqueIndex("bills_customer_month_uq").on(t.customerId, t.month)]);

export const messageLog = pgTable("message_log", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
  kind: text("kind").notNull(), // summary | bill
  period: text("period").notNull(), // '2026-11-01..2026-11-10' or '2026-11'
  status: text("status").notNull(), // sent | dry_run | failed
  detail: text("detail").notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("message_log_lookup_idx").on(t.customerId, t.kind, t.period)]);

// Saved copies of all business data (v3). One automatic copy per day (start of day),
// plus manual copies and an automatic copy just before every restore.
export const backups = pgTable("backups", {
  id: serial("id").primaryKey(),
  label: text("label").notNull(), // daily: "2026-11-19"; others: ISO time
  kind: text("kind").notNull(), // daily | manual | before_restore
  summary: text("summary").notNull().default(""),
  data: text("data").notNull(), // gzip + base64 JSON
  createdBy: text("created_by").notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("backups_kind_label_uq").on(t.kind, t.label)]);

export type Customer = typeof customers.$inferSelect;
export type Delivery = typeof deliveries.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type Bill = typeof bills.$inferSelect;
export type Settings = typeof settings.$inferSelect;
export type User = typeof users.$inferSelect;

// Phones/laptops that turned on reminders (v5)
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------- Staff (attendance, advances, loans, salary) ----------------
export const staff = pgTable("staff", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull().default(""),
  job: text("job").notNull().default("Rider"), // Rider, Helper, Manager, Plant operator…
  salary: integer("salary").notNull().default(0), // monthly salary (PKR)
  joinDate: date("join_date", { mode: "string" }),
  active: boolean("active").notNull().default(true),
  notes: text("notes").notNull().default(""),
  // App login of this staff member (to mark own attendance). Riders can use their rider login.
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("staff_user_uq").on(t.userId)]);

// One row per staff per day: P = present, A = absent, H = half day, L = paid leave, O = off day
export const attendance = pgTable("attendance", {
  id: serial("id").primaryKey(),
  staffId: integer("staff_id").notNull().references(() => staff.id, { onDelete: "cascade" }),
  date: date("date", { mode: "string" }).notNull(),
  status: text("status").notNull(),
  markedBy: text("marked_by").notNull().default(""),
  // Staff mark their own day from their login (approved = false); owner approves it daily.
  approved: boolean("approved").notNull().default(true),
  approvedBy: text("approved_by").notNull().default(""),
}, (t) => [uniqueIndex("attendance_staff_date").on(t.staffId, t.date)]);

// Money given to / taken from staff.
// kind: advance (cut from that month's salary) | loan (given, repaid over time)
//       | repay (loan repayment) | salary (salary paid) | bonus | deduction
export const staffMoney = pgTable("staff_money", {
  id: serial("id").primaryKey(),
  staffId: integer("staff_id").notNull().references(() => staff.id, { onDelete: "cascade" }),
  date: date("date", { mode: "string" }).notNull(),
  kind: text("kind").notNull(),
  amount: integer("amount").notNull(),
  month: text("month").notNull().default(""), // salary month this entry counts for (YYYY-MM)
  note: text("note").notNull().default(""),
  createdBy: text("created_by").notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("staff_money_staff_idx").on(t.staffId)]);

export type Staff = typeof staff.$inferSelect;
export type StaffMoney = typeof staffMoney.$inferSelect;

// Delivery days per area / society: owner plans e.g. "Gulshan Iqbal → Mon, Thu".
// days = weekday digits, 0 = Sunday … 6 = Saturday (e.g. "14" = Monday + Thursday).
export const areaDays = pgTable("area_days", {
  society: text("society").primaryKey(),
  days: text("days").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------- Business expenses (water vendor, cans, petrol, chai pani, bills...) ----------------
export const expenses = pgTable("expenses", {
  id: serial("id").primaryKey(),
  date: date("date", { mode: "string" }).notNull(),
  category: text("category").notNull(),
  amount: integer("amount").notNull(),
  qty: integer("qty"), // e.g. bottles bought from the vendor, cans in stock purchase
  note: text("note").notNull().default(""),
  createdBy: text("created_by").notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("expenses_date_idx").on(t.date)]);
export type Expense = typeof expenses.$inferSelect;

// ---------------- On-call orders: customer calls / WhatsApps, a rider says "I'm going" ----------------
// status: open (nobody going yet) | going (riderId is on the way) | delivered | cancelled
export const calls = pgTable("calls", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  std: integer("std").notNull().default(0),
  disp: integer("disp").notNull().default(0),
  b15: integer("b15").notNull().default(0),
  b05: integer("b05").notNull().default(0),
  note: text("note").notNull().default(""),
  source: text("source").notNull().default("call"), // call | whatsapp | rider
  status: text("status").notNull().default("open"),
  riderId: integer("rider_id").references(() => users.id, { onDelete: "set null" }),
  riderName: text("rider_name").notNull().default(""),
  takenAt: timestamp("taken_at"),
  deliveredAt: timestamp("delivered_at"),
  amount: integer("amount").notNull().default(0), // filled when delivered
  cash: integer("cash").notNull().default(0),
  createdBy: text("created_by").notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("calls_status_idx").on(t.status), index("calls_created_idx").on(t.createdAt)]);
export type Call = typeof calls.$inferSelect;

// Every WhatsApp group message read (or pasted by the office), and what the app did with it.
// status: order (made an order) | check (looks like an order, office must pick the customer) | ignored | done (handled by hand)
export const waMessages = pgTable("wa_messages", {
  id: serial("id").primaryKey(),
  waId: text("wa_id"), // WhatsApp message id (no duplicates)
  source: text("source").notNull().default("group"), // group | paste
  chat: text("chat").notNull().default(""),
  fromPhone: text("from_phone").notNull().default(""),
  fromName: text("from_name").notNull().default(""),
  text: text("text").notNull(),
  status: text("status").notNull().default("ignored"),
  std: integer("std").notNull().default(0),
  disp: integer("disp").notNull().default(0),
  b15: integer("b15").notNull().default(0),
  b05: integer("b05").notNull().default(0),
  customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
  callId: integer("call_id").references(() => calls.id, { onDelete: "set null" }),
  sentAt: timestamp("sent_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("wa_messages_wa_id_uq").on(t.waId), index("wa_messages_status_idx").on(t.status)]);
export type WaMessage = typeof waMessages.$inferSelect;
