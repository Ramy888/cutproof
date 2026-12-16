const seconds = (stamp: string) => {
  const [h, m, s] = stamp.split(":").map(Number);
  return h * 3600 + m * 60 + s;
};

/** Replace the text of the cue that starts at `start` seconds. Throws if none does. */
export function patchCue(vtt: string, start: number, text: string): string {
  const blocks = vtt.split(/\n\n+/);
  const i = blocks.findIndex((b) => {
    const m = b.match(/^(\d\d:\d\d:\d\d\.\d{3}) -->/m);
    return m && Math.abs(seconds(m[1]) - start) < 0.001;
  });
  if (i < 0) throw new Error(`no cue starts at ${start}s`);
  const lines = blocks[i].split("\n");
  const timing = lines.findIndex((l) => l.includes("-->"));
  blocks[i] = [...lines.slice(0, timing + 1), text].join("\n");
  return blocks.join("\n\n");
}
