-- Migration: Add structured Research Blueprint column to public.projects
alter table public.projects
  add column if not exists research_blueprint jsonb;
