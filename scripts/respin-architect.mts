// Re-runs only the Architect on a recorded run and splices its layout in, keeping every recorded verdict, source and cost.
// It also adds the per-claim "ruled" events at the moment the Editor logged each ruling in the original run.
// Usage: npx tsx --env-file=.env scripts/respin-architect.mts <run.json>...
import { readFile, writeFile } from "node:fs/promises";
import { architect } from "../src/pipeline/architect.ts";
import type { AgentEvent, Claim } from "../src/pipeline/types.ts";

type At = { at: number; event: AgentEvent };
for (const file of process.argv.slice(2)) {
  const run = JSON.parse(await readFile(file, "utf8")) as { clip: string; recordedAt: string; events: At[] };
  const final = run.events.find((e) => e.event.type === "claims")!.event as { claims: Claim[] };
  const byId = new Map(final.claims.map((c) => [c.id, c]));
  const kept = run.events.filter(
    (e) => e.event.type !== "program" && e.event.type !== "ruled" && !(e.event.type === "log" && e.event.agent === "Architect"),
  );
  const foundAt = kept.find((e) => e.event.type === "found")!;
  const found = foundAt.event as Extract<AgentEvent, { type: "found" }>;
  found.claims = found.claims.map(({ id, start, said, kind }) => ({ id, start, said, kind, source: byId.get(id)?.source }));

  const t0 = Date.now();
  const a = await architect(`${run.clip}.mp4`, found.claims);
  const took = Date.now() - t0;
  console.log(`${run.clip}: ${a.ok ? "passed" : "FAILED " + JSON.stringify(a.checks)} in ${took} ms\n${a.generated}\n`);

  const added: At[] = [
    { at: foundAt.at, event: { type: "log", agent: "Architect", text: "Laying out the desk for these claims…" } },
    { at: foundAt.at + took, event: { type: "log", agent: "Architect", text: a.ok ? "Desk layout written and checked" : "Generated layout failed checks; using the standard desk" } },
    { at: foundAt.at + took, event: { type: "program", program: a.program } },
  ];
  for (const e of kept)
    if (e.event.type === "log" && e.event.agent === "Editor") {
      const m = e.event.text.match(/^(c\d+): (contradicted|supported|disputed)/);
      if (m && byId.has(m[1])) added.push({ at: e.at, event: { type: "ruled", claim: byId.get(m[1])! } });
    }
  const done = kept.find((e) => e.event.type === "done")!;
  // The run ends only once the layout is in, as in a live run.
  done.at = Math.max(done.at, foundAt.at + took);
  run.events = [...kept, ...added].sort((x, y) => x.at - y.at || order(x) - order(y));
  await writeFile(file, JSON.stringify(run, null, 1));
}
// Keep "claims" and "done" last when times tie.
function order(e: At) {
  return e.event.type === "claims" ? 1 : e.event.type === "done" ? 2 : 0;
}
