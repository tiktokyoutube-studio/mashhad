-- ===== patch 003: downloads =====
alter table public.videos add column if not exists allow_downloads boolean not null default true;
alter table public.videos add column if not exists downloads bigint not null default 0;

create table if not exists public.download_log (
  id bigserial primary key,
  video_id uuid not null references public.videos(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  anon_session text,
  created_at timestamptz not null default now()
);
create index if not exists download_log_video_idx on public.download_log(video_id, created_at desc);
alter table public.download_log enable row level security;

create or replace function public.record_download(p_video uuid, p_session text default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); allowed boolean; recent int;
begin
  select allow_downloads into allowed from public.videos where id = p_video;
  if allowed is null or allowed = false then return false; end if;

  -- one counted download per viewer per video every 12 hours
  select count(*) into recent from public.download_log
   where video_id = p_video and created_at > now() - interval '12 hours'
     and ((me is not null and user_id = me) or (me is null and anon_session = p_session));
  if recent > 0 then return false; end if;

  insert into public.download_log(video_id, user_id, anon_session) values (p_video, me, p_session);
  update public.videos set downloads = downloads + 1 where id = p_video;
  return true;
end $$;

drop function if exists public.studio_overview(int);
create or replace function public.studio_overview(p_days int default 28)
returns table (
  video_id uuid, title text, visibility text, views bigint, likes int, comments_count int,
  completion_rate numeric, skip_rate numeric, avg_seconds numeric, published_at timestamptz,
  downloads bigint, allow_downloads boolean
) language sql stable security definer set search_path = public as $$
  select v.id, v.title, v.visibility, v.views, v.likes, v.comments_count,
         coalesce(vs.completion_rate,0), coalesce(vs.skip_rate,0), coalesce(vs.avg_seconds,0), v.published_at,
         v.downloads, v.allow_downloads
  from public.videos v
  left join public.video_stats vs on vs.video_id = v.id
  where v.owner = auth.uid()
  order by v.published_at desc;
$$;
