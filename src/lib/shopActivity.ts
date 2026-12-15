import type { ShopActivityDay, ShopMonthActivity } from "@/types";

/** What one shop did in one allocation month. */
export interface MonthSpan {
  /** YYYY-MM-DD of the first day with sales. */
  first: string;
  /** YYYY-MM-DD of the last day with sales. */
  last: string;
  /** "HH:mm" of the last transaction on `last` ("" when unknown). */
  lastTime: string;
  /** Days with at least one sale. */
  activeDays: number;
  /** Cards served, summed over the days. */
  cards: number;
}

/** The first and last day with sales, or null when the month had none. */
export function monthSpan(days: ShopActivityDay[]): MonthSpan | null {
  const sold = days.filter((d) => d.cards > 0 && /^\d{4}-\d{2}-\d{2}$/.test(d.date));
  if (sold.length === 0) return null;
  let first = sold[0];
  let last = sold[0];
  for (const d of sold) {
    if (d.date < first.date) first = d;
    if (d.date > last.date) last = d;
  }
  return {
    first: first.date,
    last: last.date,
    lastTime: last.lastTime.slice(0, 5),
    activeDays: sold.length,
    cards: sold.reduce((s, d) => s + d.cards, 0),
  };
}

/** The `count` months ending with `current` ("YYYY-MM"), oldest first. */
export function recentMonths(current: string, count: number): string[] {
  const [y, m] = current.split("-").map(Number);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

/** Key of one shop's month in a lookup map: "151209500212|2026-11". */
export function activityKey(shopFpsId: string, ym: string): string {
  return `${shopFpsId}|${ym}`;
}

/** "YYYY-MM" of a stored record (its month is "1".."12"). */
export function recordMonth(r: Pick<ShopMonthActivity, "year" | "month">): string {
  return `${r.year}-${String(Number(r.month)).padStart(2, "0")}`;
}

/**
 * An allocation month can still be distributed up to two months later
 * (April 2026's ran to late June), so its figures are final only when
 * fetched on or after the first of the third month after it.
 */
export function isSettled(ym: string, fetchedAt: string): boolean {
  const [y, m] = ym.split("-").map(Number);
  // Compared as times: the database answers "…+00:00", not "…Z".
  const fetched = Date.parse(fetchedAt);
  return Number.isFinite(fetched) && fetched >= Date.UTC(y, m - 1 + 3, 1);
}

/**
 * Whether a shop's month should be fetched from the portal: never fetched,
 * or not yet final and (unless `force`) last fetched before today.
 */
export function needsFetch(ym: string, record: ShopMonthActivity | undefined, today: string, force = false): boolean {
  if (!record) return true;
  if (isSettled(ym, record.fetchedAt)) return false;
  return force || record.fetchedAt.slice(0, 10) < today;
}

/**
 * Per month, the shops that started first (earliest first day) and the
 * shops that went on longest (latest last day) — to compare shops at a glance.
 * Only months where at least two shops sold are marked; the month still
 * running (`openMonth`) gets no "longest", since its sales aren't over.
 */
export function monthLeaders(spans: Map<string, MonthSpan | null>, shopIds: string[], months: string[], openMonth = "") {
  const earliest = new Map<string, Set<string>>();
  const latest = new Map<string, Set<string>>();
  for (const ym of months) {
    const sold = shopIds
      .map((id) => ({ id, span: spans.get(activityKey(id, ym)) }))
      .filter((x): x is { id: string; span: MonthSpan } => !!x.span);
    if (sold.length < 2) continue;
    const minFirst = sold.reduce((a, x) => (x.span.first < a ? x.span.first : a), sold[0].span.first);
    const maxLast = sold.reduce((a, x) => (x.span.last > a ? x.span.last : a), sold[0].span.last);
    earliest.set(ym, new Set(sold.filter((x) => x.span.first === minFirst).map((x) => x.id)));
    if (ym !== openMonth) latest.set(ym, new Set(sold.filter((x) => x.span.last === maxLast).map((x) => x.id)));
  }
  return { earliest, latest };
}
