import test from "node:test";
import assert from "node:assert/strict";

import { PERSIST_VERSION, migratePersisted, persistedSlice, rollSettingsMonth } from "./persistedState";

test("the browser keeps settings, logs and the viewed dealer, never the customer master", () => {
  const viewingDealer = { fpsId: "151209500212", distCode: "512", displayName: "D" };
  const saved = persistedSlice({
    settings: { fpsId: "1" }, customers: [{ srcNo: "A" }], syncLogs: [1], scmSyncLogs: [2], lastSessionKey: "k", transactions: [3], viewingDealer,
  });
  assert.deepEqual(Object.keys(saved).sort(), ["lastSessionKey", "scmSyncLogs", "settings", "syncLogs", "viewingDealer"]);
  assert.deepEqual(saved.viewingDealer, viewingDealer);
});

test("an older saved state loses its customers when read back", () => {
  assert.equal(PERSIST_VERSION, 1);
  const old = { settings: { fpsId: "1" }, customers: new Array(3000).fill({ srcNo: "A" }), syncLogs: [] };
  const migrated = migratePersisted(old, 0) as Record<string, unknown>;
  assert.equal("customers" in migrated, false);
  assert.deepEqual(migrated.settings, { fpsId: "1" });
});

test("a month chosen in an earlier calendar month rolls to the current one", () => {
  const now = { year: "2027", month: "1" };
  const saved = { fpsId: "1", month: "12", year: "2026", chosenIn: "2026-12" };
  assert.deepEqual(rollSettingsMonth(saved, now), { fpsId: "1", month: "1", year: "2027", chosenIn: "2027-1" });
});

test("a month chosen this calendar month is kept", () => {
  const now = { year: "2026", month: "12" };
  const saved = { fpsId: "1", month: "10", year: "2026", chosenIn: "2026-12" };
  assert.equal(rollSettingsMonth(saved, now), saved);
});

test("settings saved before chosenIn existed roll to the current month", () => {
  const now = { year: "2026", month: "12" };
  assert.deepEqual(rollSettingsMonth({ fpsId: "1", month: "11", year: "2026" }, now), {
    fpsId: "1", month: "12", year: "2026", chosenIn: "2026-12",
  });
});
