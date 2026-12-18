import type { Transaction } from "@/types";
import { canonicalCommodity } from "./govStock";

/**
 * Commodities (stock items) are never listed by hand: every report, table
 * and card takes its items from the data in front of it — the five
 * transaction columns plus `extraItems` (any commodity the portal sends that
 * has no column, e.g. a new scheme item), the government register, the
 * allotment. An item with nothing in the period isn't shown; a new one shows
 * up by itself.
 *
 * An item's key is canonicalCommodity of its name ("FRice" -> "rice",
 * "Saree Kit" -> "saree", "Wheat-PMGKAY" -> "wheat-pmgkay"), the same key
 * the backend's stockKeyOf gives.
 */

/** The items with their own transaction column; also the order items are shown in. */
export const KNOWN_ITEMS = ["wheat", "rice", "sugar", "jowar", "saree"] as const;
export type KnownItem = (typeof KNOWN_ITEMS)[number];

const KNOWN_UNITS: Record<KnownItem, string> = { wheat: "Kg", rice: "Kg", sugar: "Kg", jowar: "Kg", saree: "Pkts" };

/** Name and unit as the portal gave them, for items without a translation. */
const seenNames = new Map<string, string>();
const seenUnits = new Map<string, string>();

export function isKnownItem(key: string): key is KnownItem {
  return (KNOWN_ITEMS as readonly string[]).includes(key);
}

/** The key of a commodity name; remembers the name (and unit) to label the item with later. */
export function itemKey(name: string, unit?: string): string {
  const key = canonicalCommodity(name);
  if (!key) return key;
  if (!isKnownItem(key) && !seenNames.has(key)) seenNames.set(key, name.trim().replace(/\s+/g, " "));
  if (unit?.trim() && !seenUnits.has(key)) seenUnits.set(key, normalizeUnit(unit));
  return key;
}

/** The portal writes "Kgs", "KG", "PKTS": shown the same way as the known items' units. */
export function normalizeUnit(unit: string): string {
  const u = unit.trim();
  if (/^kgs?\.?$/i.test(u)) return "Kg";
  if (/^pkts?\.?$/i.test(u)) return "Pkts";
  return u;
}

export type ItemCarrier = Partial<Pick<Transaction, KnownItem | "extraItems">>;

/** Every quantity a transaction handed out, by item key; zero quantities left out. */
export function txItems(t: ItemCarrier): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of KNOWN_ITEMS) {
    const q = Number(t[k]) || 0;
    if (q) out[k] = q;
  }
  for (const [name, raw] of Object.entries(t.extraItems ?? {})) {
    const q = Number(raw) || 0;
    if (!q) continue;
    const key = itemKey(name);
    if (key) out[key] = (out[key] || 0) + q;
  }
  return out;
}

/** One item's quantity in a transaction. */
export function txQty(t: ItemCarrier, key: string): number {
  if (isKnownItem(key)) return Number(t[key]) || 0;
  return txItems(t)[key] || 0;
}

/** Item totals over some transactions (only items with a quantity). */
export function sumItems(txs: ItemCarrier[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of txs) {
    for (const [k, q] of Object.entries(txItems(t))) out[k] = (out[k] || 0) + q;
  }
  return out;
}

/**
 * Item keys in display order: those in `order` first (by default wheat,
 * rice, sugar, jowar, saree), then the rest by name. Duplicates dropped.
 */
export function sortItemKeys(keys: Iterable<string>, order: readonly string[] = KNOWN_ITEMS): string[] {
  const rank = (k: string) => {
    const i = order.indexOf(k);
    return i === -1 ? order.length : i;
  };
  return Array.from(new Set(keys)).filter(Boolean).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** The items handed out in some transactions (non-zero total), in display order. */
export function itemsIn(txs: ItemCarrier[], order?: readonly string[]): string[] {
  const totals = sumItems(txs);
  return sortItemKeys(Object.keys(totals).filter((k) => totals[k] !== 0), order);
}

/** An item's unit: Kg / Pkts for the known ones, else what the portal gave ("" when unknown). */
export function itemUnit(key: string): string {
  return isKnownItem(key) ? KNOWN_UNITS[key] : seenUnits.get(key) ?? "";
}

/** An item's name to show: translated for the known ones, else the portal's own name. */
export function itemLabel(key: string, t: (path: `transactions.${string}`) => string): string {
  return isKnownItem(key) ? t(`transactions.${key}`) : seenNames.get(key) ?? key;
}

/** "Wheat (Kg)", or just the name when the unit isn't known. */
export function itemLabelWithUnit(key: string, t: (path: `transactions.${string}`) => string): string {
  const unit = itemUnit(key);
  return unit ? `${itemLabel(key, t)} (${unit})` : itemLabel(key, t);
}
