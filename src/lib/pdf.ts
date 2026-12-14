import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Bill, Customer, Delivery, Settings } from "@/db/schema";
import { displayPhone, rs } from "./format";

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
// Brand colours taken from the Blue Drop Water logo
const OCEAN = hex("#0d2b5e");
const BLUE = hex("#086aa7");
const AQUA_SOFT = hex("#eef8fd");
const AQUA_LINE = hex("#cde9f6");
const LEAF = hex("#2e9e44");
const LEAF_INK = hex("#077143");
const INK = hex("#0f172a");
const MUTED = hex("#475569");
const LINE = hex("#e2e8f0");
const ZEBRA = hex("#f8fafc");
const WHITE = rgb(1, 1, 1);

// Standard PDF fonts only cover Latin characters; replace anything else.
const safe = (s: string) => s.replace(/[^\x20-\x7E -ÿ]/g, "?");

const fileCache = new Map<string, Uint8Array | null>();
async function publicFile(...parts: string[]): Promise<Uint8Array | null> {
  const key = parts.join("/");
  if (fileCache.has(key)) return fileCache.get(key)!;
  let data: Uint8Array | null = null;
  try { data = await readFile(path.join(process.cwd(), "public", ...parts)); } catch { data = null; }
  fileCache.set(key, data);
  return data;
}
const logo = () => publicFile("logo.png");

