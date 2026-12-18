import test from "node:test";
import assert from "node:assert/strict";

import { draftEntries, startStockDraft } from "./goshwaraStart";

const register = { wheat: { opening: -247.5, received: 3374 }, rice: { opening: -318, received: 4379 } };

test("with nothing saved the table shows the register", () => {
  assert.deepEqual(startStockDraft(register, null), {
    wheat: { opening: "-247.5", received: "3374" },
    rice: { opening: "-318", received: "4379" },
  });
});

test("saved figures win, and a register item saved without keeps its column", () => {
  const draft = startStockDraft(register, { wheat: { opening: 0, received: 3400 }, saree: { opening: 2, received: 0 } });
  assert.deepEqual(draft, {
    wheat: { opening: "0", received: "3400" },
    rice: { opening: "-318", received: "4379" },
    saree: { opening: "2", received: "0" },
  });
});

test("draftEntries turns the typed figures into numbers, a blank into 0", () => {
  assert.deepEqual(draftEntries({ wheat: { opening: "", received: "3374.5" }, rice: { opening: "x", received: "-1" } }), {
    wheat: { opening: 0, received: 3374.5 },
    rice: { opening: 0, received: -1 },
  });
});
