import { clsx, type ClassValue } from "clsx";
import type { Transaction, DailySummary, MonthlyStats, ChartDataPoint, Customer } from "@/types";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

/** Customers excluding those manually disabled (moved shop, deceased, etc.) — the default view everywhere except Customer Master's "show disabled" toggle. */
export function activeCustomers(customers: Customer[]): Customer[] {
  return customers.filter((c) => !c.disabled);
}

export function formatNumber(n: number): string {
  return n.toLocaleString("en-IN");
}

export function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function getMonthName(month: number): string {
  return new Date(2026, month - 1).toLocaleString("en", { month: "long" });
}

/** "2026-07" -> "July 2026". */
export function formatMonth(ym: string): string {
  const [year, month] = ym.split("-");
  return `${getMonthName(parseInt(month, 10))} ${year}`;
}

/**
 * What a month filter and date range cover, for headings and printed
 * reports: "November 2026", "All Months", "November 2026 · 01 Nov 2026 – 10 Nov 2026".
 */
export function periodLabel(monthFilter: string, allLabel: string, from = "", to = ""): string {
  const month = monthFilter === "ALL" ? allLabel : formatMonth(monthFilter);
  if (!from && !to) return month;
  return `${month} · ${from ? formatDate(from) : "…"} – ${to ? formatDate(to) : "…"}`;
}

/** Distinct ration cards among some transactions. */
export function countFamilies(transactions: Transaction[]): number {
  return new Set(transactions.map((t) => t.srcNo)).size;
}

/** Items grouped by key, keys in first-seen order. */
export function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

export function calculateMonthlyStats(transactions: Transaction[]): MonthlyStats {
  const totalWheat = transactions.reduce((s, t) => s + t.wheat, 0);
  const totalRice = transactions.reduce((s, t) => s + t.rice, 0);
  const totalSugar = transactions.reduce((s, t) => s + t.sugar, 0);
  const totalSaree = transactions.reduce((s, t) => s + t.saree, 0);
  const totalJowar = transactions.reduce((s, t) => s + t.jowar, 0);
  const authCount = transactions.filter((t) => t.availType === "Authenticated").length;
  const otpCount = transactions.filter((t) => t.availType === "OTP").length;
  const irisCount = transactions.filter((t) => t.availType === "IRIS").length;

  return {
    totalWheat,
    totalRice,
    totalSugar,
    totalSaree,
    totalJowar,
    authCount,
    otpCount,
    irisCount,
  };
}

export function calculateDailySummary(transactions: Transaction[]): DailySummary[] {
  const byDate: Record<string, DailySummary> = {};
  const cardsByDate: Record<string, { all: Set<string>; phh: Set<string>; aay: Set<string> }> = {};

  transactions.forEach((t) => {
    const d = t.date.split(" ")[0];
    if (!byDate[d]) {
      byDate[d] = {
        date: d,
        phhFamilies: 0,
        phhWheat: 0,
        phhRice: 0,
        phhSugar: 0,
        phhJowar: 0,
        aayFamilies: 0,
        aayWheat: 0,
        aayRice: 0,
        aaySugar: 0,
        aaySaree: 0,
        aayJowar: 0,
        totalWheat: 0,
        totalRice: 0,
        totalSugar: 0,
        totalJowar: 0,
        totalAmount: 0,
        totalTransactions: 0,
        totalFamilies: 0,
      };
      cardsByDate[d] = { all: new Set(), phh: new Set(), aay: new Set() };
    }
    const cards = cardsByDate[d];
    cards.all.add(t.srcNo);
    cards[t.scheme === "PHH" ? "phh" : "aay"].add(t.srcNo);
    byDate[d].totalFamilies = cards.all.size;
    byDate[d].phhFamilies = cards.phh.size;
    byDate[d].aayFamilies = cards.aay.size;

    byDate[d].totalWheat += t.wheat;
    byDate[d].totalRice += t.rice;
    byDate[d].totalSugar += t.sugar;
    byDate[d].totalJowar += t.jowar;
    byDate[d].totalAmount += t.amount;
    byDate[d].totalTransactions += 1;

    if (t.scheme === "PHH") {
      byDate[d].phhWheat += t.wheat;
      byDate[d].phhRice += t.rice;
      byDate[d].phhSugar += t.sugar;
      byDate[d].phhJowar += t.jowar;
    } else {
      byDate[d].aayWheat += t.wheat;
      byDate[d].aayRice += t.rice;
      byDate[d].aaySugar += t.sugar;
      byDate[d].aaySaree += t.saree;
      byDate[d].aayJowar += t.jowar;
    }
  });

  return Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date));
}

