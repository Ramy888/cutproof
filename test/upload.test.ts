import { test } from "node:test";
import assert from "node:assert/strict";
import { parseUpload } from "../src/pipeline/upload.ts";

const jpeg = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64");
function wav(seconds: number, rate = 16000, channels = 1) {
  const data = Math.round(seconds * rate) * 2 * channels;
  const b = Buffer.alloc(44 + data);
  b.write("RIFF", 0, "ascii");
  b.writeUInt32LE(36 + data, 4);
  b.write("WAVEfmt ", 8, "ascii");
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(channels, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2 * channels, 28);
  b.writeUInt16LE(2 * channels, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36, "ascii");
  b.writeUInt32LE(data, 40);
  return b.toString("base64");
}

test("accepts frames with times and a short 16 kHz mono WAV", () => {
  const u = parseUpload({ frames: [jpeg, jpeg], times: [1, 3], audio: wav(10) });
  assert.equal(u.frames.length, 2);
  assert.equal(u.audio!.length, 44 + 10 * 16000 * 2);
});

test("accepts a silent clip without audio", () => {
  assert.equal(parseUpload({ frames: [jpeg], times: [0.5] }).audio, null);
});

test("refuses clips over 30 seconds, wrong formats and too many frames", () => {
  assert.throws(() => parseUpload({ frames: [jpeg], times: [1], audio: wav(31) }), /at most 30 seconds/);
  assert.throws(() => parseUpload({ frames: [jpeg], times: [1], audio: wav(5, 44100) }), /16 kHz mono/);
  assert.throws(() => parseUpload({ frames: [jpeg], times: [1], audio: wav(5, 16000, 2) }), /16 kHz mono/);
  assert.throws(() => parseUpload({ frames: Array(7).fill(jpeg), times: Array(7).fill(1) }), /1 to 6 frames/);
  assert.throws(() => parseUpload({ frames: ["data:image/png;base64,iVBORw0KGgo="], times: [1] }), /JPEG/);
  assert.throws(() => parseUpload({ frames: [jpeg], times: [99] }), /within 30 s/);
  assert.throws(() => parseUpload({ frames: [jpeg], times: [1, 2] }), /each with its time/);
  assert.throws(() => parseUpload(null), /missing/);
});
