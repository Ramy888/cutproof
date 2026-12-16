import { readFile } from "node:fs/promises";
import { cacheKey, cached } from "./cache";
import type { Sentence } from "./types";

const api = "https://api.assemblyai.com/v2/";

async function call(path: string, init?: RequestInit) {
  const res = await fetch(api + path, {
    ...init,
    headers: { Authorization: process.env.ASSEMBLYAI_API_KEY ?? "", ...init?.headers },
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`AssemblyAI ${path}: ${res.status} ${body.error ?? ""}`);
  return body;
}

/** Ear: speech to timed sentences. Cached by the file's bytes. */
export async function transcribe(file: string): Promise<{ sentences: Sentence[]; hit: boolean }> {
  const bytes = await readFile(file);
  const { value, hit } = await cached(cacheKey("assembly-v1", bytes.toString("base64")), async () => {
    const { upload_url } = await call("upload", {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: bytes,
    });
    let job = await call("transcript", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audio_url: upload_url, language_code: "en" }),
    });
    while (job.status !== "completed" && job.status !== "error") {
      await new Promise((r) => setTimeout(r, 1500));
      job = await call("transcript/" + job.id);
    }
    if (job.status === "error") throw new Error("AssemblyAI: " + job.error);
    const { sentences } = await call(`transcript/${job.id}/sentences`);
    return (sentences as { start: number; end: number; text: string }[]).map((s) => ({
      start: s.start / 1000,
      end: s.end / 1000,
      text: s.text,
    }));
  });
  return { sentences: value, hit };
}
