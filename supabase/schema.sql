create extension if not exists "pgcrypto";

create table if not exists public.user_account_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  nim text not null default '',
  university_name text not null default '',
  faculty text not null default '',
  major text not null default '',
  citation_style text not null default 'APA 7th',
  layout_preferences jsonb not null default '{}'::jsonb,
  writing_style_prompts jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_account_settings
  add column if not exists layout_preferences jsonb not null default '{}'::jsonb;
alter table public.user_account_settings
  add column if not exists writing_style_prompts jsonb not null default '{}'::jsonb;

create table if not exists public.user_api_providers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  provider_type text not null check (provider_type in ('gemini', 'openai_compatible')),
  preset text,
  base_url text,
  api_key text not null,
  models jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  priority integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_api_providers_user_idx
  on public.user_api_providers (user_id, priority);

alter table public.user_account_settings enable row level security;
alter table public.user_api_providers enable row level security;

drop policy if exists "account_settings_own" on public.user_account_settings;
create policy "account_settings_own" on public.user_account_settings
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "api_providers_own" on public.user_api_providers;
create policy "api_providers_own" on public.user_api_providers
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.writing_guidelines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  campus_name text not null,
  is_public_template boolean not null default false,
  typography jsonb not null default '{}'::jsonb,
  page_setup jsonb not null default '{}'::jsonb,
  numbering_rules jsonb not null default '{}'::jsonb,
  chapter_templates jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  guideline_id uuid references public.writing_guidelines(id) on delete set null,
  title text not null,
  research_type text not null default 'Skripsi S1',
  method text not null,
  stage text not null default 'proposal' check (stage in ('pra_proposal', 'proposal', 'full')),
  custom_outline jsonb,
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
  created_at timestamptz not null default now()
);

create table if not exists public.project_references (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  file_url text not null,
  extracted_text text,
  metadata jsonb not null default '{}'::jsonb,
  is_verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  chapter_number integer not null check (chapter_number between 1 and 6),
  title text not null,
  subchapters jsonb not null default '[]'::jsonb,
  content text not null default '',
  is_locked boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (project_id, chapter_number)
);

alter table public.chapters
  drop constraint if exists chapters_chapter_number_check;
alter table public.chapters
  add constraint chapters_chapter_number_check check (chapter_number between 1 and 6);

create or replace function public.set_chapter_lock_by_stage()
returns trigger
language plpgsql
as $$
declare
  proj_stage text;
begin
  select stage into proj_stage from public.projects where id = new.project_id;
  if proj_stage = 'proposal' and new.chapter_number in (4, 5) then
    new.is_locked := true;
  elsif proj_stage = 'pra_proposal' and new.chapter_number > 1 then
    new.is_locked := true;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_set_chapter_lock on public.chapters;
create trigger trg_set_chapter_lock
before insert on public.chapters
for each row
execute function public.set_chapter_lock_by_stage();

alter table public.writing_guidelines enable row level security;
alter table public.projects enable row level security;
alter table public.project_references enable row level security;
alter table public.chapters enable row level security;

drop policy if exists "guidelines_select" on public.writing_guidelines;
create policy "guidelines_select" on public.writing_guidelines
for select using (is_public_template = true or auth.uid() = user_id);

drop policy if exists "guidelines_insert" on public.writing_guidelines;
create policy "guidelines_insert" on public.writing_guidelines
for insert with check (auth.uid() = user_id and is_public_template = false);

drop policy if exists "guidelines_update" on public.writing_guidelines;
create policy "guidelines_update" on public.writing_guidelines
for update using (auth.uid() = user_id);

drop policy if exists "guidelines_delete" on public.writing_guidelines;
create policy "guidelines_delete" on public.writing_guidelines
for delete using (auth.uid() = user_id);

drop policy if exists "projects_all" on public.projects;
create policy "projects_all" on public.projects
for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "references_all" on public.project_references;
create policy "references_all" on public.project_references
for all using (
  exists (
    select 1 from public.projects p
    where p.id = project_references.project_id and p.user_id = auth.uid()
  )
) with check (
  exists (
    select 1 from public.projects p
    where p.id = project_references.project_id and p.user_id = auth.uid()
  )
);

