import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod/v4";
import { cached, cacheKey } from "./cache";
import { parseJson } from "./nebius";
import { frameTimes, toSentences } from "./eye-lines";
import type { Sentence } from "./types";

const run = promisify(execFile);
export const VISION_MODEL =
  process.env.NEBIUS_VISION_MODEL?.trim() || "moonshotai/Kimi-K3";
const FRAMES = 6;

const seen = z.object({
  overlay: z.array(
    z.object({
      frame: z.number().int(),
      text: z.string(),
      english: z.string(),
    }),
  ),
  shown: z.array(z.object({ frame: z.number().int(), text: z.string() })),
});

/** Eye agent on a local clip: picks frames with ffmpeg, then reads them. */
export async function readScreen(
  file: string,
): Promise<{ sentences: Sentence[]; hit: boolean }> {
  const bytes = await readFile(file);
  const { value, hit } = await cached(
    cacheKey(
      "eye",
      VISION_MODEL,
      FRAMES,
      bytes.length,
      cacheKey(bytes.toString("base64")),
    ),
    async () => {
      const { stdout } = await run("ffprobe", [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "csv=p=0",
        file,
      ]);
      const times = frameTimes(Number(stdout.trim()), FRAMES);
      const dir = await mkdtemp(join(tmpdir(), "eye-"));
      try {
        const frames = await Promise.all(
          times.map(async (t, i) => {
            const out = join(dir, `${i}.jpg`);
            await run("ffmpeg", [
              "-v",
              "error",
              "-ss",
              String(t),
              "-i",
              file,
              "-frames:v",
              "1",
              "-vf",
              "scale=-2:720",
              "-q:v",
              "4",
              out,
            ]);
            return (await readFile(out)).toString("base64");
          }),
        );
        return see(frames, times);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  );
  return { sentences: value, hit };
}

/** Eye agent on frames the browser picked from an uploaded clip (base64 JPEGs and their times). */
export async function readFrames(
  frames: string[],
  times: number[],
): Promise<{ sentences: Sentence[]; hit: boolean }> {
  const { value, hit } = await cached(
    cacheKey("eye-frames", VISION_MODEL, cacheKey(frames.join())),
    () => see(frames, times),
  );
  return { sentences: value, hit };
}

/** Eye agent: reads text burned into the picture and what the footage presents as real. */
async function see(frames: string[], times: number[]): Promise<Sentence[]> {
  const res = await fetch(
    "https://api.tokenfactory.nebius.com/v1/chat/completions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.NEBIUS_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: VISION_MODEL,
        max_tokens: 3000,
        temperature: 0,
        chat_template_kwargs: { enable_thinking: false },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `These are ${frames.length} frames from one video, in order, numbered from 0. You work for a fact-check desk.
  1. overlay: every caption or headline burned into the picture, copied exactly in its original language, with an English translation. Skip watermarks, usernames, channel handles and URLs.
  2. shown: the distinct real-world events the footage presents as real, usually one or two for a short clip, each once (not once per frame), as one plain factual English sentence naming the place or subject (for example "Floodwater covers the runway at this airport."). State it as the video asserts it, as if true, never hedged ("presented as", "said to be", "appears to"), because the checkers decide whether it is true. Only things a fact-checker could verify; no camera moves, no scene-setting, no descriptions of style.
  Return JSON only: {"overlay":[{"frame":0,"text":"","english":""}],"shown":[{"frame":0,"text":""}]}`,
              },
              ...frames.map((b) => ({
                type: "image_url",
                image_url: { url: `data:image/jpeg;base64,${b}` },
              })),
            ],
          },
        ],
      }),
    },
  );
  const body = await res.json();
  if (!res.ok)
    throw new Error(
      `Nebius vision ${res.status}: ${JSON.stringify(body).slice(0, 200)}`,
    );
  return toSentences(
    seen.parse(parseJson(String(body.choices[0].message.content))),
    times,
  );
}
