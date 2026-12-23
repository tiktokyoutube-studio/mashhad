alter table public.videos drop constraint if exists videos_source_chk;
alter table public.videos add constraint videos_source_chk check (source in ('upload','youtube','archive'));
alter table public.videos add column if not exists archive_id text;
alter table public.videos add column if not exists embed_file text;
alter table public.videos add column if not exists quality text;
create unique index if not exists videos_archive_uniq on public.videos(archive_id) where archive_id is not null;

create table if not exists public.import_jobs (
  id bigserial primary key,
  kind text not null default 'archive',
  status text not null default 'running',
  query text,
  total_target int not null default 0,
  inserted int not null default 0,
  rejected int not null default 0,
  reject_reasons jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  note text
);
alter table public.import_jobs enable row level security;
drop policy if exists import_jobs_admin on public.import_jobs;
create policy import_jobs_admin on public.import_jobs for select using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin)
);
