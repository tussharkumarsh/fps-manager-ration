import type { MachineDistribution, MachineDistributionEntries } from "@/types";

/** Items the summary covers: every item a transaction carries. */
export const MACHINE_ITEMS = [
  { key: "wheat", unit: "Kg" },
  { key: "rice", unit: "Kg" },
  { key: "sugar", unit: "Kg" },
  { key: "jowar", unit: "Kg" },
  { key: "saree", unit: "Pkts" },
] as const;
export type MachineItemKey = (typeof MACHINE_ITEMS)[number]["key"];

export interface MachineRow {
  item: MachineItemKey;
  unit: string;
  opening: number;
  /** True when the opening is an earlier month's closing; false when it is entered for this month. */
  openingCarried: boolean;
  allotted: number;
  permitNo: string;
  /** "YYYY-MM-DD", or "" when not entered. */
  permitDate: string;
  distributed: number;
  closing: number;
}

/** To 2 decimals, so carrying closings forward month after month doesn't drift. */
const round = (n: number) => Math.round(n * 100) / 100;
const monthIndex = (year: string | number, month: string | number) => Number(year) * 12 + Number(month);

/**
 * One month of the machine distribution summary. Each item's opening is the
 * closing of the latest earlier saved month that had it; only an item's very
 * first month uses an entered opening. Closing = opening + allotted −
 * distributed. `entries` overrides the saved figures for the month (the
 * unsaved form), so the closing updates while typing.
 */
export function machineMonth(
  records: Pick<MachineDistribution, "year" | "month" | "entries">[],
  year: string,
  month: string,
  entries?: MachineDistributionEntries
): MachineRow[] {
  const target = monthIndex(year, month);
  const carried = new Map<string, number>();
  const earlier = records
    .filter((r) => monthIndex(r.year, r.month) < target)
    .sort((a, b) => monthIndex(a.year, a.month) - monthIndex(b.year, b.month));
  for (const r of earlier) {
    for (const [item, e] of Object.entries(r.entries ?? {})) {
      const opening = carried.has(item) ? carried.get(item)! : e.opening ?? 0;
      carried.set(item, round(opening + (e.allotted || 0) - (e.distributed || 0)));
    }
  }

  const own = entries ?? records.find((r) => monthIndex(r.year, r.month) === target)?.entries ?? {};
  return MACHINE_ITEMS.map(({ key, unit }) => {
    const e = own[key];
    const openingCarried = carried.has(key);
    const opening = round(openingCarried ? carried.get(key)! : e?.opening ?? 0);
    const allotted = round(e?.allotted || 0);
    const distributed = round(e?.distributed || 0);
    return {
      item: key, unit, opening, openingCarried, allotted,
      permitNo: e?.permitNo ?? "", permitDate: e?.permitDate ?? "",
      distributed, closing: round(opening + allotted - distributed),
    };
  });
}
