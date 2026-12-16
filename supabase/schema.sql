-- PinkPages Shared Cloud Database Schema for Supabase PostgreSQL
-- Run this in Supabase Dashboard -> SQL Editor

create table if not exists public.notebooks (
  id text primary key default 'default',
  title text not null default 'Computer Science & DSA Study Notebook',
  page_order jsonb not null default '[]'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  schema_version integer not null default 1,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pages (
  id text primary key,
  notebook_id text not null default 'default' references public.notebooks(id) on delete cascade,
  type text not null default 'note' check (type in ('toc', 'note')),
  content_html text not null default '<p></p>',
  content_json jsonb,
  plain_text text not null default '',
  headings jsonb not null default '[]'::jsonb,
  drawing_json jsonb,
  style jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

create index if not exists idx_pages_notebook_id on public.pages(notebook_id);

create table if not exists public.toc (
  id text primary key default 'default',
  notebook_id text not null default 'default' references public.notebooks(id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security (RLS)
alter table public.notebooks enable row level security;
alter table public.pages enable row level security;
alter table public.toc enable row level security;

-- Public Read-Only Access (any visitor can view the shared study notebook)
drop policy if exists "Public read notebooks" on public.notebooks;
create policy "Public read notebooks"
  on public.notebooks for select
  to anon, authenticated
  using (true);

drop policy if exists "Public read pages" on public.pages;
create policy "Public read pages"
  on public.pages for select
  to anon, authenticated
  using (true);

drop policy if exists "Public read toc" on public.toc;
create policy "Public read toc"
  on public.toc for select
  to anon, authenticated
  using (true);

-- Note: No INSERT / UPDATE / DELETE policies are granted to anon or authenticated.
-- All writes go exclusively through the `notebook-sync` Edge Function using service_role
-- after verifying the owner PIN / signed owner token.

-- Enable Supabase Realtime for live cross-device synchronization
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notebooks'
  ) then
    alter publication supabase_realtime add table public.notebooks;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pages'
  ) then
    alter publication supabase_realtime add table public.pages;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'toc'
  ) then
    alter publication supabase_realtime add table public.toc;
  end if;
end $$;
