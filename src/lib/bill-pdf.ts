import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { db, schema } from "@/db";
import type { Bill, Customer, Delivery, Settings } from "@/db/schema";
import { displayPhone } from "./format";
import { itemsText, totalQty } from "./products";

/*
 * Blue Drop Water customer bill, laid out like the owner's design:
 * logo header, Customer Bill + Bill No, customer and billing period boxes,
 * date-wise delivery table, Summary + Payment Details, Important Notice +
 * Payment Options, "Thank You" footer. Always one A4 page.
 */

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const NAVY = hex("#0b3a73");
const NAVY_D = hex("#0a2f5f");
const SKY = hex("#d6eaf8");      // light blue bands / boxes
const SKY_L = hex("#eaf4fc");    // page wash
const LINE = hex("#9ec5e8");
const INK = hex("#0f1e33");
const MUTED = hex("#4a5d75");
const GREEN = hex("#1f9d55");
const WHITE = rgb(1, 1, 1);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const safe = (s: string) => s.replace(/[^\x20-\x7E -ÿ]/g, "?");
const n0 = (x: number) => Math.round(x).toLocaleString("en-US");
const ddMonY = (iso: string) => `${iso.slice(8, 10)}-${MON[Number(iso.slice(5, 7)) - 1]}-${iso.slice(0, 4)}`;
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

const cache = new Map<string, Uint8Array | null>();
async function asset(name: string) {
  if (cache.has(name)) return cache.get(name)!;
  let b: Uint8Array | null = null;
  try { b = await readFile(path.join(process.cwd(), "public", "bill", name)); } catch { b = null; }
  cache.set(name, b);
  return b;
}
async function embed(doc: PDFDocument, name: string): Promise<PDFImage | null> {
  const b = await asset(name);
  if (!b) return null;
  return name.endsWith(".png") ? doc.embedPng(b) : doc.embedJpg(b);
}

type F = { reg: PDFFont; bold: PDFFont };
function t(page: PDFPage, s: string, x: number, y: number, size: number, font: PDFFont, color = INK) {
  page.drawText(safe(s), { x, y, size, font, color });
}
function tr(page: PDFPage, s: string, xr: number, y: number, size: number, font: PDFFont, color = INK) {
  const v = safe(s);
  page.drawText(v, { x: xr - font.widthOfTextAtSize(v, size), y, size, font, color });
}
function tc(page: PDFPage, s: string, xc: number, y: number, size: number, font: PDFFont, color = INK) {
  const v = safe(s);
  page.drawText(v, { x: xc - font.widthOfTextAtSize(v, size) / 2, y, size, font, color });
}
function fit(s: string, font: PDFFont, size: number, max: number) {
  let v = safe(s);
  if (font.widthOfTextAtSize(v, size) <= max) return v;
  while (v.length > 1 && font.widthOfTextAtSize(`${v}...`, size) > max) v = v.slice(0, -1);
  return `${v}...`;
}
/** Rectangle with rounded corners (drawn as SVG path). */
function rrect(page: PDFPage, x: number, y: number, w: number, h: number, r: number, o: { fill?: ReturnType<typeof hex>; border?: ReturnType<typeof hex>; bw?: number }) {
  const p = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
  page.drawSvgPath(p, { x, y: y + h, color: o.fill, borderColor: o.border, borderWidth: o.border ? o.bw ?? 1 : 0 });
}
/** Box with a navy title bar on top. Returns the y just under the bar. */
function titled(page: PDFPage, f: F, x: number, yTop: number, w: number, h: number, title: string, barH = 22) {
  rrect(page, x, yTop - h, w, h, 6, { fill: WHITE, border: NAVY, bw: 1.2 });
  rrect(page, x, yTop - barH, w, barH, 6, { fill: NAVY });
  page.drawRectangle({ x, y: yTop - barH, width: w, height: 6, color: NAVY });
  t(page, title, x + 10, yTop - barH + 7, 12.5, f.bold, WHITE);
  return yTop - barH;
}
function check(page: PDFPage, x: number, y: number) {
  page.drawLine({ start: { x, y: y + 3 }, end: { x: x + 3, y }, thickness: 1.8, color: GREEN });
  page.drawLine({ start: { x: x + 3, y }, end: { x: x + 9, y: y + 7 }, thickness: 1.8, color: GREEN });
}

