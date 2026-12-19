/**
 * Expected figures for the dealer-check script, worked out straight from the
 * database rows. Deliberately written apart from the app's own code in
 * src/lib, so a mistake there shows up as a difference instead of being
 * repeated here. The rules follow what each page promises to show:
 *
 * - A ration month is the transaction's year/month (the allocation month),
 *   else the month of its date.
 * - The dealer's cards are those of his latest own beneficiary file; before
 *   he uploads one, his own cards that have a transaction (an old card whose
 *   latest transaction names another FPS counts as that shop's).
 * - A scheme choice (Profile) keeps the cards of those schemes, and the
 *   transactions of those cards; a card outside the master is judged by the
 *   transaction's own scheme. No choice keeps everything.
 */

export interface TxRow {
  src_no: string;
  scheme: string | null;
  date: string;
  year: string | null;
  month: string | null;
  wheat: number | string | null;
  rice: number | string | null;
  sugar: number | string | null;
  jowar: number | string | null;
  saree: number | string | null;
  amount: number | string | null;
  portability: string | null;
  extra_items: Record<string, number | string> | null;
}

export interface CardRow {
  src_no: string;
  scheme: string | null;
  scheme_name: string | null;
  disabled: boolean | null;
  source_fps_id: string | null;
  portal_synced_at: string | null;
}

export interface RegisterRow {
  commodity: string;
  alloted: number | string | null;
  opening: number | string | null;
  received_regular: number | string | null;
  received_extra: number | string | null;
  received_moved: number | string | null;
  issued: number | string | null;
  closing: number | string | null;
}

export type StartEntries = Record<string, { opening: number; received: number }>;

const num = (v: unknown) => Number(v) || 0;

/**
 * One name per item, however a page or the register writes it: "SAREE",
 * "Saree Kit", "Saree (Pkts)" and "saree" are all "saree".
 */
export const itemName = (s: string) =>
  s.toLowerCase().replace(/\(.*?\)/g, "").replace(/\bkits?\b/g, "").replace(/\s+/g, " ").trim();
/** Rounded to 3 decimals, so 0.1 + 0.2 compares equal to 0.3. */
export const round = (n: number) => Math.round(n * 1000) / 1000;

export function rationMonthOf(t: Pick<TxRow, "year" | "month" | "date">): string {
  const m = parseInt(t.month ?? "", 10);
  if (t.year && m >= 1 && m <= 12) return `${t.year}-${String(m).padStart(2, "0")}`;
  return t.date.slice(0, 10).slice(0, 7);
}

export const dayOf = (t: Pick<TxRow, "date">) => t.date.slice(0, 10);

/** Item quantities of one transaction, keyed by lower-case item name; zero quantities left out. */
export function itemsOf(t: TxRow): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of ["wheat", "rice", "sugar", "jowar", "saree"] as const) {
    const q = num(t[k]);
    if (q) out[k] = q;
  }
  for (const [name, raw] of Object.entries(t.extra_items ?? {})) {
    const q = num(raw);
    const key = itemName(name);
    if (q && key) out[key] = (out[key] ?? 0) + q;
  }
  return out;
}

function addItems(into: Record<string, number>, from: Record<string, number>) {
  for (const [k, q] of Object.entries(from)) into[k] = round((into[k] ?? 0) + q);
}

/** The FPS a transaction's card belongs to when it names another shop, else "". */
const homeFps = (t: TxRow) => {
  const p = (t.portability ?? "").trim();
  return p && p.toLowerCase() !== "self" ? p : "";
};

export const schemeOfCard = (c: CardRow) => (c.scheme_name || c.scheme || "").trim();

/** The dealer's own customer list, and whether it comes from his uploaded file. */
export function dealerCards(cards: CardRow[], transactions: TxRow[], fpsId: string): { list: CardRow[]; fileMode: boolean } {
  const fileCards = cards.filter((c) => c.source_fps_id === fpsId && c.portal_synced_at);
  if (fileCards.length > 0) {
    const latest = Math.max(...fileCards.map((c) => Date.parse(c.portal_synced_at!)));
    return { list: fileCards.filter((c) => Date.parse(c.portal_synced_at!) === latest), fileMode: true };
  }
  const own = cards.filter((c) => !c.source_fps_id || c.source_fps_id === fpsId);
  const latestTx = new Map<string, TxRow>();
  for (const t of transactions) {
    const prev = latestTx.get(t.src_no);
    if (!prev || t.date > prev.date) latestTx.set(t.src_no, t);
  }
  const list = own.filter((c) => {
    const last = latestTx.get(c.src_no);
    if (!last) return false;
    return !(!c.source_fps_id && homeFps(last));
  });
  return { list, fileMode: false };
}

/** Transactions of the chosen schemes (all of them when nothing is chosen). */
export function inSchemes(transactions: TxRow[], allCards: CardRow[], visible: string[]): TxRow[] {
  if (visible.length === 0) return transactions;
  const bySrc = new Map(allCards.map((c) => [c.src_no, c]));
  return transactions.filter((t) => {
    const card = bySrc.get(t.src_no);
    return visible.includes(card ? schemeOfCard(card) : (t.scheme ?? "").trim());
  });
}

export const cardsInSchemes = (cards: CardRow[], visible: string[]) =>
  visible.length === 0 ? cards : cards.filter((c) => visible.includes(schemeOfCard(c)));

