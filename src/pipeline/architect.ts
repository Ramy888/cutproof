import { createParser } from "@openuidev/lang-core";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import spec from "../generated/desk-prompt.spec.json";
import { FALLBACK_PROGRAM } from "../desk/fallback";
import { chat } from "./nebius";

export { FALLBACK_PROGRAM };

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

type Found = {
  id: string;
  start: number;
  said: string;
  kind: string;
  source?: string;
};

/** Architect agent: sees what kinds of claims the video makes and lays out the desk for them in OpenUI Lang; data only ever arrives through Query. */
export async function architect(clipTitle: string, found: Found[]) {
  const system = await readFile(
    join(process.cwd(), "src/generated/desk-prompt.txt"),
    "utf8",
  );
  const list = found
    .map(
      (c) =>
        `- ${c.id} at ${c.start.toFixed(1)}s, ${c.kind}, from ${c.source ?? "speech"}: "${c.said}"`,
    )
    .join("\n");
  const ask = `Build the fact-check desk for the video ${clipTitle}. The Claims agent found ${found.length} claims (their verdicts are not in yet):\n${list}`;
  const program = (await chat(system, ask))
    .replace(/^```\w*\n?|```$/g, "")
    .trim();
  const vet = vetProgram(program);
  return {
    program: vet.ok ? program : FALLBACK_PROGRAM,
    generated: program,
    ...vet,
  };
}
