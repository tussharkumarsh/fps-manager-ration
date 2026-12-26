import type { Customer, Transaction } from "@/types";
import { dateOnly, groupBy, lastDispatchedMonth, rationMonth } from "./utils";
import { homeFpsOf } from "./portability";
import { familySchemeOf } from "./schemes";

/**
 * The Customer Master cards that have at least one transaction in the
 * given (full, all-months) transaction list. Cards that never took ration
 * are left out of the dealer's customer list and every family count.
 * With no transactions loaded there is nothing to check against, so the
 * master is returned as is (still limited to own cards when `dealerFpsId`
 * is given).
 */
export function customersWithTransactions(
  customers: Customer[],
  transactions: Transaction[],
  dealerFpsId?: string
): Customer[] {
  if (!dealerFpsId) {
    if (transactions.length === 0) return customers;
    const seen = new Set(transactions.map((t) => t.srcNo));
    return customers.filter((c) => seen.has(c.srcNo));
  }
  const own = customers.filter((c) => isOwnCard(c, dealerFpsId));
  if (transactions.length === 0) return own;
  const seen = new Set(transactions.map((t) => t.srcNo));
  const elsewhere = legacyOtherShopCards(own, transactions);
  return own.filter((c) => seen.has(c.srcNo) && !elsewhere.has(c.srcNo));
}

/**
 * The cards of the dealer's latest uploaded government beneficiary file
 * for his own FPS (every card stamped with that upload's time), or null
 * when he has not uploaded one.
 */
export function latestOwnFileCards(customers: Customer[], dealerFpsId: string): Customer[] | null {
  const fileCards = customers.filter((c) => c.sourceFpsId === dealerFpsId && c.portalSyncedAt);
  if (fileCards.length === 0) return null;
  const latest = Math.max(...fileCards.map((c) => Date.parse(c.portalSyncedAt!)));
  return fileCards.filter((c) => Date.parse(c.portalSyncedAt!) === latest);
}

/**
 * The dealer's real customers. Once he has uploaded his own beneficiary
 * file, they are exactly the cards of its latest upload — transacted or not,
 * active or disabled. Before that, the master cards with a transaction
 * (see customersWithTransactions).
 */
export function myCustomers(customers: Customer[], transactions: Transaction[], dealerFpsId: string): Customer[] {
  return latestOwnFileCards(customers, dealerFpsId) ?? customersWithTransactions(customers, transactions, dealerFpsId);
}

/**
 * Every dealer's real customers together (the admin's all-dealers view):
 * myCustomers of each, so another shop's cards and old cards that are not
 * counted for a dealer are not counted here either.
 */
export function allDealersCustomers<C extends Customer & { fpsId?: string }>(customers: C[], transactions: Transaction[]): C[] {
  const txnsOf = groupBy(transactions, (t) => t.fpsId ?? "");
  return Array.from(groupBy(customers, (c) => c.fpsId ?? "").entries()).flatMap(
    ([fpsId, cards]) => myCustomers(cards, txnsOf.get(fpsId) ?? [], fpsId) as C[]
  );
}

/**
 * The cards Customer Master lists: one dealer's own list, or with no
 * dealer (the admin's all-dealers view) every dealer's list together.
 */
export function customerMasterCards<C extends Customer & { fpsId?: string }>(
  customers: C[],
  transactions: Transaction[],
  dealerFpsId: string | null
): C[] {
  return dealerFpsId === null
    ? allDealersCustomers(customers, transactions)
    : (myCustomers(customers, transactions, dealerFpsId) as C[]);
}

/**
 * The cards whose schemes a scheme choice offers (Profile, and Dealers →
 * Schemes): those Customer Master lists, else, while that list is empty
 * (nothing loaded or transacted yet), every card there is.
 */
export function schemeChoiceCards<C extends Customer & { fpsId?: string }>(
  customers: C[],
  transactions: Transaction[],
  dealerFpsId: string | null
): C[] {
  const listed = customerMasterCards(customers, transactions, dealerFpsId);
  return listed.length > 0 ? listed : customers;
}

/**
 * Own master cards left out of the dealer's list: in "file" mode those not
 * in his latest own file; in "transactions" mode those with no transaction.
 */
export function hiddenFromMaster(
  customers: Customer[],
  transactions: Transaction[],
  dealerFpsId: string
): { count: number; mode: "file" | "transactions" } {
  const file = latestOwnFileCards(customers, dealerFpsId);
  if (!file) return { count: hiddenWithoutTransactions(customers, transactions, dealerFpsId), mode: "transactions" };
  const kept = new Set(file.map((c) => c.srcNo));
  return { count: customers.filter((c) => isOwnCard(c, dealerFpsId) && !kept.has(c.srcNo)).length, mode: "file" };
}

/** Own cards left out of the dealer's list because they have no transaction. */
export function hiddenWithoutTransactions(
  customers: Customer[],
  transactions: Transaction[],
  dealerFpsId: string
): number {
  const seen = new Set(transactions.map((t) => t.srcNo));
  return customers.filter((c) => isOwnCard(c, dealerFpsId) && !seen.has(c.srcNo)).length;
}

