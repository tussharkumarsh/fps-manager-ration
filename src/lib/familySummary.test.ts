import test from "node:test";
import assert from "node:assert/strict";

import { allDealersCustomers, customerMasterCards, schemeChoiceCards, customersWithTransactions, familySummary, hiddenFromMaster, hiddenWithoutTransactions, isOwnCard, monthlyFamilySummary, myCustomers, pastOtherShopFamilies } from "./familySummary";
import type { Customer, Transaction } from "@/types";

/** A PHH/AAY-only count, with its per-scheme split (zero schemes left out). */
const sc = (total: number, phh: number, aay: number) => ({
  total, phh, aay, by: { ...(phh ? { PHH: phh } : {}), ...(aay ? { AAY: aay } : {}) },
});

const cust = (srcNo: string, scheme: "PHH" | "AAY", disabled = false): Customer => ({
  srcNo, name: `N${srcNo}`, scheme, disabled,
});

let seq = 0;
const tx = (srcNo: string, scheme: "PHH" | "AAY", date: string, portability = "Self"): Transaction => ({
  id: String(++seq), slNo: seq, srcNo, scheme, availType: "Authenticated", receiptNo: String(seq),
  date, wheat: 5, rice: 5, sugar: 0, saree: 0, jowar: 0, amount: 0, portability,
});

const customers = [
  cust("A1", "AAY"), cust("A2", "AAY"),
  cust("P1", "PHH"), cust("P2", "PHH"), cust("P3", "PHH"),
  cust("D1", "PHH", true), cust("D2", "AAY", true),
];

test("counts families, not transactions, against active Customer Master families", () => {
  const txs = [
    tx("A1", "AAY", "2026-06-01 10:00"),
    tx("A1", "AAY", "2026-06-02 10:00"), // repeat transaction, same family
    tx("P1", "PHH", "2026-06-01 10:00"),
    tx("P1", "PHH", "2026-06-05 10:00"),
    tx("P1", "PHH", "2026-06-09 10:00"),
  ];
  const s = familySummary(txs, customers);
  assert.deepEqual(s.registered, sc(5, 3, 2));
  assert.deepEqual(s.collected, sc(2, 1, 1));
  assert.deepEqual(s.pending, sc(3, 2, 1));
  assert.deepEqual(s.pendingCustomers.map((c) => c.srcNo).sort(), ["A2", "P2", "P3"]);
  assert.equal(s.transactions, 5);
});

test("other-shop and disabled families are counted separately, never as collected", () => {
  const txs = [
    tx("P1", "PHH", "2026-06-01 10:00"),
    tx("X1", "PHH", "2026-06-01 10:00", "151209500218"),
    tx("X1", "PHH", "2026-06-03 10:00", "151209500218"),
    tx("X2", "AAY", "2026-06-01 10:00", "151209500228"),
    tx("D1", "PHH", "2026-06-02 10:00"),
    tx("D1", "PHH", "2026-06-04 10:00"),
  ];
  const s = familySummary(txs, customers);
  assert.deepEqual(s.collected, sc(1, 1, 0));
  assert.deepEqual(s.otherShop, sc(2, 1, 1));
  assert.deepEqual(s.otherShopFamilies.map((f) => [f.srcNo, f.homeFps, f.transactions]), [
    ["X1", "151209500218", 2],
    ["X2", "151209500228", 1],
  ]);
  assert.deepEqual(s.disabledServed, sc(1, 1, 0));
  assert.equal(s.disabledFamilies[0].customer.srcNo, "D1");
  assert.equal(s.disabledFamilies[0].transactions, 2);
  assert.deepEqual(s.servedByScheme, sc(4, 3, 1));
});

test("scheme comes from Customer Master for registered families", () => {
  // The portal recorded the transaction as PHH but the master says AAY.
  const s = familySummary([tx("A1", "PHH", "2026-06-01 10:00")], customers);
  assert.deepEqual(s.collected, sc(1, 0, 1));
});

test("over several months a family that collected in any month counts once", () => {
  const txs = [
    tx("A1", "AAY", "2026-05-01 10:00"),
    tx("A1", "AAY", "2026-06-01 10:00"),
    tx("P1", "PHH", "2026-05-01 10:00"),
  ];
  const s = familySummary(txs, customers);
  assert.deepEqual(s.collected, sc(2, 1, 1));
  assert.deepEqual(s.pending, sc(3, 2, 1));
});

