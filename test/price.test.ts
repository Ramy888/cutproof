import { test } from "node:test";
import assert from "node:assert/strict";
import { runCost } from "../src/pipeline/price.ts";

// Prices as Monid returned them on Dec 16; the balance dropped by exactly their sum, $0.0106.
test("matches the four runs Monid billed", () => {
  const search1api = runCost({ type: "TIERED", amount: { value: 0.001 }, default: { type: "PER_CALL", amount: { value: 0.001 } } }, 1);
  const exa = runCost({ type: "TIERED", amount: { value: 0.004 } }, 3);
  const tavily = runCost({ type: "TIERED", amount: { value: 0.0016 }, default: { type: "PER_UNIT", amount: { value: 0.0016 } } }, 1);
  assert.equal(Math.round((search1api + 2 * exa + tavily) * 1e4) / 1e4, 0.0106);
});

test("per-unit prices scale with units", () => {
  assert.equal(runCost({ type: "PER_UNIT", amount: { value: 0.002 } }, 3), 0.006);
});

test("no price means no cost", () => assert.equal(runCost(undefined, 2), 0));