drop policy if exists "chapters_all" on public.chapters;
create policy "chapters_all" on public.chapters
for all using (
  exists (
    select 1 from public.projects p
    where p.id = chapters.project_id and p.user_id = auth.uid()
  )
) with check (
  exists (
    select 1 from public.projects p
    where p.id = chapters.project_id and p.user_id = auth.uid()
  )
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'campus-logos',
  'campus-logos',
  true,
  2097152,
  array['image/png', 'image/jpeg']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'reference-docs',
  'reference-docs',
  false,
  15728640,
  array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "campus_logos_public_read" on storage.objects;
create policy "campus_logos_public_read" on storage.objects
for select using (bucket_id = 'campus-logos');

drop policy if exists "campus_logos_auth_insert" on storage.objects;
create policy "campus_logos_auth_insert" on storage.objects
for insert with check (bucket_id = 'campus-logos' and auth.role() = 'authenticated');

drop policy if exists "campus_logos_auth_update" on storage.objects;
create policy "campus_logos_auth_update" on storage.objects
for update using (bucket_id = 'campus-logos' and auth.uid() = owner);

drop policy if exists "campus_logos_auth_delete" on storage.objects;
create policy "campus_logos_auth_delete" on storage.objects
for delete using (bucket_id = 'campus-logos' and auth.uid() = owner);

drop policy if exists "reference_docs_user_select" on storage.objects;
create policy "reference_docs_user_select" on storage.objects
for select using (bucket_id = 'reference-docs' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "reference_docs_user_insert" on storage.objects;
create policy "reference_docs_user_insert" on storage.objects
for insert with check (bucket_id = 'reference-docs' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "reference_docs_user_update" on storage.objects;
create policy "reference_docs_user_update" on storage.objects
for update using (bucket_id = 'reference-docs' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "reference_docs_user_delete" on storage.objects;
create policy "reference_docs_user_delete" on storage.objects
for delete using (bucket_id = 'reference-docs' and (storage.foldername(name))[1] = auth.uid()::text);

insert into public.writing_guidelines (
  user_id,
  campus_name,
  is_public_template,
  typography,
  page_setup,
  numbering_rules,
  chapter_templates
)
select
  null,
  'Pedoman Standar Nasional',
  true,
  '{"font_family":"Times New Roman","body_size":12,"heading_size":14,"line_spacing":1.5,"paragraph_spacing":6,"text_align":"justify","bold_headings":true,"italic_foreign":true}'::jsonb,
  '{"paper_size":"A4","margin_top":4,"margin_bottom":3,"margin_left":4,"margin_right":3,"first_line_indent":1.27}'::jsonb,
  '{"front_matter_format":"lower_roman","front_matter_position":"bottom_center","body_format":"decimal","body_position":"top_right","chapter_first_page_position":"bottom_center","heading_hierarchy":"decimal","auto_lists":["Daftar Isi","Daftar Tabel","Daftar Gambar"]}'::jsonb,
  '{"1":{"title":"PENDAHULUAN","subchapters":["1.1 Latar Belakang","1.2 Rumusan Masalah","1.3 Tujuan Penelitian","1.4 Manfaat Penelitian","1.5 Sistematika Penulisan"]},"2":{"title":"TINJAUAN PUSTAKA","subchapters":["2.1 Landasan Teori","2.2 Penelitian Terdahulu","2.3 Kerangka Pemikiran","2.4 Hipotesis Penelitian"]},"3":{"title":"METODE PENELITIAN","subchapters":["3.1 Jenis dan Pendekatan Penelitian","3.2 Lokasi dan Waktu Penelitian","3.3 Populasi dan Sampel","3.4 Teknik Pengumpulan Data","3.5 Teknik Analisis Data"]},"4":{"title":"HASIL DAN PEMBAHASAN","subchapters":["4.1 Gambaran Umum Objek Penelitian","4.2 Penyajian Data","4.3 Analisis Data","4.4 Pembahasan"]},"5":{"title":"PENUTUP","subchapters":["5.1 Kesimpulan","5.2 Saran"]}}'::jsonb
where not exists (
  select 1 from public.writing_guidelines where campus_name = 'Pedoman Standar Nasional' and is_public_template = true
);

insert into public.writing_guidelines (
  user_id,
  campus_name,
  is_public_template,
  typography,
  page_setup,
  numbering_rules,
  chapter_templates
)
select
  null,
  'Universitas Islam Riau',
  true,
  '{"font_family":"Times New Roman","body_size":12,"heading_size":14,"line_spacing":1.5,"paragraph_spacing":6,"text_align":"justify","bold_headings":true,"italic_foreign":true}'::jsonb,
  '{"paper_size":"A4","margin_top":4,"margin_bottom":3,"margin_left":4,"margin_right":3,"first_line_indent":1.27}'::jsonb,
  '{"front_matter_format":"lower_roman","front_matter_position":"bottom_center","body_format":"decimal","body_position":"top_right","chapter_first_page_position":"bottom_center","heading_hierarchy":"decimal","auto_lists":["Daftar Isi","Daftar Tabel","Daftar Gambar"]}'::jsonb,
  '{"1":{"title":"PENDAHULUAN","subchapters":["1.1 Latar Belakang Masalah","1.2 Identifikasi Masalah","1.3 Batasan Masalah","1.4 Rumusan Masalah","1.5 Tujuan dan Manfaat Penelitian","1.6 Sistematika Penulisan"]},"2":{"title":"TINJAUAN PUSTAKA","subchapters":["2.1 Tinjauan Teori","2.2 Studi Relevan","2.3 Kerangka Pikir","2.4 Hipotesis"]},"3":{"title":"METODE PENELITIAN","subchapters":["3.1 Desain Penelitian","3.2 Lokasi dan Waktu Penelitian","3.3 Objek dan Subjek Penelitian","3.4 Jenis dan Sumber Data","3.5 Teknik Pengumpulan Data","3.6 Teknik Analisis Data"]},"4":{"title":"HASIL PENELITIAN DAN PEMBAHASAN","subchapters":["4.1 Gambaran Umum Lokasi Penelitian","4.2 Hasil Penelitian","4.3 Pembahasan"]},"5":{"title":"KESIMPULAN DAN SARAN","subchapters":["5.1 Kesimpulan","5.2 Saran"]}}'::jsonb
where not exists (
  select 1 from public.writing_guidelines where campus_name = 'Universitas Islam Riau' and is_public_template = true
);