test("monthlyFamilySummary gives one row per month, newest first", () => {
  const txs = [
    tx("A1", "AAY", "2026-05-01 10:00"),
    tx("A1", "AAY", "2026-06-01 10:00"),
    tx("P1", "PHH", "2026-06-01 10:00"),
    tx("X1", "PHH", "2026-06-01 10:00", "151209500218"),
  ];
  const rows = monthlyFamilySummary(txs, customers);
  assert.deepEqual(rows.map((r) => r.month), ["2026-06", "2026-05"]);
  assert.deepEqual(rows[0].summary.collected, sc(2, 1, 1));
  assert.equal(rows[0].summary.otherShop.total, 1);
  assert.deepEqual(rows[1].summary.collected, sc(1, 0, 1));
});

test("monthlyFamilySummary groups by ration month, not transaction date", () => {
  const txs = [
    { ...tx("A1", "AAY", "2026-04-10 10:00"), year: "2026", month: "4" },
    { ...tx("P1", "PHH", "2026-05-10 10:00"), year: "2026", month: "4" },
    { ...tx("P2", "PHH", "2026-06-10 10:00"), year: "2026", month: "4" },
  ];
  const rows = monthlyFamilySummary(txs, customers);
  assert.deepEqual(rows.map((r) => r.month), ["2026-04"]);
  assert.deepEqual(rows[0].summary.collected, sc(3, 2, 1));
});

test("own cards missing from Customer Master are not counted as other shops", () => {
  const txs = [
    tx("NEW1", "PHH", "2026-11-19 09:47"), // portability "Self", not in master
    tx("X1", "PHH", "2026-11-01 10:00", "151209500218"),
    tx("MIX", "AAY", "2026-11-01 10:00", "151209500228"),
    tx("MIX", "AAY", "2026-11-05 10:00"), // later visit recorded as Self
  ];
  const s = familySummary(txs, customers);
  assert.deepEqual(s.unlisted, sc(1, 1, 0));
  assert.deepEqual(s.unlistedFamilies.map((f) => f.srcNo), ["NEW1"]);
  assert.deepEqual(s.otherShop, sc(2, 1, 1));
  assert.deepEqual(s.otherShopFamilies.map((f) => [f.srcNo, f.homeFps]), [
    ["X1", "151209500218"],
    ["MIX", "151209500228"],
  ]);
  assert.equal(s.servedByScheme.total, 3);
});

test("customersWithTransactions keeps only master cards that ever transacted", () => {
  const txs = [tx("A1", "AAY", "2026-06-01 10:00"), tx("D1", "PHH", "2026-05-01 10:00"), tx("X9", "PHH", "2026-06-02 10:00")];
  assert.deepEqual(customersWithTransactions(customers, txs).map((c) => c.srcNo), ["A1", "D1"]);
  // Nothing loaded yet: nothing to check against, the master stays whole.
  assert.equal(customersWithTransactions(customers, []).length, customers.length);
});

test("isOwnCard: no source or the dealer's FPS is own; another FPS is not", () => {
  assert.equal(isOwnCard({ srcNo: "1", name: "a" }, "151209500212"), true);
  assert.equal(isOwnCard({ srcNo: "1", name: "a", sourceFpsId: "151209500212" }, "151209500212"), true);
  assert.equal(isOwnCard({ srcNo: "1", name: "a", sourceFpsId: "151209500199" }, "151209500212"), false);
});

test("customersWithTransactions with a dealer FPS drops other FPSs' cards", () => {
  const master = [
    { srcNo: "A1", name: "own", sourceFpsId: "151209500212" },
    { srcNo: "B1", name: "other", sourceFpsId: "151209500199" },
  ];
  const txs = [tx("A1", "PHH", "2026-11-01 10:00"), tx("B1", "PHH", "2026-11-01 11:00", "151209500199")];
  assert.deepEqual(customersWithTransactions(master, txs, "151209500212").map((c) => c.srcNo), ["A1"]);
  // Without a dealer FPS nothing is dropped for its source.
  assert.equal(customersWithTransactions(master, txs).length, 2);
});

test("hiddenWithoutTransactions counts own cards without a transaction, not other FPSs' cards", () => {
  const master = [
    { srcNo: "A1", name: "own, took ration" },
    { srcNo: "A2", name: "own, never took", sourceFpsId: "151209500212" },
    { srcNo: "B1", name: "other FPS", sourceFpsId: "151209500199" },
  ];
  const txs = [tx("A1", "PHH", "2026-11-01 10:00")];
  assert.equal(hiddenWithoutTransactions(master, txs, "151209500212"), 1);
});

