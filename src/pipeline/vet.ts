import { createParser } from "@openuidev/lang-core";
import spec from "../generated/desk-prompt.spec.json" with { type: "json" };

// Filtering by verdict names a verdict without writing one; anywhere else a verdict word means a hand-made result.
const VERDICT_FILTER =
  /"verdict"\s*,\s*"(==|!=)"\s*,\s*"(contradicted|supported|disputed|checking)"/g;

/** Every rule a generated desk must pass before it is shown. */
export function vetProgram(program: string) {
  const r = createParser(spec.schema as never, "Desk").parse(program);
  const queries = JSON.stringify(r.queryStatements);
  const checks = {
    "root is Desk": r.root?.typeName === "Desk",
    "no validation errors": r.meta.errors.length === 0,
    "no unresolved references": r.meta.unresolved.length === 0,
    "claims come from Query(list_claims)": queries.includes("list_claims"),
    "costs come from Query(list_receipts)": queries.includes("list_receipts"),
    // Rulings and receipts arrive during the run; a refreshing Query is how the desk follows them.
    "queries refresh while the run is live": [
      ...program.matchAll(/Query\(([^\n]*)\)\s*$/gm),
    ].every((m) => /,\s*\d+(\.\d+)?\s*$/.test(m[1])),
    "shows claim cards": program.includes("ClaimList("),
    "shows the receipts": program.includes("Receipts("),
    "no hand-written verdicts": !/"(contradicted|supported|disputed)"/.test(
      program.replace(VERDICT_FILTER, ""),
    ),
  };
  return {
    ok: Object.values(checks).every(Boolean),
    checks,
    errors: r.meta.errors,
  };
}
