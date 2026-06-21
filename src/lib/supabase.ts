/**
 * Server-only Supabase admin client for the shared semantic cache.
 *
 * The cache table (public.semantic_cache) is RLS-locked with no anon/auth
 * policies, so only the service-role key can read or write it. That's exactly
 * what we want: the cache is a backend resource, not user-facing data.
 *
 * Vector search lives in two SQL functions (see supabase/migrations):
 *   match_semantic_cache(query_embedding, match_count) -> nearest rows + cosine sim
 *   bump_cache_hit(row_id)                             -> increment hit counter
 *
 * Env: SUPABASE_URL + SUPABASE_SECRET_KEY (injected from the Keychain vault in
 * dev by scripts/vault-guard.sh; set as Vercel project env vars in prod).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const cacheConfigured = Boolean(
  process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY,
);

let _admin: SupabaseClient | null = null;

export function admin(): SupabaseClient | null {
  if (!cacheConfigured) return null;
  if (_admin) return _admin;
  _admin = createClient(
    process.env.SUPABASE_URL as string,
    process.env.SUPABASE_SECRET_KEY as string,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  return _admin;
}

export type CacheMatch = {
  id: string;
  prompt: string;
  answer: string;
  model: string | null;
  tokens: number | null;
  similarity: number;
};