test("families outside the counted master take their name from the whole master", () => {
  const counted = [cust("A1", "AAY")];
  const everyone = [...counted, { srcNo: "B1", name: "OTHER FPS FAMILY", sourceFpsId: "151209500218" }];
  const txs = [tx("A1", "AAY", "2026-11-01 10:00"), tx("B1", "PHH", "2026-11-02 10:00", "151209500218"), tx("U1", "PHH", "2026-11-03 10:00")];
  const s = familySummary(txs, counted, everyone);
  assert.equal(s.otherShopFamilies[0].name, "OTHER FPS FAMILY");
  // A card in no master keeps the transaction's name (none here).
  assert.equal(s.unlistedFamilies[0].name, undefined);
});

test("an old master card (no file source) whose latest transaction names another FPS is that FPS's card", () => {
  const master = [
    { srcNo: "L1", name: "legacy, now 228" },                               // no source, latest txn says 228
    { srcNo: "L2", name: "legacy, back to Self" },                          // no source, latest txn Self
    { srcNo: "F1", name: "in own file", sourceFpsId: "151209500212" },      // file says own: stays own
  ];
  const txs = [
    tx("L1", "PHH", "2026-11-01 10:00", "151209500228"),
    tx("L2", "PHH", "2026-01-01 10:00", "151209500228"),
    tx("L2", "PHH", "2026-11-01 10:00"),
    tx("F1", "PHH", "2026-11-01 10:00", "151209500227"),
  ];
  assert.deepEqual(customersWithTransactions(master, txs, "151209500212").map((c) => c.srcNo), ["L2", "F1"]);
  // It then shows as an other-shop family of 151209500228, named from the master.
  const s = familySummary(txs, customersWithTransactions(master, txs, "151209500212"), master);
  assert.deepEqual(s.otherShopFamilies.map((f) => [f.srcNo, f.homeFps, f.name]), [["L1", "151209500228", "legacy, now 228"]]);
  // And it is not "hidden for having no transaction".
  assert.equal(hiddenWithoutTransactions(master, txs, "151209500212"), 0);
});

const AT = "2026-11-28T05:41:54.380Z";
const OLD = "2026-10-01T05:00:00.000Z";
const own = "151209500212";

test("myCustomers: with an own file uploaded, every card of its latest upload counts, transacted or not", () => {
  const master = [
    { srcNo: "F1", name: "file, took", sourceFpsId: own, portalSyncedAt: AT },
    { srcNo: "F2", name: "file, never took", sourceFpsId: own, portalSyncedAt: "2026-11-28T05:41:54.38+00:00" },
    { srcNo: "F3", name: "file, disabled", sourceFpsId: own, portalSyncedAt: AT, disabled: true },
    { srcNo: "O1", name: "older upload only", sourceFpsId: own, portalSyncedAt: OLD },
    { srcNo: "L1", name: "old master, took Self" },
    { srcNo: "X1", name: "other FPS", sourceFpsId: "151209500218", portalSyncedAt: AT },
  ];
  const txs = [tx("F1", "PHH", "2026-11-01 10:00"), tx("L1", "PHH", "2026-11-02 10:00")];
  assert.deepEqual(myCustomers(master, txs, own).map((c) => c.srcNo), ["F1", "F2", "F3"]);
  assert.deepEqual(hiddenFromMaster(master, txs, own), { count: 2, mode: "file" });
});

test("myCustomers: without an own file, the transaction rule still applies", () => {
  const master = [{ srcNo: "A1", name: "took" }, { srcNo: "A2", name: "never took" }];
  const txs = [tx("A1", "PHH", "2026-11-01 10:00")];
  assert.deepEqual(myCustomers(master, txs, own).map((c) => c.srcNo), ["A1"]);
  assert.deepEqual(hiddenFromMaster(master, txs, own), { count: 1, mode: "transactions" });
});

test("familySummary counts disabled master cards too, so registered = active + disabled", () => {
  const master = [cust("A1", "AAY"), cust("P1", "PHH"), cust("D1", "PHH", true), cust("D2", "AAY", true)];
  const s = familySummary([tx("A1", "AAY", "2026-11-01 10:00")], master);
  assert.deepEqual(s.registered, sc(2, 1, 1)); // active
  assert.deepEqual(s.disabledRegistered, sc(2, 1, 1));
});

test("allDealersCustomers counts for each dealer only his own cards", () => {
  const AT = "2026-11-28T10:00:00.000Z";
  const card = (fpsId: string, srcNo: string, extra: Partial<Customer> = {}) => ({ srcNo, name: srcNo, fpsId, ...extra });
  const sold = (fpsId: string, srcNo: string) => ({ fpsId, srcNo, date: "2026-11-01 10:00", portability: "Self" }) as Transaction;
  const out = allDealersCustomers(
    [
      card("D1", "own", { sourceFpsId: "D1", portalSyncedAt: AT }),
      card("D1", "old"), // not in D1's latest file
      card("D1", "other-shop", { sourceFpsId: "D9", portalSyncedAt: AT }),
      card("D2", "took"), // D2 has no file: his cards with a transaction
      card("D2", "never-took"),
    ],
    [sold("D1", "old"), sold("D2", "took"), sold("D1", "never-took")]
  );
  assert.deepEqual(out.map((c) => c.srcNo), ["own", "took"]);
});

