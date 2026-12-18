// Prepares a visitor's own clip in the browser: the video never leaves the device.
// Only 6 frames (JPEG) and the speech (16 kHz mono WAV) are sent to the agents.
import { frameTimes } from "@/pipeline/eye-lines";

export const MAX_SECONDS = 30;
const RATE = 16000;

export type Prepared = {
  url: string;
  duration: number;
  body: { frames: string[]; times: number[]; audio: string | null };
};

const once = (el: HTMLMediaElement, event: string) =>
  new Promise<void>((ok, fail) => {
    el.addEventListener(event, () => ok(), { once: true });
    el.addEventListener(
      "error",
      () => fail(new Error("This file could not be read as a video")),
      { once: true },
    );
  });

export async function prepareClip(file: File): Promise<Prepared> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  video.src = url;
  await once(video, "loadedmetadata");
  const duration = video.duration;
  if (!Number.isFinite(duration) || duration > MAX_SECONDS + 0.5)
    throw new Error(
      `Clips can be at most ${MAX_SECONDS} seconds; this one is ${Math.round(duration)} s.`,
    );

  const times = frameTimes(duration, 6);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 720 / video.videoHeight);
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const frames: string[] = [];
  for (const t of times) {
    video.currentTime = t;
    await once(video, "seeked");
    canvas
      .getContext("2d")!
      .drawImage(video, 0, 0, canvas.width, canvas.height);
    frames.push(canvas.toDataURL("image/jpeg", 0.7));
  }
  return {
    url,
    duration,
    body: { frames, times, audio: await speech(file, duration) },
  };
}

/** The clip's sound as base64 16 kHz mono WAV, or null for a silent clip. */
async function speech(file: File, duration: number) {
  let decoded: AudioBuffer;
  try {
    decoded = await new AudioContext().decodeAudioData(
      await file.arrayBuffer(),
    );
  } catch {
    return null; // no audio track
  }
  const offline = new OfflineAudioContext(
    1,
    Math.ceil(Math.min(decoded.duration, duration) * RATE),
    RATE,
  );
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const pcm = (await offline.startRendering()).getChannelData(0);
  const wav = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const text = (at: number, s: string) =>
    [...s].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  wav.setUint32(4, 36 + pcm.length * 2, true);
  text(8, "WAVEfmt ");
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, RATE, true);
  wav.setUint32(28, RATE * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  text(36, "data");
  wav.setUint32(40, pcm.length * 2, true);
  pcm.forEach((v, i) =>
    wav.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true),
  );
  let bin = "";
  const bytes = new Uint8Array(wav.buffer);
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
