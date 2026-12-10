-- Cache pencarian multi-kategori untuk menghindari panggilan eksternal berulang
-- Upsert key: (category, query_key) — lihat src/lib/search/cache.ts

create table if not exists public.search_cache (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('academic','news','regulation','bps','bmkg')),
  query_key text not null,
  results jsonb not null default '[]'::jsonb,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (category, query_key)
);

create index if not exists idx_search_cache_expires
  on public.search_cache (expires_at)
  where expires_at > now();

-- RLS: hanya service role yang bisa insert/upsert; user login hanya select
alter table public.search_cache enable row level security;

create policy "select own cache" on public.search_cache
  for select using (auth.role() = 'authenticated');

-- Service role bypass RLS untuk upsert; tidak ada policy insert/update/delete
