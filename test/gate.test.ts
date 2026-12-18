import { test } from "node:test";
import assert from "node:assert/strict";
import { createGate } from "../src/app/api/check/gate.ts";

test("only one run at a time, even for requests that arrive together", () => {
  const g = createGate(3);
  assert.equal(g.claim("a"), null);
  assert.match(g.claim("b") ?? "", /Another clip/);
  g.release("a");
  assert.equal(g.claim("b"), null);
});

test("an address gets 3 checks a day; a refused run gives its check back", () => {
  let t = 0;
  const g = createGate(3, () => t);
  for (let i = 0; i < 3; i++) {
    assert.equal(g.claim("a"), null);
    g.release("a");
  }
  assert.match(g.claim("a") ?? "", /3 checks today/);
  t = 86_400_001;
  assert.equal(g.claim("a"), null);
  g.release("a", true);
  t += 1;
  for (let i = 0; i < 3; i++) {
    assert.equal(g.claim("a"), null);
    g.release("a");
  }
  assert.match(g.claim("a") ?? "", /3 checks today/);
});
