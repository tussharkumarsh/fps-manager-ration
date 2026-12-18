import test from "node:test";
import assert from "node:assert/strict";

import { PERSIST_VERSION, migratePersisted, persistedSlice } from "./persistedState";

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