/**
 * Old master cards (no government file confirms them: empty source) whose
 * latest transaction names another FPS in its portability column. They are
 * that FPS's cards, kept in the master by an earlier import, and count as
 * other-shop families. A card the dealer's own file lists stays his,
 * whatever the column says.
 */
export function legacyOtherShopCards(customers: Customer[], transactions: Transaction[]): Set<string> {
  const legacy = new Set(customers.filter((c) => !c.sourceFpsId).map((c) => c.srcNo));
  const latest = new Map<string, Transaction>();
  for (const t of transactions) {
    if (!legacy.has(t.srcNo)) continue;
    const prev = latest.get(t.srcNo);
    if (!prev || t.date > prev.date) latest.set(t.srcNo, t);
  }
  const out = new Set<string>();
  for (const [srcNo, t] of Array.from(latest.entries())) if (homeFpsOf(t)) out.add(srcNo);
  return out;
}

/**
 * A card of the dealer's own FPS: its beneficiary file named that FPS, or
 * it was imported before files recorded a source. Cards from another FPS's
 * file stay in the master (for names) but never count in the dealer's
 * own figures.
 */
export function isOwnCard(c: Customer, dealerFpsId: string): boolean {
  return !c.sourceFpsId || c.sourceFpsId === dealerFpsId;
}

/** A family count split by scheme. */
export interface SchemeCount {
  total: number;
  phh: number;
  aay: number;
  /** Every scheme by name (PHH, AAY, NPH, APL White, …); phh/aay above are the PHH and AAY entries. */
  by: Record<string, number>;
}

export interface OtherShopFamily {
  srcNo: string;
  name?: string;
  scheme: string;
  /** FPS the ration card belongs to (the transaction's portability column), when known. */
  homeFps: string;
  transactions: number;
}

export interface DisabledFamily {
  customer: Customer;
  scheme: string;
  transactions: number;
}

export interface FamilySummary {
  /** Active (not disabled) families in Customer Master. */
  registered: SchemeCount;
  /** Disabled families in Customer Master (all registered = registered + this). */
  disabledRegistered: SchemeCount;
  /** Active registered families with at least one transaction in the period. */
  collected: SchemeCount;
  /** Active registered families with no transaction in the period. */
  pending: SchemeCount;
  pendingCustomers: (Omit<Customer, "scheme"> & { scheme: string })[];
  /** Cards of other shops (portability column names another FPS) that took ration here. */
  otherShop: SchemeCount;
  otherShopFamilies: OtherShopFamily[];
  /**
   * This shop's own cards (portability "Self") that took ration but are
   * missing from Customer Master — e.g. new cards issued after the import.
   */
  unlisted: SchemeCount;
  unlistedFamilies: OtherShopFamily[];
  /** Disabled Customer Master families that still took ration here. */
  disabledServed: SchemeCount;
  disabledFamilies: DisabledFamily[];
  /** Every distinct family served in the period: collected + other-shop + unlisted + disabled. */
  servedByScheme: SchemeCount;
  transactions: number;
}

/** Another shop's family that has taken ration here before, but not in the period. */
export interface PastOtherShopFamily {
  srcNo: string;
  name: string;
  mobile: string;
  scheme: string;
  homeFps: string;
  /** Ration months it has taken here, up to the end of the period. */
  months: number;
  /** e.g. "November 2026" */
  lastMonth: string;
}

/**
 * Families of other shops (portability) that took ration here at least once
 * up to the end of the period, but not in it. Kept apart from the dealer's
 * own Not Taken: they are not his registered families, and may have collected
 * at their own shop.
 *
 * `until` is the period's end: a ration month ("YYYY-MM"), a day
 * ("YYYY-MM-DD"), or "" for everything loaded. `ownCards` are the dealer's
 * own cards, active and disabled; `allCustomers` supplies names and mobiles.
 */
export function pastOtherShopFamilies(
  periodTransactions: Transaction[],
  transactions: Transaction[],
  ownCards: Customer[],
  allCustomers: Customer[],
  until: string
): PastOtherShopFamily[] {
  const skip = new Set([...ownCards.map((c) => c.srcNo), ...periodTransactions.map((t) => t.srcNo)]);
  const cardOf = new Map(allCustomers.map((c) => [c.srcNo, c]));
  const reached = (t: Transaction) => !until || (until.length === 7 ? rationMonth(t) : dateOnly(t.date)) <= until;
  const visits = groupBy(transactions.filter((t) => !skip.has(t.srcNo) && reached(t)), (t) => t.srcNo);

  const out: PastOtherShopFamily[] = [];
  for (const [srcNo, txns] of Array.from(visits.entries())) {
    const newestFirst = [...txns].sort((a, b) => b.date.localeCompare(a.date));
    const named = newestFirst.find((t) => homeFpsOf(t));
    if (!named) continue;
    const card = cardOf.get(srcNo);
    out.push({
      srcNo,
      name: card?.name || newestFirst[0].customerName || "",
      mobile: card?.mobile || "",
      scheme: familySchemeOf(card, newestFirst[0].scheme),
      homeFps: homeFpsOf(named),
      months: new Set(txns.map(rationMonth)).size,
      lastMonth: lastDispatchedMonth(txns),
    });
  }
  return out.sort((a, b) => a.homeFps.localeCompare(b.homeFps) || a.srcNo.localeCompare(b.srcNo));
}

