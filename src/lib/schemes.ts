import type { Customer } from "@/types";

/** A card's scheme: the file's own name (NPH, ANNAPURNA, …), else PHH/AAY, else "". */
export function schemeOf(c: Pick<Customer, "scheme" | "schemeName">): string {
  return (c.schemeName || c.scheme || "").trim();
}

/** True when the card's scheme is one the user chose to see; no choice = every scheme. */
export function inVisibleSchemes(c: Pick<Customer, "scheme" | "schemeName">, visible: string[]): boolean {
  return visible.length === 0 || visible.includes(schemeOf(c));
}

/**
 * Every scheme found on these cards with its card count, most cards first.
 * Schemes in `alsoInclude` (already chosen) are listed even with no cards.
 */
export function schemeCounts(
  customers: Pick<Customer, "scheme" | "schemeName">[],
  alsoInclude: string[] = []
): { scheme: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const c of customers) {
    const s = schemeOf(c);
    if (s) counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  for (const s of alsoInclude) if (!counts.has(s)) counts.set(s, 0);
  return Array.from(counts, ([scheme, count]) => ({ scheme, count }))
    .sort((a, b) => b.count - a.count || a.scheme.localeCompare(b.scheme));
}

/**
 * Transactions of the chosen schemes only. A card in the master is judged
 * by its own scheme; a card not in it (another shop's, or unlisted) by the
 * transaction's PHH/AAY. No choice keeps everything.
 */
export function transactionsInSchemes<T extends { srcNo: string; scheme?: string }>(
  transactions: T[],
  cards: Pick<Customer, "srcNo" | "scheme" | "schemeName">[],
  visible: string[]
): T[] {
  if (visible.length === 0) return transactions;
  const bySrc = new Map(cards.map((c) => [c.srcNo, c]));
  return transactions.filter((tx) => {
    const card = bySrc.get(tx.srcNo);
    return visible.includes(card ? schemeOf(card) : (tx.scheme ?? "").trim());
  });
}

/**
 * The schemes in these per-scheme counts, in display order: PHH, AAY, then
 * the rest by size (largest first), then by name.
 */
export function orderedSchemes(...counts: (Record<string, number> | undefined)[]): string[] {
  const size = new Map<string, number>();
  for (const by of counts) for (const [s, n] of Object.entries(by ?? {})) size.set(s, Math.max(size.get(s) ?? 0, n));
  const rank = (s: string) => (s === "PHH" ? 0 : s === "AAY" ? 1 : 2);
  return Array.from(size.keys()).sort(
    (a, b) => rank(a) - rank(b) || (size.get(b) ?? 0) - (size.get(a) ?? 0) || a.localeCompare(b)
  );
}

const SCHEME_COLORS: Record<string, { bar: string; hex: string }> = {
  PHH: { bar: "bg-chart-1", hex: "var(--chart-1)" },
  AAY: { bar: "bg-chart-2", hex: "var(--chart-2)" },
  // The other schemes on the Maharashtra beneficiary file, each its own colour.
  NPH: { bar: "bg-emerald-500", hex: "#10b981" },
  "APL White": { bar: "bg-slate-400", hex: "#94a3b8" },
  "APL (Farmer)": { bar: "bg-lime-600", hex: "#65a30d" },
  "BPL Yellow": { bar: "bg-yellow-400", hex: "#facc15" },
  ANNAPURNA: { bar: "bg-rose-500", hex: "#f43f5e" },
  Establishment: { bar: "bg-violet-500", hex: "#8b5cf6" },
  NER: { bar: "bg-cyan-500", hex: "#06b6d4" },
};
const OTHER_COLORS = [
  { bar: "bg-teal-500", hex: "#14b8a6" },
  { bar: "bg-fuchsia-500", hex: "#d946ef" },
  { bar: "bg-orange-400", hex: "#fb923c" },
  { bar: "bg-emerald-500", hex: "#10b981" },
  { bar: "bg-violet-500", hex: "#8b5cf6" },
  { bar: "bg-cyan-500", hex: "#06b6d4" },
  { bar: "bg-rose-500", hex: "#f43f5e" },
  { bar: "bg-lime-600", hex: "#65a30d" },
  { bar: "bg-slate-500", hex: "#64748b" },
];

/** A steady colour per scheme: PHH ink blue, AAY ochre, others from a set by their name. */
export function schemeColor(scheme: string): { bar: string; hex: string } {
  if (SCHEME_COLORS[scheme]) return SCHEME_COLORS[scheme];
  let h = 0;
  for (const ch of scheme) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return OTHER_COLORS[h % OTHER_COLORS.length];
}

/**
 * A family's scheme: the card's own (as in the government file: PHH, AAY,
 * NPH, APL White, …), else the PHH/AAY of its transaction, else PHH.
 */
export function familySchemeOf(card: Pick<Customer, "scheme" | "schemeName"> | undefined, txScheme?: string): string {
  const fromCard = card ? schemeOf(card) : "";
  if (fromCard) return fromCard;
  const tx = (txScheme || "").trim().toUpperCase();
  return tx === "AAY" ? "AAY" : "PHH";
}
