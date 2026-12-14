import "server-only";
import type { PDFDocument, PDFFont, PDFPage } from "pdf-lib";
import type { Settings } from "@/db/schema";
import { AQUA_SOFT, AQUA_LINE, INK, LINE, MUTED, OCEAN, WHITE, ZEBRA, hex, right, text } from "./pdf";
import { header, newDoc } from "./staff-pdf";

/** A cell value; BOX = empty box with a border for writing by hand. */
export const BOX = "\u0000box";
export type Col = { label: string; w: number; align?: "l" | "r" | "c" };
export type Section = {
  heading?: string;
  cols: Col[];
  rows: string[][];
  total?: string[];
  rowH?: number;
  empty?: string;
  /** Start on a new page if the whole table doesn't fit where it is. */
  keepTogether?: boolean;
};

type Fonts = { reg: PDFFont; bold: PDFFont };

/**
 * One report: logo header, optional summary tiles, then tables that continue on new
 * pages with their column titles repeated. Portrait or landscape A4.
 */
export async function reportPdf(opts: {
  title: string; sub: string; settings: Settings; landscape?: boolean;
  tiles?: [string, string][]; sections: Section[]; footNote?: string; signatures?: string[];
  /** Blank fields in a box at the top, filled by hand (e.g. rider details). */
  form?: { title: string; fields: string[] };
}) {
  const { doc, f } = await newDoc(`${opts.settings.businessName} ${opts.title} ${opts.sub}`, opts.settings);
  const [W, H] = opts.landscape ? [842, 595] : [595, 842];
  const M = 30, BOTTOM = 46;
  let page!: PDFPage, y = 0;

  const newPage = async () => {
    page = doc.addPage([W, H]);
    y = await header(doc, page, f, opts.settings, opts.title, opts.sub);
  };
  await newPage();

  if (opts.form) {
    const per = opts.landscape ? 4 : 3, rows = Math.ceil(opts.form.fields.length / per);
    const boxH = 22 + rows * 30, cw = (W - 2 * M - 24) / per;
    page.drawRectangle({ x: M, y: y - boxH + 8, width: W - 2 * M, height: boxH, color: WHITE, borderColor: OCEAN, borderWidth: 1 });
    text(page, opts.form.title, M + 12, y - 6, 9, f.bold, OCEAN);
    opts.form.fields.forEach((label, i) => {
      const r = Math.floor(i / per), c = i % per;
      const x = M + 12 + c * cw, fy = y - 34 - r * 30;
      text(page, label, x, fy + 9, 7.5, f.reg, MUTED);
      page.drawLine({ start: { x, y: fy - 4 }, end: { x: x + cw - 14, y: fy - 4 }, thickness: 0.7, color: hex("#94a3b8") });
    });
    y -= boxH + 10;
  }

  if (opts.tiles?.length) {
    const n = opts.tiles.length, gap = 8, tw = (W - 2 * M - gap * (n - 1)) / n;
    opts.tiles.forEach(([l, v], i) => {
      const x = M + i * (tw + gap), last = i === n - 1;
      page.drawRectangle({ x, y: y - 34, width: tw, height: 42, color: last ? OCEAN : AQUA_SOFT, borderColor: last ? OCEAN : AQUA_LINE, borderWidth: 0.8 });
      text(page, l, x + 7, y - 6, 7.5, f.reg, last ? hex("#d9f0fb") : MUTED);
      text(page, fit(v, f.bold, 12.5, tw - 12), x + 7, y - 24, 12.5, f.bold, last ? WHITE : OCEAN);
    });
    y -= 56;
  }

  for (const sec of opts.sections) {
    const rh = sec.rowH ?? 18;
    const tableW = sec.cols.reduce((n, c) => n + c.w, 0);
    const scale = Math.min(1, (W - 2 * M) / tableW);
    const cols = sec.cols.map((c) => ({ ...c, w: c.w * scale }));
    const x0 = M;
    const drawHead = () => {
      page.drawRectangle({ x: x0, y: y - 6, width: tableW * scale, height: 17, color: OCEAN });
      drawRow(page, f, cols, x0, y, cols.map((c) => c.label), f.bold, WHITE, 7.5);
      y -= 17;
    };
    // heading + head row + at least 2 rows must fit
    const need = sec.keepTogether ? (sec.rows.length + 1) * rh : rh * 2;
    if (y - (sec.heading ? 18 : 0) - 17 - need < BOTTOM) await newPage();
    if (sec.heading) { text(page, sec.heading, M, y, 11, f.bold, OCEAN); y -= 16; }
    drawHead();
    if (sec.rows.length === 0) {
      text(page, sec.empty ?? "Nothing.", x0 + 5, y - 2, 8.5, f.reg, MUTED); y -= rh;
    }
    for (let i = 0; i < sec.rows.length; i++) {
      if (y - rh < BOTTOM) { await newPage(); if (sec.heading) { text(page, `${sec.heading} (continued)`, M, y, 9.5, f.bold, MUTED); y -= 14; } drawHead(); }
      if (i % 2) page.drawRectangle({ x: x0, y: y - rh + 11, width: tableW * scale, height: rh, color: ZEBRA });
      const vals = sec.rows[i];
      let x = x0;
      cols.forEach((c, j) => {
        if (vals[j] === BOX) page.drawRectangle({ x: x + 3, y: y - rh + 14, width: c.w - 6, height: rh - 6, borderColor: hex("#94a3b8"), borderWidth: 0.7, color: WHITE });
        x += c.w;
      });
      drawRow(page, f, cols, x0, y + (rh > 18 ? -(rh - 18) / 2 : 0), vals.map((v) => (v === BOX ? "" : v)), f.reg, INK, 8);
      page.drawLine({ start: { x: x0, y: y - rh + 11 }, end: { x: x0 + tableW * scale, y: y - rh + 11 }, thickness: 0.35, color: LINE });
      y -= rh;
    }
    if (sec.total) {
      if (y - 18 < BOTTOM) await newPage();
      page.drawRectangle({ x: x0, y: y - 6, width: tableW * scale, height: 17, color: AQUA_SOFT });
      drawRow(page, f, cols, x0, y, sec.total.map((v) => (v === BOX ? "" : v)), f.bold, OCEAN, 8);
      y -= 18;
    }
    y -= 14;
  }

  if (opts.signatures?.length) {
    if (y - 50 < BOTTOM) await newPage();
    const n = opts.signatures.length, w = (W - 2 * M - 30 * (n - 1)) / n;
    opts.signatures.forEach((s, i) => {
      const x = M + i * (w + 30);
      page.drawLine({ start: { x, y: y - 26 }, end: { x: x + w, y: y - 26 }, thickness: 0.7, color: MUTED });
      text(page, s, x, y - 38, 8.5, f.reg, MUTED);
    });
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: 30 }, end: { x: W - M, y: 30 }, thickness: 0.5, color: LINE });
    if (opts.footNote) text(p, opts.footNote, M, 19, 7, f.reg, MUTED);
    right(p, `Page ${i + 1} of ${pages.length}  ·  PokitBio`, W - M, 19, 7, f.reg, MUTED);
  });
  return doc.save();
}

function fit(v: string, font: PDFFont, size: number, max: number) {
  if (font.widthOfTextAtSize(v, size) <= max) return v;
  let s = v;
  while (s.length > 1 && font.widthOfTextAtSize(`${s}.`, size) > max) s = s.slice(0, -1);
  return `${s}.`;
}

function drawRow(page: PDFPage, f: Fonts, cols: Col[], x0: number, y: number, vals: string[], font: PDFFont, color: ReturnType<typeof hex>, size: number) {
  let x = x0;
  cols.forEach((c, i) => {
    const v = fit(vals[i] ?? "", font, size, c.w - 8);
    if (c.align === "r") right(page, v, x + c.w - 4, y, size, font, color);
    else if (c.align === "c") text(page, v, x + (c.w - font.widthOfTextAtSize(v, size)) / 2, y, size, font, color);
    else text(page, v, x + 4, y, size, font, color);
    x += c.w;
  });
}

export type { PDFDocument };
