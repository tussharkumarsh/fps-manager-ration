import test from "node:test";
import assert from "node:assert/strict";

import { latestScmRun } from "./syncRuns";
import type { SyncRun } from "@/types";

const run = (id: string, job: string, startedAt: string): SyncRun => ({
  id, fpsId: "1", job, year: "2026", month: "12", startedAt, finishedAt: null, ok: true, detail: "",
});

test("latestScmRun picks the newest nightly SCM job, not transactions or the past-months check", () => {
  const runs = [
    run("t", "transactions", "2026-12-18T00:00:00Z"),
    run("old", "scm", "2026-12-16T23:35:00Z"),
    run("new", "scm", "2026-12-17T23:35:00Z"),
    run("h", "scm-history", "2026-12-18T02:48:00Z"),
  ];
  assert.equal(latestScmRun(runs)?.id, "new");
});

test("latestScmRun is null when the dealer has no SCM job", () => {
  assert.equal(latestScmRun([run("t", "transactions", "2026-12-18T00:00:00Z")]), null);
  assert.equal(latestScmRun([]), null);
});
