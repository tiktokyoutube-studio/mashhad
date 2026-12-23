-- ===== patch 004: YouTube embeds as a content source =====
alter table public.videos add column if not exists source text not null default 'upload';
alter table public.videos add column if not exists youtube_id text;
alter table public.videos add column if not exists external_channel text;
do $$ begin
  alter table public.videos alter column storage_path drop not null;
exception when others then null; end $$;
do $$ begin
  alter table public.videos add constraint videos_source_chk check (source in ('upload','youtube'));
exception when duplicate_object then null; end $$;
create index if not exists videos_source_idx on public.videos(source);

-- home feed with source info
drop function if exists public.home_feed(int, int, boolean);
create or replace function public.home_feed(p_limit int default 24, p_offset int default 0, p_short boolean default false)
returns table (
  id uuid, owner uuid, title text, description text, tags text[], thumbnail_path text,
  duration_seconds numeric, views bigint, likes int, comments_count int, published_at timestamptz,
  is_short boolean, visibility text, score numeric, source text, youtube_id text
) language sql stable security definer set search_path = public as $$
with w as (
  select
    max(value) filter (where key='interest')      as interest,
    max(value) filter (where key='quality')       as quality,
    max(value) filter (where key='freshness')     as freshness,
    max(value) filter (where key='explore')       as explore,
    max(value) filter (where key='seen_penalty')  as seen_penalty,
    max(value) filter (where key='skip_penalty')  as skip_penalty,
    max(value) filter (where key='half_life_days') as half_life,
    max(value) filter (where key='max_per_channel') as max_per_channel
  from public.algo_weights
),
me as (select auth.uid() as uid),
tag_aff as (
  select tag, sum(weight) as score from (
    select unnest(v.tags) as tag,
           case e.event when 'complete' then 3.0 when 'progress' then 0.6 when 'skip' then -0.8 else 0 end as weight
      from public.watch_events e join public.videos v on v.id = e.video_id
     where e.user_id = (select uid from me) and e.created_at > now() - interval '60 days'
    union all
    select unnest(v.tags), 2.0 from public.video_likes l join public.videos v on v.id = l.video_id
     where l.user_id = (select uid from me) and l.value = 1
    union all
    select unnest(v.tags), 1.2 from public.subscriptions s join public.videos v on v.owner = s.channel_id
     where s.subscriber_id = (select uid from me)
  ) s group by 1
),
chan_aff as (
  select channel_id, sum(score) as score from (
    select s.channel_id, 2.0 as score from public.subscriptions s where s.subscriber_id = (select uid from me)
    union all
    select v.owner, 1.0 from public.watch_events e join public.videos v on v.id = e.video_id
     where e.user_id = (select uid from me) and e.event = 'complete' group by 1
  ) c group by 1
),
cand as (
  select v.*,
    coalesce((select sum(ta.score) from unnest(v.tags) tg join tag_aff ta on ta.tag = tg), 0) as tag_score,
    coalesce((select ca.score from chan_aff ca where ca.channel_id = v.owner), 0) as chan_score,
    coalesce(vs.completion_rate, 0) as comp,
    coalesce(vs.avg_pct, 0) as avg_pct,
    coalesce(vs.skip_rate, 0) as skip_rate,
    exists (select 1 from public.watch_history h where h.user_id = (select uid from me) and h.video_id = v.id) as seen,
    greatest(extract(epoch from (now() - v.published_at)) / 86400.0, 0) as age_days
  from public.videos v
  left join public.video_stats vs on vs.video_id = v.id
  where v.visibility = 'public' and v.is_short = p_short
),
scored as (
  select c.*,
    ( w.interest  * (c.tag_score * 1.4 + c.chan_score * 1.1)
    + w.quality   * (c.comp * 8 + c.avg_pct * 4 + least(c.views, 5000) / 5000.0 * 2 + least(c.likes, 100) / 100.0)
    + w.freshness * 6 * exp(-ln(2) * c.age_days / greatest(coalesce(w.half_life, 7), 0.5))
    + w.explore   * 5 * (case when c.views < 30 then 1 else 0 end)
    - w.seen_penalty * (case when c.seen then 1 else 0 end)
    - w.skip_penalty * c.skip_rate * 6
    + random() * 0.8
    ) as score
  from cand c cross join w
),
diverse as (
  select s.*, row_number() over (partition by s.owner order by s.score desc) as rn
  from scored s
)
select id, owner, title, description, tags, thumbnail_path, duration_seconds, views, likes,
       comments_count, published_at, is_short, visibility, score, source, youtube_id
from diverse
where rn <= greatest((select max_per_channel from w)::int, 1)
order by score desc
limit greatest(p_limit, 1) offset greatest(p_offset, 0);
$$;

-- related with source info
drop function if exists public.related_for(uuid, int);
create or replace function public.related_for(p_video uuid, p_limit int default 12)
returns table (
  id uuid, owner uuid, title text, thumbnail_path text, duration_seconds numeric,
  views bigint, published_at timestamptz, is_short boolean, score numeric, source text, youtube_id text
) language plpgsql security definer set search_path = public as $$
declare last_upd timestamptz;
begin
  select max(updated_at) into last_upd from public.video_relations where video_id = p_video;
  if last_upd is null or last_upd < now() - interval '1 hour' then
    perform public.refresh_relations(p_video);
  end if;
  return query
    select v.id, v.owner, v.title, v.thumbnail_path, v.duration_seconds, v.views, v.published_at, v.is_short,
           (r.score + random() * 0.3)::numeric, v.source, v.youtube_id
      from public.video_relations r join public.videos v on v.id = r.related_id
     where r.video_id = p_video and v.visibility = 'public'
     order by r.score desc
     limit greatest(p_limit, 1);
end $$;

-- search pool with source info
drop function if exists public.search_pool(int);
create or replace function public.search_pool(p_limit int default 300)
returns table (
  id uuid, owner uuid, title text, description text, tags text[], thumbnail_path text,
  duration_seconds numeric, views bigint, likes int, comments_count int, published_at timestamptz,
  is_short boolean, category text, channel_name text, channel_username text, source text, youtube_id text
) language sql stable security definer set search_path = public as $$
  select v.id, v.owner, v.title, v.description, v.tags, v.thumbnail_path, v.duration_seconds,
         v.views, v.likes, v.comments_count, v.published_at, v.is_short, v.category,
         p.display_name, p.username, v.source, v.youtube_id
    from public.videos v
    left join public.profiles p on p.id = v.owner
   where v.visibility = 'public'
   order by v.published_at desc
   limit greatest(p_limit, 1);
$$;

-- studio overview with source
drop function if exists public.studio_overview(int);
create or replace function public.studio_overview(p_days int default 28)
returns table (
  video_id uuid, title text, visibility text, views bigint, likes int, comments_count int,
  completion_rate numeric, skip_rate numeric, avg_seconds numeric, published_at timestamptz,
  downloads bigint, allow_downloads boolean, source text, youtube_id text
) language sql stable security definer set search_path = public as $$
  select v.id, v.title, v.visibility, v.views, v.likes, v.comments_count,
         coalesce(vs.completion_rate,0), coalesce(vs.skip_rate,0), coalesce(vs.avg_seconds,0), v.published_at,
         v.downloads, v.allow_downloads, v.source, v.youtube_id
  from public.videos v
  left join public.video_stats vs on vs.video_id = v.id
  where v.owner = auth.uid()
  order by v.published_at desc;
$$;
