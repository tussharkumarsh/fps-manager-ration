import type { Transaction } from "@/types";
import { homeFpsOf } from "./portability";
import { groupBy, rationMonth } from "./utils";
import { itemsIn, sortItemKeys, txItems } from "./commodities";

/** How a period's transactions split across families: single visits vs repeat visits. */
export interface TransactionBreakdown {
  transactions: number;
  /** Distinct ration cards. */
  families: number;
  /** Families with exactly one transaction. */
  singleFamilies: number;
  /** Families with two or more transactions. */
  multiFamilies: number;
  /** Transactions of the multi-transaction families. */
  multiTransactions: number;
  /** Transactions beyond one per family (transactions - families). */
  extraTransactions: number;
  /** Number of transactions -> how many families had that many (e.g. { 1: 382, 2: 32 }). */
  byCount: Record<number, number>;
}

/** An item key (see lib/commodities): "wheat", … or any commodity the portal sent. */
export type ItemField = string;

export interface MultiTransactionFamily {
  srcNo: string;
  scheme: "PHH" | "AAY";
  /** Home FPS from the portability column ("" for this shop's own cards). */
  homeFps: string;
  /** The family's transactions, oldest first. */
  transactions: Transaction[];
  /** Items that appear in more than one of the family's transactions. */
  repeatedItems: ItemField[];
  /** Per-item totals across the family's transactions (non-zero items only). */
  totals: Record<ItemField, number>;
}

const groupBySrcNo = (transactions: Transaction[]) => groupBy(transactions, (t) => t.srcNo);

export function transactionBreakdown(transactions: Transaction[]): TransactionBreakdown {
  const by = groupBySrcNo(transactions);
  const b: TransactionBreakdown = {
    transactions: transactions.length,
    families: by.size,
    singleFamilies: 0,
    multiFamilies: 0,
    multiTransactions: 0,
    extraTransactions: transactions.length - by.size,
    byCount: {},
  };
  for (const list of Array.from(by.values())) {
    b.byCount[list.length] = (b.byCount[list.length] || 0) + 1;
    if (list.length === 1) b.singleFamilies++;
    else {
      b.multiFamilies++;
      b.multiTransactions += list.length;
    }
  }
  return b;
}

/**
 * The breakdown with repeat visits counted within each ration month, summed
 * over the months: across several months every family naturally has one
 * transaction per month. So over several months `families` counts a family
 * once per month it came (family-months); `distinctFamilies` counts it once.
 */
export function monthlyTransactionBreakdown(
  transactions: Transaction[]
): Omit<TransactionBreakdown, "byCount"> & { months: number; distinctFamilies: number } {
  const byMonth = groupBy(transactions, rationMonth);
  const sum = {
    transactions: 0, families: 0, singleFamilies: 0, multiFamilies: 0, multiTransactions: 0, extraTransactions: 0,
    months: byMonth.size, distinctFamilies: new Set(transactions.map((tx) => tx.srcNo)).size,
  };
  for (const list of Array.from(byMonth.values())) {
    const b = transactionBreakdown(list);
    sum.transactions += b.transactions;
    sum.families += b.families;
    sum.singleFamilies += b.singleFamilies;
    sum.multiFamilies += b.multiFamilies;
    sum.multiTransactions += b.multiTransactions;
    sum.extraTransactions += b.extraTransactions;
  }
  return sum;
}

/** The items (non-zero quantities) a transaction handed out, in display order. */
export function itemsOf(t: Transaction): ItemField[] {
  return itemsIn([t]);
}

/**
 * Families with more than one transaction in the given set, most
 * transactions first. Pass one ration month's transactions to see repeats
 * within that month.
 */
export function multiTransactionFamilies(transactions: Transaction[]): MultiTransactionFamily[] {
  const out: MultiTransactionFamily[] = [];
  for (const [srcNo, list] of Array.from(groupBySrcNo(transactions).entries())) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const seen = new Map<ItemField, number>();
    const totals: Record<ItemField, number> = {};
    for (const t of sorted) {
      for (const [f, q] of Object.entries(txItems(t))) {
        seen.set(f, (seen.get(f) || 0) + 1);
        totals[f] = (totals[f] || 0) + q;
      }
    }
    const latest = sorted[sorted.length - 1];
    out.push({
      srcNo,
      scheme: latest.scheme === "AAY" ? "AAY" : "PHH",
      homeFps: homeFpsOf(latest),
      transactions: sorted,
      repeatedItems: sortItemKeys(Array.from(seen.keys()).filter((f) => (seen.get(f) || 0) > 1)),
      totals,
    });
  }
  return out.sort((a, b) => b.transactions.length - a.transactions.length || a.srcNo.localeCompare(b.srcNo));
}