export function calculateChartData(transactions: Transaction[]): ChartDataPoint[] {
  const byDate: Record<string, ChartDataPoint> = {};

  transactions.forEach((t) => {
    const d = t.date.split(" ")[0];
    if (!byDate[d]) byDate[d] = { date: d, wheat: 0, rice: 0, sugar: 0, jowar: 0, phh: 0, aay: 0 };
    byDate[d].wheat += t.wheat;
    byDate[d].rice += t.rice;
    byDate[d].sugar += t.sugar;
    byDate[d].jowar += t.jowar;
    if (t.scheme === "PHH") byDate[d].phh++;
    else byDate[d].aay++;
  });

  return Object.values(byDate)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({ ...d, date: d.date.slice(5) }));
}

/** A transaction (receipt) number must be numeric-only and at least 12 digits long. */
export function isValidReceiptNo(receiptNo: string): boolean {
  return /^\d{12,}$/.test(receiptNo);
}

export function deduplicateTransactions(
  existing: Transaction[],
  incoming: Transaction[]
): Transaction[] {
  // Incoming records come from the server/portal and replace a cached copy
  // of the same receipt, so browser-cached rows pick up fields added later
  // (e.g. the ration month) instead of staying stale forever.
  const byReceipt = new Map(existing.map((t) => [t.receiptNo, t]));
  for (const t of incoming) {
    if (isValidReceiptNo(t.receiptNo)) byReceipt.set(t.receiptNo, { ...byReceipt.get(t.receiptNo), ...t });
  }
  return Array.from(byReceipt.values());
}

export function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

/** Extracts just the "YYYY-MM-DD" portion of a "YYYY-MM-DD HH:mm" transaction date string. */
export function dateOnly(dateStr: string): string {
  return dateStr.split(" ")[0];
}

/**
 * "YYYY-MM" of the ration (allocation) month a transaction belongs to — the
 * month it was synced under. Falls back to the calendar month of its date
 * for records that don't carry one.
 */
export function rationMonth(t: Pick<Transaction, "date" | "year" | "month">): string {
  const m = parseInt(t.month ?? "", 10);
  if (t.year && m >= 1 && m <= 12) return `${t.year}-${String(m).padStart(2, "0")}`;
  return dateOnly(t.date).slice(0, 7);
}

/** Current "YYYY-MM" per local device time. */
export function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Distinct ration months ("YYYY-MM") present in a transaction list, newest first, with a display label.
 * Always includes the current month so month-filter defaults can select it even before any
 * transaction exists for it yet.
 */
export function getDistinctMonths(transactions: Transaction[]): { value: string; label: string }[] {
  const set = new Set(transactions.map(rationMonth));
  set.add(getCurrentMonth());
  return Array.from(set)
    .sort((a, b) => b.localeCompare(a))
    .map((ym) => ({ value: ym, label: formatMonth(ym) }));
}

/** The calendar month of the latest of a customer's transactions, e.g. "July 2026" — or "" if none. */
export function lastDispatchedMonth(txns: { date: string }[]): string {
  if (txns.length === 0) return "";
  const latest = txns.reduce((max, t) => (dateOnly(t.date) > dateOnly(max.date) ? t : max));
  return formatMonth(dateOnly(latest.date));
}
