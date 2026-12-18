// Check 1: does a Nebius model write a valid desk? Usage: npx tsx --env-file=.env scripts/check-nebius.mts [model]
if (process.argv[2]) process.env.NEBIUS_MODEL = process.argv[2];
const { architect, vetProgram, FALLBACK_PROGRAM } = await import("../src/pipeline/architect.ts");
const { NEBIUS_MODEL } = await import("../src/pipeline/nebius.ts");

if (!vetProgram(FALLBACK_PROGRAM).ok) throw new Error("the fallback program itself fails the checks");
const t0 = Date.now();
const r = await architect("paris-tour.mp4", [
  { id: "c1", start: 0.5, said: "The Eiffel Tower is repainted every 20 years", kind: "number", source: "screen" },
  { id: "c2", start: 1.4, said: "The Eiffel Tower opened to the public in 1899.", kind: "date", source: "speech" },
]);
console.log(`model ${NEBIUS_MODEL} · ${Date.now() - t0} ms\n--- program\n${r.generated}\n---`);
for (const [name, ok] of Object.entries(r.checks)) console.log(ok ? "PASS" : "FAIL", name);
if (r.errors.length) console.log("errors:", JSON.stringify(r.errors, null, 1));
process.exit(r.ok ? 0 : 1);
