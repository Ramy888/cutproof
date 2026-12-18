"use client";
import { createLibrary, defineComponent } from "@openuidev/react-lang";
import { ArrowUpRight, Check, Loader, Play, RotateCcw } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { z } from "zod/v4";

export type DeskApi = {
  seek: (t: number) => void;
  approve: (id: string) => void;
  undo: (id: string) => void;
  keep: (id: string) => void;
  approved: Set<string>;
  kept: Set<string>;
  /** Every claim of the run, so the desk can show any that the generated layout left out. */
  all: DeskClaim[];
  /** Live per-claim agent status while a claim is being checked. */
  progress: (id: string) => ReactNode;
};
export const DeskContext = createContext<DeskApi | null>(null);

const evidence = z.object({
  agent: z.string(),
  provider: z.string(),
  url: z.string(),
  title: z.string(),
  quote: z.string(),
});

const claim = z.object({
  id: z.string(),
  start: z.number(),
  said: z.string(),
  // "checking" while the Editor has not ruled yet: the desk draws during the run.
  verdict: z.enum(["contradicted", "supported", "disputed", "checking"]),
  reason: z.string(),
  fix: z.string(),
  evidence: z.array(evidence),
  source: z.enum(["speech", "screen", "picture"]).optional(),
  kind: z.string().optional(),
  english: z.string().optional(),
});

export type DeskClaim = z.infer<typeof claim>;

