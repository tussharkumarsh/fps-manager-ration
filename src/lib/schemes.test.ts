import test from "node:test";
import assert from "node:assert/strict";
import { familySchemeOf, inVisibleSchemes, orderedSchemes, schemeCounts, schemeOf, transactionsInSchemes } from "./schemes";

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

test("transactionsInSchemes keeps chosen schemes, judging master cards by their own scheme", () => {
  const cards = [
    { srcNo: "1", schemeName: "NPH" },
    { srcNo: "2", scheme: "AAY" as const, schemeName: "AAY" },
  ];
  const txns = [
    { srcNo: "1", scheme: "PHH" }, // card is NPH, its transaction says PHH
    { srcNo: "2", scheme: "AAY" },
    { srcNo: "9", scheme: "PHH" }, // not in the master: the transaction's scheme
  ];
  assert.deepEqual(transactionsInSchemes(txns, cards, ["NPH"]).map((t) => t.srcNo), ["1"]);
  assert.deepEqual(transactionsInSchemes(txns, cards, ["PHH"]).map((t) => t.srcNo), ["9"]);
  assert.equal(transactionsInSchemes(txns, cards, []).length, 3);
});

test("orderedSchemes puts PHH and AAY first, then the rest largest first", () => {
  assert.deepEqual(orderedSchemes({ NPH: 173, AAY: 104, "APL White": 23 }, { PHH: 341, "APL (Farmer)": 1 }), [
    "PHH", "AAY", "NPH", "APL White", "APL (Farmer)",
  ]);
  assert.deepEqual(orderedSchemes(undefined), []);
});

test("familySchemeOf takes the card's own scheme, else the transaction's, else PHH", () => {
  assert.equal(familySchemeOf({ schemeName: "APL White" }, "PHH"), "APL White");
  assert.equal(familySchemeOf(undefined, "AAY"), "AAY");
  assert.equal(familySchemeOf({}, "aay"), "AAY");
  assert.equal(familySchemeOf(undefined, undefined), "PHH");
});
