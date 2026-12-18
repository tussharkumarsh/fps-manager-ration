import test from "node:test";
import assert from "node:assert/strict";

import { distributedFromTransactions, machineItems, machineMonth } from "./machineDistribution";

const rec = (year: string, month: string, entries: Record<string, { opening?: number | null; allotted: number; distributed: number; permitNo?: string }>) => ({
  year, month,
  entries: Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, { opening: v.opening ?? null, ...v }])),
});

const pick = (rows: ReturnType<typeof machineMonth>, item: string) => rows.find((r) => r.item === item)!;

test("first month uses the entered opening; closing = opening + allotted - distributed", () => {
  const rows = machineMonth([rec("2026", "10", { wheat: { opening: 12.5, allotted: 3370, distributed: 3360.5 } })], "2026", "10", ["wheat", "saree"]);
  assert.deepEqual(pick(rows, "wheat"), {
    item: "wheat", unit: "Kg", opening: 12.5, openingCarried: false, allotted: 3370, permitNo: "", permitDate: "", distributed: 3360.5, closing: 22,
  });
  // An item the month's data has but nothing is entered for yet shows at zero.
  assert.deepEqual(pick(rows, "saree"), {
    item: "saree", unit: "Pkts", opening: 0, openingCarried: false, allotted: 0, permitNo: "", permitDate: "", distributed: 0, closing: 0,
  });
});

test("closing carries forward as the next months' opening, across years and gaps", () => {
  const records = [
    rec("2027", "1", { wheat: { opening: 999, allotted: 100, distributed: 50 } }),
    rec("2026", "11", { wheat: { opening: 10, allotted: 100, distributed: 90.25 } }),
  ];
  // Dec 2026 isn't saved: it opens with November's closing.
  const dec = pick(machineMonth(records, "2026", "12", ["wheat"]), "wheat");
  assert.equal(dec.opening, 19.75);
  assert.equal(dec.openingCarried, true);
  // January's own entered opening is ignored once an earlier month exists.
  const jan = pick(machineMonth(records, "2027", "1", ["wheat"]), "wheat");
  assert.deepEqual({ opening: jan.opening, closing: jan.closing }, { opening: 19.75, closing: 69.75 });
});

test("an item first entered in a later month starts from its own opening", () => {
  const records = [rec("2026", "10", { wheat: { opening: 0, allotted: 10, distributed: 10 } })];
  const rows = machineMonth(records, "2026", "11", ["wheat", "sugar"], { sugar: { opening: 3, allotted: 95, permitNo: "", permitDate: "", distributed: 94 } });
  assert.deepEqual({ opening: pick(rows, "sugar").opening, carried: pick(rows, "sugar").openingCarried, closing: pick(rows, "sugar").closing }, { opening: 3, carried: false, closing: 4 });
  assert.equal(pick(rows, "wheat").openingCarried, true);
});

test("the form's unsaved figures replace the saved ones for that month", () => {
  const records = [rec("2026", "11", { rice: { opening: 0, allotted: 100, distributed: 10 } })];
  const rows = machineMonth(records, "2026", "11", ["rice"], { rice: { opening: 0, allotted: 100, permitNo: "", permitDate: "", distributed: 40 } });
  assert.equal(pick(rows, "rice").closing, 60);
});

test("each item keeps its own permit number and date", () => {
  const rows = machineMonth([], "2026", "11", ["wheat", "rice", "sugar"], {
    wheat: { opening: 0, allotted: 3370, permitNo: "PRM/114", permitDate: "2026-11-03", distributed: 0 },
    rice: { opening: 0, allotted: 4340, permitNo: "PRM/115", permitDate: "2026-11-04", distributed: 0 },
  });
  assert.deepEqual([pick(rows, "wheat").permitNo, pick(rows, "wheat").permitDate], ["PRM/114", "2026-11-03"]);
  assert.deepEqual([pick(rows, "rice").permitNo, pick(rows, "rice").permitDate], ["PRM/115", "2026-11-04"]);
  assert.deepEqual([pick(rows, "sugar").permitNo, pick(rows, "sugar").permitDate], ["", ""]);
});

test("rows are only items distributed or allotted that month — no fixed list, no old stock alone", () => {
  const records = [
    rec("2026", "10", { wheat: { opening: 0, allotted: 10, distributed: 10 }, jowar: { opening: 0, allotted: 5, distributed: 2 } }),
    rec("2026", "11", { sugar: { allotted: 40, distributed: 0 }, saree: { opening: 7, allotted: 0, distributed: 0 } }),
  ];
  // Jowar still has 3 left from October but nothing moved in November: no row.
  // Sugar is allotted for November; saree only has an opening. "bajra" is new in the data.
  assert.deepEqual(machineItems(records, "2026", "11", ["rice", "bajra"]), ["rice", "sugar", "bajra"]);
  assert.deepEqual(machineItems([], "2026", "11", []), []);
});

test("distributedFromTransactions: sums each item over the month's transactions", () => {
  const txs = [
    { wheat: 6, rice: 8, jowar: 6 },
    { wheat: 10.5, rice: 14, sugar: 0 },
    { sugar: 3, extraItems: { saree: 1 } },
    { wheat: 0.1 }, { wheat: 0.2 },
  ];
  assert.deepEqual(distributedFromTransactions(txs, ["wheat", "rice", "sugar", "jowar", "saree"]), {
    wheat: 16.8, rice: 22, sugar: 3, jowar: 6, saree: 1,
  });
});

test("distributedFromTransactions: an item with nothing given is 0, others left out", () => {
  assert.deepEqual(distributedFromTransactions([{ wheat: 5, rice: 2 }], ["wheat", "sugar"]), { wheat: 5, sugar: 0 });
  assert.deepEqual(distributedFromTransactions([], ["wheat"]), { wheat: 0 });
});
