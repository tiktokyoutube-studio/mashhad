-- ============================================================
--  مشهد (Mashhad) — video platform schema
--  Supabase project: nltldaaqokckithcxecp
-- ============================================================

create extension if not exists pg_trgm;

-- ---------- helpers ----------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- profiles (= channels) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (username ~ '^[a-zA-Z0-9_\u0621-\u064A]{3,30}$'),
  display_name text not null default '',
  avatar_url text,
  banner_url text,
  bio text default '',
  links jsonb not null default '[]'::jsonb,
  theme text not null default 'dark' check (theme in ('dark','light')),
  playback jsonb not null default '{"speed":1,"autoplay":true,"quality":"auto"}'::jsonb,
  prefs jsonb not null default '{"notify_comments":true,"notify_subs":true,"comment_review":false}'::jsonb,
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (true);
drop policy if exists profiles_ins on public.profiles;
create policy profiles_ins on public.profiles for insert with check (auth.uid() = id);
drop policy if exists profiles_upd on public.profiles;
create policy profiles_upd on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
drop trigger if exists trg_profiles_touch on public.profiles;
create trigger trg_profiles_touch before update on public.profiles
for each row execute function public.touch_updated_at();

-- ---------- videos ----------
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '',
  tags text[] not null default '{}',
  category text,
  visibility text not null default 'public' check (visibility in ('public','unlisted','private')),
  storage_path text not null,
  thumbnail_path text,
  duration_seconds numeric not null default 0,
  size_bytes bigint not null default 0,
  mime_type text not null default 'video/mp4',
  width int default 0,
  height int default 0,
  is_short boolean not null default false,
  allow_comments boolean not null default true,
  views bigint not null default 0,
  likes int not null default 0,
  dislikes int not null default 0,
  comments_count int not null default 0,
  created_at timestamptz not null default now(),
  published_at timestamptz not null default now()
);
create index if not exists videos_owner_idx on public.videos(owner, published_at desc);
create index if not exists videos_feed_idx on public.videos(visibility, is_short, published_at desc);
create index if not exists videos_tags_idx on public.videos using gin(tags);
create index if not exists videos_title_trgm on public.videos using gin (title gin_trgm_ops);
create index if not exists videos_desc_trgm on public.videos using gin (description gin_trgm_ops);

alter table public.videos enable row level security;
drop policy if exists videos_read on public.videos;
create policy videos_read on public.videos for select
  using (visibility in ('public','unlisted') or owner = auth.uid());
drop policy if exists videos_ins on public.videos;
create policy videos_ins on public.videos for insert with check (owner = auth.uid());
drop policy if exists videos_upd on public.videos;
create policy videos_upd on public.videos for update using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists videos_del on public.videos;
create policy videos_del on public.videos for delete using (owner = auth.uid());

