import type { MachineDistribution, MachineDistributionEntries } from "@/types";
import { itemUnit, sortItemKeys, sumItems, type ItemCarrier } from "@/lib/commodities";

/** An item key (see lib/commodities). */
export type MachineItemKey = string;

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

/** Each item's closing as of the latest saved month before the given one. */
function carriedClosings(records: Pick<MachineDistribution, "year" | "month" | "entries">[], target: number): Map<string, number> {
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
  return carried;
}

/**
 * What the month's transactions handed out of each item (every scheme: the
 * shop's stock covers them all), to fill "Distributed to Customers" with.
 * Items with nothing given come back as 0.
 */
export function distributedFromTransactions(txs: ItemCarrier[], items: MachineItemKey[]): Record<MachineItemKey, number> {
  const totals = sumItems(txs);
  return Object.fromEntries(items.map((key) => [key, round(totals[key] || 0)]));
}

/**
 * The items a month's summary has rows for — never a fixed list: only items
 * distributed or allotted that month, i.e. the month's data (`dataItems`)
 * and anything saved for the month with an allotted or distributed figure.
 * Stock merely left over from earlier months doesn't give an item a row
 * (its balance still carries into the opening when it comes back).
 */
export function machineItems(
  records: Pick<MachineDistribution, "year" | "month" | "entries">[],
  year: string,
  month: string,
  dataItems: string[]
): MachineItemKey[] {
  const target = monthIndex(year, month);
  const own = records.find((r) => monthIndex(r.year, r.month) === target)?.entries ?? {};
  const saved = Object.entries(own)
    .filter(([, e]) => e.allotted || e.distributed)
    .map(([k]) => k);
  return sortItemKeys([...dataItems, ...saved]);
}

/**
 * One month of the machine distribution summary, for the given items. Each
 * item's opening is the closing of the latest earlier saved month that had
 * it; only an item's very first month uses an entered opening. Closing =
 * opening + allotted − distributed. `entries` overrides the saved figures for
 * the month (the unsaved form), so the closing updates while typing.
 */
export function machineMonth(
  records: Pick<MachineDistribution, "year" | "month" | "entries">[],
  year: string,
  month: string,
  items: MachineItemKey[],
  entries?: MachineDistributionEntries
): MachineRow[] {
  const target = monthIndex(year, month);
  const carried = carriedClosings(records, target);
  const own = entries ?? records.find((r) => monthIndex(r.year, r.month) === target)?.entries ?? {};
  return items.map((key) => {
    const e = own[key];
    const openingCarried = carried.has(key);
    const opening = round(openingCarried ? carried.get(key)! : e?.opening ?? 0);
    const allotted = round(e?.allotted || 0);
    const distributed = round(e?.distributed || 0);
    return {
      item: key, unit: itemUnit(key), opening, openingCarried, allotted,
      permitNo: e?.permitNo ?? "", permitDate: e?.permitDate ?? "",
      distributed, closing: round(opening + allotted - distributed),
    };
  });
}
