import recorded from "@/generated/runs/paris-tour.json";
import { analyze, CLIPS } from "@/pipeline/run";
import type { AgentEvent } from "@/pipeline/types";

export const runtime = "nodejs";
export const maxDuration = 60;

// A live run spends real money, so it is off unless the server opts in, and refused when the wallet is low.
const LIVE = process.env.ALLOW_LIVE === "1";
const WALLET_FLOOR = 0.25;

async function walletBalance() {
  const res = await fetch("https://api.monid.ai/v1/wallet/balance", {
    headers: { Authorization: `Bearer ${process.env.MONID_API_KEY}` },
  });
  if (!res.ok) throw new Error(`Monid balance ${res.status}`);
  return Number((await res.json()).balance.value);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function GET(req: Request) {
  const url = new URL(req.url);
  const clip = url.searchParams.get("clip") ?? "";
  if (!CLIPS[clip]) return Response.json({ error: "Unknown clip" }, { status: 404 });
  const live = url.searchParams.get("live") === "1";
  if (live && !LIVE) return Response.json({ error: "Live runs are off on this server" }, { status: 403 });

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: AgentEvent | { type: "mode"; live: boolean; recordedAt?: string }) =>
        controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try {
        if (live) {
          if ((await walletBalance()) < WALLET_FLOOR) throw new Error("The evidence wallet is too low for a live run");
          send({ type: "mode", live: true });
          await analyze(clip, send);
        } else {
          send({ type: "mode", live: false, recordedAt: recorded.recordedAt });
          let last = 0;
          for (const { at, event } of recorded.events) {
            await sleep(Math.min(at - last, 2500));
            last = at;
            send(event as AgentEvent);
          }
        }
      } catch (e) {
        send({ type: "error", text: e instanceof Error ? e.message : String(e) });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}
