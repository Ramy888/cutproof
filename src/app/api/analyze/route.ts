import { analyze, CLIPS } from "@/pipeline/run";
import type { AgentEvent } from "@/pipeline/types";

export const runtime = "nodejs";
export const maxDuration = 60;

// Live runs spend real money: off unless the server opts in, one at a time, and refused when the wallet is low.
// The public site replays a recording in the browser and never calls this route.
const LIVE = process.env.ALLOW_LIVE === "1";
const WALLET_FLOOR = 0.25;
let running = false;

async function walletBalance() {
  const res = await fetch("https://api.monid.ai/v1/wallet/balance", {
    headers: { Authorization: `Bearer ${process.env.MONID_API_KEY}` },
  });
  if (!res.ok) throw new Error(`Monid balance ${res.status}`);
  return Number((await res.json()).balance.value);
}

export async function GET(req: Request) {
  if (!LIVE) return Response.json({ error: "Live runs are off on this server" }, { status: 403 });
  const clip = new URL(req.url).searchParams.get("clip") ?? "";
  if (!Object.hasOwn(CLIPS, clip)) return Response.json({ error: "Unknown clip" }, { status: 404 });
  // shortcut: an in-memory lock holds per server instance only; fine for a local live run, not for a public live mode.
  if (running) return Response.json({ error: "A live run is already in progress" }, { status: 429 });
  running = true;

  const enc = new TextEncoder();
  let open = true;
  const stream = new ReadableStream({
    async start(controller) {
      // A closed tab cancels the stream; later events are dropped instead of throwing.
      const send = (e: AgentEvent | { type: "mode"; live: boolean }) => {
        if (open) controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      };
      try {
        if ((await walletBalance()) < WALLET_FLOOR) throw new Error("The evidence wallet is too low for a live run");
        send({ type: "mode", live: true });
        // shortcut: a cancelled run still finishes its claims (bounded by the $0.10 run budget).
        await analyze(clip, send);
      } catch (e) {
        send({ type: "error", text: e instanceof Error ? e.message : String(e) });
      } finally {
        running = false;
        if (open) controller.close();
        open = false;
      }
    },
    cancel() {
      open = false;
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}
