import type { AgentEvent } from "@/pipeline/types";

export type Send = (e: AgentEvent | { type: "mode"; live: boolean }) => void;

/** Streams a run's events as NDJSON; a closed tab drops later events instead of throwing. */
export function streamRun(
  work: (send: Send) => Promise<unknown>,
  done: () => void,
) {
  const enc = new TextEncoder();
  let open = true;
  const stream = new ReadableStream({
    async start(controller) {
      const send: Send = (e) => {
        if (open) controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      };
      try {
        // shortcut: a cancelled run still finishes its claims (bounded by the $0.10 run budget).
        await work(send);
      } catch (e) {
        send({
          type: "error",
          text: e instanceof Error ? e.message : String(e),
        });
      } finally {
        done();
        if (open) controller.close();
        open = false;
      }
    },
    cancel() {
      open = false;
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-store",
    },
  });
}

/** Monid wallet balance in dollars: the evidence budget every live run draws on. */
export async function walletBalance() {
  const res = await fetch("https://api.monid.ai/v1/wallet/balance", {
    headers: { Authorization: `Bearer ${process.env.MONID_API_KEY}` },
  });
  if (!res.ok) throw new Error(`Monid balance ${res.status}`);
  return Number((await res.json()).balance.value);
}
