-- Grounding opsional per provider Gemini (default false).
-- Hanya Gemini yang boleh mengaktifkan; non-Gemini dipaksa false di aplikasi.

alter table public.user_api_providers
  add column if not exists enable_grounding boolean not null default false;
