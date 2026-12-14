import { itemsText } from "./products";
// Message texts opened in the owner's own WhatsApp (free, no API). Safe for client components.
import { shortDate } from "./dates";
import { rs } from "./format";

/** Delivery WhatsApp: today's bottles, any cash taken, and (for cash) a request to notify the owner. */
export function deliveryMessage(p: {
  date: string; std: number; disp: number; b15?: number; b05?: number; business: string; cash?: number; notifyPhone?: string;
}): string {
  const lines = [p.business, `${shortDate(p.date)} delivered: ${itemsText(p, true)}.`];
  if (p.cash) {
    lines.push(`Cash given to delivery boy: ${rs(p.cash)}`);
    if (p.notifyPhone) lines.push(`Please notify the owner on WhatsApp ${p.notifyPhone} after paying cash.`);
  }
  lines.push("Thank you!");
  return lines.join("\n");
}

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "Fri 5 Dec" */
export function weekdayDate(d: string): string {
  return `${WD[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${shortDate(d)}`;
}

type PaySettings = {
  jazzcashNumber: string; jazzcashTitle: string; easypaisaNumber: string; easypaisaTitle: string; paymentInfo: string;
  bankName: string; bankAccount: string; bankTitle: string;
};

/** Payment accounts as short lines, e.g. "EasyPaisa: 0334-3110558 (Nouman Panhwar)". */
export function paymentLines(s: PaySettings): string[] {
  const lines: string[] = [];
  if (s.easypaisaNumber) lines.push(`EasyPaisa: ${s.easypaisaNumber}${s.easypaisaTitle ? ` (${s.easypaisaTitle})` : ""}`);
  if (s.bankAccount) lines.push(`${s.bankName || "Bank"}: ${s.bankAccount}${s.bankTitle ? ` (${s.bankTitle})` : ""}`);
  if (s.jazzcashNumber) lines.push(`JazzCash: ${s.jazzcashNumber}${s.jazzcashTitle ? ` (${s.jazzcashTitle})` : ""}`);
  if (s.paymentInfo) lines.push(s.paymentInfo);
  return lines;
}

const FULL_MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

/** Caption sent with the bill PDF on WhatsApp (Blue Drop Water format). */
export function billMessage(p: {
  name: string; month: string; std: number; disp: number; charges: number; previousBalance: number;
  paid: number; totalDue: number; pay: string[]; business: string; payBeforeDay?: number;
}): string {
  const m = `${FULL_MON[Number(p.month.slice(5, 7)) - 1]}-${p.month.slice(0, 4)}`;
  return [
    `${p.business}`,
    `Water bill - ${p.name}`,
    `Month of ${m}`,
    `Bottles: ${p.std + p.disp}`,
    `Amount: ${rs(p.charges)}`,
    `Previous: ${rs(p.previousBalance)}`,
    `Paid: ${p.paid ? rs(p.paid) : "-"}`,
    p.totalDue < 0 ? `Advance: ${rs(-p.totalDue)}` : `Amount Payable: ${rs(p.totalDue)}`,
    ...(p.totalDue > 0 ? [`Kindly pay before ${ordinal(p.payBeforeDay || 5)}`] : []),
    ...(p.pay.length ? ["", "Payment method:", ...p.pay] : []),
  ].join("\n");
}

export const waLink = (phone: string, text: string) =>
  `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;

/**
 * Payment reminder in the owner's words, with what is still pending per previous month,
 * e.g. "November: Rs 5,550".
 */
export function reminderMessage(p: { months: { label: string; amount: number }[]; easypaisaTitle: string; easypaisaNumber: string }): string {
  return [
    "Dear Customer,",
    "",
    "Your water bill payment is pending. Kindly make the payment at your earliest convenience.",
    "",
    ...p.months.map((m) => `${m.label}: ${rs(m.amount)}`),
    ...(p.months.length > 1 ? [`Total: ${rs(p.months.reduce((t, m) => t + m.amount, 0))}`] : []),
    ...(p.easypaisaNumber ? ["", "EasyPaisa:", ...(p.easypaisaTitle ? [p.easypaisaTitle] : []), p.easypaisaNumber] : []),
  ].join("\n");
}
