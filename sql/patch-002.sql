-- ===== patch 002: Arabic-aware search + on-site AI helpers (no API keys) =====

-- normalisation: tashkeel, alef variants, ta marbuta, ya/alef maqsura, hamza carriers
create or replace function public.ar_norm(txt text)
returns text language sql immutable as $$
  select btrim(
    regexp_replace(
      translate(
        regexp_replace(lower(coalesce(txt, '')), '[\u064B-\u065F\u0670\u0640]', '', 'g'),
        'أإآٱةۀىئؤ', 'ااااااهييو'
      ),
      '\s+', ' ', 'g'
    )
  )
$$;

create or replace function public.ar_video_norm(p_title text, p_desc text, p_tags text[])
returns text language sql immutable as $$
  select public.ar_norm(coalesce(p_title, '') || ' ' || coalesce(p_desc, '') || ' ' || coalesce(array_to_string(p_tags, ' '), ''))
$$;

create index if not exists videos_norm_trgm on public.videos
  using gin (public.ar_video_norm(title, description, tags) gin_trgm_ops);

-- search pool: the client does BM25 + synonyms + fuzzy matching on top of this
create or replace function public.search_pool(p_limit int default 300)
returns table (
  id uuid, owner uuid, title text, description text, tags text[], thumbnail_path text,
  duration_seconds numeric, views bigint, likes int, comments_count int, published_at timestamptz,
  is_short boolean, category text, channel_name text, channel_username text
) language sql stable security definer set search_path = public as $$
  select v.id, v.owner, v.title, v.description, v.tags, v.thumbnail_path, v.duration_seconds,
         v.views, v.likes, v.comments_count, v.published_at, v.is_short, v.category,
         p.display_name, p.username
    from public.videos v
    left join public.profiles p on p.id = v.owner
   where v.visibility = 'public'
   order by v.published_at desc
   limit greatest(p_limit, 1);
$$;

-- improved server search (used as a fallback and by anything server-side)
create or replace function public.search_videos(
  p_q text default '', p_sort text default 'relevance', p_duration text default 'any',
  p_period text default 'any', p_limit int default 24, p_offset int default 0
) returns table (
  id uuid, owner uuid, title text, description text, thumbnail_path text, duration_seconds numeric,
  views bigint, likes int, published_at timestamptz, is_short boolean, rank numeric
) language sql stable security definer set search_path = public as $$
with q as (select public.ar_norm(nullif(btrim(coalesce(p_q,'')), '')) as term),
base as (
  select v.*,
    case when (select term from q) is null or (select term from q) = '' then 0
         else (case when public.ar_norm(v.title) like '%' || (select term from q) || '%' then 3 else 0 end
             + case when public.ar_norm(array_to_string(v.tags,' ')) like '%' || (select term from q) || '%' then 2 else 0 end
             + case when public.ar_norm(v.description) like '%' || (select term from q) || '%' then 1 else 0 end)
    end as rank,
    coalesce((select count(*) from public.watch_events e where e.video_id = v.id and e.event in ('view','progress','complete')),0) as signals
  from public.videos v
  where v.visibility = 'public'
    and ((select term from q) is null or (select term from q) = ''
         or public.ar_video_norm(v.title, v.description, v.tags) like '%' || (select term from q) || '%')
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

-- ---------- automatic comment moderation heuristics ----------
create or replace function public.comment_is_spam(txt text)
returns boolean language sql immutable as $$
  select
    -- two or more links
    coalesce((select count(*) from regexp_matches(coalesce(txt,''), 'https?://|www\.|t\.me/|wa\.me/', 'g')), 0) >= 2
    -- same character repeated 7+ times (حروف ممدودة / ضغط على الزرار)
    or coalesce((select count(*) from regexp_matches(coalesce(txt,''), '(.)\1{6,}', 'g')), 0) > 0
    -- classic spam vocabulary
    or public.ar_norm(txt) ~ '\m(قرض|قروض|ربح سريع|استثمار مضمون|عمل من البيت|اشترك في قناتي|زوروا قناتي|خصم خاص|كازينو|مراهنات|تداول|كريبتو|كسب فلوس|رقم واتساب|تواصل واتساب|casino|loan|crypto|forex|follow me|subscribe to my)\M'
    -- walls of text or pure emoji noise
    or char_length(coalesce(txt,'')) > 1200
    or coalesce((select count(*) from regexp_matches(coalesce(txt,''), '[\U0001F300-\U0001FAFF]', 'g')), 0) > 12
$$;

create or replace function public.set_comment_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare review boolean := false; banned boolean := false; is_owner boolean := false; spam boolean := false;
begin
  select coalesce((p.prefs->>'comment_review')::boolean, false), (v.owner = new.user_id)
    into review, is_owner
    from public.videos v join public.profiles p on p.id = v.owner
   where v.id = new.video_id;

  select exists (
    select 1 from public.comment_bans b join public.videos v on v.owner = b.channel_id
     where v.id = new.video_id and b.user_id = new.user_id
  ) into banned;

  spam := public.comment_is_spam(new.body);

  if banned and not is_owner then new.status := 'hidden';
  elsif (review or spam) and not is_owner then new.status := 'pending';
  end if;
  return new;
end $$;

drop trigger if exists trg_comment_status on public.comments;
create trigger trg_comment_status before insert on public.comments
for each row execute function public.set_comment_status();
