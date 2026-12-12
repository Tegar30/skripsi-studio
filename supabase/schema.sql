create extension if not exists "pgcrypto";

-- ============================================================
-- 1. FUNGSI TRIGGER
-- ============================================================

create or replace function public.set_chapter_lock_by_stage()
returns trigger
language plpgsql
as $$
declare
  proj_stage text;
begin
  select stage into proj_stage from public.projects where id = new.project_id;
  if proj_stage = 'proposal' and new.chapter_number >= 4 then
    new.is_locked := true;
  elsif proj_stage = 'pra_proposal' and new.chapter_number > 1 then
    new.is_locked := true;
  end if;
  return new;
end;
$$;

-- ============================================================
-- 2. TABEL UTAMA & PENYESUAIAN KOLOM
-- ============================================================

create table if not exists public.writing_guidelines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  campus_name text not null,
  is_public_template boolean not null default false,
  typography jsonb not null default '{}'::jsonb,
  page_setup jsonb not null default '{}'::jsonb,
  numbering_rules jsonb not null default '{}'::jsonb,
  chapter_templates jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  extracted_text text,
  created_at timestamptz not null default now()
);

alter table public.writing_guidelines
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists extracted_text text;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  guideline_id uuid references public.writing_guidelines(id) on delete set null,
  title text not null,
  research_type text not null default 'Skripsi S1',
  method text not null,
  stage text not null default 'proposal' check (stage in ('pra_proposal', 'proposal', 'full')),
  custom_outline jsonb,
  chapter_outline jsonb not null default '[]'::jsonb,
  initial_scope text not null default 'bab_1_3',
  student_name text not null,
  student_nim text not null,
  university_name text not null,
  major text not null,
  faculty text not null,
  logo_url text,
  citation_style text not null default 'APA 7th',
  initial_data_text text,
  initial_data_file_url text,
  ref_settings jsonb not null default '{}'::jsonb,
  research_blueprint jsonb,
  layout_preferences jsonb not null default '{}'::jsonb,
  writing_style_prompts jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.projects
  add column if not exists layout_preferences jsonb not null default '{}'::jsonb,
  add column if not exists writing_style_prompts jsonb not null default '{}'::jsonb,
  add column if not exists chapter_outline jsonb not null default '[]'::jsonb,
  add column if not exists initial_scope text not null default 'bab_1_3',
  add column if not exists research_blueprint jsonb,
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  chapter_number integer not null,
  title text not null,
  subchapters jsonb not null default '[]'::jsonb,
  content text not null default '',
  is_locked boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint chapters_project_id_chapter_number_key unique (project_id, chapter_number),
  constraint chapters_chapter_number_check check (chapter_number >= 1 and chapter_number <= 10)
);

drop trigger if exists trg_set_chapter_lock on public.chapters;
create trigger trg_set_chapter_lock
  before insert on public.chapters
  for each row execute function public.set_chapter_lock_by_stage();

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  updated_at timestamptz not null default now()
);

create table if not exists public.project_references (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  file_url text not null,
  url text,
  source_type text,
  extracted_text text,
  metadata jsonb not null default '{}'::jsonb,
  is_verified boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.project_references
  add column if not exists url text,
  add column if not exists source_type text;

create table if not exists public.user_account_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  nim text not null default '',
  university_name text not null default '',
  institution text not null default '',
  faculty text not null default '',
  major text not null default '',
  study_program text not null default '',
  citation_style text not null default 'APA 7th',
  default_citation_style text not null default 'APA 7',
  default_work_type text not null default 'Skripsi',
  layout_preferences jsonb not null default '{}'::jsonb,
  writing_style_prompts jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_account_settings
  add column if not exists university_name text not null default '',
  add column if not exists major text not null default '',
  add column if not exists citation_style text not null default 'APA 7th',
  add column if not exists layout_preferences jsonb not null default '{}'::jsonb,
  add column if not exists writing_style_prompts jsonb not null default '{}'::jsonb;

-- ponytail: kolom institution/study_program/default_citation_style/default_work_type
-- di user_account_settings adalah warisan skema lama; kolom aktif adalah
-- university_name, major, citation_style (lihat CREATE di atas).

create table if not exists public.user_api_providers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  provider_type text not null check (provider_type in ('gemini', 'openai_compatible')),
  preset text not null default 'custom',
  base_url text default '',
  api_key text not null,
  models jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  is_enabled boolean not null default true,
  priority integer not null default 1,
  enable_grounding boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_api_providers
  add column if not exists enable_grounding boolean not null default false;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'user_api_providers'
      and column_name = 'models'
      and data_type = 'ARRAY'
  ) then
    alter table public.user_api_providers alter column models drop default;
    alter table public.user_api_providers
      alter column models type jsonb using to_jsonb(models);
    alter table public.user_api_providers
      alter column models set default '[]'::jsonb;
  end if;
