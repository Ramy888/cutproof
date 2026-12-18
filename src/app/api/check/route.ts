import { readFrames } from "@/pipeline/eye";
import { transcribeBytes } from "@/pipeline/assembly";
import { analyzeMedia } from "@/pipeline/run";
import { parseUpload } from "@/pipeline/upload";
import { streamRun, walletBalance } from "../stream";
import { createGate } from "./gate";

export const runtime = "nodejs";
export const maxDuration = 300;

// Checking a visitor's own clip spends real money, so it is capped three ways:
// - the server must opt in (ALLOW_UPLOAD=1);
// - runs stop once the Monid wallet falls to UPLOAD_WALLET_FLOOR dollars: a cap that holds across server instances,
//   because the balance lives at Monid. It counts evidence lookups only; Nebius and AssemblyAI calls are paid from
//   their own prepaid balances, and a clip with no claims spends on them without moving the Monid wallet;
// - one run at a time and 3 a day per address, per server instance (soft limits, see ./gate).
const ON = process.env.ALLOW_UPLOAD === "1";
const FLOOR = Number(process.env.UPLOAD_WALLET_FLOOR ?? 8);
const gate = createGate(3);

export async function POST(req: Request) {
  if (!ON)
    return Response.json(
      { error: "Checking your own clip is off on this server" },
      { status: 403 },
    );
  // Vercel sets x-forwarded-for to the caller's address; a client cannot spoof it there.
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const busy = gate.claim(ip);
  if (busy) return Response.json({ error: busy }, { status: 429 });
  // Until the run starts, every way out frees the slot and gives the check back.
  const refuse = (error: string, status: number) => {
    gate.release(ip, true);
    return Response.json({ error }, { status });
  };

  let upload;
  try {
    upload = parseUpload(await req.json());
  } catch (e) {
    return refuse(e instanceof Error ? e.message : "Bad upload", 400);
  }
  let balance;
  try {
    balance = await walletBalance();
  } catch {
    return refuse("Could not check the budget. Try again in a minute.", 503);
  }
  if (balance < FLOOR)
    return refuse(
      "The budget for checking visitors' clips is spent. The recorded sample still works.",
      503,
    );

  const { frames, times, audio } = upload;
  return streamRun(
    async (send) => {
      send({ type: "mode", live: true });
      await analyzeMedia(
        {
          title: "your clip",
          hear: async () =>
            audio
              ? transcribeBytes(audio, true)
              : { sentences: [], hit: false },
          see: () => readFrames(frames, times),
        },
        send,
      );
    },
    () => gate.release(ip),
  );
}
