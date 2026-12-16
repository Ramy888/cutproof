/** Hard ceiling for one analysis, so a bug or a loop cannot drain the wallet. */
export class Budget {
  spent = 0;
  private held = 0;
  readonly limit: number;
  constructor(limit: number) {
    this.limit = limit;
  }

  /** Holds maxCost before the call starts, so parallel calls see each other. */
  hold(maxCost: number) {
    if (this.spent + this.held + maxCost > this.limit + 1e-9)
      throw new Error(`Budget of $${this.limit} reached ($${this.spent.toFixed(4)} spent)`);
    this.held += maxCost;
    let open = true;
    return {
      settle: (cost: number) => {
        if (!open) return;
        open = false;
        this.held -= maxCost;
        this.spent += cost;
      },
    };
  }
}
