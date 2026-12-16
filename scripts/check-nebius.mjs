// Check 1: does a Nebius model write valid OpenUI Lang for the desk library?
// Usage: node --env-file=.env scripts/check-nebius.mjs [model]
import { readFileSync } from "node:fs";
import { createParser } from "@openuidev/lang-core";

const model = process.argv[2] ?? "deepseek-ai/DeepSeek-V4.1-Flash-1017";
const system = readFileSync("src/generated/desk-prompt.txt", "utf8");
const { schema } = JSON.parse(readFileSync("src/generated/desk-prompt.spec.json", "utf8"));

const t0 = Date.now();
const res = await fetch("https://api.tokenfactory.nebius.com/v1/chat/completions", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.NEBIUS_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    model,
    max_tokens: 1500,
    temperature: 0,
    messages: [
      { role: "system", content: system },
      { role: "user", content: "Build the fact-check desk for the video eiffel.mp4." },
    ],
  }),
});
const body = await res.json();
if (!res.ok) throw new Error(`Nebius ${res.status}: ${JSON.stringify(body).slice(0, 300)}`);
const program = body.choices[0].message.content.trim();
const result = createParser(schema, "Desk").parse(program);

const checks = {
  "root is Desk": result.root?.typeName === "Desk",
  "no validation errors": result.meta.errors.length === 0,
  "no unresolved references": result.meta.unresolved.length === 0,
  "claims come from Query(list_claims)": result.queryStatements.some((q) => JSON.stringify(q).includes("list_claims")),
  "no hand-written verdicts": !/"(contradicted|supported|disputed)"/.test(program),
};
console.log(`model ${model} · ${Date.now() - t0} ms · tokens in ${body.usage?.prompt_tokens} out ${body.usage?.completion_tokens}`);
console.log("--- program\n" + program + "\n---");
for (const [name, ok] of Object.entries(checks)) console.log(ok ? "PASS" : "FAIL", name);
if (result.meta.errors.length) console.log("errors:", JSON.stringify(result.meta.errors, null, 1));
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
