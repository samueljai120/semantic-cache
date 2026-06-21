-- Semantic cache backed by pgvector (Cohere embed-english-v3.0 = 1024 dims).
-- Shared + persistent: a cache hit can come from a prompt a *previous* visitor asked.
create extension if not exists vector;

create table if not exists public.semantic_cache (
  id         uuid primary key default gen_random_uuid(),
  prompt     text not null,
  embedding  vector(1024) not null,
  answer     text not null,
  model      text,
  tokens     int,
  hit_count  int  not null default 0,
  created_at timestamptz not null default now()
);

-- Approximate-NN index for cosine distance (HNSW = fast recall at scale).
create index if not exists semantic_cache_embedding_idx
  on public.semantic_cache using hnsw (embedding vector_cosine_ops);

-- Server-only table: service role bypasses RLS; no policies => anon/auth get nothing.
alter table public.semantic_cache enable row level security;

-- Nearest neighbour(s) with cosine similarity (1 - distance). Server decides hit/miss.
create or replace function public.match_semantic_cache(
  query_embedding vector(1024),
  match_count int default 1
)
returns table (id uuid, prompt text, answer text, model text, tokens int, similarity float)
language sql stable
as $$
  select c.id, c.prompt, c.answer, c.model, c.tokens,
         1 - (c.embedding <=> query_embedding) as similarity
  from public.semantic_cache c
  order by c.embedding <=> query_embedding
  limit match_count;
$$;

-- Increment hit counter when a cached answer is served.
create or replace function public.bump_cache_hit(row_id uuid)
returns void
language sql volatile
as $$
  update public.semantic_cache set hit_count = hit_count + 1 where id = row_id;
$$;
