const seconds = (stamp: string) => {
  const [h, m, s] = stamp.split(":").map(Number);
  return h * 3600 + m * 60 + s;
};

/** In the cue that starts at `start` seconds, replace the claimed words with the fix. Throws if either is missing. */
export function patchCue(vtt: string, start: number, said: string, fix: string): string {
  const blocks = vtt.split(/\n\n+/);
  const i = blocks.findIndex((b) => {
    const m = b.match(/^(\d\d:\d\d:\d\d\.\d{3}) -->/m);
    return m && Math.abs(seconds(m[1]) - start) < 0.001;
  });
  if (i < 0) throw new Error(`no cue starts at ${start}s`);
  const lines = blocks[i].split("\n");
  const timing = lines.findIndex((l) => l.includes("-->"));
  const text = lines.slice(timing + 1).join("\n");
  if (!text.includes(said)) throw new Error(`cue at ${start}s does not contain "${said}"`);
  blocks[i] = [...lines.slice(0, timing + 1), text.replace(said, fix)].join("\n");
  return blocks.join("\n\n");
}

const stamp = (t: number) => {
  const ms = Math.round(t * 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
};

/** Subtitles straight from the transcript: one cue per sentence. */
export function toVtt(sentences: { start: number; end: number; text: string }[]): string {
  return "WEBVTT\n\n" + sentences.map((s) => `${stamp(s.start)} --> ${stamp(s.end)}\n${s.text}`).join("\n\n") + "\n";
}
