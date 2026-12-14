/** The four things this plant delivers. Keys match the delivery / order columns. */
export const PRODUCTS = [
  { key: "std", label: "19L Standard", short: "19L Std" },
  { key: "disp", label: "19L Dispenser", short: "19L Disp" },
  { key: "b15", label: "1.5L bottle", short: "1.5L" },
  { key: "b05", label: "500ml bottle", short: "500ml" },
] as const;
export type ProductKey = (typeof PRODUCTS)[number]["key"];
export type Qty = Record<ProductKey, number>;
export const ZERO: Qty = { std: 0, disp: 0, b15: 0, b05: 0 };

/** "2 × 19L Std, 6 × 500ml" */
export function itemsText(q: Partial<Qty>, long = false): string {
  const parts = PRODUCTS.filter((p) => (q[p.key] ?? 0) > 0).map((p) => `${q[p.key]} × ${long ? p.label : p.short}`);
  return parts.join(", ") || "nothing";
}
export const totalQty = (q: Partial<Qty>) => PRODUCTS.reduce((n, p) => n + (q[p.key] ?? 0), 0);
export const amountOf = (q: Partial<Qty>, price: Qty) => PRODUCTS.reduce((n, p) => n + (q[p.key] ?? 0) * price[p.key], 0);
