import { join } from "node:path";
import { devil, findClaims, judge, trace } from "./agents";
import { architect, FALLBACK_PROGRAM } from "./architect";
import { transcribe } from "./assembly";
import { readScreen } from "./eye";
import { Budget } from "./budget";
import type { AgentEvent, Claim, Receipt, Sentence } from "./types";

/** Only these files can be analysed; the name never becomes a path by itself. */
export const CLIPS: Record<string, { file: string; title: string }> = {
  "paris-tour": { file: "public/demo/paris-tour.mp4", title: "paris-tour.mp4" },
  // Real clips from social media, for local evaluation only: never copied into the repo or the public site.
  "hyderabad-flood": {
    file: "../eval-videos/AQMIyZ-_SYYakG9AzoTL-xVvtdPDVtEKejc7dICpNtMit_Y_qGhy-jiUh_vWCakY5zHtTZ-1Gs1-Gj5jgSqelsET.mp4",
    title: "hyderabad-flood.mp4",
  },
  "eiffel-fire": {
    file: "../eval-videos/Eiffel Tower burning VFX #vfx #3dsmax #news #cgi www.gor-cgi.com - Gor_cgi (1080p, h264).mp4",
    title: "eiffel-fire.mp4",
  },
  "fire-kite": {
    file: "../eval-videos/Kite bird that causes fires in Australia - FunFrenzy (480p, h264).mp4",
    title: "fire-kite.mp4",
  },
};

// Per-call caps sit just above measured prices (search1api $0.001, Tavily $0.0016 a page, Exa $0.004): $0.012 a claim.
export const RUN_BUDGET = 0.1;

/** The whole desk: Ear → Claims → (Trace ∥ Devil) per claim → Editor, with the Architect laying out the desk. */
export async function analyze(clip: string, send: (e: AgentEvent) => void) {
  const source = Object.hasOwn(CLIPS, clip) ? CLIPS[clip] : undefined;
  if (!source) throw new Error("Unknown clip");
  const file = join(process.cwd(), source.file);
  return analyzeMedia(
    {
      title: source.title,
      hear: () => transcribe(file),
      see: () => readScreen(file),
    },
    send,
  );
}

type Heard = { sentences: Sentence[]; hit: boolean };
/** A clip as the agents need it: its speech and its picture, from a local file or from an upload. */
export type Media = {
  title: string;
  hear: () => Promise<Heard>;
  see: () => Promise<Heard>;
};

export async function analyzeMedia(
  source: Media,
  send: (e: AgentEvent) => void,
) {
  const budget = new Budget(RUN_BUDGET);
  const log = (agent: string, text: string) =>
    send({ type: "log", agent, text });
  const onReceipt = (receipt: Receipt) => send({ type: "receipt", receipt });

  log("Ear", "Listening to the speech…");
  log("Eye", "Reading captions and footage…");
  const [heard, seen] = await Promise.all([
    // A clip with music but no speech can fail transcription; the picture can still carry the claims.
    source.hear().catch((e) => {
      log(
        "Ear",
        `Could not transcribe the sound (${e instanceof Error ? e.message : e})`,
      );
      return { sentences: [], hit: false };
    }),
    // Reading the picture is extra; a failure leaves the narration to stand alone.
    source.see().catch((e) => {
      log(
        "Eye",
        `Could not read the picture (${e instanceof Error ? e.message : e})`,
      );
      return { sentences: [], hit: false };
    }),
  ]);
  log(
    "Ear",
    `${heard.sentences.length} sentences${heard.hit ? " (from cache)" : ""}`,
  );
  const screen = seen.sentences.filter((s) => s.source === "screen").length;
  log(
    "Eye",
    `${screen} caption${screen === 1 ? "" : "s"}, ${seen.sentences.length - screen} event${seen.sentences.length - screen === 1 ? "" : "s"} shown${seen.hit ? " (from cache)" : ""}`,
  );
  // Subtitles are built from the narration only; captions in the picture are not subtitles.
  send({ type: "transcript", sentences: heard.sentences });
  const sentences = [...heard.sentences, ...seen.sentences].sort(
    (a, b) => a.start - b.start,
  );

  log("Claims", "Picking out checkable claims…");
  const claims = sentences.length ? await findClaims(sentences) : [];
  log(
    "Claims",
    `${claims.length} claim${claims.length === 1 ? "" : "s"}${claims.length ? ": " : ""}${claims.map((c) => c.kind).join(", ")}`,
  );
  const found = claims.map(({ id, start, said, kind, source }) => ({
    id,
    start,
    said,
    kind,
    source,
  }));
  send({ type: "found", claims: found });

  // The Architect lays out the desk for these claims while Trace and Devil check them.
  log("Architect", "Laying out the desk for these claims…");
  const layout = architect(source.title, found)
    .then((a) => {
      log(
        "Architect",
        a.ok
          ? "Desk layout written and checked"
          : "Generated layout failed checks; using the standard desk",
      );
      send({ type: "program", program: a.program });
    })
    .catch((e) => {
      log(
        "Architect",
        `Could not write a layout (${e instanceof Error ? e.message : e}); using the standard desk`,
      );
      send({ type: "program", program: FALLBACK_PROGRAM });
    });

  const ruled = await Promise.all(
    claims.map(async (c): Promise<Claim> => {
      try {
        const [a, b] = await Promise.all([
          trace(c, budget, onReceipt, log),
          devil(c, budget, onReceipt, log),
        ]);
        log(
          "Editor",
          `${c.id}: weighing ${a.length + b.length} pieces of evidence`,
        );
        const ruling = await judge(c, [...a, ...b]);
        log("Editor", `${c.id}: ${ruling.verdict}`);
        send({ type: "ruled", claim: ruling });
        return ruling;
      } catch (e) {
        // One claim failing (budget stop, rate limit) must not sink the others.
        log("Editor", `${c.id}: could not be checked`);
        const why = e instanceof Error ? e.message : String(e);
        return {
          ...c,
          verdict: "disputed",
          reason: `Not checked: ${why}`,
          fix: "",
          evidence: [],
        };
      }
    }),
  );
  ruled.sort((x, y) => x.start - y.start);
  send({ type: "claims", claims: ruled });
  await layout;
  send({ type: "done", cost: budget.spent });
  return ruled;
}