const receipt = z.object({
  agent: z.string(),
  provider: z.string(),
  endpoint: z.string(),
  cost: z.number(),
  cached: z.boolean(),
});

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** Page extracts arrive as markdown or HTML; show them as plain sentences. */
const plain = (s: string) =>
  s
    .replace(/<[^>]*>?/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(
      /\]?\(\s*#?cite[^)]*\)|\[[^\]]*\]|[#*_|>`]+|\{[^}]*\}|\bcite note-\d+\b/g,
      " ",
    )
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

/** Words that carry the claim: numbers and names from what was said, the fix and the ruling. */
function keyTerms(...texts: string[]) {
  const terms = new Set<string>();
  for (const t of texts)
    for (const w of t.match(/\d[\d,.]*\d|\d|\p{Lu}[\p{L}'-]{2,}/gu) ?? [])
      if (!/^(The|It|This|That|Multiple|Evidence|Sources?|Today)$/.test(w))
        terms.add(w);
  return [...terms];
}

/** Matches a key term only as a whole word or number, so "7" never matches inside "75%". */
const termRe = (terms: string[], flags = "u") =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}%])`,
    flags,
  );

/** The one or two sentences of a page that best support the ruling, not the page's opening text. */
function excerpt(quote: string, terms: string[]) {
  const text = plain(quote);
  // Split only where a new sentence starts, so "6.2 million" stays whole.
  const sentences = text.split(/(?<=[.!?])\s+(?=[\p{Lu}"“‘(])/u);
  // Numbers decide most claims, so they count three times a name.
  const score = (x: string) =>
    terms.reduce(
      (n, t) => n + (termRe([t]).test(x) ? (/\d/.test(t) ? 3 : 1) : 0),
      0,
    );
  let best = 0;
  sentences.forEach((x, i) => {
    if (score(x) > score(sentences[best])) best = i;
  });
  const chosen = sentences.slice(best, best + 2);
  // Scraped pages often end mid-sentence; drop a trailing fragment rather than show "Controv".
  if (chosen.length > 1 && !/[.!?"”]$/.test(chosen.at(-1)!.trim()))
    chosen.pop();
  let pick = chosen.join(" ").trim();
  if (!/[.!?"”…]$/.test(pick)) pick = pick.replace(/\s+\S*$/, "") + "…";
  return pick.length > 260
    ? pick.slice(0, pick.lastIndexOf(" ", 260)) + "…"
    : pick;
}

/** Marks the key terms inside an excerpt. */
function Highlight({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  return (
    <>
      {text
        .split(termRe(terms, "gu"))
        .map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part))}
    </>
  );
}

/** The fix with the changed words marked as one run each; punctuation stays outside the mark. */
function Changed({ from, to }: { from: string; to: string }) {
  const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const before = new Set(from.split(/\s+/).map(norm));
  const words = to.split(/\s+/);
  const out: ReactNode[] = [];
  let run: string[] = [];
  const flush = (k: number) => {
    if (!run.length) return;
    const joined = run.join(" ");
    const tail = joined.match(/[.,;:!?]+$/)?.[0] ?? "";
    out.push(
      <mark key={k}>{joined.slice(0, joined.length - tail.length)}</mark>,
      tail + " ",
    );
    run = [];
  };
  words.forEach((w, i) => {
    if (before.has(norm(w))) {
      flush(i);
      out.push(w + " ");
    } else run.push(w);
  });
  flush(words.length);
  return <>{out}</>;
}

/** Seconds as the player shows them, e.g. 0:01. */
export const timecode = (t: number) =>
  `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

const LABEL = {
  contradicted: "Contradicted",
  supported: "Supported",
  disputed: "Unresolved",
  checking: "Checking",
} as const;

/** Claim ids are c1, c2… in video order, so the number stays the same in whichever section a claim lands. */
const claimNo = (id: string) => id.replace(/^c/, "");

/** Lists report which claims they match; the Desk gives each claim to the first section that matches it and adds any left out. */
const ShownContext = createContext<{
  report: (section: number, ids: string[]) => void;
  owner: Record<string, number>;
}>({
  report: () => {},
  owner: {},
});
const SectionContext = createContext(0);

function ClaimCard({ c }: { c: DeskClaim }) {
  const desk = useContext(DeskContext)!;
  if (c.verdict === "checking")
    return (
      <li id={`claim-${c.id}`} className="claim checking">
        <div className="claim-head">
          <span className="pill checking">
            <Loader size={12} className="spin" aria-hidden /> Checking
          </span>
          <span className="claim-no">Claim {claimNo(c.id)}</span>
          <button
            className="seek"
            onClick={() => desk.seek(c.start)}
            aria-label={`Play from ${timecode(c.start)}`}
          >
            <Play size={12} aria-hidden /> {timecode(c.start)}
          </button>
        </div>
        <p className="said" dir="auto">
          “{c.said}”
        </p>
        {desk.progress(c.id)}
      </li>
    );
  const fixed = desk.approved.has(c.id);
  const kept = desk.kept.has(c.id);
  // Captions and footage are part of the picture: the fix is a note for the editor, not a subtitle change.
  const inPicture = c.source === "screen" || c.source === "picture";
  // One numbered entry per page, even when two agents cited it.
  const sources = (c.evidence ?? []).filter(
    (e, i, all) => all.findIndex((x) => x.url === e.url) === i,
  );
  const terms = keyTerms(c.said, c.fix, c.reason);
  const traced = new Set(
    sources.filter((e) => e.agent !== "Devil").map((e) => host(e.url)),
  );
  return (
    <li
      key={c.id}
      id={`claim-${c.id}`}
      className={`claim ${c.verdict}${fixed ? " fixed" : ""}`}
    >
      <div className="claim-head">
        <span className={`pill ${c.verdict}`}>{LABEL[c.verdict]}</span>
        {fixed && (
          <span className="pill fixed">
            <Check size={13} strokeWidth={2.5} aria-hidden /> Fixed
          </span>
        )}
        <span className="claim-no">Claim {claimNo(c.id)}</span>
        {inPicture && (
          <span className="origin">
            {c.source === "screen"
              ? "Caption on screen"
              : "Shown in the footage"}
          </span>
        )}
        <button
          className="seek"
          onClick={() => desk.seek(c.start)}
          aria-label={`Play from ${timecode(c.start)}`}
        >
          <Play size={12} aria-hidden /> {timecode(c.start)}
        </button>
      </div>
      <p className="said" dir="auto">
        “{c.said}”
      </p>
      {c.english && c.english !== c.said && (
        <p className="translation">English: {c.english}</p>
      )}
      <p className="reason">{c.reason}</p>
      {sources.length > 0 && (
        <ol className="sources">
          {sources.map((e, i) => (
            <li key={e.url}>
              <span className="cite">{i + 1}</span>
              <div>
                <div className="source-head">
                  {/^https?:\/\//.test(e.url) ? (
                    <a href={e.url} target="_blank" rel="noreferrer">
                      {plain(e.title) || host(e.url)}
                      <ArrowUpRight size={13} aria-hidden />
                    </a>
                  ) : (
                    <span>{plain(e.title) || host(e.url)}</span>
                  )}
                </div>
                <div className="source-meta">
                  <span className="domain">{host(e.url)}</span>
                  {e.agent === "Devil" && !traced.has(host(e.url)) ? (
                    <span className="found-by devil">Independent check</span>
                  ) : (
                    <span className="found-by">
                      {e.agent === "Devil" ? "Second search" : "Found by Trace"}
                    </span>
                  )}
                </div>
                <q>
                  <Highlight text={excerpt(e.quote, terms)} terms={terms} />
                </q>
              </div>
            </li>
          ))}
        </ol>
      )}
      {c.fix && !kept && (
        <div className={`fix ${fixed ? "applied" : ""}`}>
          {/* Footage cannot be reworded, so a rewrite of it would only mislead. */}
          {c.source !== "picture" && (
            <>
              <div className="fix-row">
                <span className="fix-label">Before</span>
                <s dir="auto">{c.said}</s>
              </div>
              <div className="fix-row">
                <span className="fix-label">After</span>
                <span dir="auto">
                  <Changed from={c.said} to={c.fix} />
                </span>
              </div>
            </>
          )}
          <div className="fix-actions">
            {c.source === "picture" ? (
              <span className="picture-note">
                This is the footage itself, not the subtitles: cut or relabel it
                in the edit.
              </span>
            ) : inPicture ? (
              <span className="picture-note">
                This is in the picture, not the subtitles: change it in the
                edit.
              </span>
            ) : fixed ? (
              <>
                <span className="applied-note">
                  <Check size={14} strokeWidth={2.5} aria-hidden /> Applied to
                  the subtitles
                </span>
                <button className="btn ghost" onClick={() => desk.undo(c.id)}>
                  <RotateCcw size={13} aria-hidden /> Undo
                </button>
              </>
            ) : (
              <>
                <button
                  className="btn primary"
                  onClick={() => desk.approve(c.id)}
                >
                  Approve fix
                </button>
                <button className="btn ghost" onClick={() => desk.keep(c.id)}>
                  Keep original
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {c.fix && kept && (
        <p className="kept-note">
          Original kept. The subtitles were not changed.
        </p>
      )}
    </li>
  );
}

const ClaimList = defineComponent({
  name: "ClaimList",
  description:
    "A titled section of claim cards (verdict, quoted sources, proposed fix with approve/keep). Claims still being checked show as Checking. An empty list draws nothing.",
  props: z.object({
    heading: z.string(),
    claims: z.array(claim),
    note: z.string().optional(),
  }),
  component: function ClaimList({ props }) {
    const { report, owner } = useContext(ShownContext);
    const section = useContext(SectionContext);
    const matched = props.claims ?? [];
    const key = matched.map((c) => c.id).join();
    useEffect(
      () => report(section, key ? key.split(",") : []),
      [report, section, key],
    );
    // One card per claim: a claim two sections match shows only in the first.
    const rows = matched.filter((c) => (owner[c.id] ?? section) === section);
    if (!rows.length) return null;
    return (
      <section className="claim-group">
        <h2>{props.heading}</h2>
        {props.note && <p className="group-note">{props.note}</p>}
        <ol className="claims">
          {rows.map((c) => (
            <ClaimCard key={c.id} c={c} />
          ))}
        </ol>
      </section>
    );
  },
});

const Receipts = defineComponent({
  name: "Receipts",
  description:
    "Every paid tool call the agents made through Monid, with its cost.",
  props: z.object({ rows: z.array(receipt) }),
  component: function Receipts({ props }) {
    const rows = props.rows ?? [];
    const total = rows.reduce((s, r) => s + r.cost, 0);
    return (
      <details className="receipts">
        <summary>
          Evidence receipts · {rows.length} paid lookups · ${total.toFixed(3)}
        </summary>
        <p className="receipts-note">
          Trace and Devil buy each search and page read through Monid. Rulings
          and layout run on Nebius; speech on AssemblyAI.
        </p>
        <table>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{r.agent}</td>
                <td>
                  {r.provider}
                  {r.endpoint}
                </td>
                <td className="num">${r.cost.toFixed(4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    );
  },
});

const Desk = defineComponent({
  name: "Desk",
  description:
    "Root. Desk(title, sections, receipts): the claim sections in the order the person should work through them, then the receipts.",
  props: z.object({
    title: z.string(),
    sections: z.array(ClaimList.ref),
    receipts: Receipts.ref,
  }),
  component: function Desk({ props, renderNode }) {
    const desk = useContext(DeskContext)!;
    const [shown, setShown] = useState<Record<number, string[]>>({});
    const [report] = useState(
      () => (section: number, ids: string[]) =>
        setShown((s) =>
          s[section]?.join() === ids.join() ? s : { ...s, [section]: ids },
        ),
    );
    const owner: Record<string, number> = {};
    for (const [section, ids] of Object.entries(shown).sort(
      (a, b) => +a[0] - +b[0],
    ))
      for (const id of ids) owner[id] ??= +section;
    // Safety net: a layout may group claims however it likes, but it can never hide one.
    const missing = desk.all.filter((c) => owner[c.id] === undefined);
    return (
      <section className="deskview" aria-label={props.title}>
        <ShownContext.Provider value={{ report, owner }}>
          {(props.sections ?? []).map((n, i) => (
            <SectionContext.Provider key={i} value={i}>
              {renderNode(n)}
            </SectionContext.Provider>
          ))}
        </ShownContext.Provider>
        {missing.length > 0 && (
          <section className="claim-group">
            <h2>Other claims</h2>
            <ol className="claims">
              {missing.map((c) => (
                <ClaimCard key={c.id} c={c} />
              ))}
            </ol>
          </section>
        )}
        {renderNode(props.receipts)}
      </section>
    );
  },
});

export const deskLibrary = createLibrary({
  root: "Desk",
  components: [Desk, ClaimList, Receipts],
});

const object = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
});

// Claims and receipts must arrive through Query so OpenUI provenance can trace them to their tool call.
export const deskPromptOptions = {
  preamble:
    "You are the Architect agent of CUTPROOF. You build the fact-check desk for one video. Write only the UI; claims, evidence and receipts come from tools.",
  tools: [
    {
      name: "list_claims",
      description:
        'Every factual claim in the video, in video order. verdict is "contradicted", "disputed", "supported", or "checking" until the Editor rules. source is "speech" (narration, fixable in the subtitles), "screen" (a caption burned into the picture) or "picture" (what the footage shows). kind is number, date, name, attribution, event…',
      inputSchema: object({}),
      outputSchema: object({
        rows: {
          type: "array",
          items: object({
            id: {},
            start: {},
            said: {},
            verdict: {},
            kind: {},
            source: {},
            reason: {},
            fix: {},
            evidence: {},
          }),
        },
      }),
      annotations: { readOnlyHint: true },
    },
    {
      name: "list_receipts",
      description:
        "Every paid tool call the agents made through Monid, with provider and cost.",
      inputSchema: object({}),
      outputSchema: object({
        rows: {
          type: "array",
          items: object({
            agent: {},
            provider: {},
            endpoint: {},
            cost: {},
            cached: {},
          }),
        },
      }),
      annotations: { readOnlyHint: true },
    },
  ],
  additionalRules: [
    'Never write claim text, verdicts, evidence or costs yourself: read them from Query("list_claims") and Query("list_receipts").',
    "Always include the receipts so the user can see what the checking cost.",
    'The desk is drawn while the agents are still working: give every Query a refresh interval of 1 second as its fourth argument, e.g. Query("list_claims", {}, {rows: []}, 1).',
    "Arrange the claims into ClaimList sections that fit THIS video, using @Filter and @Sort on claims.rows: e.g. what needs a decision first, captions and footage apart from narration (they are fixed in the edit, not the subtitles), or plain video order for a short clip. Headings and notes speak to the person deciding, in plain words.",
    'Filter only on the verdict, source or kind fields, with "==" or "!=". Include "checking" wherever contradicted claims go, so claims appear while they are being checked.',
    "Every claim must land in a section; a claim left out is shown under Other claims, which looks unplanned. A claim matched by two sections shows only in the first, so order sections by priority.",
    'Notes must be accurate about how a fix happens: a spoken (source \"speech\") claim is fixed by approving the proposed subtitle line on this desk; a caption (\"screen\") or footage (\"picture\") claim is fixed in the video edit. Do not mention re-recording, re-shooting or costs.',
    "A heading and note must fit every claim that can land in that section, including supported ones.",
  ],
};