export async function billPdf(opts: { bill: Bill; customer: Customer; items: Delivery[]; settings: Settings }): Promise<Uint8Array> {
  const { bill, customer, items, settings: s } = opts;
  const doc = await PDFDocument.create();
  doc.setTitle(`${s.businessName} bill ${bill.month} - ${customer.name}`);
  doc.setAuthor(s.businessName);
  doc.setCreator("PokitBio");
  const f: F = { reg: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
  const W = 595, H = 842, M = 16;
  const page = doc.addPage([W, H]);
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: SKY_L });

  // Last payment in the bill month (for "Payment Details")
  const start = `${bill.month}-01`;
  const [yy, mm] = bill.month.split("-").map(Number);
  const nextM = mm === 12 ? `${yy + 1}-01` : `${yy}-${String(mm + 1).padStart(2, "0")}`;
  const [last] = await db.select().from(schema.payments)
    .where(and(eq(schema.payments.customerId, customer.id), gte(schema.payments.date, start), lt(schema.payments.date, `${nextM}-01`)))
    .orderBy(desc(schema.payments.date), desc(schema.payments.id)).limit(1);

  const [header, footer, ep, cash, mega, cal] = await Promise.all(
    ["header.jpg", "footer.jpg", "easypaisa.png", "cash.png", "megaphone.png", "calendar.png"].map((n) => embed(doc, n)));

  // ---------- Header artwork (logo + 100% Pure / Safe & Healthy / On Time Delivery) ----------
  let y = H;
  if (header) {
    const hh = (header.height / header.width) * W;
    page.drawImage(header, { x: 0, y: H - hh, width: W, height: hh });
    y = H - hh + 6;
  } else {
    // Drawn header: logo + business name on a navy band, service line on the right
    const HB = 112;
    page.drawRectangle({ x: 0, y: H - HB, width: W, height: HB, color: NAVY });
    page.drawRectangle({ x: 0, y: H - HB - 5, width: W, height: 5, color: hex("#049dd7") });
    const lg = await asset("../logo.png");
    if (lg) { const im = await doc.embedPng(lg); page.drawImage(im, { x: M + 4, y: H - HB + 12, width: 88, height: 88 }); }
    t(page, fit(s.businessName, f.bold, 28, 300), M + 108, H - 52, 28, f.bold, WHITE);
    t(page, "Pure Water... Healthy Life...", M + 110, H - 76, 12, f.reg, hex("#cfe6fb"));
    tr(page, "Drinking Water Delivery Service", W - M, H - 48, 13, f.bold, WHITE);
    tr(page, "19L  |  1.5L  |  500ml  -  On call delivery", W - M, H - 68, 10, f.reg, hex("#cfe6fb"));
    if (s.ownerPhone) tr(page, `Call / WhatsApp: ${displayPhone(s.ownerPhone)}`, W - M, H - 86, 10.5, f.bold, WHITE);
    y = H - HB - 12;
  }

  // ---------- Customer Bill pill + Bill No / Date ----------
  const lastDay = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const billNo = `AN-${yy}${String(mm).padStart(2, "0")}-${customer.id}`;
  const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10); // Pakistan time
  rrect(page, M, y - 38, 222, 38, 6, { fill: NAVY });
  t(page, "Customer Bill", M + 14, y - 27, 23, f.bold, WHITE);
  const bw = 196;
  rrect(page, W - M - bw, y - 42, bw, 42, 6, { fill: NAVY });
  t(page, `Bill No: ${billNo}`, W - M - bw + 12, y - 17, 11.5, f.bold, WHITE);
  t(page, `Bill Date: ${ddMonY(today)}`, W - M - bw + 12, y - 33, 11.5, f.bold, WHITE);
  y -= 50;

  // ---------- Customer details + Billing period ----------
  const cw = 368, boxH = 80;
  rrect(page, M, y - boxH, cw, boxH, 6, { fill: WHITE, border: LINE, bw: 1.2 });
  const lx = M + 12, vx = M + 118;
  const addr = [customer.address, customer.society].filter(Boolean).join(", ") || "-";
  const rowsC: [string, string][] = [["Customer Name", customer.name], ["Address", addr], ["Contact", customer.phone ? displayPhone(customer.phone) : "-"]];
  rowsC.forEach(([l, v], i) => {
    const ry = y - 20 - i * 21;
    t(page, l, lx, ry, 10.5, f.bold, INK);
    t(page, ":", vx - 10, ry, 10.5, f.bold, INK);
    t(page, fit(v, f.reg, 10.5, cw - (vx - M) - 10), vx, ry, 10.5, f.reg, INK);
  });
  const px = M + cw + 10, pw = W - M - px;
  rrect(page, px, y - boxH, pw, boxH, 6, { fill: SKY, border: LINE, bw: 1.2 });
  if (cal) page.drawImage(cal, { x: px + 14, y: y - 33, width: 26, height: 22 });
  t(page, "Billing Period", px + 48, y - 27, 14, f.bold, INK);
  // A bill made during the month covers 1st → today; a finished month covers the whole month
  const endDay = today.slice(0, 7) === bill.month ? Number(today.slice(8, 10)) : lastDay;
  tc(page, `01-${MON[mm - 1]}-${yy} to ${String(endDay).padStart(2, "0")}-${MON[mm - 1]}-${yy}`, px + pw / 2, y - 51, 10.5, f.bold, INK);
  tc(page, `(${endDay} ${endDay === 1 ? "Day" : "Days"}${endDay < lastDay ? " so far" : ""})`, px + pw / 2, y - 66, 10.5, f.reg, INK);
  y -= boxH + 10;

  // ---------- Fixed blocks below the table (sizes decide room for rows) ----------
  const footH = footer ? (footer.height / footer.width) * W : 46;
  const hasBank = !!s.bankAccount;
  const sumH = 110, noteH = hasBank ? 136 : 100, gaps = 10 * 3;
  const tableTop = y;
  const titleBar = 24, headH = 18, totalH = 20;
  const room = tableTop - (footH + noteH + sumH + gaps) - titleBar - headH - totalH;
  const nRows = Math.max(items.length, 1);
  let twoCol = false, per = nRows;
  let rowH = Math.min(19, room / nRows);
  if (rowH < 13) { twoCol = true; per = Math.ceil(nRows / 2); rowH = Math.min(19, room / per); }
  rowH = Math.max(9.5, rowH);
  const fs = rowH >= 16 ? 10.5 : rowH >= 13 ? 9.5 : 8.5;

  // ---------- Delivery Detail (Date-wise) ----------
  const tableH = titleBar + headH + per * rowH + totalH;
  rrect(page, M, tableTop - tableH, W - 2 * M, tableH, 6, { fill: WHITE, border: NAVY, bw: 1.2 });
  rrect(page, M, tableTop - titleBar, W - 2 * M, titleBar, 6, { fill: NAVY });
  page.drawRectangle({ x: M, y: tableTop - titleBar, width: W - 2 * M, height: 6, color: NAVY });
  t(page, "Delivery Detail (Date-wise)", M + 12, tableTop - titleBar + 7, 13.5, f.bold, WHITE);
  if (twoCol) tr(page, `${items.length} deliveries`, W - M - 12, tableTop - titleBar + 8, 9.5, f.reg, WHITE);

  const gap = twoCol ? 8 : 0;
  const halves = twoCol ? 2 : 1;
  const hw = (W - 2 * M - gap * (halves - 1)) / halves;
  // column widths as fractions of the half width
  const cols = twoCol
    ? [{ k: "#", w: 0.08 }, { k: "Date", w: 0.16 }, { k: "Items", w: 0.56 }, { k: "Amount", w: 0.2 }]
    : [{ k: "S.No", w: 0.07 }, { k: "Date", w: 0.15 }, { k: "Day", w: 0.13 }, { k: "Items delivered", w: 0.47 }, { k: "Amount (Rs.)", w: 0.18 }];
  const headY = tableTop - titleBar;
  for (let h = 0; h < halves; h++) {
    const x0 = M + h * (hw + gap);
    page.drawRectangle({ x: x0, y: headY - headH, width: hw, height: headH, color: SKY });
    let cx = x0;
    const xs: number[] = [];
    for (const c of cols) { xs.push(cx); cx += c.w * hw; }
    cols.forEach((c, i) => tc(page, c.k, xs[i] + (c.w * hw) / 2, headY - headH + 5.5, twoCol ? 9 : 10.5, f.bold, INK));
    const slice = items.slice(h * per, h * per + per);
    slice.forEach((d, i) => {
      const ry = headY - headH - (i + 1) * rowH;
      const day = DAYS[new Date(`${d.date}T12:00:00Z`).getUTCDay()];
      const items = itemsText(d);
      const vals = twoCol
        ? [String(h * per + i + 1), `${d.date.slice(8, 10)}-${MON[mm - 1]}`, items, n0(d.amount)]
        : [String(h * per + i + 1), ddMonY(d.date), day, items, n0(d.amount)];
      const itemCol = twoCol ? 2 : 3;
      vals.forEach((v, j) => {
        const cxm = xs[j] + (cols[j].w * hw) / 2;
        const ty = ry + (rowH - fs) / 2 + 1;
        if (j === itemCol || (j === 2 && !twoCol)) t(page, fit(v, f.reg, fs, cols[j].w * hw - 10), xs[j] + 6, ty, fs, f.reg, INK);
        else tc(page, v, cxm, ty, fs, f.reg, INK);
      });
      page.drawLine({ start: { x: x0, y: ry }, end: { x: x0 + hw, y: ry }, thickness: 0.5, color: LINE });
    });
    if (items.length === 0 && h === 0) tc(page, "No deliveries this month", x0 + hw / 2, headY - headH - rowH + 4, 10, f.reg, MUTED);
    // column lines
    const bottom = headY - headH - per * rowH;
    xs.slice(1).forEach((x) => page.drawLine({ start: { x, y: headY }, end: { x, y: bottom }, thickness: 0.6, color: LINE }));
    if (twoCol && h === 1) page.drawLine({ start: { x: x0 - gap / 2, y: headY }, end: { x: x0 - gap / 2, y: bottom }, thickness: 1.2, color: NAVY });
  }
  // total row
  const totY = headY - headH - per * rowH;
  page.drawRectangle({ x: M + 1, y: totY - totalH + 1, width: W - 2 * M - 2, height: totalH - 1, color: SKY });
  const bottles = items.reduce((n, d) => n + totalQty(d), 0);
  const midX = M + (W - 2 * M) * 0.55;
  tr(page, "Total Items", midX - 110, totY - 14, 11.5, f.bold, INK);
  tc(page, String(bottles), midX - 55, totY - 14.5, 13.5, f.bold, INK);
  tr(page, "Total Amount", W - M - 120, totY - 14, 10.5, f.bold, INK);
  tc(page, n0(bill.charges), W - M - 58, totY - 14.5, 13.5, f.bold, INK);
  y = tableTop - tableH - 10;

  // ---------- Summary + Payment Details ----------
  const half = (W - 2 * M - 10) / 2;
  let sy = titled(page, f, M, y, half, sumH, "Summary");
  const totalBal = bill.previousBalance + bill.charges;
  const sumRows: [string, string][] = [["Previous Balance", `Rs. ${n0(bill.previousBalance)}`], ["Current Charges", `Rs. ${n0(bill.charges)}`]];
  sumRows.forEach(([l, v], i) => {
    t(page, l, M + 12, sy - 17 - i * 18, 11, f.reg, INK);
    t(page, ":", M + 130, sy - 17 - i * 18, 11, f.reg, INK);
    t(page, v, M + 145, sy - 17 - i * 18, 11, f.reg, INK);
  });
  page.drawRectangle({ x: M + 1, y: y - sumH + 1, width: half - 2, height: 30, color: SKY });
  t(page, "Total Balance", M + 12, y - sumH + 11, 15, f.bold, INK);
  t(page, ":", M + 130, y - sumH + 11, 15, f.bold, INK);
  t(page, `Rs. ${n0(totalBal)}`, M + 145, y - sumH + 11, 15, f.bold, INK);

  const rx = M + half + 10;
  sy = titled(page, f, rx, y, half, sumH, "Payment Details");
  const payRows: [string, string][] = [
    ["Last Payment", `Rs. ${n0(last?.amount ?? 0)}`],
    ["Payment Date", last ? ddMonY(last.date) : "-"],
  ];
  payRows.forEach(([l, v], i) => {
    t(page, l, rx + 12, sy - 17 - i * 18, 11, f.reg, INK);
    t(page, ":", rx + 120, sy - 17 - i * 18, 11, f.reg, INK);
    t(page, v, rx + 135, sy - 17 - i * 18, 11, f.reg, INK);
  });
  if (bill.paymentsInMonth && last && bill.paymentsInMonth !== last.amount) {
    t(page, `Paid in ${FULL[mm - 1]}: Rs. ${n0(bill.paymentsInMonth)}`, rx + 12, sy - 50, 9, f.reg, MUTED);
  }
  rrect(page, rx, y - sumH, half, 30, 6, { fill: NAVY });
  page.drawRectangle({ x: rx, y: y - sumH + 24, width: half, height: 6, color: NAVY });
  const due = bill.totalDue;
  t(page, due < 0 ? "Advance" : "Balance Due", rx + 12, y - sumH + 10, 15, f.bold, WHITE);
  t(page, ":", rx + 120, y - sumH + 10, 15, f.bold, WHITE);
  t(page, `Rs. ${n0(Math.abs(due))}`, rx + 135, y - sumH + 10, 15, f.bold, WHITE);
  y -= sumH + 10;

  // ---------- Important Notice + Payment Options ----------
  const nw = 330;
  rrect(page, M, y - noteH, nw, noteH, 6, { fill: SKY, border: LINE, bw: 1.2 });
  if (mega) page.drawImage(mega, { x: M + 10, y: y - 30, width: 30, height: 20 });
  t(page, "Important Notice:", M + 48, y - 24, 14, f.bold, NAVY_D);
  const nm = mm === 12 ? 0 : mm, ny = mm === 12 ? yy + 1 : yy;
  const owner = s.ownerPhone ? displayPhone(s.ownerPhone) : "";
  const notes = [
    `Please pay your bill before ${ordinal(s.payBeforeDay || 5)} ${FULL[nm]} ${ny}.`,
    "Timely payments help us provide uninterrupted water services.",
    ...(s.cashNotifyPhone ? [`Paying cash? Please inform us on WhatsApp ${s.cashNotifyPhone}.`] : []),
    ...(owner ? [`For any query, contact us at ${owner}.`] : []),
  ].slice(0, 4);
  notes.forEach((line, i) => {
    const ly = y - 43 - i * 14.5;
    check(page, M + 14, ly);
    t(page, fit(line, f.reg, 9.6, nw - 44), M + 30, ly, 9.6, f.reg, INK);
  });

  const ox = M + nw + 10, ow = W - M - ox;
  const oy = titled(page, f, ox, y, ow, noteH, "Payment Options", 22);
  const cellW = ow / 2;
  page.drawLine({ start: { x: ox + cellW, y: oy - 6 }, end: { x: ox + cellW, y: hasBank ? oy - 76 : y - noteH + 8 }, thickness: 1, color: NAVY });
  if (ep) page.drawImage(ep, { x: ox + cellW / 2 - 28, y: oy - 38, width: 56, height: 32 });
  tc(page, "Pay via EasyPaisa", ox + cellW / 2, oy - 50, 9, f.reg, INK);
  tc(page, s.easypaisaNumber ? `(${s.easypaisaNumber})` : "", ox + cellW / 2, oy - 61, 9, f.reg, INK);
  if (s.easypaisaTitle) tc(page, fit(s.easypaisaTitle, f.reg, 8, cellW - 8), ox + cellW / 2, oy - 72, 8, f.reg, MUTED);
  if (cash) page.drawImage(cash, { x: ox + cellW * 1.5 - 22, y: oy - 38, width: 44, height: 28 });
  tc(page, "Cash Payment", ox + cellW * 1.5, oy - 50, 9, f.reg, INK);
  tc(page, "(With Delivery Boy)", ox + cellW * 1.5, oy - 61, 9, f.reg, INK);
  if (hasBank) {
    // Bank transfer strip under EasyPaisa / Cash
    const bx = ox + 6, bwid = ow - 12, bh = 32, by = y - noteH + 5;
    rrect(page, bx, by, bwid, bh, 5, { fill: SKY, border: LINE, bw: 0.8 });
    const head = [s.bankName || "Bank Transfer", s.bankTitle].filter(Boolean).join(" - ");
    tc(page, fit(head, f.bold, 8.5, bwid - 8), ox + ow / 2, by + 19, 8.5, f.bold, NAVY_D);
    tc(page, fit(`A/C: ${s.bankAccount}`, f.reg, 8.5, bwid - 8), ox + ow / 2, by + 7, 8.5, f.reg, INK);
  }

  // ---------- Footer artwork ("Thank You for Being Our Valued Customer!") ----------
  if (footer) page.drawImage(footer, { x: 0, y: 0, width: W, height: footH });
  else {
    page.drawRectangle({ x: 0, y: 0, width: W, height: 40, color: NAVY });
    page.drawRectangle({ x: 0, y: 40, width: W, height: 3, color: hex("#049dd7") });
    tc(page, `Thank You for Being Our Valued Customer!  -  ${s.businessName}`, W / 2, 15, 13, f.bold, WHITE);
  }

  return doc.save();
}
