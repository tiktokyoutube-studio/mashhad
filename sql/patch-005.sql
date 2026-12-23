alter table public.videos add column if not exists license text;
alter table public.videos add column if not exists source_url text;
alter table public.videos add column if not exists open_source boolean not null default false;
create index if not exists videos_open_source_idx on public.videos(open_source, published_at desc);

drop function if exists public.search_pool(int);
create or replace function public.search_pool(p_limit int default 300)
returns table (
  id uuid, owner uuid, title text, description text, tags text[], thumbnail_path text,
  duration_seconds numeric, views bigint, likes int, comments_count int, published_at timestamptz,
  is_short boolean, category text, channel_name text, channel_username text, source text, youtube_id text,
  open_source boolean, license text, source_url text
) language sql stable security definer set search_path = public as $$
  select v.id, v.owner, v.title, v.description, v.tags, v.thumbnail_path, v.duration_seconds,
         v.views, v.likes, v.comments_count, v.published_at, v.is_short, v.category,
         p.display_name, p.username, v.source, v.youtube_id, v.open_source, v.license, v.source_url
    from public.videos v
    left join public.profiles p on p.id = v.owner
   where v.visibility = 'public'
   order by v.published_at desc
   limit greatest(p_limit, 1);
$$;

create or replace function public.open_source_videos(p_limit int default 60, p_offset int default 0)
returns table (
  id uuid, owner uuid, title text, description text, tags text[], thumbnail_path text,
  duration_seconds numeric, views bigint, likes int, comments_count int, published_at timestamptz,
  is_short boolean, category text, license text, source_url text, channel_name text, channel_username text
) language sql stable security definer set search_path = public as $$
  select v.id, v.owner, v.title, v.description, v.tags, v.thumbnail_path, v.duration_seconds,
         v.views, v.likes, v.comments_count, v.published_at, v.is_short, v.category,
         v.license, v.source_url, p.display_name, p.username
    from public.videos v
    left join public.profiles p on p.id = v.owner
   where v.visibility = 'public' and v.open_source = true
   order by v.published_at desc
   limit greatest(p_limit, 1) offset greatest(p_offset, 0);
$$;
