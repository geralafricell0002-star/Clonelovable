-- Forja — esquema da base de dados (uso pessoal)
-- Cola este ficheiro inteiro no Supabase: SQL Editor → New query → Run.

create extension if not exists "pgcrypto";

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  template text not null default 'vite-react-ts',
  github_repo text,
  github_branch text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  path text not null,
  content text not null default '',
  updated_at timestamptz not null default now(),
  unique (project_id, path)
);

create table if not exists public.project_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  number int not null,
  label text not null default '',
  files jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists project_versions_project_idx on public.project_versions(project_id, number desc);

create table if not exists public.agent_runs (
  id uuid primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  prompt text not null,
  images jsonb,
  mode text not null,
  effort text,
  provider_id text,
  provider_name text,
  model text,
  status text not null,
  step int not null default 0,
  rounds_cap int not null default 16,
  tokens_in int not null default 0,
  tokens_out int not null default 0,
  error text,
  summary text,
  messages jsonb not null default '[]'::jsonb,
  events jsonb not null default '[]'::jsonb,
  changed_files jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists agent_runs_project_idx on public.agent_runs(project_id, created_at);

create table if not exists public.ai_providers (
  id text primary key,
  name text not null,
  kind text not null default 'openai_compat',
  base_url text not null,
  api_key text not null default '',
  default_model text not null default '',
  models jsonb not null default '[]'::jsonb,
  preset text,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  id text primary key,
  data jsonb not null default '{}'::jsonb
);

-- Segurança mínima (uso pessoal): só utilizadores autenticados acedem.
do $$
declare t text;
begin
  foreach t in array array['projects','project_files','project_versions','agent_runs','ai_providers','app_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "autenticados" on public.%I', t);
    execute format('create policy "autenticados" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- Atualização: coluna preset (para quem já tinha criado as tabelas)
alter table public.ai_providers add column if not exists preset text;
alter table public.agent_runs add column if not exists effort text;
alter table public.projects add column if not exists github_sha text;
alter table public.projects add column if not exists github_synced_at timestamptz;
alter table public.projects add column if not exists supabase_ref text;
alter table public.projects add column if not exists supabase_name text;
alter table public.projects add column if not exists supabase_url text;
alter table public.projects add column if not exists supabase_anon_key text;
