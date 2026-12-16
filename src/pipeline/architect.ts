import { createParser } from "@openuidev/lang-core";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import spec from "../generated/desk-prompt.spec.json";
import { chat } from "./nebius";

/** Shown when a generated program fails the checks, so the desk is never blank. */
export const FALLBACK_PROGRAM = `root = Desk(title, timeline, receipts)
title = "Fact check"
claims = Query("list_claims", {}, {rows: []})
spend = Query("list_receipts", {}, {rows: []})
timeline = ClaimTimeline(claims.rows)
receipts = Receipts(spend.rows)`;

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
    "no hand-written verdicts": !/"(contradicted|supported|disputed)"/.test(program),
  };
  return { ok: Object.values(checks).every(Boolean), checks, errors: r.meta.errors };
}

/** Architect agent: writes the desk's layout in OpenUI Lang; data only ever arrives through Query. */
export async function architect(clipTitle: string) {
  const system = await readFile(join(process.cwd(), "src/generated/desk-prompt.txt"), "utf8");
  const program = (await chat(system, `Build the fact-check desk for the video ${clipTitle}.`)).replace(/^```\w*\n?|```$/g, "").trim();
  const vet = vetProgram(program);
  return { program: vet.ok ? program : FALLBACK_PROGRAM, generated: program, ...vet };
}