end $$;

-- Cache pencarian multi-kategori (upsert key: category + query_key).
create table if not exists public.search_cache (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('academic','news','regulation','bps','bmkg')),
  query_key text not null,
  results jsonb not null default '[]'::jsonb,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (category, query_key)
);

create index if not exists idx_user_api_providers_user_priority
  on public.user_api_providers using btree (user_id, priority);

create index if not exists idx_projects_user_updated
  on public.projects using btree (user_id, updated_at desc);

create index if not exists idx_project_references_project
  on public.project_references using btree (project_id, created_at desc);

create index if not exists idx_writing_guidelines_user_public
  on public.writing_guidelines using btree (user_id, is_public_template);

create index if not exists idx_search_cache_expires
  on public.search_cache using btree (expires_at);

-- ============================================================
-- 3. ROW LEVEL SECURITY (RLS) & POLICIES
-- ============================================================

alter table public.writing_guidelines enable row level security;
alter table public.projects enable row level security;
alter table public.chapters enable row level security;
alter table public.profiles enable row level security;
alter table public.project_references enable row level security;
alter table public.user_account_settings enable row level security;
alter table public.user_api_providers enable row level security;
alter table public.search_cache enable row level security;

drop policy if exists guidelines_select on public.writing_guidelines;
create policy guidelines_select on public.writing_guidelines
  for select using (is_public_template = true or auth.uid() = user_id);

drop policy if exists guidelines_insert on public.writing_guidelines;
create policy guidelines_insert on public.writing_guidelines
  for insert with check (auth.uid() = user_id and is_public_template = false);

drop policy if exists guidelines_update on public.writing_guidelines;
create policy guidelines_update on public.writing_guidelines
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and is_public_template = false);

drop policy if exists guidelines_delete on public.writing_guidelines;
create policy guidelines_delete on public.writing_guidelines
  for delete using (auth.uid() = user_id);

drop policy if exists projects_all on public.projects;
create policy projects_all on public.projects
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists chapters_all on public.chapters;
create policy chapters_all on public.chapters
  using (
    exists (
      select 1 from public.projects p
      where p.id = chapters.project_id and p.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.projects p
      where p.id = chapters.project_id and p.user_id = auth.uid()
    )
  );

drop policy if exists references_all on public.project_references;
create policy references_all on public.project_references
  using (
    exists (
      select 1 from public.projects p
      where p.id = project_references.project_id and p.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.projects p
      where p.id = project_references.project_id and p.user_id = auth.uid()
    )
  );

drop policy if exists "Users can manage own account settings" on public.user_account_settings;
create policy "Users can manage own account settings" on public.user_account_settings
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can manage own api providers" on public.user_api_providers;
create policy "Users can manage own api providers" on public.user_api_providers
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists search_cache_select on public.search_cache;
create policy search_cache_select on public.search_cache
  for select using (auth.role() = 'authenticated');

-- Penulisan search_cache hanya lewat service role (bypass RLS); tidak ada
-- policy insert/update/delete publik.

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select using (auth.uid() = id);

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles
  for delete using (auth.uid() = id);

-- ============================================================
-- 4. STORAGE BUCKET DOKUMEN REFERENSI
-- ============================================================

insert into storage.buckets (id, name, public)
values ('reference-docs', 'reference-docs', false)
on conflict (id) do nothing;

drop policy if exists "Users manage own reference docs" on storage.objects;
create policy "Users manage own reference docs" on storage.objects
  for all
  using (bucket_id = 'reference-docs' and auth.uid()::text = (storage.foldername(name))[1])
  with check (bucket_id = 'reference-docs' and auth.uid()::text = (storage.foldername(name))[1]);

notify pgrst, 'reload schema';
