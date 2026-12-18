import { test } from "node:test";
import assert from "node:assert/strict";
import { frameTimes, toSentences } from "../src/pipeline/eye-lines.ts";

test("frames are spread across the clip, never at its very edges", () => {
  assert.deepEqual(frameTimes(12, 4), [1.5, 4.5, 7.5, 10.5]);
});

test("a caption on every frame becomes one line at its first appearance, tagged by origin", () => {
  const times = [1, 3, 5];
  const lines = toSentences(
    {
      overlay: [0, 1, 2].map((frame) => ({ frame, text: " طائر الحدأة ", english: "The kite bird" })),
      shown: [{ frame: 2, text: "A bird stands in a burning field." }, { frame: 1, text: "  " }],
    },
    times,
  );
  assert.deepEqual(lines, [
    { start: 1, end: 1, text: "طائر الحدأة", source: "screen", english: "The kite bird" },
    { start: 5, end: 5, text: "A bird stands in a burning field.", source: "picture" },
  ]);
});

test("a frame number outside the strip is clamped, not dropped", () => {
  const [line] = toSentences({ overlay: [], shown: [{ frame: 9, text: "Smoke rises from the tower." }] }, [2, 4]);
  assert.equal(line.start, 4);
});
