/**
 * Reads a WhatsApp order message ("Gulberg H# 12 do bottle", "1 dispenser + 1 peti 500ml",
 * "گلبرگ مکان 12 دو بوتل") and finds what was ordered. House / street / phone numbers,
 * "19L", "1.5L", "500ml" and money ("Rs 500") are never taken as quantities.
 */
import { ZERO, type ProductKey, type Qty } from "./products";

export type Parsed = {
  qty: Qty;
  isOrder: boolean;
  phones: string[];   // 923001234567 form
  house: string | null; // "12", "12a"
  street: string | null;
  words: string[];    // remaining plain words (for matching names / areas)
};

const NUM_WORDS: Record<string, number> = {
  ek: 1, aik: 1, ik: 1, one: 1, do: 2, two: 2, teen: 3, tin: 3, three: 3, char: 4, chaar: 4, chār: 4, four: 4,
  panch: 5, paanch: 5, panj: 5, five: 5, che: 6, chay: 6, chhe: 6, chey: 6, chah: 6, six: 6, saat: 7, sat: 7, seven: 7,
  aath: 8, ath: 8, eight: 8, nau: 9, no9: 9, nine: 9, das: 10, dus: 10, ten: 10, gyara: 11, gyarah: 11, eleven: 11,
  bara: 12, barah: 12, twelve: 12, darjan: 12, dozen: 12, pandra: 15, bees: 20, twenty: 20,
};

// Urdu script → roman tokens the rest of the reader understands
const URDU: [RegExp, string][] = [
  [/بوتلیں|بوتلز|بوتل/g, " bottle "], [/کین/g, " can "], [/ڈسپنسر|ڈسپینسر/g, " dispenser "], [/ڈیڑھ/g, " derh "],
  [/لیٹر/g, " liter "], [/چھوٹی|چھوٹا/g, " choti "], [/پیٹی|کارٹن/g, " peti "], [/مکان/g, " makan "], [/گلی/g, " gali "],
  [/ملی/g, " ml "], [/روپے/g, " rupay "],
  [/ایک/g, " ek "], [/دو/g, " do "], [/تین/g, " teen "], [/چار/g, " char "], [/پانچ/g, " panch "], [/چھ/g, " che "],
  [/سات/g, " saat "], [/آٹھ/g, " aath "], [/نو/g, " nau "], [/دس/g, " das "], [/درجن/g, " darjan "],
];
const URDU_DIGITS = "۰۱۲۳۴۵۶۷۸۹", ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

const FILLER = new Set(["x", "×", "*", "wali", "wala", "wale", "ki", "ka", "ke", "of", "ltr", "liter", "litre", "l", "pcs", "pc", "piece", "pieces", "nag", "adad", "ml", "aur", "bhi", "sb", "sahab", "bhai", "plz", "please"]);
const SEP = new Set(["+", ",", "and", "&", "/", "|", "\n"]);

type Tok = { t: "num"; v: number } | { t: "prod"; k: "P19" | "PD" | "P15" | "P05" | "PB" | "PK" } | { t: "word"; w: string } | { t: "sep" };

function normalize(text: string) {
  let s = text.toLowerCase();
  s = s.replace(/[۰-۹]/g, (d) => String(URDU_DIGITS.indexOf(d))).replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
  for (const [re, r] of URDU) s = s.replace(re, r);
  return s;
}

