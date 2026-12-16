import { test } from "node:test";
import assert from "node:assert/strict";
import { patchCue, toVtt } from "../src/desk/vtt.ts";

const vtt = `WEBVTT

00:00:01.000 --> 00:00:04.000
The tower opened in 1899 and was 300 metres tall.

00:00:05.000 --> 00:00:08.500
It is 330 metres tall.
`;

test("replaces only the claimed words in the cue that starts at the given time", () => {
  const out = patchCue(vtt, 1, "opened in 1899", "opened in 1889");
  assert.match(out, /00:00:01\.000 --> 00:00:04\.000\nThe tower opened in 1889 and was 300 metres tall\./);
  assert.match(out, /It is 330 metres tall\./);
});

test("two fixes in one sentence both survive", () => {
  let out = patchCue(vtt, 1, "opened in 1899", "opened in 1889");
  out = patchCue(out, 1, "was 300 metres tall", "was 312 metres tall");
  assert.match(out, /The tower opened in 1889 and was 312 metres tall\./);
});

test("throws when no cue starts at that time, so a fix is never silently dropped", () => {
  assert.throws(() => patchCue(vtt, 3, "x", "y"), /no cue starts at 3/);
});

test("throws when the cue no longer contains the claimed words", () => {
  assert.throws(() => patchCue(vtt, 5, "opened in 1899", "y"), /does not contain/);
});

test("builds subtitles whose cue starts match the transcript, so patchCue can find them", () => {
  const out = toVtt([
    { start: 1.94, end: 4.5, text: "The tower opened in 1899." },
    { start: 65.004, end: 3661.5, text: "Later." },
  ]);
  assert.match(out, /^WEBVTT\n\n00:00:01\.940 --> 00:00:04\.500\nThe tower opened in 1899\./);
  assert.match(out, /00:01:05\.004 --> 01:01:01\.500\nLater\./);
  assert.match(patchCue(out, 1.94, "1899", "1889"), /opened in 1889/);
});
