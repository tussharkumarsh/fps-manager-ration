import test from "node:test";
import assert from "node:assert/strict";

import { newestFirst, searchRows } from "./tableSearch";

const rows = [
  { customer: "BALIRAM ZABUJI HANVATE 272004846802", scheme: "AAY", amount: 60 },
  { customer: "Gautam Baliram Khandare 272004847706", scheme: "PHH", amount: 0 },
  { customer: "Aarti Pavan Dabade 272031288769", scheme: "PHH", amount: 0 },
];

test("searchRows keeps rows where any field contains the query, case ignored", () => {
  assert.deepEqual(searchRows(rows, ["customer"], "baliram").map((r) => r.customer.split(" ")[0]), ["BALIRAM", "Gautam"]);
  assert.equal(searchRows(rows, ["customer", "scheme"], "aay").length, 1);
  assert.equal(searchRows(rows, ["amount"], "60").length, 1);
  assert.equal(searchRows(rows, ["customer"], "2720312").length, 1);
});

test("searchRows with an empty or blank query keeps every row", () => {
  assert.equal(searchRows(rows, ["customer"], "").length, 3);
  assert.equal(searchRows(rows, ["customer"], "   ").length, 3);
});

test("newestFirst sorts by date and time, then serial number, without touching the input", () => {
  const txs = [
    { date: "2026-12-12 10:00", slNo: 298 },
    { date: "2026-12-18 10:17", slNo: 1 },
    { date: "2026-12-18 10:17", slNo: 2 },
    { date: "2026-11-06 09:00", slNo: 450 },
    { date: "2026-12-18 09:05", slNo: 3 },
  ];
  const before = JSON.stringify(txs);
  assert.deepEqual(newestFirst(txs).map((t) => t.slNo), [1, 2, 3, 298, 450]);
  assert.equal(JSON.stringify(txs), before);
});