function text(page: PDFPage, s: string, x: number, y: number, size: number, font: PDFFont, color = INK) {
  page.drawText(safe(s), { x, y, size, font, color });
}
function right(page: PDFPage, s: string, xRight: number, y: number, size: number, font: PDFFont, color = INK) {
  const t = safe(s);
  page.drawText(t, { x: xRight - font.widthOfTextAtSize(t, size), y, size, font, color });
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const weekday = (d: string) => DAYS[new Date(`${d}T12:00:00Z`).getUTCDay()];
const fullDate = (d: string) => `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
const pkToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());

const ALT_PHONE = "0311-1334413"; // second delivery number printed on the bill header

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const FULL_MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Split text into lines that fit `maxW` (keeps the owner's own line breaks). */
function wrap(s: string, font: PDFFont, size: number, maxW: number): string[] {
  const out: string[] = [];
  for (const para of s.split(/\r?\n/).map(safe)) {
    let line = "";
    for (const w of para.split(/\s+/)) {
      const t = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(t, size) > maxW && line) { out.push(line); line = w; } else line = t;
    }
    out.push(line);
  }
  return out;
}

/**
 * Blue Drop Water water bill (always one A4 page):
 *   Water bill · Month of November-2026 · Bottles · Amount · Previous · Paid · Amount Payable ·
 *   Kindly pay before 5th · delivery dates · Easypaisa / bank details · the owner's note.
 */
export async function billPdf(opts: {
  bill: Bill; customer: Customer; items: Delivery[]; settings: Settings;
}): Promise<Uint8Array> {
  const { bill, customer, items, settings } = opts;
  const doc = await PDFDocument.create();
  doc.setTitle(`${settings.businessName} water bill ${bill.month} - ${customer.name}`);
  doc.setAuthor(settings.businessName);
  doc.setCreator("PokitBio");
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ital = await doc.embedFont(StandardFonts.HelveticaOblique);
  const W = 595, H = 842, M = 40;
  const page = doc.addPage([W, H]);
  const billNo = `${bill.month.replace("-", "")}-${String(customer.id).padStart(4, "0")}`;
  const mIdx = Number(bill.month.slice(5, 7)) - 1;
  const monthText = `${FULL_MON[mIdx]}-${bill.month.slice(0, 4)}`;           // "November-2026"
  const bottles = bill.std + bill.disp;
  const payable = bill.totalDue;

  // ---------- Header band (navy -> blue -> aqua) ----------
  const HB = 120;
  const steps = 80, c0 = [0x0d, 0x2b, 0x5e], c1 = [0x08, 0x6a, 0xa7], c2 = [0x04, 0x9d, 0xd7];
  for (let k = 0; k < steps; k++) {
    const t = k / (steps - 1);
    const [a, b, u] = t < 0.5 ? [c0, c1, t * 2] : [c1, c2, (t - 0.5) * 2];
    const c = a.map((v, j) => (v + (b[j] - v) * u) / 255);
    page.drawRectangle({ x: (W / steps) * k, y: H - HB, width: W / steps + 1, height: HB, color: rgb(c[0], c[1], c[2]) });
  }
  page.drawCircle({ x: W - 60, y: H - 10, size: 80, color: hex("#f9c84a"), opacity: 0.22 }); // sun from the logo
  page.drawRectangle({ x: 0, y: H - HB - 5, width: W, height: 5, color: LEAF });
  const lb = await logo();
  if (lb) {
    const img = await doc.embedPng(lb);
    page.drawCircle({ x: M + 44, y: H - HB / 2, size: 46, color: WHITE });
    page.drawImage(img, { x: M + 2, y: H - HB / 2 - 42, width: 84, height: 84 });
  }
  const tx = lb ? M + 104 : M;
  text(page, settings.businessName, tx, H - 52, 24, bold, WHITE);
  text(page, "Drinking Water  |  Pure Water - Healthy Life!", tx, H - 70, 10, reg, hex("#d9f0fb"));
  const phones = [settings.ownerPhone ? displayPhone(settings.ownerPhone) : "", ALT_PHONE].filter(Boolean).join("  |  ");
  text(page, `For delivery call: ${phones}`, tx, H - 88, 10, bold, WHITE);
  right(page, `Bill # ${billNo}`, W - M, H - 52, 9.5, reg, hex("#d9f0fb"));
  right(page, `Issued ${fullDate(pkToday())}`, W - M, H - 66, 9.5, reg, hex("#d9f0fb"));

  // ---------- Title + customer ----------
  let y = H - HB - 40;
  text(page, "Water bill", M, y, 22, bold, OCEAN);
  text(page, `Month of ${monthText}`, M, y - 20, 12, bold, BLUE);
  right(page, customer.name, W - M, y, 14, bold, INK);
  const addr = [customer.address, customer.society].filter(Boolean).join(", ");
  right(page, addr.length > 52 ? addr.slice(0, 51) + "..." : addr, W - M, y - 16, 9.5, reg, MUTED);
  right(page, displayPhone(customer.phone), W - M, y - 30, 9.5, reg, MUTED);
  y -= 52;

  // ---------- The bill lines (owner's format) ----------
  const boxW = W - 2 * M, rowH = 26;
  const rows: [string, string][] = [
    ["Bottles", String(bottles)],
    ["Amount", rs(bill.charges)],
    ["Previous", rs(bill.previousBalance)],
    ["Paid", bill.paymentsInMonth ? rs(bill.paymentsInMonth) : "-"],
  ];
  const boxH = rows.length * rowH + 44;
  page.drawRectangle({ x: M, y: y - boxH, width: boxW, height: boxH, color: WHITE, borderColor: LINE, borderWidth: 1 });
  let ry = y - 20;
  rows.forEach(([k, v], i) => {
    if (i % 2 === 1) page.drawRectangle({ x: M + 1, y: ry - 8, width: boxW - 2, height: rowH, color: ZEBRA });
    text(page, `${k}:`, M + 16, ry, 12, reg, MUTED);
    right(page, v, W - M - 16, ry, 13, bold, INK);
    ry -= rowH;
  });
  page.drawRectangle({ x: M, y: y - boxH, width: boxW, height: 40, color: payable > 0 ? OCEAN : LEAF });
  text(page, payable < 0 ? "Advance (credit):" : "Amount Payable:", M + 16, y - boxH + 14, 15, bold, WHITE);
  right(page, rs(Math.abs(payable)), W - M - 16, y - boxH + 13, 20, bold, WHITE);
  y -= boxH + 22;
  const day = settings.payBeforeDay || 5;
  if (payable > 0) {
    page.drawRectangle({ x: M, y: y - 8, width: boxW, height: 26, color: hex("#fff7e0") });
    text(page, `Kindly pay before ${ordinal(day)}`, M + 14, y, 12.5, bold, hex("#8a5a00"));
    right(page, `(${ordinal(day)} ${FULL_MON[(mIdx + 1) % 12]})`, W - M - 14, y, 10, reg, hex("#8a5a00"));
    y -= 34;
  }
  const deposit = (customer as Customer & { deposit?: number }).deposit ?? 0;
  text(page, `Empty bottles with you: ${customer.startingCans}${deposit ? `     Bottle deposit: ${rs(deposit)}` : ""}`, M, y, 9.5, reg, MUTED);
  y -= 20;

  // ---------- Delivery dates (compact grid, always fits) ----------
  text(page, `Deliveries in ${FULL_MON[mIdx]} (${items.length})`, M, y, 10.5, bold, INK);
  y -= 14;
  const cols = 4, cw = boxW / cols, gh = 15;
  const perCol = Math.max(1, Math.ceil(items.length / cols));
  const shortD = (d: string) => `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]} ${weekday(d)}`;
  items.forEach((it, k) => {
    const col = Math.floor(k / perCol), row = k % perCol;
    const x = M + col * cw, yy = y - row * gh;
    if (row % 2 === 0) page.drawRectangle({ x, y: yy - 4, width: cw - 6, height: gh, color: AQUA_SOFT });
    text(page, shortD(it.date), x + 5, yy, 8.5, reg, INK);
    right(page, `${it.std + it.disp} btl  ${rs(it.amount)}`, x + cw - 11, yy, 8.5, bold, INK);
  });
  if (!items.length) text(page, "No deliveries this month", M, y, 9, reg, MUTED);
  y -= Math.max(1, perCol) * gh + 12;

  // ---------- Payment details + note (side by side) ----------
  const accounts: { label: string; lines: string[] }[] = [];
  if (settings.easypaisaNumber) accounts.push({ label: "EasyPaisa", lines: [settings.easypaisaNumber, settings.easypaisaTitle].filter(Boolean) });
  if (settings.bankAccount) accounts.push({ label: settings.bankName || "Bank", lines: [settings.bankAccount, settings.bankTitle].filter(Boolean) });
  if (settings.jazzcashNumber) accounts.push({ label: "JazzCash", lines: [settings.jazzcashNumber, settings.jazzcashTitle].filter(Boolean) });
  const leftW = 220, gap = 14, rightW = boxW - leftW - gap;
  const noteLines = wrap(settings.billNote || "", ital, 9.5, rightW - 24);
  const cashLine = settings.cashNotifyPhone
    ? wrap(`Paid cash to the delivery boy? Please notify the owner on WhatsApp: ${settings.cashNotifyPhone}`, bold, 9, rightW - 24) : [];
  const payH = 26 + accounts.reduce((n, a) => n + 16 + a.lines.length * 13, 0) + 8;
  const noteH = 26 + noteLines.length * 12.5 + (cashLine.length ? 8 + cashLine.length * 12 : 0) + 6;
  const blockH = Math.max(payH, noteH);
  const FOOT = 64;
  const top = y - blockH < FOOT + 4 ? FOOT + blockH + 4 : y;   // right under the deliveries, never off the page
  // payment box
  page.drawRectangle({ x: M, y: top - blockH, width: leftW, height: blockH, color: AQUA_SOFT, borderColor: AQUA_LINE, borderWidth: 1 });
  page.drawRectangle({ x: M, y: top - blockH, width: 4, height: blockH, color: LEAF });
  text(page, "PAYMENT METHOD", M + 14, top - 17, 9, bold, BLUE);
  let py = top - 34;
  for (const a of accounts) {
    text(page, a.label, M + 14, py, 10.5, bold, LEAF_INK);
    py -= 14;
    a.lines.forEach((l, i) => { text(page, l, M + 14, py, i === 0 ? 11 : 9.5, i === 0 ? bold : reg, INK); py -= 13; });
    py -= 3;
  }
  // note box
  const nx = M + leftW + gap;
  page.drawRectangle({ x: nx, y: top - blockH, width: rightW, height: blockH, color: hex("#f6fbf4"), borderColor: hex("#d5ecd0"), borderWidth: 1 });
  text(page, "Note:", nx + 12, top - 17, 10, bold, LEAF_INK);
  let ny = top - 32;
  for (const l of noteLines) { text(page, l, nx + 12, ny, 9.5, ital, INK); ny -= 12.5; }
  if (cashLine.length) {
    ny -= 6;
    for (const l of cashLine) { text(page, l, nx + 12, ny, 9, bold, hex("#8a5a00")); ny -= 12; }
  }

  // ---------- Footer ----------
  page.drawRectangle({ x: 0, y: 0, width: W, height: 50, color: AQUA_SOFT });
  page.drawRectangle({ x: 0, y: 50, width: W, height: 1.5, color: AQUA_LINE });
  text(page, `${settings.businessName} - Water Plant Management by PokitBio`, M, 30, 9, bold, OCEAN);
  text(page, "WhatsApp: +92 339 6886174   |   pokitbio.com", M, 16, 8.5, reg, MUTED);
  const pb = await publicFile("pokitbio.png");
  if (pb) {
    const img = await doc.embedPng(pb);
    const h = 26, w = (img.width / img.height) * h;
    page.drawImage(img, { x: W - M - w, y: 12, width: w, height: h });
  }
  return doc.save();
}

// Shared with the staff reports (lib/staff-pdf.ts)
export { hex, OCEAN, BLUE, AQUA_SOFT, AQUA_LINE, LEAF, LEAF_INK, INK, MUTED, LINE, ZEBRA, WHITE, text, right, logo, fullDate, pkToday as pdfToday, FULL_MON, ALT_PHONE };
