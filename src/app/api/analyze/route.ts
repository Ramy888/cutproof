import { analyze, CLIPS } from "@/pipeline/run";
import { streamRun, walletBalance } from "../stream";

export const runtime = "nodejs";
export const maxDuration = 60;

// Live runs spend real money: off unless the server opts in, one at a time, and refused when the wallet is low.
// The public site replays a recording in the browser and never calls this route.
const LIVE = process.env.ALLOW_LIVE === "1";
const WALLET_FLOOR = 0.25;
let running = false;

export async function GET(req: Request) {
  if (!LIVE)
    return Response.json(
      { error: "Live runs are off on this server" },
      { status: 403 },
    );
  const clip = new URL(req.url).searchParams.get("clip") ?? "";
  if (!Object.hasOwn(CLIPS, clip))
    return Response.json({ error: "Unknown clip" }, { status: 404 });
  // shortcut: an in-memory lock holds per server instance only; fine for a local live run, not for a public live mode.
  if (running)
    return Response.json(
      { error: "A live run is already in progress" },
      { status: 429 },
    );
  running = true;

  return streamRun(
    async (send) => {
      if ((await walletBalance()) < WALLET_FLOOR)
        throw new Error("The evidence wallet is too low for a live run");
      send({ type: "mode", live: true });
      await analyze(clip, send);
    },
    () => (running = false),
  );
}
