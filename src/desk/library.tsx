"use client";
import { createLibrary, defineComponent } from "@openuidev/react-lang";
import { Check, Play, RotateCcw } from "lucide-react";
import { createContext, useContext } from "react";
import { z } from "zod/v4";

export type DeskApi = {
  seek: (t: number) => void;
  approve: (id: string) => void;
  undo: (id: string) => void;
  keep: (id: string) => void;
  approved: Set<string>;
  kept: Set<string>;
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
  verdict: z.enum(["contradicted", "supported", "disputed"]),
  reason: z.string(),
  fix: z.string(),
  evidence: z.array(evidence),
});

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
    .replace(/\]?\(\s*#?cite[^)]*\)|\[[^\]]*\]|[#*_|>`]+|\{[^}]*\}|\bcite note-\d+\b/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

const short = (s: string, n = 220) => (s.length > n ? s.slice(0, s.lastIndexOf(" ", n)) + "…" : s);

/** The fix with the words it changes marked, so a one-digit correction is easy to see. */
function Changed({ from, to }: { from: string; to: string }) {
  const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const before = new Set(from.split(/\s+/).map(norm));
  return (
    <>
      {to.split(/(\s+)/).map((w, i) =>
        /\s/.test(w) || before.has(norm(w)) ? w : <mark key={i}>{w}</mark>,
      )}
    </>
  );
}

const LABEL = { contradicted: "Contradicted", supported: "Supported", disputed: "Unresolved" } as const;

const ClaimTimeline = defineComponent({
  name: "ClaimTimeline",
  description: "Every checked claim in video order, with its verdict and cited evidence. Clicking one seeks the video.",
  props: z.object({ claims: z.array(claim) }),
  component: function ClaimTimeline({ props }) {
    const desk = useContext(DeskContext)!;
    return (
      <ol className="claims">
        {(props.claims ?? []).map((c, n) => {
          const fixed = desk.approved.has(c.id);
          const kept = desk.kept.has(c.id);
          // One numbered entry per page, even when two agents cited it.
          const sources = (c.evidence ?? []).filter((e, i, all) => all.findIndex((x) => x.url === e.url) === i);
          return (
            <li key={c.id} className={`claim ${fixed ? "fixed" : c.verdict}`}>
              <div className="claim-head">
                <span className={`pill ${fixed ? "fixed" : c.verdict}`}>
                  {fixed && <Check size={13} strokeWidth={2.5} aria-hidden />}
                  {fixed ? "Fixed" : LABEL[c.verdict]}
                </span>
                <span className="claim-no">Claim {n + 1}</span>
                <button className="seek" onClick={() => desk.seek(c.start)} aria-label={`Play from ${c.start.toFixed(1)} seconds`}>
                  <Play size={12} aria-hidden /> {c.start.toFixed(1)}s
                </button>
              </div>
              <p className="said">“{c.said}”</p>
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
                            </a>
                          ) : (
                            <span>{plain(e.title) || host(e.url)}</span>
                          )}
                          <span className="domain">{host(e.url)}</span>
                        </div>
                        <q>{short(plain(e.quote))}</q>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {c.fix && !kept && (
                <div className={`fix ${fixed ? "applied" : ""}`}>
                  <div className="fix-row">
                    <span className="fix-label">Before</span>
                    <s>{c.said}</s>
                  </div>
                  <div className="fix-row">
                    <span className="fix-label">After</span>
                    <span>
                      <Changed from={c.said} to={c.fix} />
                    </span>
                  </div>
                  <div className="fix-actions">
                    {fixed ? (
                      <>
                        <span className="applied-note">
                          <Check size={14} strokeWidth={2.5} aria-hidden /> Applied to the subtitles
                        </span>
                        <button className="btn ghost" onClick={() => desk.undo(c.id)}>
                          <RotateCcw size={13} aria-hidden /> Undo
                        </button>
                      </>
                    ) : (
                      <>
                        <button className="btn primary" onClick={() => desk.approve(c.id)}>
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
              {c.fix && kept && <p className="kept-note">Original kept. The subtitles were not changed.</p>}
            </li>
          );
        })}
      </ol>
    );
  },
});

const Receipts = defineComponent({
  name: "Receipts",
  description: "Every paid tool call the agents made through Monid, with its cost.",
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
          Trace and Devil buy each search and page read through Monid. Rulings and layout run on Nebius; speech on AssemblyAI.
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
  description: "Root. Desk(title, timeline, receipts).",
  props: z.object({ title: z.string(), timeline: ClaimTimeline.ref, receipts: Receipts.ref }),
  component: ({ props, renderNode }) => (
    <section className="deskview" aria-label={props.title}>
      {renderNode(props.timeline)}
      {renderNode(props.receipts)}
    </section>
  ),
});

export const deskLibrary = createLibrary({ root: "Desk", components: [Desk, ClaimTimeline, Receipts] });

const object = (properties: Record<string, unknown>) => ({ type: "object", properties });

// Claims and receipts must arrive through Query so OpenUI provenance can trace them to their tool call.
export const deskPromptOptions = {
  preamble:
    "You are the Architect agent of CUTPROOF. You build the fact-check desk for one video. Write only the UI; claims, evidence and receipts come from tools.",
  tools: [
    {
      name: "list_claims",
      description: "Every factual claim in the video, in video order, with verdict, reason, proposed fix and cited evidence.",
      inputSchema: object({}),
      outputSchema: object({ rows: { type: "array", items: object({ id: {}, start: {}, said: {}, verdict: {}, reason: {}, fix: {}, evidence: {} }) } }),
      annotations: { readOnlyHint: true },
    },
    {
      name: "list_receipts",
      description: "Every paid tool call the agents made through Monid, with provider and cost.",
      inputSchema: object({}),
      outputSchema: object({ rows: { type: "array", items: object({ agent: {}, provider: {}, endpoint: {}, cost: {}, cached: {} }) } }),
      annotations: { readOnlyHint: true },
    },
  ],
  additionalRules: [
    'Never write claim text, verdicts, evidence or costs yourself: read them from Query("list_claims") and Query("list_receipts").',
    "Always include the receipts so the user can see what the checking cost.",
  ],
};
