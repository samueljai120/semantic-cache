"use client";

import { useState } from "react";

type LogRow = {
  prompt: string;
  hit: boolean;
  similarity: number;
  ms: number;
  answer: string;
  matchedPrompt?: string;
  tokens?: number | null;
};

const SAMPLES = [
  "What is the capital of France?",
  "Tell me the capital city of France.",
  "How do I reverse a string in Python?",
  "In Python, what's the way to reverse a string?",
];

const estTokens = (s: string) => Math.ceil(s.length / 4);

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [log, setLog] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [threshold, setThreshold] = useState(0.82);
  const [cacheSize, setCacheSize] = useState<number | null>(null);

  const hits = log.filter((l) => l.hit).length;
  const savedTokens = log
    .filter((l) => l.hit)
    .reduce((sum, l) => sum + estTokens(l.prompt) + estTokens(l.answer), 0);

  async function ask(p = prompt) {
    if (!p.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: p, threshold }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong.");
        return;
      }
      if (typeof data.cacheSize === "number") setCacheSize(data.cacheSize);
      setLog((l) => [
        {
          prompt: p,
          hit: Boolean(data.hit),
          similarity: data.similarity,
          ms: data.ms,
          answer: data.answer,
          matchedPrompt: data.matchedPrompt,
          tokens: data.tokens ?? null,
        },
        ...l,
      ]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-8 px-6 py-16">
      <header className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-[#8a8276]">
          LeumaStudio · AI Engineering demo
        </p>
        <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">
          Semantic <span className="gold-mark">cache.</span>
        </h1>
        <p className="max-w-2xl text-[#5b554d]">
          Before a prompt reaches the model, it&apos;s embedded and matched against past prompts in
          a <span className="text-[#171411]">shared Postgres + pgvector</span> store. A close enough
          match is a <span className="text-[#5b7a3f]">cache hit</span> — the stored answer is served
          instantly, no model call, zero tokens. Because the cache is persistent and shared, you can
          hit a prompt <span className="text-[#171411]">someone else</span> asked.
        </p>
        <p className="pt-1 text-xs text-[#8a8276]">
          <span className="font-medium uppercase tracking-widest text-[#9a8868]">Demonstrates</span>{" "}
          pgvector cosine ANN (HNSW) · shared persistent cache · threshold tuning · latency &amp; cost savings
        </p>
      </header>

      <div className="grid grid-cols-3 gap-3 text-center">
        <Stat label="hits this session" value={`${hits}/${log.length}`} />
        <Stat label="tokens saved" value={`~${savedTokens.toLocaleString()}`} />
        <Stat
          label="shared cache (pgvector)"
          value={cacheSize === null ? "—" : `${cacheSize.toLocaleString()} entries`}
        />
      </div>

      <section className="space-y-3">
        <div className="flex gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && ask()}
            placeholder="Ask anything…"
            className="flex-1 rounded-lg border border-[#e6e0d6] bg-white px-4 py-3 text-sm outline-none focus:border-[#9a8868]"
          />
          <button
            onClick={() => ask()}
            disabled={loading}
            className="rounded-lg bg-[#171411] px-5 py-3 text-sm font-medium text-[#FAF8F3] transition hover:bg-[#2a241e] disabled:opacity-50"
          >
            {loading ? "…" : "Ask"}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {SAMPLES.map((s) => (
            <button
              key={s}
              onClick={() => {
                setPrompt(s);
                ask(s);
              }}
              className="rounded-full border border-[#e6e0d6] px-3 py-1 text-xs text-[#5b554d] transition hover:border-[#9a8868] hover:text-[#171411]"
            >
              {s}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-[#ece6db] bg-white px-4 py-3">
          <span className="text-xs font-medium uppercase tracking-widest text-[#8a8276]">
            Hit threshold
          </span>
          <input
            type="range"
            min={0.5}
            max={0.98}
            step={0.01}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="flex-1 accent-[#9a8868]"
          />
          <span className="w-12 text-right font-mono text-sm text-[#5b7a3f]">
            {threshold.toFixed(2)}
          </span>
        </div>
        <p className="text-xs text-[#a59c8d]">
          Tip: ask the first sample, then the second (a reworded version) — it should hit the cache.
          Lower the threshold and more paraphrases match; raise it and only near-identical prompts
          hit.
        </p>
      </section>

      {error && (
        <div className="rounded-lg border border-[#e2b4a4] bg-[#faece7] p-4 text-sm text-[#993c1d]">{error}</div>
      )}

      <ol className="space-y-3">
        {log.map((row, i) => (
          <li
            key={i}
            className={`rounded-xl border p-4 ${
              row.hit ? "border-[#cdbb8f] bg-[#f3f0e6]" : "border-[#ece6db] bg-white"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">{row.prompt}</span>
              <span className="flex items-center gap-2 text-xs">
                <span
                  className={`rounded-full px-2 py-0.5 ${
                    row.hit ? "bg-[#eef2e9] text-[#5b7a3f]" : "bg-[#faeeda] text-[#854f0b]"
                  }`}
                >
                  {row.hit ? "CACHE HIT" : "MISS → model"}
                </span>
                <span className="text-[#8a8276]">sim {(row.similarity * 100).toFixed(1)}%</span>
                <span className="font-mono text-[#a59c8d]">
                  {row.hit ? "0 tok" : `${row.tokens ?? "?"} tok`} · {row.ms}ms
                </span>
              </span>
            </div>
            {row.hit && row.matchedPrompt && (
              <p className="mt-1 text-xs text-[#7a8a5f]">
                matched cached prompt: “{row.matchedPrompt}”
              </p>
            )}
            <p className="mt-2 text-sm leading-relaxed text-[#3a352e]">{row.answer.slice(0, 320)}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#ece6db] bg-white p-4">
      <p className="text-xl font-semibold tracking-tight">{value}</p>
      <p className="mt-1 text-[0.65rem] uppercase tracking-widest text-[#8a8276]">{label}</p>
    </div>
  );
}