export function parseOrder(text: string): Parsed {
  let s = normalize(text);
  // Phone numbers (kept for matching, removed from quantities)
  const phones: string[] = [];
  s = s.replace(/(?:\+?92|0)\s?3\d{2}[\s-]?\d{7}/g, (m) => { const d = m.replace(/\D/g, ""); phones.push(d.startsWith("92") ? d : `92${d.slice(1)}`); return " "; });
  // House / street numbers
  let house: string | null = null, street: string | null = null;
  s = s.replace(/(?:h\s*#|h\s*no\.?|h\.\s*no\.?|house\s*(?:no\.?|number|#)?|makan(?:\s*(?:no\.?|#))?|plot\s*(?:no\.?|#)?|flat\s*(?:no\.?|#)?)\s*#?\s*(\d+\s?[a-z]?\b(?:\/\d+)?)/g, (_, n: string) => { house ??= n.replace(/\s/g, ""); return " "; });
  s = s.replace(/(?:street|st\.?|gali|lane)\s*(?:no\.?|#)?\s*(\d+)/g, (_, n: string) => { street ??= n; return " "; });
  s = s.replace(/(?:block|sector|phase)\s*[a-z0-9-]+/g, " ");
  // Money is not a quantity
  s = s.replace(/(?:rs\.?|pkr)\s*\d[\d,]*/g, " ").replace(/\d[\d,]*\s*(?:rs|rupees|rupay|rupaye|pkr|\/-)/g, " ");
  // Products (before plain numbers, so "19L", "1.5", "500ml" don't become quantities)
  s = s.replace(/\b19\s*(?:l|ltr|liters?|litres?)\b|\b19\s*(?=bottle|botal|can)/g, " §P19 ")
    .replace(/\b(?:dispen[cs]er|dispenso?r|dispan[cs]er|dispnser|disp|desp[ea]n?ser)s?\b/g, " §PD ")
    .replace(/\b1\.5\s*(?:l|ltr|liters?|litres?)?\b|\bderh\b|\bdairh\b|\bdedh\b|\bdeedh\b/g, " §P15 ")
    .replace(/\b500\s*(?:ml|m\.l)?\b|\bhalf\s*(?:l|ltr|liter|litre)\b|\bchh?ot[ia]\b|\bsmall\b|\bmini\b/g, " §P05 ")
    .replace(/\b(?:bottles?|bott?als?|bott?els?|botlen|botlain|cans?|kains?|gall?ons?|cain)\b/g, " §PB ")
    .replace(/\b(?:darjan|dozen)\b/g, " 12 ")
    .replace(/\b(?:peti|pety|cartons?|cartoons?|packs?|packets?|crates?)\b/g, " §PK ");
  const raw = s.replace(/([+,&/|])/g, " $1 ").split(/\s+/).filter(Boolean);
  const toks: Tok[] = [];
  const words: string[] = [];
  for (const w of raw) {
    if (w.startsWith("§")) toks.push({ t: "prod", k: w.slice(1) as "P19" });
    else if (/^\d{1,3}$/.test(w)) toks.push({ t: "num", v: Number(w) });
    else if (NUM_WORDS[w] !== undefined && w !== "do" ) toks.push({ t: "num", v: NUM_WORDS[w] });
    else if (w === "do") toks.push({ t: "num", v: 2 }); // "do bottle" = 2 (and "bhej do" is filtered below)
    else if (SEP.has(w)) toks.push({ t: "sep" });
    else { toks.push({ t: "word", w }); if (!FILLER.has(w) && w.length > 1) words.push(w.replace(/[^\p{L}\p{N}]/gu, "")); }
  }
  // "bhej do", "de do", "kar do", "dy do": here "do" means "give", not 2
  for (let i = 1; i < toks.length; i++) {
    const p = toks[i - 1], c = toks[i];
    if (c.t === "num" && c.v === 2 && p.t === "word" && /^(bhej|bhaij|bhejo|de|dy|dain|den|kar|kr|send|la|le|pohncha|pohcha|bhijwa|bhejwa)$/.test(p.w)) toks[i] = { t: "word", w: "do" };
  }
  const isFill = (t: Tok | undefined) => t?.t === "word" && FILLER.has(t.w);
  const qty: Qty = { ...ZERO };
  const used = new Set<number>();
  let i = 0;
  while (i < toks.length) {
    if (toks[i].t !== "prod") { i++; continue; }
    // A cluster of product words ("§PD §PB", "§PK §P05", "§P05 wali §PB")
    const start = i; const kinds = new Set<string>();
    while (i < toks.length && (toks[i].t === "prod" || (isFill(toks[i]) && toks[i + 1]?.t === "prod"))) {
      const t = toks[i]; if (t.t === "prod") kinds.add(t.k); i++;
    }
    const end = i - 1;
    const key: ProductKey = kinds.has("PD") ? "disp" : kinds.has("P15") ? "b15" : kinds.has("P05") ? "b05" : "std";
    const pack = kinds.has("PK") ? (key === "b15" ? 6 : key === "b05" ? 12 : 1) : 1;
    // Quantity: the number just before (skipping filler), else just after (not belonging to the next product)
    let n: number | null = null;
    let j = start - 1; while (j >= 0 && isFill(toks[j])) j--;
    const before = toks[j];
    if (before?.t === "num" && !used.has(j)) { n = before.v; used.add(j); }
    else {
      let k = end + 1; while (k < toks.length && isFill(toks[k])) k++;
      const after = toks[k];
      let k2 = k + 1; while (k2 < toks.length && isFill(toks[k2])) k2++;
      if (after?.t === "num" && toks[k2]?.t !== "prod" && !used.has(k)) { n = after.v; used.add(k); }
    }
    // A size alone ("500ml", "1.5") without a count or bottle word is not enough to be an order line
    const strong = kinds.has("PB") || kinds.has("PD") || kinds.has("PK") || kinds.has("P19") || n !== null;
    if (!strong) continue;
    const count = Math.min(500, (n ?? 1) * pack);
    qty[key] += count;
  }
  const isOrder = Object.values(qty).some((v) => v > 0);
  return { qty, isOrder, phones, house, street, words };
}