export interface DashboardFigures {
  familiesServed: number;
  transactions: number;
  registered: number;
  active: number;
  disabled: number;
  took: number;
  notTaken: number;
  otherShop: number;
  notInList: number;
  disabledServed: number;
}

/** Dashboard → Family Summary for one period's transactions against the listed cards. */
export function dashboardFigures(periodTx: TxRow[], listed: CardRow[]): DashboardFigures {
  const served = new Map<string, TxRow[]>();
  for (const t of periodTx) served.set(t.src_no, [...(served.get(t.src_no) ?? []), t]);
  const listedBySrc = new Map(listed.map((c) => [c.src_no, c]));
  const active = listed.filter((c) => !c.disabled);
  const took = active.filter((c) => served.has(c.src_no)).length;
  let otherShop = 0;
  let notInList = 0;
  let disabledServed = 0;
  for (const [src, txs] of Array.from(served.entries())) {
    const card = listedBySrc.get(src);
    if (card && !card.disabled) continue;
    if (card) { disabledServed++; continue; }
    const named = txs.filter((t) => homeFps(t)).sort((a, b) => a.date.localeCompare(b.date));
    if (named.length > 0) otherShop++;
    else notInList++;
  }
  return {
    familiesServed: served.size,
    transactions: periodTx.length,
    registered: listed.length,
    active: active.length,
    disabled: listed.length - active.length,
    took,
    notTaken: active.length - took,
    otherShop,
    notInList,
    disabledServed,
  };
}

export interface TxTiles {
  transactions: number;
  families: number;
  items: Record<string, number>;
  amount: number;
}

/** Totals of a set of transactions: count, distinct families, items and amount. */
export function tiles(txs: TxRow[]): TxTiles {
  const items: Record<string, number> = {};
  let amount = 0;
  for (const t of txs) {
    addItems(items, itemsOf(t));
    amount += num(t.amount);
  }
  return { transactions: txs.length, families: new Set(txs.map((t) => t.src_no)).size, items, amount: round(amount) };
}

/** Reports → Daily Summary: one row per date, then the period total. */
export function dailySummary(txs: TxRow[]): { rows: Record<string, TxTiles>; total: TxTiles } {
  const byDay = new Map<string, TxRow[]>();
  for (const t of txs) byDay.set(dayOf(t), [...(byDay.get(dayOf(t)) ?? []), t]);
  const rows: Record<string, TxTiles> = {};
  for (const [day, list] of Array.from(byDay.entries())) rows[day] = tiles(list);
  return { rows, total: tiles(txs) };
}

export interface MultiFigures {
  transactions: number;
  families: number;
  single: number;
  multi: number;
  extra: number;
  months: number;
  distinctFamilies: number;
}

/** Reports → Multiple Transactions: repeat visits counted within each ration month, summed. */
export function multiTransactions(txs: TxRow[]): MultiFigures {
  const byMonth = new Map<string, Map<string, number>>();
  for (const t of txs) {
    const m = rationMonthOf(t);
    const fams = byMonth.get(m) ?? new Map<string, number>();
    fams.set(t.src_no, (fams.get(t.src_no) ?? 0) + 1);
    byMonth.set(m, fams);
  }
  let families = 0;
  let single = 0;
  let multi = 0;
  for (const fams of Array.from(byMonth.values())) {
    families += fams.size;
    for (const n of Array.from(fams.values())) (n === 1 ? single++ : multi++);
  }
  return {
    transactions: txs.length, families, single, multi, extra: txs.length - families,
    months: byMonth.size, distinctFamilies: new Set(txs.map((t) => t.src_no)).size,
  };
}

/** The register's figures per item (lower-case commodity name), for items that moved this month. */
export function registerLedger(rows: RegisterRow[]): Record<string, { allotted: number; opening: number; received: number; issued: number; closing: number }> {
  const out: Record<string, { allotted: number; opening: number; received: number; issued: number; closing: number }> = {};
  for (const r of rows) {
    const f = {
      allotted: num(r.alloted),
      opening: num(r.opening),
      received: round(num(r.received_regular) + num(r.received_extra) + num(r.received_moved)),
      issued: num(r.issued),
      closing: num(r.closing),
    };
    if (!f.allotted && !f.received && !f.issued) continue;
    out[itemName(r.commodity)] = f;
  }
  return out;
}

/**
 * Reports → Goshwara → Daily Goshwara for one month: the start stock (saved by
 * the dealer, else the register's opening + received), what every scheme's
 * transactions gave, what remains, and the families served.
 */
export function dailyGoshwara(
  monthTx: TxRow[],
  register: ReturnType<typeof registerLedger>,
  saved: StartEntries | null
): { items: Record<string, { start: number; given: number; remain: number }>; cards: number } {
  const start: Record<string, number> = {};
  for (const [k, f] of Object.entries(register)) start[k] = round(f.opening + f.received);
  for (const [k, f] of Object.entries(saved ?? {})) start[itemName(k)] = round(num(f.opening) + num(f.received));
  const given = tiles(monthTx).items;
  const items: Record<string, { start: number; given: number; remain: number }> = {};
  for (const k of Array.from(new Set([...Object.keys(start), ...Object.keys(given)]))) {
    const s = start[k] ?? 0;
    const g = given[k] ?? 0;
    items[k] = { start: s, given: g, remain: round(s - g) };
  }
  return { items, cards: new Set(monthTx.map((t) => t.src_no)).size };
}
