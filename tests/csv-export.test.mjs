import test from "node:test";
import assert from "node:assert/strict";
import { csvCell } from "../src/lib/csv.mjs";

test("CSV cells quote commas, quotes, and line breaks", () => {
  assert.equal(csvCell('Jane, "J"'), '"Jane, ""J"""');
  assert.equal(csvCell("line 1\\nline 2"), '"line 1\\nline 2"');
});

test("CSV cells neutralize spreadsheet formulas", () => {
  assert.equal(csvCell("=1+1"), '"\'=1+1"');
  assert.equal(csvCell("  @SUM(A1:A2)"), '"\'  @SUM(A1:A2)"');
  assert.equal(csvCell("-2"), '"\'-2"');
  assert.equal(csvCell("normal text"), '"normal text"');
});
