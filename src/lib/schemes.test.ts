import test from "node:test";
import assert from "node:assert/strict";
import { inVisibleSchemes, schemeCounts, schemeOf } from "./schemes";

test("schemeOf prefers the file's scheme name, then PHH/AAY", () => {
  assert.equal(schemeOf({ schemeName: "NPH" }), "NPH");
  assert.equal(schemeOf({ scheme: "AAY" }), "AAY");
  assert.equal(schemeOf({ scheme: "PHH", schemeName: "PHH" }), "PHH");
  assert.equal(schemeOf({}), "");
});

test("no chosen schemes shows every card; otherwise only the chosen ones", () => {
  assert.equal(inVisibleSchemes({ schemeName: "NER" }, []), true);
  assert.equal(inVisibleSchemes({ schemeName: "NER" }, ["AAY", "PHH"]), false);
  assert.equal(inVisibleSchemes({ scheme: "PHH" }, ["AAY", "PHH"]), true);
  assert.equal(inVisibleSchemes({}, ["AAY"]), false);
});

test("schemeCounts counts cards per scheme and keeps chosen schemes with none", () => {
  const cards = [{ schemeName: "NER" }, { schemeName: "NER" }, { scheme: "AAY" as const }, {}];
  assert.deepEqual(schemeCounts(cards, ["ANNAPURNA"]), [
    { scheme: "NER", count: 2 },
    { scheme: "AAY", count: 1 },
    { scheme: "ANNAPURNA", count: 0 },
  ]);
});
