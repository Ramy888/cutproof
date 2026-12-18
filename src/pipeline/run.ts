import { join } from "node:path";
import { devil, findClaims, judge, trace } from "./agents";
import { architect, FALLBACK_PROGRAM } from "./architect";
import { transcribe } from "./assembly";
import { Budget } from "./budget";
import type { AgentEvent, Claim, Receipt } from "./types";

/** Only these files can be analysed; the name never becomes a path by itself. */
export const CLIPS: Record<string, { file: string; title: string }> = {
  "paris-tour": { file: "public/demo/paris-tour.mp4", title: "paris-tour.mp4" },
};

// Per-call caps sit just above measured prices (search1api $0.001, Tavily $0.0016 a page, Exa $0.004): $0.012 a claim.
export const RUN_BUDGET = 0.1;

/** The whole desk: Ear → Claims → (Trace ∥ Devil) per claim → Editor, with the Architect laying out the desk. */
export async function analyze(clip: string, send: (e: AgentEvent) => void) {
  const source = Object.hasOwn(CLIPS, clip) ? CLIPS[clip] : undefined;
  if (!source) throw new Error("Unknown clip");
  const budget = new Budget(RUN_BUDGET);
  const log = (agent: string, text: string) => send({ type: "log", agent, text });
  const onReceipt = (receipt: Receipt) => send({ type: "receipt", receipt });

  const layout = architect(source.title)
    .then((a) => {
      log("Architect", a.ok ? "Desk layout written and checked" : "Generated layout failed checks; using the standard desk");
      send({ type: "program", program: a.program });
    })
    .catch((e) => {
      log("Architect", `Could not write a layout (${e instanceof Error ? e.message : e}); using the standard desk`);
      send({ type: "program", program: FALLBACK_PROGRAM });
    });

  log("Ear", "Listening to the narration…");
  const { sentences, hit } = await transcribe(join(process.cwd(), source.file));
  log("Ear", `${sentences.length} sentences${hit ? " (from cache)" : ""}`);
  send({ type: "transcript", sentences });

  log("Claims", "Picking out checkable claims…");
  const claims = await findClaims(sentences);
  log("Claims", `${claims.length} claims: ${claims.map((c) => c.kind).join(", ")}`);
  send({ type: "found", claims: claims.map(({ id, start, said, kind }) => ({ id, start, said, kind })) });

  const ruled = await Promise.all(
    claims.map(async (c): Promise<Claim> => {
      try {
        const [a, b] = await Promise.all([trace(c, budget, onReceipt, log), devil(c, budget, onReceipt, log)]);
        log("Editor", `${c.id}: weighing ${a.length + b.length} pieces of evidence`);
        const ruling = await judge(c, [...a, ...b]);
        log("Editor", `${c.id}: ${ruling.verdict}`);
        return ruling;
      } catch (e) {
        // One claim failing (budget stop, rate limit) must not sink the others.
        log("Editor", `${c.id}: could not be checked`);
        const why = e instanceof Error ? e.message : String(e);
        return { ...c, verdict: "disputed", reason: `Not checked: ${why}`, fix: "", evidence: [] };
      }
    }),
  );
  ruled.sort((x, y) => x.start - y.start);
  send({ type: "claims", claims: ruled });
  await layout;
  send({ type: "done", cost: budget.spent });
  return ruled;
}