-- ---------- likes ----------
create table if not exists public.video_likes (
  video_id uuid not null references public.videos(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  value smallint not null check (value in (-1,1)),
  created_at timestamptz not null default now(),
  primary key (video_id, user_id)
);
alter table public.video_likes enable row level security;
drop policy if exists likes_read on public.video_likes;
create policy likes_read on public.video_likes for select using (true);
drop policy if exists likes_write on public.video_likes;
create policy likes_write on public.video_likes for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- subscriptions ----------
create table if not exists public.subscriptions (
  channel_id uuid not null references public.profiles(id) on delete cascade,
  subscriber_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (channel_id, subscriber_id),
  check (channel_id <> subscriber_id)
);
alter table public.subscriptions enable row level security;
drop policy if exists subs_read on public.subscriptions;
create policy subs_read on public.subscriptions for select using (true);
drop policy if exists subs_write on public.subscriptions;
create policy subs_write on public.subscriptions for all using (subscriber_id = auth.uid()) with check (subscriber_id = auth.uid());

-- ---------- comments ----------
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.comments(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  status text not null default 'published' check (status in ('published','pending','hidden')),
  likes int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists comments_video_idx on public.comments(video_id, created_at desc);

alter table public.comments enable row level security;
drop policy if exists comments_read on public.comments;
create policy comments_read on public.comments for select using (
  status = 'published'
  or user_id = auth.uid()
  or exists (select 1 from public.videos v where v.id = video_id and v.owner = auth.uid())
);
drop policy if exists comments_ins on public.comments;
create policy comments_ins on public.comments for insert with check (user_id = auth.uid());
drop policy if exists comments_upd on public.comments;
create policy comments_upd on public.comments for update using (
  user_id = auth.uid()
  or exists (select 1 from public.videos v where v.id = video_id and v.owner = auth.uid())
);
drop policy if exists comments_del on public.comments;
create policy comments_del on public.comments for delete using (
  user_id = auth.uid()
  or exists (select 1 from public.videos v where v.id = video_id and v.owner = auth.uid())
);

create table if not exists public.comment_bans (
  channel_id uuid not null references public.profiles(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);
alter table public.comment_bans enable row level security;
drop policy if exists bans_owner on public.comment_bans;
create policy bans_owner on public.comment_bans for all using (channel_id = auth.uid()) with check (channel_id = auth.uid());

-- ---------- playlists ----------
create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text default '',
  kind text not null default 'custom' check (kind in ('custom','watch_later','liked','saved')),
  visibility text not null default 'private' check (visibility in ('public','unlisted','private')),
  created_at timestamptz not null default now()
);
alter table public.playlists enable row level security;
drop policy if exists playlists_read on public.playlists;
create policy playlists_read on public.playlists for select using (visibility in ('public','unlisted') or owner = auth.uid());
drop policy if exists playlists_write on public.playlists;
create policy playlists_write on public.playlists for all using (owner = auth.uid()) with check (owner = auth.uid());

create table if not exists public.playlist_items (
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  position int not null default 0,
  added_at timestamptz not null default now(),
  primary key (playlist_id, video_id)
);
alter table public.playlist_items enable row level security;
drop policy if exists pli_read on public.playlist_items;
create policy pli_read on public.playlist_items for select using (
  exists (select 1 from public.playlists p where p.id = playlist_id and (p.visibility in ('public','unlisted') or p.owner = auth.uid()))
);
drop policy if exists pli_write on public.playlist_items;
create policy pli_write on public.playlist_items for all using (
  exists (select 1 from public.playlists p where p.id = playlist_id and p.owner = auth.uid())
) with check (
  exists (select 1 from public.playlists p where p.id = playlist_id and p.owner = auth.uid())
);

-- ---------- watch history ----------
create table if not exists public.watch_history (
  user_id uuid not null references public.profiles(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  position_seconds numeric not null default 0,
  watched_seconds numeric not null default 0,
  completed boolean not null default false,
  last_watched_at timestamptz not null default now(),
  primary key (user_id, video_id)
);
alter table public.watch_history enable row level security;
drop policy if exists wh_own on public.watch_history;
create policy wh_own on public.watch_history for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- raw signals ----------
create table if not exists public.watch_events (
  id bigserial primary key,
  user_id uuid references public.profiles(id) on delete cascade,
  anon_session text,
  video_id uuid not null references public.videos(id) on delete cascade,
  event text not null check (event in ('view','progress','complete','skip','share','search','impression')),
  seconds numeric not null default 0,
  position numeric not null default 0,
  source text default 'home',
  created_at timestamptz not null default now()
);
create index if not exists we_video_idx on public.watch_events(video_id, created_at desc);
create index if not exists we_user_idx on public.watch_events(user_id, created_at desc);
create index if not exists we_event_idx on public.watch_events(event, created_at desc);
create index if not exists we_created_idx on public.watch_events(created_at desc);

alter table public.watch_events enable row level security;
drop policy if exists we_ins on public.watch_events;
create policy we_ins on public.watch_events for insert with check (user_id = auth.uid() or user_id is null);
drop policy if exists we_read on public.watch_events;
create policy we_read on public.watch_events for select using (user_id = auth.uid());

-- ---------- aggregate stats per video ----------
create table if not exists public.video_stats (
  video_id uuid primary key references public.videos(id) on delete cascade,
  viewers int not null default 0,
  avg_pct numeric not null default 0,
  completion_rate numeric not null default 0,
  skip_rate numeric not null default 0,
  avg_seconds numeric not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.video_stats enable row level security;
drop policy if exists vs_read on public.video_stats;
create policy vs_read on public.video_stats for select using (true);

create or replace function public.refresh_video_stats(p_video uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.video_stats (video_id, viewers, avg_pct, completion_rate, skip_rate, avg_seconds, updated_at)
  select p_video,
         count(*)::int,
         coalesce(avg(x.max_pct),0),
         coalesce(avg(case when x.max_pct >= 0.9 then 1 else 0 end),0),
         coalesce(avg(case when x.max_pct < 0.1 then 1 else 0 end),0),
         coalesce(avg(x.max_sec),0),
         now()
  from (
    select coalesce(e.user_id::text, e.anon_session, 'anon') as viewer,
           max(case when v.duration_seconds > 0 then least(e.position / v.duration_seconds, 1) else 0 end) as max_pct,
           max(e.seconds) as max_sec
    from public.watch_events e
    join public.videos v on v.id = e.video_id
    where e.video_id = p_video and e.event in ('progress','complete','skip')
    group by 1
  ) x
  on conflict (video_id) do update set
    viewers = excluded.viewers, avg_pct = excluded.avg_pct,
    completion_rate = excluded.completion_rate, skip_rate = excluded.skip_rate,
    avg_seconds = excluded.avg_seconds, updated_at = now();
end $$;

create or replace function public.trg_refresh_stats()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.refresh_video_stats(new.video_id);
  return null;
end $$;
drop trigger if exists trg_we_stats on public.watch_events;
create trigger trg_we_stats after insert on public.watch_events
for each row when (new.event in ('progress','complete','skip'))
execute function public.trg_refresh_stats();

-- ---------- counters ----------
create or replace function public.refresh_like_counts()
returns trigger language plpgsql security definer set search_path = public as $$
declare vid uuid;
begin
  vid := coalesce(new.video_id, old.video_id);
  update public.videos v set
    likes = (select count(*) from public.video_likes where video_id = vid and value = 1),
    dislikes = (select count(*) from public.video_likes where video_id = vid and value = -1)
  where v.id = vid;
  return null;
end $$;
drop trigger if exists trg_like_counts on public.video_likes;
create trigger trg_like_counts after insert or update or delete on public.video_likes
for each row execute function public.refresh_like_counts();

create or replace function public.refresh_comment_count()
returns trigger language plpgsql security definer set search_path = public as $$
declare vid uuid;
begin
  vid := coalesce(new.video_id, old.video_id);
  update public.videos v set
    comments_count = (select count(*) from public.comments where video_id = vid and status = 'published')
  where v.id = vid;
  return null;
end $$;
drop trigger if exists trg_comment_count on public.comments;
create trigger trg_comment_count after insert or update of status or delete on public.comments
for each row execute function public.refresh_comment_count();

-- ---------- notifications ----------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('comment','reply','subscribe','like')),
  actor uuid references public.profiles(id) on delete set null,
  video_id uuid references public.videos(id) on delete cascade,
  comment_id uuid references public.comments(id) on delete cascade,
  body text default '',
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notif_user_idx on public.notifications(user_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists notif_own on public.notifications;
create policy notif_own on public.notifications for select using (user_id = auth.uid());
drop policy if exists notif_upd on public.notifications;
create policy notif_upd on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists notif_del on public.notifications;
create policy notif_del on public.notifications for delete using (user_id = auth.uid());

create or replace function public.notify_on_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare owner uuid; parent_author uuid;
begin
  select v.owner into owner from public.videos v where v.id = new.video_id;
  if new.parent_id is not null then
    select c.user_id into parent_author from public.comments c where c.id = new.parent_id;
    if parent_author is not null and parent_author <> new.user_id then
      insert into public.notifications(user_id, kind, actor, video_id, comment_id, body)
      values (parent_author, 'reply', new.user_id, new.video_id, new.id, left(new.body, 120));
    end if;
  end if;
  if owner is not null and owner <> new.user_id then
    insert into public.notifications(user_id, kind, actor, video_id, comment_id, body)
    values (owner, 'comment', new.user_id, new.video_id, new.id, left(new.body, 120));
  end if;
  return null;
end $$;
drop trigger if exists trg_notify_comment on public.comments;
create trigger trg_notify_comment after insert on public.comments
for each row execute function public.notify_on_comment();

create or replace function public.notify_on_sub()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications(user_id, kind, actor, body)
  values (new.channel_id, 'subscribe', new.subscriber_id, '');
  return null;
end $$;
drop trigger if exists trg_notify_sub on public.subscriptions;
create trigger trg_notify_sub after insert on public.subscriptions
for each row execute function public.notify_on_sub();

-- ---------- algorithm weights (admin tunable) ----------
create table if not exists public.algo_weights (
  key text primary key,
  value numeric not null,
  label_ar text not null,
  hint_ar text default '',
  updated_at timestamptz not null default now()
);
insert into public.algo_weights (key, value, label_ar, hint_ar) values
  ('interest',      1.0, 'وزن الاهتمام', 'مدى ارتباط الفيديو بوسوم وقنوات شاهدها المستخدم قبل كده'),
  ('quality',       1.2, 'وزن الجودة', 'نسبة إكمال المشاهدة + نسبة اللايك + المشاهدات'),
  ('freshness',     0.9, 'وزن الحداثة', 'دفعة للفيديوهات الجديدة بتقل مع الوقت'),
  ('explore',       0.7, 'ميزانية الاستكشاف', 'فرصة ظهور للفيديوهات الجديدة قليلة المشاهدات'),
  ('seen_penalty',  6.0, 'عقوبة المشاهدة السابقة', 'خصم للفيديو اللي المستخدم شافه قبل كده'),
  ('skip_penalty',  1.5, 'عقوبة التخطي', 'خصم للفيديو اللي الناس بتتخطاه بسرعة'),
  ('half_life_days', 7.0, 'عمر نصف الحداثة (أيام)', 'بعد كام يوم تفقد الحداثة نص تأثيرها'),
  ('covisit',       1.0, 'وزن التشارك في المشاهدة', 'المستخدمين اللي شافوا X شافوا Y'),
  ('tag_related',   1.0, 'وزن تشابه الوسوم', 'تشابه الوسوم في الفيديوهات المقترحة'),
  ('max_per_channel', 2, 'حد الفيديوهات لنفس القناة', 'تنويع الصفحة الرئيسية'),
  ('daily_signal_cap', 400, 'حد الإشارات اليومي للحساب', 'مكافحة التلاعب')
on conflict (key) do nothing;
alter table public.algo_weights enable row level security;
drop policy if exists aw_read on public.algo_weights;
create policy aw_read on public.algo_weights for select using (true);
drop policy if exists aw_admin on public.algo_weights;
create policy aw_admin on public.algo_weights for update using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin)
) with check (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin)
);

-- ---------- new user bootstrap ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare uname text; base text;
begin
  base := regexp_replace(coalesce(new.raw_user_meta_data->>'username', split_part(new.email,'@',1)), '[^a-zA-Z0-9_\u0621-\u064A]', '', 'g');
  if char_length(base) < 3 then base := 'user' || substr(new.id::text,1,6); end if;
  uname := left(base, 24);
  while exists (select 1 from public.profiles p where p.username = uname) loop
    uname := left(base, 20) || floor(random()*9000 + 1000)::text;
  end loop;
  insert into public.profiles (id, username, display_name)
  values (new.id, uname, coalesce(nullif(new.raw_user_meta_data->>'display_name',''), uname))
  on conflict (id) do nothing;
  insert into public.playlists (owner, title, kind) values
    (new.id, 'مشاهدة لاحقًا', 'watch_later'),
    (new.id, 'فيديوهات أعجبتني', 'liked'),
    (new.id, 'المحفوظات', 'saved')
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------- record a view (dedup + anti abuse) ----------
create or replace function public.record_view(p_video uuid, p_session text default null, p_source text default 'home')
returns boolean language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  dur numeric; is_pub text; recent int; daily int; cap int;
begin
  select duration_seconds, visibility into dur, is_pub from public.videos where id = p_video;
  if is_pub is null then return false; end if;

  -- one counted view per viewer per video every 6 hours
  select count(*) into recent from public.watch_events
   where video_id = p_video and event = 'view' and created_at > now() - interval '6 hours'
     and ((me is not null and user_id = me) or (me is null and anon_session = p_session));
  if recent > 0 then return false; end if;

  -- daily cap per account
  if me is not null then
    select value::int into cap from public.algo_weights where key = 'daily_signal_cap';
    select count(*) into daily from public.watch_events where user_id = me and created_at > now() - interval '1 day';
    if daily > coalesce(cap, 400) then return false; end if;
  end if;

  insert into public.watch_events(user_id, anon_session, video_id, event, source)
  values (me, p_session, p_video, 'view', coalesce(p_source,'home'));
  update public.videos set views = views + 1 where id = p_video;
  return true;
end $$;

-- ---------- home feed (personalised ranking) ----------
create or replace function public.home_feed(p_limit int default 24, p_offset int default 0, p_short boolean default false)
returns table (
  id uuid, owner uuid, title text, description text, tags text[], thumbnail_path text,
  duration_seconds numeric, views bigint, likes int, comments_count int, published_at timestamptz,
  is_short boolean, visibility text, score numeric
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
       comments_count, published_at, is_short, visibility, score
from diverse
where rn <= greatest((select max_per_channel from w)::int, 1)
order by score desc
limit greatest(p_limit, 1) offset greatest(p_offset, 0);
$$;

-- ---------- related videos (co-visitation + tags, cached) ----------
create table if not exists public.video_relations (
  video_id uuid not null references public.videos(id) on delete cascade,
  related_id uuid not null references public.videos(id) on delete cascade,
  score numeric not null default 0,
  updated_at timestamptz not null default now(),
  primary key (video_id, related_id)
);
alter table public.video_relations enable row level security;
drop policy if exists vr_read on public.video_relations;
create policy vr_read on public.video_relations for select using (true);

create or replace function public.refresh_relations(p_video uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.video_relations where video_id = p_video;
  insert into public.video_relations (video_id, related_id, score, updated_at)
  select p_video, rel, sum(score), now() from (
    -- co-visitation: viewers of p_video who also watched other videos
    select e2.video_id as rel, count(*)::numeric as score
      from public.watch_events e1
      join public.watch_events e2
        on coalesce(e2.user_id::text, e2.anon_session) = coalesce(e1.user_id::text, e1.anon_session)
       and e2.video_id <> p_video and e2.event in ('view','progress','complete')
     where e1.video_id = p_video and e1.event in ('view','progress','complete')
       and e1.created_at > now() - interval '90 days'
     group by 1
    union all
    -- tag similarity
    select v2.id, 0.5 * count(*)::numeric
      from public.videos v1
      join public.videos v2 on v2.id <> v1.id and v2.visibility = 'public' and v2.tags && v1.tags
     where v1.id = p_video
     group by 1
  ) x
  where rel <> p_video
  group by rel
  order by 2 desc
  limit 200;
end $$;

create or replace function public.related_for(p_video uuid, p_limit int default 12)
returns table (
  id uuid, owner uuid, title text, thumbnail_path text, duration_seconds numeric,
  views bigint, published_at timestamptz, is_short boolean, score numeric
) language plpgsql security definer set search_path = public as $$
declare last_upd timestamptz;
begin
  select max(updated_at) into last_upd from public.video_relations where video_id = p_video;
  if last_upd is null or last_upd < now() - interval '1 hour' then
    perform public.refresh_relations(p_video);
  end if;
  return query
    select v.id, v.owner, v.title, v.thumbnail_path, v.duration_seconds, v.views, v.published_at, v.is_short,
           r.score + random() * 0.3
      from public.video_relations r join public.videos v on v.id = r.related_id
     where r.video_id = p_video and v.visibility = 'public'
     order by r.score desc
     limit greatest(p_limit, 1);
end $$;

-- ---------- search ----------
create or replace function public.search_videos(
  p_q text default '', p_sort text default 'relevance', p_duration text default 'any',
  p_period text default 'any', p_limit int default 24, p_offset int default 0
) returns table (
  id uuid, owner uuid, title text, description text, thumbnail_path text, duration_seconds numeric,
  views bigint, likes int, published_at timestamptz, is_short boolean, rank numeric
) language sql stable security definer set search_path = public as $$
with q as (select nullif(btrim(coalesce(p_q,'')), '') as term),
base as (
  select v.*,
    case when (select term from q) is null then 0
         else (case when v.title ilike '%' || (select term from q) || '%' then 3 else 0 end
             + case when array_to_string(v.tags,' ') ilike '%' || (select term from q) || '%' then 2 else 0 end
             + case when v.description ilike '%' || (select term from q) || '%' then 1 else 0 end)
    end as rank,
    coalesce((select count(*) from public.watch_events e where e.video_id = v.id and e.event in ('view','progress','complete')),0) as signals
  from public.videos v
  where v.visibility = 'public'
    and ((select term from q) is null or v.title ilike '%' || (select term from q) || '%'
         or v.description ilike '%' || (select term from q) || '%'
         or array_to_string(v.tags,' ') ilike '%' || (select term from q) || '%')
    and (p_duration = 'any'
         or (p_duration = 'short' and v.duration_seconds < 240)
         or (p_duration = 'medium' and v.duration_seconds >= 240 and v.duration_seconds < 1200)
         or (p_duration = 'long' and v.duration_seconds >= 1200))
    and (p_period = 'any'
         or (p_period = 'day' and v.published_at > now() - interval '1 day')
         or (p_period = 'week' and v.published_at > now() - interval '7 days')
         or (p_period = 'month' and v.published_at > now() - interval '30 days')
         or (p_period = 'year' and v.published_at > now() - interval '365 days'))
)
select id, owner, title, description, thumbnail_path, duration_seconds, views, likes, published_at, is_short,
       (rank * 10 + case when p_sort = 'views' then ln(1 + views) * 2 else 0 end
        + case when p_sort = 'date' then extract(epoch from published_at) / 86400.0 / 1000.0 else 0 end
        + case when p_sort = 'relevance' then ln(1 + signals) else 0 end) as rank
from base
order by
  case when p_sort = 'date' then published_at end desc nulls last,
  case when p_sort = 'views' then views end desc nulls last,
  rank desc
limit greatest(p_limit,1) offset greatest(p_offset,0);
$$;

-- ---------- channel page bundle ----------
create or replace function public.channel_stats(p_channel uuid)
returns table (videos int, views bigint, subscribers int, joined timestamptz)
language sql stable security definer set search_path = public as $$
  select
    (select count(*)::int from public.videos v where v.owner = p_channel and v.visibility = 'public'),
    (select coalesce(sum(views),0)::bigint from public.videos v where v.owner = p_channel and v.visibility = 'public'),
    (select count(*)::int from public.subscriptions s where s.channel_id = p_channel),
    (select created_at from public.profiles p where p.id = p_channel);
$$;

-- ---------- creator studio analytics ----------
create or replace function public.studio_overview(p_days int default 28)
returns table (
  video_id uuid, title text, visibility text, views bigint, likes int, comments_count int,
  completion_rate numeric, skip_rate numeric, avg_seconds numeric, published_at timestamptz
) language sql stable security definer set search_path = public as $$
  select v.id, v.title, v.visibility, v.views, v.likes, v.comments_count,
         coalesce(vs.completion_rate,0), coalesce(vs.skip_rate,0), coalesce(vs.avg_seconds,0), v.published_at
  from public.videos v
  left join public.video_stats vs on vs.video_id = v.id
  where v.owner = auth.uid()
  order by v.published_at desc;
$$;

-- ---------- storage buckets ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos','videos', true, 52428800,
        array['video/mp4','video/webm','video/quicktime','video/x-matroska','video/ogg','video/x-msvideo'])
on conflict (id) do update set public = true, file_size_limit = 52428800;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media','media', true, 5242880, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public = true, file_size_limit = 5242880;

drop policy if exists "media public read" on storage.objects;
create policy "media public read" on storage.objects for select using (bucket_id in ('videos','media'));
drop policy if exists "media owner write" on storage.objects;
create policy "media owner write" on storage.objects for insert to authenticated
  with check (bucket_id in ('videos','media') and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "media owner update" on storage.objects;
create policy "media owner update" on storage.objects for update to authenticated
  using ((storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "media owner delete" on storage.objects;
create policy "media owner delete" on storage.objects for delete to authenticated
  using ((storage.foldername(name))[1] = auth.uid()::text);
