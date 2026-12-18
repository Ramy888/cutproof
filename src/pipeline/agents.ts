import { z } from "zod/v4";
import type { Budget } from "./budget";
import { monid } from "./monid";
import { chat, parseJson } from "./nebius";
import type { Claim, Evidence, Receipt, Sentence } from "./types";

type Emit = (agent: string, text: string) => void;
type OnReceipt = (r: Receipt) => void;

const found = z.object({
  claims: z.array(
    z.object({
      sentence: z.number().int(),
      said: z.string(),
      kind: z.enum(["date", "number", "attribution", "quote", "event", "other"]),
      query: z.string(),
    }),
  ),
});

/** Claims agent: picks the checkable factual claims, each tied to a transcript sentence. */
export async function findClaims(sentences: Sentence[]) {
  const tag = { speech: "", screen: "[caption on screen] ", picture: "[what the footage shows] " };
  const numbered = sentences
    .map((s, i) => `${i}: ${tag[s.source ?? "speech"]}${s.text}${s.english && s.english !== s.text ? ` (English: ${s.english})` : ""}`)
    .join("\n");
  const raw = await chat(
    'You find checkable factual claims in a video: its narration, captions burned into the picture, and what the footage presents as real. Skip greetings, opinions and descriptions of style. One claim per distinct fact: when several lines describe the same event, pick the clearest line once; a caption that only names the place or subject of an event shown in the footage belongs to that event, not a claim of its own. Ordinary scene-setting ("a bird stands on grass") is not a claim. Return JSON only: {"claims":[{"sentence": <index>, "said": "<the claim as stated>", "kind": "date|number|attribution|quote|event|other", "query": "<a neutral English web search that would verify it>"}]}. "said" must be copied word for word from the line, in its original language.',
    numbered,
  );
  // The model only points at sentences; timing and wording always come from the transcript.
  return found
    .parse(parseJson(raw))
    .claims.filter((c) => sentences[c.sentence])
    .map((c, i) => {
      const s = sentences[c.sentence];
      // A fix replaces exactly these words in the subtitle, so they must be verbatim.
      const said = c.said.trim() && s.text.includes(c.said) ? c.said : s.text;
      return { ...c, said, sentence: s.english ? `${s.text} (English: ${s.english})` : s.text, id: `c${i + 1}`, start: s.start, end: s.end, source: s.source ?? "speech", english: s.english };
    });
}

type Found = Awaited<ReturnType<typeof findClaims>>[number];

/** Arrays of result objects, wherever a provider nests them. */
function results(output: unknown): Record<string, unknown>[] {
  if (Array.isArray(output)) return output.filter((x) => x && typeof x === "object") as Record<string, unknown>[];
  if (output && typeof output === "object")
    for (const v of Object.values(output)) {
      const r = results(v);
      if (r.some((x) => typeof x.url === "string" || typeof x.link === "string")) return r;
    }
  return [];
}
const urlOf = (x: Record<string, unknown>) => String(x.url ?? x.link ?? "");
const clip = (s: unknown, n = 500) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Trace agent: searches for the claim, then reads the top pages. */
export async function trace(c: Found, budget: Budget, onReceipt: OnReceipt, emit: Emit): Promise<Evidence[]> {
  const search = await monid("Trace", "search1api", "/search", { query: c.query, max_results: 3 }, 0.002, budget);
  onReceipt(search.receipt);
  const hits = results(search.output).slice(0, 2);
  emit("Trace", `${c.id}: ${hits.length} sources found, reading them`);
  if (!hits.length) return [];
  const read = await monid(
    "Trace",
    "tavily",
    "/extract",
    { urls: hits.map(urlOf), query: c.said, chunks_per_source: 2 },
    0.004,
    budget,
  );
  onReceipt(read.receipt);
  // Only pages Tavily actually read; failed_results also carry a url.
  const pages = (read.output as { results?: Record<string, unknown>[] })?.results ?? [];
  return pages.filter((p) => String(p.raw_content ?? "").trim()).map((p) => ({
    agent: "Trace" as const,
    provider: "tavily",
    url: urlOf(p),
    title: clip(p.title ?? hits.find((h) => urlOf(h) === urlOf(p))?.title ?? urlOf(p), 120),
    quote: clip(p.raw_content),
  }));
}

/** Devil agent: a different provider, hunting for anything that disagrees. */
export async function devil(c: Found, budget: Budget, onReceipt: OnReceipt, emit: Emit): Promise<Evidence[]> {
  const r = await monid(
    "Devil",
    "exa",
    "/search",
    {
      query: c.query,
      type: "lite",
      numResults: 3,
      contents: { highlights: { query: `facts that confirm or contradict: ${c.said}`, numSentences: 2, highlightsPerUrl: 1 } },
    },
    0.006,
    budget,
  );
  onReceipt(r.receipt);
  const ev = results(r.output).map((p) => ({
    agent: "Devil" as const,
    provider: "exa",
    url: urlOf(p),
    title: clip(p.title ?? urlOf(p), 120),
    quote: clip(Array.isArray(p.highlights) ? p.highlights.join(" ") : p.text),
  }));
  emit("Devil", `${c.id}: ${ev.length} independent sources`);
  return ev;
}

const ruling = z.object({
  verdict: z.enum(["contradicted", "supported", "disputed"]),
  reason: z.string(),
  fix: z.string(),
  cites: z.array(z.number().int()),
});

/** Editor agent: rules on the claim from the evidence alone, citing it by number. */
export async function judge(c: Found, evidence: Evidence[]): Promise<Claim> {
  const numbered = evidence.map((e, i) => `[${i}] (${e.agent}, ${e.url}) ${e.quote}`).join("\n");
  const raw = await chat(
    'You are the Editor of a fact-check desk. Rule on the claim using ONLY the numbered evidence. Weigh sources by reliability: the subject\'s official site, primary records and established references outweigh blogs and old news copy, and a source whose own text is inconsistent (a date that clashes with other dates on the same page) is a typo, not a real conflict. An approximate claim ("about", "around", "nearly") is supported when the reliable figure is within roughly 10%. Use "disputed" only when reliable sources genuinely disagree or the evidence does not settle the claim. Return JSON only: {"verdict": "contradicted|supported|disputed", "reason": "<one sentence>", "fix": "<replacement for the exact claimed words, same style as spoken, so it reads naturally inside the full sentence; empty if supported>", "cites": [<evidence numbers you relied on>]}',
    `Full sentence: ${c.sentence}\nClaimed words: ${c.said}\n\nEvidence:\n${numbered || "(none)"}`,
  );
  const r = ruling.parse(parseJson(raw));
  const cited = r.cites.filter((i) => evidence[i]).map((i) => evidence[i]);
  // An uncited ruling is not a ruling.
  const verdict = cited.length ? r.verdict : "disputed";
  return {
    id: c.id,
    start: c.start,
    end: c.end,
    said: c.said,
    kind: c.kind,
    verdict,
    reason: cited.length ? r.reason : "No evidence was cited, so this stays open.",
    fix: cited.length && verdict !== "supported" ? r.fix : "",
    evidence: cited.length ? cited : evidence,
    source: c.source,
    english: c.english,
  };
}
