import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { vetProgram } from "../src/pipeline/vet.ts";
import { FALLBACK_PROGRAM } from "../src/desk/fallback.ts";

// The Architect's program from a real recorded run.
const run = readFileSync(new URL("../src/generated/runs/paris-tour.json", import.meta.url), "utf8");
const recorded: string = JSON.parse(run.match(/"program":\s*("(?:[^"\\]|\\.)*")/)![1]);

const failed = (program: string) =>
  Object.entries(vetProgram(program).checks)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);

test("the standard desk and a recorded Architect desk pass every check", () => {
  assert.deepEqual(failed(FALLBACK_PROGRAM), []);
  assert.deepEqual(failed(recorded), []);
});

test("filtering by verdict is allowed, writing a verdict is not", () => {
  assert.ok(recorded.includes('"verdict", "!=", "supported"'));
  const faked = FALLBACK_PROGRAM.replace('title = "Fact check"', 'title = "All claims supported"');
  assert.deepEqual(failed(faked), []); // a heading may use the word in prose
  const handMade = FALLBACK_PROGRAM.replace('"Claims in video order"', '"contradicted"');
  assert.deepEqual(failed(handMade), ["no hand-written verdicts"]);
});

test("a desk that would freeze, hide claims or drop the receipts is refused", () => {
  assert.ok(failed(FALLBACK_PROGRAM.replace('{rows: []}, 1)\nspend', "{rows: []})\nspend")).includes("queries refresh while the run is live"));
  assert.ok(failed(FALLBACK_PROGRAM.replace('Query("list_claims"', 'Query("list_receipts"')).includes("claims come from Query(list_claims)"));
  assert.ok(!vetProgram(FALLBACK_PROGRAM.replace("receipts = Receipts(spend.rows)", "")).ok);
  assert.ok(!vetProgram(FALLBACK_PROGRAM.replace("root = Desk(", "root = Receipts(")).ok);
});
