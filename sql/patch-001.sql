-- ===== patch 001 =====
create or replace function public.channel_stats(p_channel uuid)
returns table (videos int, views bigint, subscribers int, joined timestamptz)
language sql stable security definer set search_path = public as $$
  select
    (select count(*)::int from public.videos v where v.owner = p_channel and v.visibility = 'public'),
    (select coalesce(sum(v.views),0)::bigint from public.videos v where v.owner = p_channel and v.visibility = 'public'),
    (select count(*)::int from public.subscriptions s where s.channel_id = p_channel),
    (select p.created_at from public.profiles p where p.id = p_channel);
$$;

-- comment moderation + bans applied on insert
create or replace function public.set_comment_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare review boolean := false; banned boolean := false; is_owner boolean := false;
begin
  select coalesce((p.prefs->>'comment_review')::boolean, false), (v.owner = new.user_id)
    into review, is_owner
    from public.videos v join public.profiles p on p.id = v.owner
   where v.id = new.video_id;

  select exists (
    select 1 from public.comment_bans b join public.videos v on v.owner = b.channel_id
     where v.id = new.video_id and b.user_id = new.user_id
  ) into banned;

  if banned and not is_owner then new.status := 'hidden';
  elsif review and not is_owner then new.status := 'pending';
  end if;
  return new;
end $$;
drop trigger if exists trg_comment_status on public.comments;
create trigger trg_comment_status before insert on public.comments
for each row execute function public.set_comment_status();

-- allow any video mime type (size limit still enforced)
update storage.buckets set allowed_mime_types = null where id = 'videos';
update storage.buckets set allowed_mime_types = null where id = 'media';

-- video_stats: also refresh on view so viewers count shows early
create or replace function public.trg_refresh_stats_view()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.refresh_video_stats(new.video_id);
  return null;
end $$;
drop trigger if exists trg_we_stats_view on public.watch_events;
create trigger trg_we_stats_view after insert on public.watch_events
for each row when (new.event = 'view')
execute function public.trg_refresh_stats_view();
