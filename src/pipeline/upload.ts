// What a visitor's browser sends for "check your own clip": frames it picked and the speech as 16 kHz mono WAV.
// The video itself never leaves the browser. Everything here is untrusted input.

export const MAX_SECONDS = 30;
const MAX_FRAMES = 6;
const MAX_FRAME_BYTES = 400_000;
const RATE = 16000;

export type Upload = { frames: string[]; times: number[]; audio: Buffer | null };

const fail = (why: string): never => {
  throw new Error(why);
};

/** Checks an upload body and returns its parts; throws a message safe to show the visitor. */
export function parseUpload(body: unknown): Upload {
  const b = (body ?? {}) as { frames?: unknown; times?: unknown; audio?: unknown };
  if (!Array.isArray(b.frames) || !Array.isArray(b.times)) fail("Frames are missing");
  const framesIn = b.frames as unknown[];
  const timesIn = b.times as unknown[];
  if (framesIn.length < 1 || framesIn.length > MAX_FRAMES || timesIn.length !== framesIn.length) fail("Send 1 to 6 frames, each with its time");
  const frames = framesIn.map((f) => {
    const m = typeof f === "string" && f.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return fail("Frames must be JPEG images");
    const bytes = Buffer.from(m[1], "base64");
    if (bytes.length > MAX_FRAME_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8) fail("A frame is not a JPEG under 400 KB");
    return m[1];
  });
  const times = timesIn.map((t) => (typeof t === "number" && t >= 0 && t <= MAX_SECONDS ? t : fail(`Frame times must be within ${MAX_SECONDS} s`)));

  let audio: Buffer | null = null;
  if (b.audio != null) {
    if (typeof b.audio !== "string" || !/^[A-Za-z0-9+/=]+$/.test(b.audio)) fail("Audio must be base64 WAV");
    audio = Buffer.from(b.audio as string, "base64");
    // Only the exact format the page produces: canonical 44-byte header, PCM, mono, 16 kHz, 16-bit.
    const ok =
      audio.length > 44 &&
      audio.toString("ascii", 0, 4) === "RIFF" &&
      audio.toString("ascii", 8, 16) === "WAVEfmt " &&
      audio.readUInt16LE(20) === 1 &&
      audio.readUInt16LE(22) === 1 &&
      audio.readUInt32LE(24) === RATE &&
      audio.readUInt16LE(34) === 16 &&
      audio.toString("ascii", 36, 40) === "data" &&
      audio.readUInt32LE(40) === audio.length - 44;
    if (!ok) fail("Audio must be 16 kHz mono WAV");
    if ((audio.length - 44) / (RATE * 2) > MAX_SECONDS + 0.5) fail(`Clips can be at most ${MAX_SECONDS} seconds`);
  }
  return { frames, times, audio };
}
