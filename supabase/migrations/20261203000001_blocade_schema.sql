-- Blocade (Quoridor) multiplayer tables
create table if not exists public.blocade_rooms (
  id bigint generated always as identity primary key,
  code text not null unique,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'finished')),
  host_id uuid not null,
  host_name text not null default 'Green' check (char_length(host_name) between 1 and 24),
  guest_id uuid,
  guest_name text check (guest_name is null or char_length(guest_name) between 1 and 24),
  green_row smallint not null default 8 check (green_row between 0 and 8),
  green_col smallint not null default 4 check (green_col between 0 and 8),
  red_row smallint not null default 0 check (red_row between 0 and 8),
  red_col smallint not null default 4 check (red_col between 0 and 8),
  green_walls_left smallint not null default 10 check (green_walls_left between 0 and 10),
  red_walls_left smallint not null default 10 check (red_walls_left between 0 and 10),
  walls jsonb not null default '[]'::jsonb,
  turn text not null default 'green' check (turn in ('green', 'red')),
  winner text check (winner is null or winner in ('green', 'red')),
  move_count integer not null default 0 check (move_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_blocade_rooms_status_created
  on public.blocade_rooms (status, created_at desc);

create index if not exists idx_blocade_rooms_host_id
  on public.blocade_rooms (host_id);

create index if not exists idx_blocade_rooms_guest_id
  on public.blocade_rooms (guest_id);

create table if not exists public.blocade_moves (
  id bigint generated always as identity primary key,
  room_id bigint not null references public.blocade_rooms(id) on delete cascade,
  move_number integer not null check (move_number > 0),
  player text not null check (player in ('green', 'red')),
  action_type text not null check (action_type in ('move', 'wall')),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  unique (room_id, move_number)
);

create index if not exists idx_blocade_moves_room_id
  on public.blocade_moves (room_id, move_number);

create or replace function public.set_blocade_rooms_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_blocade_rooms_updated_at on public.blocade_rooms;
create trigger trg_blocade_rooms_updated_at
  before update on public.blocade_rooms
  for each row
  execute function public.set_blocade_rooms_updated_at();

create or replace function public.guard_blocade_room_players()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.host_id is distinct from old.host_id then
    raise exception 'host_id cannot be changed';
  end if;
  if old.guest_id is not null and new.guest_id is distinct from old.guest_id then
    raise exception 'guest_id cannot be changed once joined';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_blocade_room_players on public.blocade_rooms;
create trigger trg_guard_blocade_room_players
  before update on public.blocade_rooms
  for each row
  execute function public.guard_blocade_room_players();

alter table public.blocade_rooms enable row level security;
alter table public.blocade_moves enable row level security;

grant select, insert, update on public.blocade_rooms to authenticated;
grant select, insert on public.blocade_moves to authenticated;
grant select on public.blocade_rooms to anon;

drop policy if exists "Authenticated users can view blocade rooms" on public.blocade_rooms;
create policy "Authenticated users can view blocade rooms"
  on public.blocade_rooms
  for select
  to authenticated
  using (status in ('waiting', 'playing', 'finished'));

drop policy if exists "Anon can view public lobby and finished matches" on public.blocade_rooms;
create policy "Anon can view public lobby and finished matches"
  on public.blocade_rooms
  for select
  to anon
  using (status in ('waiting', 'finished'));

drop policy if exists "Authenticated users can create a room as host" on public.blocade_rooms;
create policy "Authenticated users can create a room as host"
  on public.blocade_rooms
  for insert
  to authenticated
  with check (
    host_id = (select auth.uid())
    and status = 'waiting'
    and guest_id is null
  );

drop policy if exists "Players can join waiting room or update their match" on public.blocade_rooms;
create policy "Players can join waiting room or update their match"
  on public.blocade_rooms
  for update
  to authenticated
  using (
    (status = 'waiting' and guest_id is null)
    or (select auth.uid()) in (host_id, guest_id)
  )
  with check (
    (select auth.uid()) in (host_id, guest_id)
  );

drop policy if exists "Authenticated users can read match moves" on public.blocade_moves;
create policy "Authenticated users can read match moves"
  on public.blocade_moves
  for select
  to authenticated
  using (true);

drop policy if exists "Room players can record moves" on public.blocade_moves;
create policy "Room players can record moves"
  on public.blocade_moves
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.blocade_rooms r
      where r.id = room_id
        and (select auth.uid()) in (r.host_id, r.guest_id)
    )
  );

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'blocade_rooms'
  ) then
    alter publication supabase_realtime add table public.blocade_rooms;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'blocade_moves'
  ) then
    alter publication supabase_realtime add table public.blocade_moves;
  end if;
end $$;
