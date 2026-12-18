import type { Sentence } from "./types";

/** What the vision model reports, before it becomes timed lines. */
export type Seen = {
  overlay: { frame: number; text: string; english: string }[];
  shown: { frame: number; text: string }[];
};

/** Frame times spread evenly across the clip, skipping the very first and last instant. */
export const frameTimes = (duration: number, n: number) =>
  Array.from({ length: n }, (_, i) => Math.round(((i + 0.5) * duration * 100) / n) / 100);

/** Turns what the model saw into timed lines the Claims agent reads like transcript sentences. */
export function toSentences(s: Seen, times: number[]): Sentence[] {
  const at = (f: number) => times[Math.min(Math.max(f, 0), times.length - 1)];
  const lines: Sentence[] = [];
  // The same caption usually sits on every frame; keep its first appearance only.
  for (const o of s.overlay)
    if (o.text.trim() && !lines.some((l) => l.text === o.text.trim()))
      lines.push({ start: at(o.frame), end: at(o.frame), text: o.text.trim(), source: "screen", english: o.english.trim() });
  for (const p of s.shown)
    if (p.text.trim()) lines.push({ start: at(p.frame), end: at(p.frame), text: p.text.trim(), source: "picture" });
  return lines.sort((a, b) => a.start - b.start);
}
