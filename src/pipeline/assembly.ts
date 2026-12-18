import { readFile } from "node:fs/promises";
import { cacheKey, cached } from "./cache";
import type { Sentence } from "./types";

const api = "https://api.assemblyai.com/v2/";

async function call(path: string, init?: RequestInit) {
  const res = await fetch(api + path, {
    ...init,
    headers: {
      Authorization: process.env.ASSEMBLYAI_API_KEY ?? "",
      ...init?.headers,
    },
  });
  const body = await res.json();
  if (!res.ok)
    throw new Error(`AssemblyAI ${path}: ${res.status} ${body.error ?? ""}`);
  return body;
}

/** Ear on a local clip, which is narrated in English. */
export const transcribe = async (file: string) =>
  transcribeBytes(await readFile(file));

/** Ear: speech to timed sentences. Cached by the audio's bytes. Uploads detect their language. */
export async function transcribeBytes(
  bytes: Buffer,
  detect = false,
): Promise<{ sentences: Sentence[]; hit: boolean }> {
  const { value, hit } = await cached(
    cacheKey(
      detect ? "assembly-detect-v1" : "assembly-v1",
      bytes.toString("base64"),
    ),
    async () => {
      const { upload_url } = await call("upload", {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: new Uint8Array(bytes),
      });
      let job = await call("transcript", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          detect
            ? { audio_url: upload_url, language_detection: true }
            : { audio_url: upload_url, language_code: "en" },
        ),
      });
      while (job.status !== "completed" && job.status !== "error") {
        await new Promise((r) => setTimeout(r, 1500));
        job = await call("transcript/" + job.id);
      }
      if (job.status === "error") throw new Error("AssemblyAI: " + job.error);
      const { sentences } = await call(`transcript/${job.id}/sentences`);
      return (sentences as { start: number; end: number; text: string }[]).map(
        (s) => ({
          start: s.start / 1000,
          end: s.end / 1000,
          text: s.text,
        }),
      );
    },
  );
  return { sentences: value, hit };
}
