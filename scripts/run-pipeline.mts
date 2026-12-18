// Runs the whole agent desk on a clip from the terminal.
// Usage: npx tsx --env-file=.env scripts/run-pipeline.mts [clip] [--record]
// --record saves the event stream to src/generated/runs/<clip>.json, which the public site replays.
import { mkdir, writeFile } from "node:fs/promises";
import { analyze } from "../src/pipeline/run.ts";
import type { AgentEvent } from "../src/pipeline/types.ts";

const clip = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "paris-tour";
const record = process.argv.includes("--record");
const t0 = Date.now();
const events: { at: number; event: AgentEvent }[] = [];
await analyze(clip, (e) => {
  events.push({ at: Date.now() - t0, event: e });
  if (e.type === "log") console.log(`[${e.agent}] ${e.text}`);
  else if (e.type === "receipt") console.log(`  $ ${e.receipt.agent} ${e.receipt.provider}${e.receipt.endpoint} $${e.receipt.cost.toFixed(4)}${e.receipt.cached ? " cached" : ""} ${e.receipt.ms}ms`);
  else if (e.type === "claims") for (const c of e.claims) console.log(`\n${c.verdict.toUpperCase()} @${c.start}s "${c.said}"\n  fix: ${c.fix || "-"}\n  why: ${c.reason}\n  cites: ${c.evidence.map((x) => x.agent + " " + x.url).join(" | ")}`);
  else if (e.type === "done") console.log(`\nNew Monid spend this run: $${e.cost.toFixed(4)} · ${Date.now() - t0} ms`);
});
if (record) {
  // RUNS_DIR keeps evaluation runs of third-party clips out of the public site.
  const dir = process.env.RUNS_DIR ?? "src/generated/runs";
  await mkdir(dir, { recursive: true });
  const recordedAt = new Date().toISOString();
  await writeFile(`${dir}/${clip}.json`, JSON.stringify({ clip, recordedAt, events }, null, 1));
  console.log(`recorded ${events.length} events`);
}
