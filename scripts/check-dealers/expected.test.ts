import test from "node:test";
import assert from "node:assert/strict";
import * as X from "./expected";

const tx = (src_no: string, date: string, q: Partial<X.TxRow> = {}): X.TxRow => ({
  src_no, date, scheme: "PHH", year: null, month: null, wheat: 0, rice: 0, sugar: 0, jowar: 0, saree: 0,
  amount: 0, portability: "Self", extra_items: null, ...q,
});
const card = (src_no: string, q: Partial<X.CardRow> = {}): X.CardRow => ({
  src_no, scheme: "PHH", scheme_name: null, disabled: false, source_fps_id: "F1", portal_synced_at: "2026-12-01T00:00:00Z", ...q,
});

test("the ration month comes from year/month, else the date", () => {
  assert.equal(X.rationMonthOf(tx("A", "2026-12-02 10:00", { year: "2026", month: "11" })), "2026-11");
  assert.equal(X.rationMonthOf(tx("A", "2026-12-02 10:00")), "2026-12");
});

test("the dealer's list is his latest own file; another shop's file never counts", () => {
  const cards = [
    card("A"),
    card("B", { portal_synced_at: "2026-11-01T00:00:00Z" }),
    card("C", { source_fps_id: "F2" }),
  ];
  const { list, fileMode } = X.dealerCards(cards, [], "F1");
  assert.equal(fileMode, true);
  assert.deepEqual(list.map((c) => c.src_no), ["A"]);
});

test("without a file, own cards with a transaction count, except old cards now at another shop", () => {
  const cards = [card("A", { portal_synced_at: null, source_fps_id: null }), card("B", { portal_synced_at: null, source_fps_id: null }), card("C", { portal_synced_at: null, source_fps_id: null })];
  const txs = [tx("A", "2026-12-01 10:00"), tx("B", "2026-12-01 10:00", { portability: "F9" })];
  assert.deepEqual(X.dealerCards(cards, txs, "F1").list.map((c) => c.src_no), ["A"]);
});

test("a scheme choice keeps listed cards' transactions by the card's scheme, others by the transaction's", () => {
  const cards = [card("A", { scheme_name: "NPH" }), card("B")];
  const txs = [tx("A", "2026-12-01 10:00"), tx("B", "2026-12-01 10:00"), tx("Z", "2026-12-01 10:00", { scheme: "AAY" })];
  assert.deepEqual(X.inSchemes(txs, cards, ["PHH", "AAY"]).map((t) => t.src_no), ["B", "Z"]);
  assert.equal(X.inSchemes(txs, cards, []).length, 3);
});

test("the family summary adds up: took + disabled + other shop + not in list = served", () => {
  const listed = [card("A"), card("B"), card("D", { disabled: true })];
  const txs = [
    tx("A", "2026-12-01 10:00"),
    tx("A", "2026-12-02 10:00"),
    tx("D", "2026-12-01 10:00"),
    tx("O", "2026-12-01 10:00", { portability: "F9" }),
    tx("U", "2026-12-01 10:00"),
  ];
  assert.deepEqual(X.dashboardFigures(txs, listed), {
    familiesServed: 4, transactions: 5, registered: 3, active: 2, disabled: 1,
    took: 1, notTaken: 1, otherShop: 1, notInList: 1, disabledServed: 1,
  });
});

test("daily rows, totals and repeat visits", () => {
  const txs = [
    tx("A", "2026-12-01 10:00", { wheat: 5, amount: 20 }),
    tx("A", "2026-12-01 11:00", { sugar: 1 }),
    tx("B", "2026-12-02 10:00", { wheat: 2.5, extra_items: { Saree: 1 } }),
  ];
  const d = X.dailySummary(txs);
  assert.deepEqual(d.rows["2026-12-01"], { transactions: 2, families: 1, items: { wheat: 5, sugar: 1 }, amount: 20 });
  assert.deepEqual(d.total.items, { wheat: 7.5, sugar: 1, saree: 1 });
  assert.equal(d.total.families, 2);
  const m = X.multiTransactions([...txs, tx("A", "2026-11-05 10:00", { year: "2026", month: "11" })]);
  assert.deepEqual(m, { transactions: 4, families: 3, single: 2, multi: 1, extra: 1, months: 2, distinctFamilies: 2 });
});

test("the register keeps only items that moved; the daily goshwara takes a saved start first", () => {
  const reg = X.registerLedger([
    { commodity: "Wheat", alloted: 100, opening: 10, received_regular: 90, received_extra: 0, received_moved: 0, issued: 40, closing: 60 },
    { commodity: "SAREE", alloted: 0, opening: 39, received_regular: 0, received_extra: 0, received_moved: 0, issued: 0, closing: 39 },
  ]);
  assert.deepEqual(Object.keys(reg), ["wheat"]);
  const g = X.dailyGoshwara([tx("A", "2026-12-01 10:00", { wheat: 40 })], reg, null);
  assert.deepEqual(g.items.wheat, { start: 100, given: 40, remain: 60 });
  const saved = X.dailyGoshwara([tx("A", "2026-12-01 10:00", { wheat: 40 })], reg, { wheat: { opening: 5, received: 90 } });
  assert.deepEqual(saved.items.wheat, { start: 95, given: 40, remain: 55 });
});

test("item names match however they are written", () => {
  for (const s of ["SAREE", "Saree Kit", "Saree (Pkts)", " saree "]) assert.equal(X.itemName(s), "saree");
  assert.equal(X.itemName("Wheat-PMGKAY"), "wheat-pmgkay");
});