test("familySummary splits by every scheme from the file, not only PHH/AAY", () => {
  const customers: Customer[] = [
    { srcNo: "A", name: "A", scheme: "PHH", schemeName: "PHH" },
    { srcNo: "B", name: "B", schemeName: "NPH" },
    { srcNo: "C", name: "C", schemeName: "APL White" },
  ];
  const s = familySummary([tx("C", "PHH", "2026-11-05 10:00")], customers);
  assert.deepEqual(s.registered, { total: 3, phh: 1, aay: 0, by: { PHH: 1, NPH: 1, "APL White": 1 } });
  assert.deepEqual(s.collected.by, { "APL White": 1 });
  assert.deepEqual(s.pendingCustomers.map((c) => [c.srcNo, c.scheme]), [["B", "NPH"], ["A", "PHH"]]);
});

test("customerMasterCards: one dealer gives his own list, null gives every dealer together", () => {
  const AT = "2026-11-28T10:00:00.000Z";
  const card = (fpsId: string, srcNo: string, extra: Partial<Customer> = {}) => ({ srcNo, name: srcNo, fpsId, ...extra });
  const sold = (fpsId: string, srcNo: string) => ({ fpsId, srcNo, date: "2026-11-01 10:00", portability: "Self" }) as Transaction;
  const cards = [
    card("D1", "own", { sourceFpsId: "D1", portalSyncedAt: AT }),
    card("D1", "other-shop", { sourceFpsId: "D9", portalSyncedAt: AT }),
    card("D2", "took"),
    card("D2", "never-took"),
  ];
  const txns = [sold("D2", "took")];
  assert.deepEqual(customerMasterCards(cards, txns, "D1").map((c) => c.srcNo), ["own"]);
  assert.deepEqual(customerMasterCards(cards, txns, null).map((c) => c.srcNo), ["own", "took"]);
});

test("schemeChoiceCards: a dealer without his own file offers only the cards he sold to", () => {
  const card = (fpsId: string, srcNo: string) => ({ srcNo, name: srcNo, fpsId });
  const sold = (fpsId: string, srcNo: string) => ({ fpsId, srcNo, date: "2026-11-01 10:00", portability: "Self" }) as Transaction;
  const cards = [card("D2", "took"), card("D2", "never-took")];
  assert.deepEqual(schemeChoiceCards(cards, [sold("D2", "took")], "D2").map((c) => c.srcNo), ["took"]);
});

test("schemeChoiceCards falls back to every card while Customer Master lists none", () => {
  const cards = [{ srcNo: "x", name: "x", fpsId: "D2", sourceFpsId: "D9" }];
  assert.deepEqual(schemeChoiceCards(cards, [], "D2").map((c) => c.srcNo), ["x"]);
});

test("other shops' families who came before but not in the period are listed apart", () => {
  const all = [
    tx("O1", "PHH", "2026-04-03 10:00", "151200000001"),
    tx("O1", "PHH", "2026-05-03 10:00", "151200000001"),
    tx("O2", "AAY", "2026-05-04 10:00", "151200000002"), // came in June too
    tx("O2", "AAY", "2026-06-04 10:00", "151200000002"),
    tx("O3", "PHH", "2026-07-04 10:00", "151200000001"), // first came after June
    tx("X1", "PHH", "2026-05-04 10:00"), // own card missing from the list
    tx("P1", "PHH", "2026-05-04 10:00", "151200000001"), // listed: always his own
    tx("D1", "PHH", "2026-05-04 10:00", "151200000001"), // listed, disabled
  ];
  const june = all.filter((t) => t.date.startsWith("2026-06"));
  const names = [...customers, { ...cust("O1", "PHH"), mobile: "9", sourceFpsId: "151200000001" }];
  assert.deepEqual(pastOtherShopFamilies(june, all, customers, names, "2026-06"), [
    { srcNo: "O1", name: "NO1", mobile: "9", scheme: "PHH", homeFps: "151200000001", months: 2, lastMonth: "May 2026" },
  ]);
  // A period ending on a day: visits after that day do not count yet.
  assert.deepEqual(pastOtherShopFamilies([], all, customers, names, "2026-05-03").map((f) => f.srcNo), ["O1"]);
  // Everything loaded is the period: everyone came.
  assert.deepEqual(pastOtherShopFamilies(all, all, customers, names, ""), []);
});
