import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Settings, Staff, StaffMoney } from "@/db/schema";
import { displayPhone, rs } from "./format";
import {
  AQUA_SOFT, AQUA_LINE, BLUE, FULL_MON, INK, LEAF, LEAF_INK, LINE, MUTED, OCEAN, WHITE, ZEBRA,
  fullDate, hex, logo, pdfToday, right, text,
} from "./pdf";
import { KIND, daysInMonth, type Kind, type SalaryRow, type Status } from "./staff";

const monthName = (m: string) => `${FULL_MON[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const RED = hex("#b91c1c");
const STATUS_COLOR: Record<Status, ReturnType<typeof hex>> = {
  P: hex("#16a34a"), A: hex("#dc2626"), H: hex("#f59e0b"), L: hex("#0284c7"), O: hex("#64748b"),
};
const STATUS_NAME: Record<Status, string> = { P: "Present", A: "Absent", H: "Half day", L: "Leave", O: "Off" };

type Fonts = { reg: PDFFont; bold: PDFFont };

/** Logo band at the top of every report page. Returns the y just under it. */
export async function header(doc: PDFDocument, page: PDFPage, f: Fonts, s: Settings, title: string, sub: string) {
  const { width: W, height: H } = page.getSize();
  const M = 36, HB = 86;
  const steps = 80, c0 = [0x0d, 0x2b, 0x5e], c1 = [0x08, 0x6a, 0xa7], c2 = [0x04, 0x9d, 0xd7];
  for (let k = 0; k < steps; k++) {
    const t = k / (steps - 1);
    const [a, b, u] = t < 0.5 ? [c0, c1, t * 2] : [c1, c2, (t - 0.5) * 2];
    const c = a.map((v, j) => (v + (b[j] - v) * u) / 255);
    page.drawRectangle({ x: (W / steps) * k, y: H - HB, width: W / steps + 1, height: HB, color: rgb(c[0], c[1], c[2]) });
  }
  page.drawRectangle({ x: 0, y: H - HB - 4, width: W, height: 4, color: LEAF });
  const lb = await logo();
  let tx = M;
  if (lb) {
    const img = await doc.embedPng(lb);
    page.drawCircle({ x: M + 31, y: H - HB / 2, size: 33, color: WHITE });
    page.drawImage(img, { x: M + 1, y: H - HB / 2 - 30, width: 60, height: 60 });
    tx = M + 76;
  }
  text(page, s.businessName, tx, H - 38, 19, f.bold, WHITE);
  text(page, "Water Plant Management by PokitBio", tx, H - 54, 9, f.reg, hex("#d9f0fb"));
  right(page, title, W - M, H - 38, 14, f.bold, WHITE);
  right(page, sub, W - M, H - 54, 9.5, f.reg, hex("#d9f0fb"));
  right(page, `Printed ${fullDate(pdfToday())}`, W - M, H - 68, 8.5, f.reg, hex("#d9f0fb"));
  return H - HB - 26;
}

function footer(page: PDFPage, f: Fonts, n: number, total: number) {
  const { width: W } = page.getSize();
  page.drawLine({ start: { x: 36, y: 34 }, end: { x: W - 36, y: 34 }, thickness: 0.6, color: LINE });
  text(page, "No salary is cut for absent, half or off days. Net = salary - advances - loan repayments - deductions + bonus.", 36, 22, 7.5, f.reg, MUTED);
  right(page, `Page ${n} of ${total}  ·  PokitBio`, W - 36, 22, 7.5, f.reg, MUTED);
}

export async function newDoc(title: string, s: Settings) {
  const doc = await PDFDocument.create();
  doc.setTitle(title); doc.setAuthor(s.businessName); doc.setCreator("PokitBio");
  const f = { reg: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
  return { doc, f };
}

/** Whole team for one month: one row per staff member, with totals. Landscape A4, more pages if needed. */
export async function staffTeamPdf(opts: { month: string; rows: SalaryRow[]; settings: Settings }) {
  const { month, rows, settings } = opts;
  const { doc, f } = await newDoc(`${settings.businessName} staff report ${month}`, settings);
  const W = 842, H = 595, M = 36;
  // columns: [label, width, align, value]
  const cols: [string, number, "l" | "r" | "c", (r: SalaryRow) => string][] = [
    ["Staff", 128, "l", (r) => r.staff.name],
    ["Job", 70, "l", (r) => r.staff.job],
    ["Salary", 58, "r", (r) => rs(r.staff.salary)],
    ["P", 22, "c", (r) => String(r.present)],
    ["A", 22, "c", (r) => String(r.absent)],
    ["H", 22, "c", (r) => String(r.half)],
    ["L", 22, "c", (r) => String(r.leave)],
    ["O", 22, "c", (r) => String(r.off)],
    ["Advance", 56, "r", (r) => (r.advances ? rs(r.advances) : "-")],
    ["Loan repay", 58, "r", (r) => (r.repay ? rs(r.repay) : "-")],
    ["Deduction", 56, "r", (r) => (r.deduction ? rs(r.deduction) : "-")],
    ["Bonus", 48, "r", (r) => (r.bonus ? rs(r.bonus) : "-")],
    ["Net", 58, "r", (r) => rs(r.net)],
    ["Paid", 54, "r", (r) => (r.paid ? rs(r.paid) : "-")],
    ["Remaining", 60, "r", (r) => rs(r.remaining)],
    ["Loan left", 54, "r", (r) => (r.loanBalance ? rs(r.loanBalance) : "-")],
  ];
  const tableW = cols.reduce((n, c) => n + c[1], 0);
  const x0 = M + (W - 2 * M - tableW) / 2;
  const RH = 21, perFirst = 16, perNext = 19;
  const pages: SalaryRow[][] = [];
  for (let i = 0; i < Math.max(rows.length, 1); ) {
    const n = pages.length === 0 ? perFirst : perNext;
    pages.push(rows.slice(i, i + n)); i += n;
  }
  const sum = (k: (r: SalaryRow) => number) => rows.reduce((n, r) => n + k(r), 0);

  const drawRow = (page: PDFPage, y: number, vals: string[], font: PDFFont, color = INK, size = 8.5) => {
    let x = x0;
    cols.forEach(([, w, a], i) => {
      const v = vals[i];
      if (a === "l") text(page, v.length > 24 ? `${v.slice(0, 23)}.` : v, x + 5, y, size, font, color);
      else if (a === "r") right(page, v, x + w - 5, y, size, font, color);
      else { const tw = font.widthOfTextAtSize(v, size); text(page, v, x + (w - tw) / 2, y, size, font, color); }
      x += w;
    });
  };

  for (let pi = 0; pi < pages.length; pi++) {
    const page = doc.addPage([W, H]);
    let y = await header(doc, page, f, settings, "Staff salary report", monthName(month));
    if (pi === 0) {
      // summary tiles
      const tiles: [string, string][] = [
        ["Staff", String(rows.length)],
        ["Total salaries", rs(sum((r) => r.staff.salary))],
        ["Advances + repayments", rs(sum((r) => r.advances + r.repay))],
        ["Net payable", rs(sum((r) => r.net))],
        ["Paid", rs(sum((r) => r.paid))],
        ["Remaining", rs(sum((r) => r.remaining))],
      ];
      const tw = (W - 2 * M - 5 * 8) / 6;
      tiles.forEach(([l, v], i) => {
        const x = M + i * (tw + 8);
        page.drawRectangle({ x, y: y - 34, width: tw, height: 42, color: i === 5 ? OCEAN : AQUA_SOFT, borderColor: i === 5 ? OCEAN : AQUA_LINE, borderWidth: 0.8 });
        text(page, l, x + 8, y - 6, 8, f.reg, i === 5 ? hex("#d9f0fb") : MUTED);
        text(page, v, x + 8, y - 24, 13, f.bold, i === 5 ? WHITE : OCEAN);
      });
      y -= 58;
    }
    // table head
    page.drawRectangle({ x: x0, y: y - 7, width: tableW, height: RH, color: OCEAN });
    drawRow(page, y, cols.map((c) => c[0]), f.bold, WHITE, 8);
    y -= RH;
    pages[pi].forEach((r, i) => {
      if (i % 2 === 1) page.drawRectangle({ x: x0, y: y - 7, width: tableW, height: RH, color: ZEBRA });
      drawRow(page, y, cols.map((c) => c[3](r)), f.reg);
      // emphasise net & remaining
      let x = x0; for (const c of cols.slice(0, 12)) x += c[1];
      right(page, rs(r.net), x + cols[12][1] - 5, y, 8.5, f.bold, INK);
      x += cols[12][1] + cols[13][1];
      right(page, rs(r.remaining), x + cols[14][1] - 5, y, 8.5, f.bold, r.remaining > 0 ? BLUE : LEAF_INK);
      page.drawLine({ start: { x: x0, y: y - 7 }, end: { x: x0 + tableW, y: y - 7 }, thickness: 0.4, color: LINE });
      y -= RH;
    });
    if (rows.length === 0) { text(page, "No staff for this month.", x0 + 5, y, 9, f.reg, MUTED); y -= RH; }
    if (pi === pages.length - 1 && rows.length) {
      page.drawRectangle({ x: x0, y: y - 7, width: tableW, height: RH, color: AQUA_SOFT });
      drawRow(page, y, [
        "Total", "", rs(sum((r) => r.staff.salary)),
        String(sum((r) => r.present)), String(sum((r) => r.absent)), String(sum((r) => r.half)), String(sum((r) => r.leave)), String(sum((r) => r.off)),
        rs(sum((r) => r.advances)), rs(sum((r) => r.repay)), rs(sum((r) => r.deduction)), rs(sum((r) => r.bonus)),
        rs(sum((r) => r.net)), rs(sum((r) => r.paid)), rs(sum((r) => r.remaining)), rs(sum((r) => r.loanBalance)),
      ], f.bold, OCEAN);
      y -= RH + 6;
      const pend = sum((r) => r.pending);
      text(page, `P present · A absent · H half day · L leave · O off (approved days only)${pend ? ` · ${pend} self-marked day(s) still waiting for approval` : ""}`, x0, y, 8, f.reg, MUTED);
    }
  }
  const all = doc.getPages();
  all.forEach((p, i) => footer(p, f, i + 1, all.length));
  return doc.save();
}

/** One staff member for one month: details, salary slip, attendance calendar, money given, signatures. */
export async function staffPersonPdf(opts: {
  month: string; row: SalaryRow; att: { date: string; status: Status; approved: boolean }[];
  money: StaffMoney[]; settings: Settings; staff: Staff;
}) {
  const { month, row, att, money, settings, staff } = opts;
  const { doc, f } = await newDoc(`${settings.businessName} staff report ${month} - ${staff.name}`, settings);
  const W = 595, H = 842, M = 36;
  const page = doc.addPage([W, H]);
  let y = await header(doc, page, f, settings, "Staff report", monthName(month));

  // ---- person
  text(page, staff.name, M, y, 20, f.bold, OCEAN);
  right(page, `Monthly salary ${rs(staff.salary)}`, W - M, y + 2, 11, f.bold, INK);
  y -= 17;
  const info = [staff.job, staff.phone ? displayPhone(staff.phone) : "", staff.joinDate ? `joined ${fullDate(staff.joinDate)}` : "", staff.active ? "" : "left the job"].filter(Boolean).join("   |   ");
  text(page, info, M, y, 9.5, f.reg, MUTED);
  y -= 22;

  // ---- salary slip (left) + attendance counts (right)
  const boxTop = y;
  const lw = 290;
  const lines: [string, string, ReturnType<typeof hex>][] = [
    ["Monthly salary", rs(staff.salary), INK],
    ["Advances", row.advances ? `- ${rs(row.advances)}` : "-", RED],
    ["Loan repayment", row.repay ? `- ${rs(row.repay)}` : "-", RED],
    ["Deductions", row.deduction ? `- ${rs(row.deduction)}` : "-", RED],
    ["Bonus", row.bonus ? `+ ${rs(row.bonus)}` : "-", LEAF_INK],
  ];
  page.drawRectangle({ x: M, y: boxTop - 22 * lines.length - 74, width: lw, height: 22 * lines.length + 82, color: WHITE, borderColor: AQUA_LINE, borderWidth: 1 });
  text(page, "SALARY", M + 12, boxTop - 6, 8.5, f.bold, BLUE);
  let ly = boxTop - 26;
  for (const [l, v, c] of lines) { text(page, l, M + 12, ly, 10, f.reg, MUTED); right(page, v, M + lw - 12, ly, 10, f.bold, c); ly -= 22; }
  page.drawRectangle({ x: M, y: ly - 8, width: lw, height: 26, color: OCEAN });
  text(page, "Net salary", M + 12, ly, 11, f.bold, WHITE); right(page, rs(row.net), M + lw - 12, ly, 12, f.bold, WHITE);
  ly -= 26;
  text(page, "Paid", M + 12, ly, 10, f.reg, MUTED); right(page, row.paid ? rs(row.paid) : "-", M + lw - 12, ly, 10, f.bold, INK);
  ly -= 20;
  text(page, "Remaining", M + 12, ly, 10.5, f.bold, BLUE); right(page, rs(row.remaining), M + lw - 12, ly, 11, f.bold, row.remaining > 0 ? BLUE : LEAF_INK);

  const rx = M + lw + 16, rw = W - M - rx;
  page.drawRectangle({ x: rx, y: boxTop - 22 * lines.length - 74, width: rw, height: 22 * lines.length + 82, color: AQUA_SOFT, borderColor: AQUA_LINE, borderWidth: 1 });
  text(page, "ATTENDANCE (APPROVED)", rx + 12, boxTop - 6, 8.5, f.bold, BLUE);
  let ry = boxTop - 26;
  const counts: [Status, number][] = [["P", row.present], ["A", row.absent], ["H", row.half], ["L", row.leave], ["O", row.off]];
  for (const [s, n] of counts) {
    page.drawRectangle({ x: rx + 12, y: ry - 2, width: 9, height: 9, color: STATUS_COLOR[s] });
    text(page, STATUS_NAME[s], rx + 27, ry, 10, f.reg, INK); right(page, String(n), rx + rw - 12, ry, 10, f.bold, INK); ry -= 22;
  }
  text(page, `Not marked: ${Math.max(0, daysInMonth(month) - att.length)} day(s)`, rx + 12, ry, 9, f.reg, MUTED); ry -= 16;
  if (row.pending) text(page, `Waiting for approval: ${row.pending}`, rx + 12, ry, 9, f.bold, hex("#b45309")); ry -= 16;
  text(page, "No salary cut for these days.", rx + 12, ry, 8.5, f.reg, MUTED);
  y = boxTop - 22 * lines.length - 74 - 26;

  // ---- calendar
  text(page, `Attendance calendar · ${monthName(month)}`, M, y, 11, f.bold, OCEAN);
  y -= 14;
  const byDay = new Map(att.map((a) => [Number(a.date.slice(8, 10)), a]));
  const D = daysInMonth(month);
  const firstDow = new Date(`${month}-01T12:00:00Z`).getUTCDay();
  const cw = (W - 2 * M) / 7, ch = 24;
  ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach((d, i) => text(page, d, M + i * cw + 4, y - 10, 8, f.bold, MUTED));
  y -= 16;
  for (let d = 1; d <= D; d++) {
    const cell = firstDow + d - 1, r = Math.floor(cell / 7), c = cell % 7;
    const x = M + c * cw, cy = y - (r + 1) * ch;
    const a = byDay.get(d);
    page.drawRectangle({ x: x + 1, y: cy + 1, width: cw - 2, height: ch - 2, color: a ? STATUS_COLOR[a.status] : ZEBRA, opacity: a && !a.approved ? 0.45 : 1, borderColor: LINE, borderWidth: a ? 0 : 0.5 });
    text(page, String(d), x + 5, cy + ch - 11, 8, f.bold, a ? WHITE : MUTED);
    if (a) right(page, `${STATUS_NAME[a.status]}${a.approved ? "" : "?"}`, x + cw - 5, cy + 6, 7.5, f.reg, WHITE);
  }
  const weeks = Math.ceil((firstDow + D) / 7);
  y -= weeks * ch + 12;
  text(page, "Faded with ? = marked by staff, waiting for approval.  Grey = not marked.", M, y, 7.5, f.reg, MUTED);
  y -= 22;

  // ---- money entries for this salary month
  text(page, `Advances, loans & payments · for ${monthName(month)}`, M, y, 11, f.bold, OCEAN);
  y -= 8;
  const list = money.filter((x) => x.month === month).sort((a, b) => a.date.localeCompare(b.date));
  const maxRows = Math.max(0, Math.floor((y - 140) / 18));
  page.drawRectangle({ x: M, y: y - 20, width: W - 2 * M, height: 18, color: OCEAN });
  text(page, "Date", M + 8, y - 14, 8.5, f.bold, WHITE); text(page, "Type", M + 100, y - 14, 8.5, f.bold, WHITE);
  text(page, "Note", M + 230, y - 14, 8.5, f.bold, WHITE); right(page, "Amount", W - M - 8, y - 14, 8.5, f.bold, WHITE);
  y -= 20;
  if (list.length === 0) { text(page, "Nothing this month.", M + 8, y - 14, 9, f.reg, MUTED); y -= 20; }
  list.slice(0, maxRows).forEach((x, i) => {
    if (i % 2) page.drawRectangle({ x: M, y: y - 18, width: W - 2 * M, height: 18, color: ZEBRA });
    text(page, fullDate(x.date), M + 8, y - 13, 8.5, f.reg, INK);
    text(page, KIND[x.kind as Kind]?.label ?? x.kind, M + 100, y - 13, 8.5, f.bold, INK);
    text(page, x.note.slice(0, 48), M + 230, y - 13, 8.5, f.reg, MUTED);
    right(page, rs(x.amount), W - M - 8, y - 13, 8.5, f.bold, INK);
    y -= 18;
  });
  if (list.length > maxRows) { text(page, `+ ${list.length - maxRows} more entries in the app`, M + 8, y - 13, 8, f.reg, MUTED); y -= 18; }
  y -= 30;
  text(page, `Loan balance (all time): ${rs(row.loanBalance)}`, M, y, 10, f.bold, row.loanBalance > 0 ? RED : LEAF_INK);

  // ---- signatures
  const sy = 70;
  page.drawLine({ start: { x: M, y: sy }, end: { x: M + 180, y: sy }, thickness: 0.7, color: MUTED });
  page.drawLine({ start: { x: W - M - 180, y: sy }, end: { x: W - M, y: sy }, thickness: 0.7, color: MUTED });
  text(page, `${staff.name} (staff)`, M, sy - 12, 8.5, f.reg, MUTED);
  right(page, `Owner (${settings.businessName})`, W - M, sy - 12, 8.5, f.reg, MUTED);
  footer(page, f, 1, 1);
  return doc.save();
}
