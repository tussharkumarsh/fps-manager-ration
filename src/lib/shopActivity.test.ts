import test from "node:test";
import assert from "node:assert/strict";

import { activityKey, isSettled, monthLeaders, monthSpan, needsFetch, recentMonths } from "./shopActivity";

const day = (date: string, cards: number, lastTime = "10:00:00") => ({ date, cards, lastTime });

test("monthSpan: first and last day with sales, the last day's time, active days and cards", () => {
  assert.deepEqual(
    monthSpan([day("2026-11-07", 35, "10:16:43"), day("2026-11-06", 16), day("2026-11-28", 4, "11:31:09"), day("2026-11-29", 0)]),
    { first: "2026-11-06", last: "2026-11-28", lastTime: "11:31", activeDays: 3, cards: 55 }
  );
  assert.equal(monthSpan([]), null);
  assert.equal(monthSpan([day("2026-11-06", 0)]), null);
});

test("recentMonths: oldest first, across a year boundary", () => {
  assert.deepEqual(recentMonths("2026-02", 4), ["2025-11", "2025-12", "2026-01", "2026-02"]);
});

test("isSettled: final from the first of the third month after", () => {
  assert.equal(isSettled("2026-04", "2026-06-30T23:00:00.000Z"), false);
  assert.equal(isSettled("2026-04", "2026-07-01T00:00:00.000Z"), true);
  assert.equal(isSettled("2026-11", "2027-02-02T00:00:00.000Z"), true);
  assert.equal(isSettled("2026-11", ""), false);
  // As the database writes it.
  assert.equal(isSettled("2026-11", "2027-02-01T00:00:00+00:00"), true);
  assert.equal(isSettled("2026-11", "2027-01-31T23:59:59.9+00:00"), false);
});

test("needsFetch: missing, or unsettled and stale (or forced)", () => {
  const rec = (fetchedAt: string) => ({ shopFpsId: "1", year: "2026", month: "11", days: [], fetchedAt });
  assert.equal(needsFetch("2026-11", undefined, "2026-12-15"), true);
  assert.equal(needsFetch("2026-11", rec("2026-12-15T05:00:00.000Z"), "2026-12-15"), false);
  assert.equal(needsFetch("2026-11", rec("2026-12-15T05:00:00.000Z"), "2026-12-15", true), true);
  assert.equal(needsFetch("2026-11", rec("2026-12-14T05:00:00.000Z"), "2026-12-15"), true);
  assert.equal(needsFetch("2026-08", rec("2026-11-02T05:00:00.000Z"), "2026-12-15", true), false);
});

test("monthLeaders: earliest start and latest end per month, only with two or more shops", () => {
  const spans = new Map([
    [activityKey("A", "2026-11"), monthSpan([day("2026-11-03", 5), day("2026-11-20", 5)])],
    [activityKey("B", "2026-11"), monthSpan([day("2026-11-06", 5), day("2026-11-28", 5)])],
    [activityKey("A", "2026-10"), monthSpan([day("2026-10-03", 5)])],
  ]);
  const { earliest, latest } = monthLeaders(spans, ["A", "B"], ["2026-10", "2026-11"]);
  assert.deepEqual([...earliest.get("2026-11")!], ["A"]);
  assert.deepEqual([...latest.get("2026-11")!], ["B"]);
  assert.equal(earliest.has("2026-10"), false);
  const open = monthLeaders(spans, ["A", "B"], ["2026-11"], "2026-11");
  assert.deepEqual([...open.earliest.get("2026-11")!], ["A"]);
  assert.equal(open.latest.has("2026-11"), false);
});
