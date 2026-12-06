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
