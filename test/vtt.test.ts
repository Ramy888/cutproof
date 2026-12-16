import { test } from "node:test";
import assert from "node:assert/strict";
import { patchCue } from "../src/desk/vtt.ts";

const vtt = `WEBVTT

00:00:01.000 --> 00:00:04.000
The tower opened in 1899.

00:00:05.000 --> 00:00:08.500
It is 330 metres tall.
`;

test("replaces only the cue that starts at the given time", () => {
  const out = patchCue(vtt, 1, "The tower opened in 1889.");
  assert.match(out, /00:00:01\.000 --> 00:00:04\.000\nThe tower opened in 1889\./);
  assert.match(out, /It is 330 metres tall\./);
  assert.doesNotMatch(out, /1899/);
});

test("throws when no cue starts at that time, so a fix is never silently dropped", () => {
  assert.throws(() => patchCue(vtt, 3, "x"), /no cue starts at 3/);
});
