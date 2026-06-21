# Semantic Cache

An LLM response cache that matches on **meaning, not exact strings**. Each prompt is embedded, the nearest past prompt is found via pgvector cosine ANN, and if the match clears a similarity threshold the stored answer is served — **zero model call, zero tokens**. The cache is **shared and persistent** in Postgres, so a hit can come from a prompt a *previous visitor* asked.

**Live demo:** https://semantic-cache.vercel.app
**Part of:** [LeumaStudio.com](https://leumastudio.com) portfolio

---

## Why this exists

Exact-string caching misses the obvious: "What is the capital of France?" and "Tell me the capital city of France." are the same question to a user but different keys to a hash map. A semantic cache keys on the *embedding* of the prompt instead, so paraphrases collapse onto one another and a single stored answer serves many phrasings — the difference between a hit (~300ms, 0 tokens) and a miss (~1–2s plus a full model call).

| Concern | How it's handled | Where |
|---|---|---|
| Semantic matching | Cohere `embed-english-v3.0`, 1024-d float vectors, `input_type: search_query` | [`src/lib/cohere.ts`](src/lib/cohere.ts) |
| Nearest-neighbour search | pgvector cosine ANN with an **HNSW** index; `match_semantic_cache` RPC returns the top match + `1 - distance` similarity | [`migration`](supabase/migrations/0001_semantic_cache.sql), [`route.ts`](src/app/api/ask/route.ts) |
| Threshold tuning | Caller-supplied threshold (default `0.82`); server decides hit/miss. Lower = more paraphrases match (recall); higher = only near-identical prompts hit (precision) | [`route.ts`](src/app/api/ask/route.ts), UI slider in [`page.tsx`](src/app/page.tsx) |
| Shared + persistent cache | Single `semantic_cache` table in Postgres, **RLS-locked with no policies** so only the service-role key reads/writes it; `hit_count` bumped per serve | [`supabase.ts`](src/lib/supabase.ts), [`migration`](supabase/migrations/0001_semantic_cache.sql) |
| Graceful degradation | No Cohere key → no semantic match; no Supabase config → no-cache mode (every prompt a miss, model still answers) | [`route.ts`](src/app/api/ask/route.ts) |

The win is measurable in the demo's own counters: a hit serves the stored answer with **0 tokens** in roughly **300ms**, versus **~1–2s** and a full token spend on a miss. Because the store is shared, the "tokens saved" total is cumulative across everyone who has used it.

## Architecture

```
prompt
  │
  ▼
embed (Cohere embed-english-v3.0, 1024-d)
  │
  ▼
match_semantic_cache  (pgvector cosine ANN, HNSW index)  ──►  nearest row + similarity
  │
  ▼
similarity ≥ threshold ?
  ├─ YES → serve stored answer · bump hit_count · 0 tokens, 0 model calls
  └─ NO  → call model (OpenRouter) · persist {prompt, embedding, answer} for the next visitor
```

The match is read-only and stable; hit/miss is decided in application code (`src/app/api/ask/route.ts`), not in SQL, so the threshold stays tunable per request. A failed persist still returns a valid answer — the model call is never wasted.

## Run locally

```bash
pnpm install
cp .env.example .env.local
```

Set the keys in `.env.local`:

- `OPENROUTER_API_KEY` — LLM completions on a cache miss (model fallback chain in `src/lib/llm.ts`).
- `COHERE_API_KEY` — embeddings used as the cache key.
- `SUPABASE_URL` + `SUPABASE_SECRET_KEY` — the shared, persistent cache. The secret (service-role) key is required because the table is RLS-locked.

Create the table and RPCs by running [`supabase/migrations/0001_semantic_cache.sql`](supabase/migrations/0001_semantic_cache.sql) against your Supabase project (it enables the `vector` extension, builds the HNSW index, and defines `match_semantic_cache` / `bump_cache_hit`).

```bash
pnpm dev
```

Without Supabase configured the app still runs — it degrades to **no-cache** mode, where every prompt is a miss and nothing is persisted.

## Tech

- **Next.js 16** (App Router, Node runtime route handler) + **React 19**
- **TypeScript**
- **Cohere** `embed-english-v3.0` for embeddings
- **Supabase Postgres + pgvector** (HNSW cosine index, SQL RPCs) for the shared cache
- **OpenRouter** for model completions (fast model first, free fallbacks)
- **Tailwind CSS v4**
