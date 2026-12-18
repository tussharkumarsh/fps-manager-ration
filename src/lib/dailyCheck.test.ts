import test from "node:test";
import assert from "node:assert/strict";

import { verifyColumns } from "./dailyCheck";

const day = (date: string, gov: Record<string, number>, ours: Record<string, number>) => ({
  date, ok: true, diffs: [],
  gov: { date, cards: 1, qty: gov },
  ours: { date, cards: 1, qty: ours },
});

test("daily check columns: only commodities given on some day, known ones first", () => {
  const cols = verifyColumns([
    // The portal lists SAREE and Rice-PMGKAY at 0 every day: no column for them.
    day("2026-12-12", { Wheat: 5, Rice: 0, SAREE: 0, "Rice-PMGKAY": 0, Bajra: 2 }, { Wheat: 5, Bajra: 2 }),
    day("2026-12-13", { Wheat: 3, Rice: 4, SAREE: 0 }, { Wheat: 3, Rice: 4 }),
  ]);
  assert.deepEqual(cols, ["cards", "Wheat", "Rice", "Bajra"]);
});

test("a commodity only our side has still gets a column, so the mismatch shows", () => {
  assert.deepEqual(verifyColumns([day("2026-12-12", { Wheat: 5 }, { Wheat: 5, Sugar: 1 })]), ["cards", "Wheat", "Sugar"]);
});
