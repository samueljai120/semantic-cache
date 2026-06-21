import { NextRequest, NextResponse } from "next/server";
import { embed, cohereReady } from "@/lib/cohere";
import { complete } from "@/lib/llm";
import { admin, cacheConfigured, type CacheMatch } from "@/lib/supabase";

export const runtime = "nodejs";

/**
 * Semantic cache — backed by a SHARED, PERSISTENT pgvector store (Supabase).
 *
 * Flow: embed the prompt (Cohere), ask Postgres for the nearest cached prompt
 * via cosine ANN (match_semantic_cache), and if similarity clears the threshold
 * it's a CACHE HIT — the stored answer is served with no model call, zero new
 * tokens. Otherwise it's a MISS: call the model, then persist {prompt, embedding,
 * answer} so the NEXT visitor — not just this session — can hit it.
 *
 * That's the real-infra upgrade over the in-memory demo: the cache outlives the
 * request and is shared across everyone. The "tokens saved" you see is cumulative.
 *
 * Degrades gracefully: with no Cohere key or no Supabase config, every prompt is
 * a miss (model is still called) and nothing is persisted.
 */

// pgvector over PostgREST wants the vector as a bracketed string literal.
const toVectorLiteral = (v: number[]) => JSON.stringify(v);

export async function POST(req: NextRequest) {
  let prompt: string;
  let threshold: number;
  try {
    const body = await req.json();
    prompt = String(body?.prompt ?? "").trim();
    threshold = typeof body?.threshold === "number" ? body.threshold : 0.82;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (!prompt) return NextResponse.json({ error: "Enter a prompt." }, { status: 400 });
  if (prompt.length > 500) return NextResponse.json({ error: "Prompt too long." }, { status: 400 });

  const t0 = Date.now();
  const sb = admin();
  const persistent = Boolean(sb) && cacheConfigured;

  // Embed the prompt (the cache key). No Cohere key -> can't do semantic match.
  let embedding: number[] | null = null;
  if (cohereReady()) {
    try {
      embedding = await embed(prompt);
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 502 });
    }
  }

  // ---- Real path: shared pgvector cache ----
  if (sb && persistent && embedding) {
    const vec = toVectorLiteral(embedding);

    // Nearest neighbour by cosine distance (ANN via HNSW index).
    const { data: matches, error: matchErr } = await sb.rpc("match_semantic_cache", {
      query_embedding: vec,
      match_count: 1,
    });
    if (matchErr) return NextResponse.json({ error: matchErr.message }, { status: 502 });

    const nearest = (matches as CacheMatch[] | null)?.[0] ?? null;
    const bestSim = nearest?.similarity ?? 0;

    if (nearest && bestSim >= threshold) {
      // HIT — serve the stored answer, count the hit. No model call.
      await sb.rpc("bump_cache_hit", { row_id: nearest.id });
      const cacheSize = await countRows(sb);
      return NextResponse.json({
        hit: true,
        similarity: bestSim,
        answer: nearest.answer,
        matchedPrompt: nearest.prompt,
        model: nearest.model,
        ms: Date.now() - t0,
        cacheSize,
        persistent: true,
      });
    }

    // MISS — call the model, then persist for the next visitor.
    try {
      const { answer, model, tokens } = await complete(prompt);
      const { error: insErr } = await sb.from("semantic_cache").insert({
        prompt,
        embedding: vec,
        answer,
        model,
        tokens: tokens ?? null,
      });
      if (insErr) {
        // Persisting failed, but we still have a valid answer — return it.
        return NextResponse.json({
          hit: false,
          similarity: bestSim,
          answer,
          model,
          tokens: tokens ?? null,
          ms: Date.now() - t0,
          cacheSize: await countRows(sb),
          persistent: false,
        });
      }
      return NextResponse.json({
        hit: false,
        similarity: bestSim,
        answer,
        model,
        tokens: tokens ?? null,
        ms: Date.now() - t0,
        cacheSize: await countRows(sb),
        persistent: true,
      });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 502 });
    }
  }

  // ---- Fallback: no shared cache available (no keys). Always a miss. ----
  try {
    const { answer, model, tokens } = await complete(prompt);
    return NextResponse.json({
      hit: false,
      similarity: 0,
      answer,
      model,
      tokens: tokens ?? null,
      ms: Date.now() - t0,
      cacheSize: null,
      persistent: false,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}

async function countRows(sb: NonNullable<ReturnType<typeof admin>>): Promise<number | null> {
  const { count } = await sb
    .from("semantic_cache")
    .select("*", { count: "exact", head: true });
  return count ?? null;
}
