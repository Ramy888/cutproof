// Check 2: does Monid return useful evidence for one claim from 3 different tools?
// Usage: node --env-file=.env scripts/check-monid.mjs
const claim = "The Eiffel Tower opened in 1899.";

async function run(provider, endpoint, body, maxCost) {
  const t0 = Date.now();
  const res = await fetch("https://api.monid.ai/v1/run", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.MONID_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ provider, endpoint, input: { body }, maxCost }),
  });
  const r = await res.json();
  const text = JSON.stringify(r.output ?? r);
  return { provider, endpoint, http: res.status, status: r.status, ms: Date.now() - t0, cost: r.cost ?? r.charged ?? r.price, keys: Object.keys(r), text };
}

const firstUrl = (text) => text.match(/https?:\/\/[^"\\]+/)?.[0];
const results = [];
results.push(await run("search1api", "/search", { query: "When did the Eiffel Tower open?", max_results: 3 }, 0.005));
results.push(await run("exa", "/search", { query: "history page stating the year the Eiffel Tower opened", type: "lite", numResults: 3, contents: { highlights: { query: "year the Eiffel Tower opened", numSentences: 2, highlightsPerUrl: 1 } } }, 0.01));
const url = firstUrl(results[0].text) ?? "https://en.wikipedia.org/wiki/Eiffel_Tower";
results.push(await run("tavily", "/extract", { urls: [url], query: "year the tower opened", chunks_per_source: 2 }, 0.005));

console.log(`claim: ${claim}  (truth: 1889)`);
let ok = true;
for (const r of results) {
  const has1889 = r.text.includes("1889");
  ok &&= r.status === "COMPLETED" && has1889;
  console.log(`${r.status === "COMPLETED" && has1889 ? "PASS" : "FAIL"} ${r.provider}${r.endpoint} · HTTP ${r.http} · ${r.status} · ${r.ms} ms · cost ${JSON.stringify(r.cost)} · mentions 1889: ${has1889}`);
  if (r.status !== "COMPLETED") console.log("   ", r.text.slice(0, 300));
  else console.log("    keys:", r.keys.join(","), "| sample:", r.text.slice(r.text.indexOf("1889") - 120, r.text.indexOf("1889") + 40).replace(/\\n/g, " "));
}
console.log("extracted url:", url);
process.exit(ok ? 0 : 1);
