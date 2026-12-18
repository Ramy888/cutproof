import { readFrames } from "@/pipeline/eye";
import { transcribeBytes } from "@/pipeline/assembly";
import { analyzeMedia } from "@/pipeline/run";
import { parseUpload } from "@/pipeline/upload";
import { streamRun, walletBalance } from "../stream";

export const runtime = "nodejs";
export const maxDuration = 300;

// Checking a visitor's own clip spends real money, so it is capped three ways:
// - the server must opt in (ALLOW_UPLOAD=1);
// - runs stop once the Monid wallet falls to UPLOAD_WALLET_FLOOR dollars: a cap that holds across server instances,
//   because the balance lives at Monid. It counts evidence lookups only; Nebius and AssemblyAI calls are paid from
//   their own prepaid balances, and a clip with no claims spends on them without moving the Monid wallet;
// - one run at a time and 3 a day per address, per server instance (soft limits).
const ON = process.env.ALLOW_UPLOAD === "1";
const FLOOR = Number(process.env.UPLOAD_WALLET_FLOOR ?? 8);
const PER_DAY = 3;
// shortcut: lock and per-address counts are per server instance; the wallet floor is the hard cap. Use a shared store if abused.
let running = false;
const seen = new Map<string, number[]>();

export async function POST(req: Request) {
  if (!ON)
    return Response.json(
      { error: "Checking your own clip is off on this server" },
      { status: 403 },
    );
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const today = (seen.get(ip) ?? []).filter((t) => Date.now() - t < 86_400_000);
  if (today.length >= PER_DAY)
    return Response.json(
      {
        error: `That is ${PER_DAY} checks today from this address. Try again tomorrow.`,
      },
      { status: 429 },
    );
  if (running)
    return Response.json(
      { error: "Another clip is being checked. Try again in a minute." },
      { status: 429 },
    );

  let upload;
  try {
    upload = parseUpload(await req.json());
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "Bad upload" },
      { status: 400 },
    );
  }
  if ((await walletBalance()) < FLOOR)
    return Response.json(
      {
        error:
          "The budget for checking visitors' clips is spent. The recorded sample still works.",
      },
      { status: 503 },
    );

  running = true;
  seen.set(ip, [...today, Date.now()]);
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
    () => (running = false),
  );
}
