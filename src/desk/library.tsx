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

const claim = z.object({
  id: z.string(),
  start: z.number(),
  said: z.string(),
  verdict: z.enum(["contradicted", "supported", "disputed"]),
  fix: z.string(),
});

const ClaimTimeline = defineComponent({
  name: "ClaimTimeline",
  description: "Every checked claim in video order. Clicking one seeks the video to it.",
  props: z.object({ claims: z.array(claim) }),
  component: function ClaimTimeline({ props }) {
    const desk = useContext(DeskContext)!;
    return (
      <ol className="claims">
        {(props.claims ?? []).map((c) => (
          <li key={c.id} className={c.verdict}>
            <button onClick={() => desk.seek(c.start)}>
              <time>{c.start.toFixed(1)}s</time> {c.said}
            </button>
            <span className="verdict">{c.verdict}</span>
            {c.fix &&
              (desk.approved.has(c.id) ? (
                <span className="done">Fixed: {c.fix}</span>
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

const Desk = defineComponent({
  name: "Desk",
  description: "Root. Desk(title, timeline).",
  props: z.object({ title: z.string(), timeline: ClaimTimeline.ref }),
  component: ({ props, renderNode }) => (
    <section>
      <h2>{props.title}</h2>
      {renderNode(props.timeline)}
    </section>
  ),
});

export const deskLibrary = createLibrary({ root: "Desk", components: [Desk, ClaimTimeline] });

// Claims must arrive through Query so OpenUI provenance can trace each one to its tool call.
export const deskPromptOptions = {
  preamble:
    "You are the Architect agent of CUTPROOF. You build the fact-check desk for one video. Write only the UI; claims and evidence come from tools.",
  tools: [
    {
      name: "list_claims",
      description: "Every factual claim found in the video, in video order, with its verdict and proposed fix.",
      inputSchema: { type: "object", properties: {} },
      outputSchema: {
        type: "object",
        properties: {
          rows: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                start: { type: "number" },
                said: { type: "string" },
                verdict: { type: "string", enum: ["contradicted", "supported", "disputed"] },
                fix: { type: "string" },
              },
            },
          },
        },
      },
      annotations: { readOnlyHint: true },
    },
  ],
  additionalRules: ["Never write claim text, verdicts or fixes yourself: read them from Query(\"list_claims\")."],
};
