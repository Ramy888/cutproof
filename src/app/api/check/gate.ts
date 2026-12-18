// The soft limits on visitor checks: one run at a time and `perDay` a day per address.
// claim() decides synchronously, before any await, so parallel requests cannot all slip past.
// shortcut: counts live in this server instance's memory; the Monid wallet floor is the hard cap. Use a shared store if abused.
export function createGate(perDay: number, now = () => Date.now()) {
  let running = false;
  const seen = new Map<string, number[]>();
  return {
    /** Returns a refusal message, or null and holds the run slot until release(). */
    claim(ip: string): string | null {
      const today = (seen.get(ip) ?? []).filter((t) => now() - t < 86_400_000);
      if (today.length >= perDay)
        return `That is ${perDay} checks today from this address. Try again tomorrow.`;
      if (running)
        return "Another clip is being checked. Try again in a minute.";
      running = true;
      seen.set(ip, [...today, now()]);
      return null;
    },
    /** Frees the run slot; refund gives the check back when the run never started. */
    release(ip: string, refund = false) {
      running = false;
      if (refund) seen.set(ip, (seen.get(ip) ?? []).slice(0, -1));
    },
  };
}
