"use client";
import { createLibrary, defineComponent } from "@openuidev/react-lang";
import { createContext, useContext } from "react";
import { z } from "zod/v4";

export type DeskApi = {
  seek: (t: number) => void;
  approve: (id: string) => void;
  approved: Set<string>;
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

/** Page extracts arrive as markdown; show them as plain sentences. */
const plain = (s: string) =>
  s
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[[^\]]*\]|[#*_|>`]+|\{[^}]*\}/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const ClaimTimeline = defineComponent({
  name: "ClaimTimeline",
  description: "Every checked claim in video order, with its verdict and cited evidence. Clicking one seeks the video.",
  props: z.object({ claims: z.array(claim) }),
  component: function ClaimTimeline({ props }) {
    const desk = useContext(DeskContext)!;
    return (
      <ol className="claims">
        {(props.claims ?? []).map((c) => (
          <li key={c.id} className={`claim ${c.verdict}`}>
            <button className="said" onClick={() => desk.seek(c.start)}>
              <time>{c.start.toFixed(1)}s</time>
              <span>“{c.said}”</span>
              <b className="verdict">{c.verdict}</b>
            </button>
            <p className="reason">{c.reason}</p>
            <ul className="evidence">
              {(c.evidence ?? []).map((e, i) => (
                <li key={i}>
                  <span className={`agent ${e.agent.toLowerCase()}`}>{e.agent}</span>
                  {/^https?:\/\//.test(e.url) ? (
                    <a href={e.url} target="_blank" rel="noreferrer">
                      {host(e.url)}
                    </a>
                  ) : (
                    <span>{host(e.url)}</span>
                  )}
                  <q>{plain(e.quote)}</q>
                  <small>via {e.provider} on Monid</small>
                </li>
              ))}
            </ul>
            {c.fix &&
              (desk.approved.has(c.id) ? (
                <p className="done">Fixed in subtitles: “{c.fix}”</p>
              ) : (
                <button className="approve" onClick={() => desk.approve(c.id)}>
                  Approve fix: “{c.fix}”
                </button>
              ))}
          </li>
        ))}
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
          {rows.length} tool calls via Monid · ${total.toFixed(4)}
        </summary>
        <table>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{r.agent}</td>
                <td>
                  {r.provider}
                  {r.endpoint}
                </td>
                <td>{r.cached ? "cached" : `$${r.cost.toFixed(4)}`}</td>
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
    <section className="deskview">
      <h2>{props.title}</h2>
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
