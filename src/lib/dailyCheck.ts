import type { DayComparison } from "@/app/api/transactions/verify/route";

/**
 * Table columns for the daily check: cards, then every commodity distributed
 * on either side. The portal can list a commodity at 0 on every day; one that
 * nobody was given in the month gets no column.
 */
export function verifyColumns(days: DayComparison[]): string[] {
  const names = new Set<string>();
  for (const d of days) {
    for (const side of [d.gov, d.ours]) {
      for (const [n, q] of Object.entries(side?.qty ?? {})) if (q) names.add(n);
    }
  }
  const order = ["Wheat", "Rice", "Sugar", "Jowar", "SAREE"];
  const sorted = Array.from(names).sort((a, b) => {
    const ia = order.indexOf(a), ib = order.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });
  return ["cards", ...sorted];
}
