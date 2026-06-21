/** Cohere embeddings for the cache keys. One key (same as the slate's). */
export const cohereReady = () => Boolean(process.env.COHERE_API_KEY);

export async function embed(text: string): Promise<number[] | null> {
  const key = process.env.COHERE_API_KEY;
  if (!key) return null;
  const res = await fetch("https://api.cohere.com/v2/embed", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "embed-english-v3.0",
      texts: [text],
      input_type: "search_query",
      embedding_types: ["float"],
    }),
  });
  if (!res.ok) throw new Error(`Cohere embed ${res.status}`);
  const data = (await res.json()) as { embeddings?: { float?: number[][] } };
  return data?.embeddings?.float?.[0] ?? null;
}

export function cosineSim(a: number[], b: number[]): number {
  let dot = 0,
    na = 0,
    nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}
