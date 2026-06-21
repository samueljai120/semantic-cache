/** OpenRouter — fast model first, free fallbacks. */
const DEFAULT_MODELS = ["openai/gpt-4o-mini", "openai/gpt-oss-120b:free", "google/gemma-4-31b-it:free"];

export async function complete(prompt: string): Promise<{ answer: string; model: string; tokens?: number }> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is not set.");
  const models = process.env.OPENROUTER_MODELS?.split(",").map((m) => m.trim()).filter(Boolean) ?? DEFAULT_MODELS;
  let lastErr = "";
  for (const model of models) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://leumastudio.com",
          "X-Title": "Semantic Cache",
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.3,
        }),
      });
      if (!res.ok) {
        lastErr = `${model}: ${res.status}`;
        continue;
      }
      const data = await res.json();
      const answer: string | undefined = data?.choices?.[0]?.message?.content;
      if (answer) return { answer, model, tokens: data?.usage?.total_tokens };
      lastErr = `${model}: empty`;
    } catch (e) {
      lastErr = `${model}: ${(e as Error).message}`;
    }
  }
  throw new Error(`All models failed. Last: ${lastErr}`);
}
