import { test } from "node:test";
import assert from "node:assert/strict";
import { Budget } from "../src/pipeline/budget.ts";

test("parallel calls cannot all pass a check made before any of them settles", () => {
  const b = new Budget(0.05);
  const holds = [];
  for (let i = 0; i < 5; i++) holds.push(b.hold(0.01));
  assert.throws(() => b.hold(0.01), /Budget of \$0.05 reached/);
  holds[0].settle(0.004);
  assert.equal(Math.round(b.spent * 1e4) / 1e4, 0.004);
  b.hold(0.006); // the 0.006 released by the settle is usable again
});

test("a failed call releases its hold", () => {
  const b = new Budget(0.01);
  b.hold(0.01).settle(0);
  b.hold(0.01);
});
