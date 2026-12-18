import { dateOnly } from "@/lib/utils";
import { sortItemKeys, txItems } from "@/lib/commodities";
import type { Transaction } from "@/types";

/** Column order of the paper goshwara: wheat, jowar, rice; any other item after them. */
export const GOSHWARA_ORDER = ["wheat", "jowar", "rice", "sugar", "saree"] as const;
/** Quantity per item key. */
export type GrainFigures = Record<string, number>;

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
  /** The items the register has columns for: every one with stock or issued that month, in paper order. */
  items: string[];
  /** Opening (last month's balance) + received = stock the month starts with. */
  start: Record<string, { opening: number; received: number; total: number }>;
  rows: DailyGoshwaraRow[];
  totals: { units: number; cards: number; given: GrainFigures };
  closing: GrainFigures;
  /** PHH cards served whose member count is unknown, so their units are missing from the Unit column. */
  missingUnitCards: string[];
}

/** Kg to 2 decimals, so repeated subtraction doesn't drift (4375.12 - 326 stays 4049.12). */
const kg = (n: number) => Math.round(n * 100) / 100;

/**
 * Day-wise stock register for one shop and one month: the month starts with
 * last month's balance plus what was received, and each day that had
 * distribution takes that day's issue off the running balance. Its items are
 * the ones in the data — those in `stock` and the transactions' items (any
 * commodity, extraItems included); an item with neither has no column.
 */
export function buildDailyGoshwara(
  transactions: (Pick<Transaction, "srcNo" | "scheme" | "date"> & Partial<Pick<Transaction, "wheat" | "rice" | "sugar" | "jowar" | "saree" | "extraItems">>)[],
  memberCountBySrc: Map<string, number>,
  stock: Record<string, { opening: number; received: number }>
): DailyGoshwara {
  const issued = new Set<string>();
  for (const tx of transactions) for (const k of Object.keys(txItems(tx))) issued.add(k);
  // Every item given a starting stock keeps its column (even while its figure
  // is being retyped); the caller only passes items the month has stock of.
  const items = sortItemKeys([...Object.keys(stock), ...issued], GOSHWARA_ORDER);
  const each = (f: (item: string) => number): GrainFigures => Object.fromEntries(items.map((g) => [g, f(g)]));

  const start = Object.fromEntries(
    items.map((g) => {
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
  let balance = each((g) => start[g].total);
  for (const date of [...byDate.keys()].sort()) {
    const txs = byDate.get(date)!;
    let units = 0;
    for (const tx of txs) {
      if (tx.scheme !== "PHH") continue;
      const members = memberCountBySrc.get(tx.srcNo) || 0;
      if (members > 0) units += members;
      else missing.add(tx.srcNo);
    }
    const dayItems = txs.map((tx) => txItems(tx));
    const given = each((g) => kg(dayItems.reduce((s, q) => s + (q[g] || 0), 0)));
    const opening = balance;
    const closing = each((g) => kg(opening[g] - given[g]));
    rows.push({ date, units, cards: txs.length, opening, given, closing });
    balance = closing;
  }

  return {
    items,
    start,
    rows,
    totals: {
      units: rows.reduce((s, r) => s + r.units, 0),
      cards: rows.reduce((s, r) => s + r.cards, 0),
      given: each((g) => kg(rows.reduce((s, r) => s + r.given[g], 0))),
    },
    closing: balance,
    missingUnitCards: [...missing].sort(),
  };
}
