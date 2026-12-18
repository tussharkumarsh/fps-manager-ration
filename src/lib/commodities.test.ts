import test from "node:test";
import assert from "node:assert/strict";

import { itemLabel, itemKey, itemsIn, itemUnit, sortItemKeys, sumItems, txItems, txQty } from "./commodities";
import type { Transaction } from "@/types";

const t = (path: string) => `T(${path})`;

test("txItems merges the columns with extraItems under one key per commodity", () => {
  const items = txItems({ wheat: 5, rice: 0, sugar: 1, extraItems: { "Wheat-PMGKAY": 2, FRice: 3, Bajra: 0 } });
  // FRice is rice; zero quantities are left out.
  assert.deepEqual(items, { wheat: 5, sugar: 1, "wheat-pmgkay": 2, rice: 3 });
  assert.equal(txQty({ extraItems: { "Wheat-PMGKAY": 2 } }, "wheat-pmgkay"), 2);
  assert.equal(txQty({ wheat: 4 }, "wheat"), 4);
});

test("itemsIn lists only items with a quantity, known ones first then by name", () => {
  const txs: Partial<Transaction>[] = [
    { wheat: 5, jowar: 0, saree: 1, extraItems: { Maize: 1 } },
    { rice: 2, extraItems: { Bajra: 4 } },
  ];
  assert.deepEqual(itemsIn(txs), ["wheat", "rice", "saree", "bajra", "maize"]);
  assert.deepEqual(sumItems(txs), { wheat: 5, saree: 1, maize: 1, rice: 2, bajra: 4 });
  assert.deepEqual(itemsIn([]), []);
});

test("sortItemKeys follows a given order, then names", () => {
  assert.deepEqual(sortItemKeys(["rice", "zz", "jowar", "wheat", "aa"], ["wheat", "jowar", "rice"]), ["wheat", "jowar", "rice", "aa", "zz"]);
});

test("labels: known items are translated, others use the portal's own name and unit", () => {
  assert.equal(itemLabel("wheat", t), "T(transactions.wheat)");
  assert.equal(itemKey("PMGKAY  Bag", "Nos"), "pmgkay bag");
  assert.equal(itemLabel("pmgkay bag", t), "PMGKAY Bag");
  assert.equal(itemUnit("pmgkay bag"), "Nos");
  assert.equal(itemUnit("saree"), "Pkts");
  assert.equal(itemUnit("never-seen"), "");
});

test("portal units are shown like the known ones", async () => {
  const { normalizeUnit } = await import("./commodities");
  assert.equal(normalizeUnit("Kgs"), "Kg");
  assert.equal(normalizeUnit("PKTS"), "Pkts");
  assert.equal(normalizeUnit("Nos"), "Nos");
});
