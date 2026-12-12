import { dateOnly } from "@/lib/utils";
import type { Transaction } from "@/types";

/** Grains the daily goshwara (stock register) tracks, in column order. */
export const GOSHWARA_GRAINS = ["wheat", "jowar", "rice"] as const;
export type GoshwaraGrain = (typeof GOSHWARA_GRAINS)[number];
export type GrainFigures = Record<GoshwaraGrain, number>;

export interface DailyGoshwaraRow {
  /** "YYYY-MM-DD" */
  date: string;
  /** PHH units served: members of each PHH card served that day (AAY is issued per card). */
  units: number;
  /** Cards served (transactions) that day, both schemes. */
  cards: number;
  opening: GrainFigures;
  given: GrainFigures;
  closing: GrainFigures;
}

export interface DailyGoshwara {
  /** Opening (last month's balance) + received = stock the month starts with. */
  start: Record<GoshwaraGrain, { opening: number; received: number; total: number }>;
  rows: DailyGoshwaraRow[];
  totals: { units: number; cards: number; given: GrainFigures };
  closing: GrainFigures;
  /** PHH cards served whose member count is unknown, so their units are missing from the Unit column. */
  missingUnitCards: string[];
}

/** Kg to 2 decimals, so repeated subtraction doesn't drift (4375.12 - 326 stays 4049.12). */
const kg = (n: number) => Math.round(n * 100) / 100;
const grains = (f: (g: GoshwaraGrain) => number): GrainFigures =>
  Object.fromEntries(GOSHWARA_GRAINS.map((g) => [g, f(g)])) as GrainFigures;

/**
 * Day-wise stock register for one shop and one month: the month starts with
 * last month's balance plus what was received, and each day that had
 * distribution takes that day's issue off the running balance.
 */
export function buildDailyGoshwara(
  transactions: Pick<Transaction, "srcNo" | "scheme" | "date" | GoshwaraGrain>[],
  memberCountBySrc: Map<string, number>,
  stock: Record<GoshwaraGrain, { opening: number; received: number }>
): DailyGoshwara {
  const start = Object.fromEntries(
    GOSHWARA_GRAINS.map((g) => {
      const opening = kg(stock[g]?.opening || 0);
      const received = kg(stock[g]?.received || 0);
      return [g, { opening, received, total: kg(opening + received) }];
    })
  ) as DailyGoshwara["start"];

  const byDate = new Map<string, typeof transactions>();
  for (const tx of transactions) {
    const d = dateOnly(tx.date);
    const list = byDate.get(d);
    if (list) list.push(tx);
    else byDate.set(d, [tx]);
  }

  const missing = new Set<string>();
  const rows: DailyGoshwaraRow[] = [];
  let balance = grains((g) => start[g].total);
  for (const date of [...byDate.keys()].sort()) {
    const txs = byDate.get(date)!;
    let units = 0;
    for (const tx of txs) {
      if (tx.scheme !== "PHH") continue;
      const members = memberCountBySrc.get(tx.srcNo) || 0;
      if (members > 0) units += members;
      else missing.add(tx.srcNo);
    }
    const given = grains((g) => kg(txs.reduce((s, tx) => s + (tx[g] || 0), 0)));
    const opening = balance;
    const closing = grains((g) => kg(opening[g] - given[g]));
    rows.push({ date, units, cards: txs.length, opening, given, closing });
    balance = closing;
  }

  return {
    start,
    rows,
    totals: {
      units: rows.reduce((s, r) => s + r.units, 0),
      cards: rows.reduce((s, r) => s + r.cards, 0),
      given: grains((g) => kg(rows.reduce((s, r) => s + r.given[g], 0))),
    },
    closing: balance,
    missingUnitCards: [...missing].sort(),
  };
}
