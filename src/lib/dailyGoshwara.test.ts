import test from "node:test";
import assert from "node:assert/strict";

import { buildDailyGoshwara } from "./dailyGoshwara";

const tx = (srcNo: string, scheme: "PHH" | "AAY", date: string, wheat: number, rice: number, jowar = 0) => ({
  srcNo, scheme, date, wheat, rice, jowar,
});

const stock = {
  wheat: { opening: 69.12, received: 4314 },
  jowar: { opening: 0, received: 0 },
  rice: { opening: 113.84, received: 6221 },
};

test("month starts with opening + received and each day carries the balance forward", () => {
  const members = new Map([["P1", 4], ["P2", 3], ["A1", 5]]);
  const g = buildDailyGoshwara(
    [
      tx("P2", "PHH", "2025-03-06 11:00", 6, 9),
      tx("P1", "PHH", "2025-03-05 10:00", 8, 12),
      tx("A1", "AAY", "2025-03-06 12:00", 15, 20),
    ],
    members,
    stock
  );

  assert.deepEqual(g.start.wheat, { opening: 69.12, received: 4314, total: 4383.12 });
  assert.equal(g.start.rice.total, 6334.84);

  assert.deepEqual(g.rows.map((r) => r.date), ["2025-03-05", "2025-03-06"]);
  const [d5, d6] = g.rows;
  assert.deepEqual(d5.opening, { wheat: 4383.12, jowar: 0, rice: 6334.84 });
  assert.deepEqual(d5.closing, { wheat: 4375.12, jowar: 0, rice: 6322.84 });
  assert.deepEqual(d6.opening, d5.closing);
  assert.deepEqual(d6.given, { wheat: 21, jowar: 0, rice: 29 });
  assert.deepEqual(d6.closing, { wheat: 4354.12, jowar: 0, rice: 6293.84 });

  // Units count PHH members only; AAY is issued per card.
  assert.equal(d5.units, 4);
  assert.equal(d6.units, 3);
  assert.equal(d6.cards, 2);

  assert.deepEqual(g.totals, { units: 7, cards: 3, given: { wheat: 29, jowar: 0, rice: 41 } });
  assert.deepEqual(g.closing, d6.closing);
  assert.deepEqual(g.missingUnitCards, []);
});

test("Card Qty counts families: a card served twice a day counts once, and the total once a month", () => {
  const members = new Map([["P1", 4], ["A1", 5], ["A2", 2]]);
  const g = buildDailyGoshwara(
    [
      tx("A1", "AAY", "2025-03-05 10:00", 15, 20),
      { srcNo: "A1", scheme: "AAY" as const, date: "2025-03-05 10:01", sugar: 1 },
      tx("P1", "PHH", "2025-03-05 11:00", 8, 12),
      tx("P1", "PHH", "2025-03-05 11:02", 2, 3),
      tx("A2", "AAY", "2025-03-05 12:00", 15, 20),
      tx("A1", "AAY", "2025-03-06 09:00", 0, 0, 5),
    ],
    members,
    { ...stock, sugar: { opening: 0, received: 10 } }
  );
  const [d5, d6] = g.rows;
  assert.equal(d5.cards, 3);
  assert.equal(d5.units, 4); // P1's members once, though it came twice
  assert.equal(d6.cards, 1);
  assert.equal(g.totals.cards, 3); // A1, A2, P1 — A1 on both days counts once
  assert.equal(g.totals.units, 4);
  assert.deepEqual(d5.given, { wheat: 40, jowar: 0, rice: 55, sugar: 1 });
});

test("PHH cards without a member count are listed, not guessed", () => {
  const g = buildDailyGoshwara(
    [tx("P9", "PHH", "2025-03-05", 4, 6), tx("P9", "PHH", "2025-03-07", 4, 6), tx("A9", "AAY", "2025-03-05", 15, 20)],
    new Map([["P9", 0]]),
    stock
  );
  assert.equal(g.rows[0].units, 0);
  assert.deepEqual(g.missingUnitCards, ["P9"]);
});

test("no transactions leaves the starting stock as the closing", () => {
  const g = buildDailyGoshwara([], new Map(), stock);
  assert.deepEqual(g.rows, []);
  assert.deepEqual(g.closing, { wheat: 4383.12, jowar: 0, rice: 6334.84 });
});

test("columns are the month's items: a new commodity comes in, one with nothing stays out", () => {
  const g = buildDailyGoshwara(
    [{ srcNo: "P1", scheme: "PHH", date: "2025-03-05 10:00", wheat: 5, extraItems: { "Wheat-PMGKAY": 2 } }],
    new Map([["P1", 1]]),
    { wheat: { opening: 0, received: 100 } }
  );
  assert.deepEqual(g.items, ["wheat", "wheat-pmgkay"]);
  assert.deepEqual(g.totals.given, { wheat: 5, "wheat-pmgkay": 2 });
  assert.deepEqual(g.closing, { wheat: 95, "wheat-pmgkay": -2 });
});
