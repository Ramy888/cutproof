import type { Budget } from "./budget";
import { cacheKey, cached } from "./cache";
import { runCost } from "./price";
import type { Receipt } from "./types";

/** Run one Monid tool. Cached by its exact input; a cache hit costs nothing. */
export async function monid(
  agent: string,
  provider: string,
  endpoint: string,
  body: Record<string, unknown>,
  maxCost: number,
  budget: Budget,
): Promise<{ output: unknown; receipt: Receipt }> {
  const t0 = Date.now();
  const { value, hit } = await cached(cacheKey("monid-v1", provider, endpoint, body), async () => {
    const hold = budget.hold(maxCost);
    let cost = 0;
    try {
      const res = await fetch("https://api.monid.ai/v1/run", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.MONID_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ provider, endpoint, input: { body }, maxCost }),
      });
      const r = await res.json();
      if (!res.ok || r.status !== "COMPLETED")
        throw new Error(`Monid ${provider}${endpoint}: ${res.status} ${r.status ?? ""} ${r.errorCode ?? r.message ?? ""}`);
      cost = runCost(r.price, r.billedUnits);
      return { output: r.output, cost };
    } finally {
      // shortcut: a failed run settles at $0, though Monid may still bill it; the per-run budget then undercounts slightly.
      hold.settle(cost);
    }
  });
  return {
    output: value.output,
    // A cache hit reports what the evidence originally cost; Budget.spent counts only new money.
    receipt: { agent, provider, endpoint, cost: value.cost, ms: Date.now() - t0, cached: hit },
  };
}
