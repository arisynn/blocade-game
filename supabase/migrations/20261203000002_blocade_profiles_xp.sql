-- Blocade player profiles, Telegram identity sync, XP progression, and Global Leaderboard
create table if not exists public.blocade_profiles (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  telegram_id bigint unique,
  display_name text not null default 'Player' check (char_length(display_name) between 1 and 32),
  username text,
  avatar_url text,
  xp integer not null default 0 check (xp >= 0),
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  matches_played integer not null default 0 check (matches_played >= 0),
  streak integer not null default 0 check (streak >= 0),
  best_streak integer not null default 0 check (best_streak >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_blocade_profiles_user_id
  on public.blocade_profiles (user_id);

create index if not exists idx_blocade_profiles_leaderboard
  on public.blocade_profiles (xp desc, wins desc, updated_at asc);

alter table public.blocade_profiles enable row level security;

grant select on public.blocade_profiles to anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'blocade_profiles'
      and policyname = 'Public can read blocade leaderboard profiles'
  ) then
    create policy "Public can read blocade leaderboard profiles"
      on public.blocade_profiles
      for select
      to anon, authenticated
      using (true);
  end if;
end $$;

create or replace function public.upsert_blocade_profile(
  p_display_name text,
  p_telegram_id bigint default null,
  p_username text default null,
  p_avatar_url text default null
)
returns public.blocade_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := left(coalesce(nullif(btrim(p_display_name), ''), 'Player'), 32);
  v_user text := left(nullif(btrim(p_username), ''), 32);
  v_avatar text := left(nullif(btrim(p_avatar_url), ''), 512);
  v_row public.blocade_profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_telegram_id is not null then
    select * into v_row
    from public.blocade_profiles
    where telegram_id = p_telegram_id
    limit 1;

    if found then
      update public.blocade_profiles
      set user_id = v_uid,
          display_name = v_name,
          username = coalesce(v_user, username),
          avatar_url = coalesce(v_avatar, avatar_url),
          updated_at = now()
      where id = v_row.id
      returning * into v_row;

      return v_row;
    end if;
  end if;

  select * into v_row
  from public.blocade_profiles
  where user_id = v_uid
  order by telegram_id is not null desc, xp desc, id asc
  limit 1;

  if found then
    update public.blocade_profiles
    set telegram_id = coalesce(p_telegram_id, telegram_id),
        display_name = v_name,
        username = coalesce(v_user, username),
        avatar_url = coalesce(v_avatar, avatar_url),
        updated_at = now()
    where id = v_row.id
    returning * into v_row;

    return v_row;
  end if;

  insert into public.blocade_profiles (user_id, telegram_id, display_name, username, avatar_url)
  values (v_uid, p_telegram_id, v_name, v_user, v_avatar)
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.record_blocade_match_result(
  p_mode text,
  p_opponent text,
  p_won boolean,
  p_display_name text,
  p_telegram_id bigint default null,
  p_username text default null,
  p_avatar_url text default null
)
returns table (
  xp_delta integer,
  profile jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.blocade_profiles;
  v_base_xp integer := 0;
  v_streak integer := 0;
  v_streak_bonus integer := 0;
  v_total_xp integer := 0;
begin
  v_profile := public.upsert_blocade_profile(p_display_name, p_telegram_id, p_username, p_avatar_url);

  if p_mode = 'online' then
    v_base_xp := case when p_won then 120 else 30 end;
  elsif p_mode = 'ai' then
    if p_opponent = 'grandmaster' then
      v_base_xp := case when p_won then 100 else 20 end;
    elsif p_opponent = 'tactician' then
      v_base_xp := case when p_won then 75 else 15 end;
    else
      v_base_xp := case when p_won then 35 else 10 end;
    end if;
  else
    return query select 0, to_jsonb(v_profile);
    return;
  end if;

  if p_won then
    v_streak := v_profile.streak + 1;
    v_streak_bonus := case when v_streak >= 2 then least(60, (v_streak - 1) * 15) else 0 end;
  else
    v_streak := 0;
    v_streak_bonus := 0;
  end if;

  v_total_xp := v_base_xp + v_streak_bonus;

  update public.blocade_profiles
  set xp = xp + v_total_xp,
      wins = wins + (case when p_won then 1 else 0 end),
      losses = losses + (case when p_won then 0 else 1 end),
      matches_played = matches_played + 1,
      streak = v_streak,
      best_streak = greatest(best_streak, v_streak),
      updated_at = now()
  where id = v_profile.id
  returning * into v_profile;

  return query select v_total_xp, to_jsonb(v_profile);
end;
$$;

grant execute on function public.upsert_blocade_profile(text, bigint, text, text) to authenticated;
grant execute on function public.record_blocade_match_result(text, text, boolean, text, bigint, text, text) to authenticated;
