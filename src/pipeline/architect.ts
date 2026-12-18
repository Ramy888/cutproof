import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { FALLBACK_PROGRAM } from "../desk/fallback";
import { chat } from "./nebius";
import { vetProgram } from "./vet.ts";

export { FALLBACK_PROGRAM };
export { vetProgram };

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
