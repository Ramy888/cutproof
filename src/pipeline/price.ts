type Amount = { value: number };
type Price = { type?: string; amount?: Amount; default?: { type?: string; amount?: Amount } };

/**
 * Dollars one Monid run cost, from the price it returns and its billed units.
 * shortcut: an estimate from the quoted price; Monid's ledger is the truth, check the balance after a demo run.
 */
export function runCost(price: Price | undefined, units: number | undefined): number {
  if (!price) return 0;
  const base = price.default ?? price;
  const value = base.amount?.value ?? price.amount?.value ?? 0;
  const perItem = base.type === "PER_UNIT" || base.type === "PER_RESULT";
  return perItem ? value * Math.max(units ?? 1, 1) : value;
}