const zero = (): SchemeCount => ({ total: 0, phh: 0, aay: 0, by: {} });

function add(count: SchemeCount, scheme: string) {
  count.total++;
  if (scheme === "AAY") count.aay++;
  else if (scheme === "PHH") count.phh++;
  count.by[scheme] = (count.by[scheme] ?? 0) + 1;
}

/**
 * Family-level summary of a set of transactions against Customer Master.
 *
 * Every figure counts distinct ration cards (families), never transactions:
 * a family that collected in several visits, or in several months of the
 * period, counts once. Registered families take their scheme from Customer
 * Master; families not in the master fall back to the scheme on their
 * latest transaction.
 *
 * `customers` are the cards that count (the dealer's own). `allCustomers`
 * is the whole master, including other FPSs' cards, and only supplies
 * names for families outside the counted cards (transactions carry none).
 */
export function familySummary(
  transactions: Transaction[],
  customers: Customer[],
  allCustomers: Customer[] = customers
): FamilySummary {
  const master = new Map(customers.map((c) => [c.srcNo, c]));
  const nameOf = new Map(allCustomers.map((c) => [c.srcNo, c.name]));

  // srcNo -> transactions in the period, the latest one (for scheme), and
  // the home FPS from the latest transaction that names one.
  const served = new Map<string, { count: number; latest: Transaction; homeFps: string; homeDate: string }>();
  for (const t of transactions) {
    const home = homeFpsOf(t);
    const prev = served.get(t.srcNo);
    if (!prev) {
      served.set(t.srcNo, { count: 1, latest: t, homeFps: home, homeDate: home ? t.date : "" });
      continue;
    }
    prev.count++;
    if (t.date > prev.latest.date) prev.latest = t;
    if (home && t.date >= prev.homeDate) {
      prev.homeFps = home;
      prev.homeDate = t.date;
    }
  }

  const s: FamilySummary = {
    registered: zero(),
    disabledRegistered: zero(),
    collected: zero(),
    pending: zero(),
    pendingCustomers: [],
    otherShop: zero(),
    otherShopFamilies: [],
    unlisted: zero(),
    unlistedFamilies: [],
    disabledServed: zero(),
    disabledFamilies: [],
    servedByScheme: zero(),
    transactions: transactions.length,
  };

  for (const c of customers) {
    if (c.disabled) {
      add(s.disabledRegistered, familySchemeOf(c, served.get(c.srcNo)?.latest.scheme));
      continue;
    }
    const hit = served.get(c.srcNo);
    const scheme = familySchemeOf(c, hit?.latest.scheme);
    add(s.registered, scheme);
    if (hit) {
      add(s.collected, scheme);
      add(s.servedByScheme, scheme);
    } else {
      add(s.pending, scheme);
      s.pendingCustomers.push({ ...c, scheme });
    }
  }

  for (const [srcNo, hit] of Array.from(served.entries())) {
    const c = master.get(srcNo);
    if (c && !c.disabled) continue;
    if (c) {
      const scheme = familySchemeOf(c, hit.latest.scheme);
      add(s.disabledServed, scheme);
      add(s.servedByScheme, scheme);
      s.disabledFamilies.push({ customer: c, scheme, transactions: hit.count });
    } else {
      const scheme = familySchemeOf(undefined, hit.latest.scheme);
      add(s.servedByScheme, scheme);
      const name = nameOf.get(srcNo) || hit.latest.customerName;
      const family = { srcNo, name, scheme, homeFps: hit.homeFps, transactions: hit.count };
      if (hit.homeFps) {
        add(s.otherShop, scheme);
        s.otherShopFamilies.push(family);
      } else {
        add(s.unlisted, scheme);
        s.unlistedFamilies.push(family);
      }
    }
  }

  s.otherShopFamilies.sort((a, b) => a.homeFps.localeCompare(b.homeFps) || a.srcNo.localeCompare(b.srcNo));
  s.unlistedFamilies.sort((a, b) => a.srcNo.localeCompare(b.srcNo));
  s.pendingCustomers.sort((a, b) => a.scheme.localeCompare(b.scheme) || a.name.localeCompare(b.name));
  return s;
}

/** One familySummary per ration month ("YYYY-MM") present in the transactions, newest first. */
export function monthlyFamilySummary(
  transactions: Transaction[],
  customers: Customer[],
  allCustomers: Customer[] = customers
): { month: string; summary: FamilySummary }[] {
  const byMonth = groupBy(transactions, rationMonth);
  return Array.from(byMonth.keys())
    .sort((a, b) => b.localeCompare(a))
    .map((month) => ({ month, summary: familySummary(byMonth.get(month)!, customers, allCustomers) }));
}
