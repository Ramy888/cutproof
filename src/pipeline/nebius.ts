export const NEBIUS_MODEL = process.env.NEBIUS_MODEL?.trim() || "deepseek-ai/DeepSeek-V4.1-Flash-1017";

// The model reasons before it answers, and reasoning counts against max_tokens.
export async function chat(system: string, user: string, maxTokens = 6000): Promise<string> {
  const res = await fetch("https://api.tokenfactory.nebius.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.NEBIUS_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: NEBIUS_MODEL,
      max_tokens: maxTokens,
      temperature: 0,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Nebius ${res.status}: ${JSON.stringify(body).slice(0, 200)}`);
  if (body.choices[0].finish_reason === "length") throw new Error(`Nebius reply cut off at ${maxTokens} tokens`);
  return String(body.choices[0].message.content).trim();
}

/** Models sometimes wrap JSON in fences or prose; take the outermost object. */
export function parseJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("model returned no JSON object");
  return JSON.parse(text.slice(start, end + 1));
}
