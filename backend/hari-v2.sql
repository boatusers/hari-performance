-- HARI V2; apply only to a separately approved isolated Supabase project.
-- Existing HARI objects/data are not read, mutated, or dropped by this installer.
begin;
create schema hari_private;
revoke all on schema hari_private from public, anon, authenticated;
grant usage on schema hari_private to authenticated;

create table public.hari_studios (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$'),
  name text not null check (char_length(btrim(name)) between 2 and 100),
  color text not null default '#C23A4B' check (color ~ '^#[[:xdigit:]]{6}$'),
  logo_url text check (char_length(logo_url) <= 500 and logo_url ~ '^https://[^[:space:]]+$')
);
create table public.hari_members (
  studio_id uuid not null references public.hari_studios(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('trainer','client')),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  created_at timestamptz not null default now(),
  primary key (studio_id,user_id)
);
create index hari_member_user_idx on public.hari_members(user_id,studio_id);

create table public.hari_sessions (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  studio_id uuid not null references public.hari_studios(id),
  title text not null check (char_length(btrim(title)) between 2 and 100),
  starts_at timestamptz not null,
  duration_minutes integer not null default 60 check (duration_minutes between 5 and 480),
  capacity integer not null check (capacity between 1 and 100),
  kind text not null check (kind in ('individual','group')),
  cancelled_at timestamptz,
  unique (studio_id,id),
  check (kind <> 'individual' or capacity = 1)
);
create index hari_sessions_studio_time_idx on public.hari_sessions(studio_id,starts_at,id);
create table public.hari_bookings (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  studio_id uuid not null,
  session_id uuid not null,
  user_id uuid not null,
  status text not null check (status in ('confirmed','waitlisted','cancelled','attended')),
  queue_at timestamptz not null default now(),
  attended_at timestamptz,
  pass_id uuid,
  foreign key (studio_id,session_id) references public.hari_sessions(studio_id,id),
  foreign key (studio_id,user_id) references public.hari_members(studio_id,user_id),
  unique (session_id,user_id),
  check ((status = 'attended') = (attended_at is not null)),
  check (pass_id is null or status = 'attended')
);
create index hari_bookings_queue_idx on public.hari_bookings(studio_id,session_id,status,queue_at,id);
create index hari_bookings_user_idx on public.hari_bookings(studio_id,user_id);
create table public.hari_passes (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  studio_id uuid not null,
  user_id uuid not null,
  total_sessions integer not null check (total_sessions between 1 and 200),
  remaining_sessions integer not null check (remaining_sessions between 0 and total_sessions),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (studio_id,user_id) references public.hari_members(studio_id,user_id),
  unique (studio_id,user_id,id)
);
create index hari_passes_user_idx on public.hari_passes(studio_id,user_id,expires_at,created_at);
alter table public.hari_bookings add constraint hari_booking_pass_owner_fk
  foreign key (studio_id,user_id,pass_id) references public.hari_passes(studio_id,user_id,id);
create table public.hari_templates (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  studio_id uuid not null references public.hari_studios(id),
  title text not null check (char_length(btrim(title)) between 2 and 100),
  exercises jsonb not null default '[]'::jsonb check (jsonb_typeof(exercises) = 'array' and octet_length(exercises::text) <= 10000),
  unique (studio_id,id)
);
create table public.hari_assignments (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  studio_id uuid not null,
  user_id uuid not null,
  template_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key (studio_id,user_id) references public.hari_members(studio_id,user_id),
  foreign key (studio_id,template_id) references public.hari_templates(studio_id,id),
  unique (studio_id,user_id,template_id),
  unique (studio_id,user_id,id)
);
create index hari_assigned_template_idx on public.hari_assignments(studio_id,template_id,user_id);
create table public.hari_workout_logs (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  studio_id uuid not null,
  user_id uuid not null,
  assignment_id uuid,
  sets jsonb not null default '[]'::jsonb check (jsonb_typeof(sets) = 'array' and octet_length(sets::text) <= 10000),
  week_note text default '' check (char_length(week_note) <= 600),
  created_at timestamptz not null default now(),
  foreign key (studio_id,user_id) references public.hari_members(studio_id,user_id),
  foreign key (studio_id,user_id,assignment_id) references public.hari_assignments(studio_id,user_id,id),
  check (assignment_id is not null or char_length(btrim(coalesce(week_note,''))) > 0),
  check (jsonb_array_length(sets) > 0 or char_length(btrim(coalesce(week_note,''))) > 0)
);
create index hari_logs_studio_person_idx on public.hari_workout_logs(studio_id,user_id,created_at desc);
create table public.hari_notices (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  studio_id uuid not null,
  user_id uuid not null,
  message text not null check (char_length(message) between 1 and 400),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  foreign key (studio_id,user_id) references public.hari_members(studio_id,user_id)
);
create index hari_notices_studio_person_idx on public.hari_notices(studio_id,user_id,created_at desc);
create table hari_private.hari_invites (
  token_hash bytea primary key,
  studio_id uuid not null references public.hari_studios(id),
  created_by uuid not null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id),
  foreign key (studio_id,created_by) references public.hari_members(studio_id,user_id)
);
create index hari_invites_studio_expiry_idx on hari_private.hari_invites(studio_id,expires_at);

alter table public.hari_studios enable row level security;
alter table public.hari_members enable row level security;
alter table public.hari_sessions enable row level security;
alter table public.hari_bookings enable row level security;
alter table public.hari_passes enable row level security;
alter table public.hari_templates enable row level security;
alter table public.hari_assignments enable row level security;
alter table public.hari_workout_logs enable row level security;
alter table public.hari_notices enable row level security;
alter table hari_private.hari_invites enable row level security;

-- A private membership lookup avoids a recursive policy on hari_members. Do not
-- expose hari_private in Supabase; only the wrappers in public are Data API RPCs.
create function hari_private.member_role(p_studio uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select m.role from public.hari_members m
  where m.studio_id = p_studio and m.user_id = (select auth.uid())
$$;
revoke execute on function hari_private.member_role(uuid) from public, anon, authenticated;
grant execute on function hari_private.member_role(uuid) to authenticated;

revoke all on table public.hari_studios, public.hari_members, public.hari_sessions, public.hari_bookings,
  public.hari_passes, public.hari_templates, public.hari_assignments, public.hari_workout_logs,
  public.hari_notices, hari_private.hari_invites from public, anon, authenticated;
grant select on table public.hari_studios, public.hari_members, public.hari_sessions, public.hari_bookings,
  public.hari_passes, public.hari_templates, public.hari_assignments, public.hari_workout_logs,
  public.hari_notices to authenticated;
grant update(name,color,logo_url) on public.hari_studios to authenticated;
grant insert(studio_id,title,starts_at,duration_minutes,capacity,kind),
  update(title,starts_at,duration_minutes,capacity,kind) on public.hari_sessions to authenticated;
grant insert(studio_id,user_id,total_sessions,remaining_sessions,expires_at),
  update(total_sessions,remaining_sessions,expires_at) on public.hari_passes to authenticated;
grant insert(studio_id,title,exercises), update(title,exercises) on public.hari_templates to authenticated;
grant insert(studio_id,user_id,template_id) on public.hari_assignments to authenticated;
grant insert(studio_id,user_id,assignment_id,sets,week_note) on public.hari_workout_logs to authenticated;

create policy hari_studios_read on public.hari_studios for select to authenticated
  using (hari_private.member_role(id) is not null);
create policy hari_studios_edit on public.hari_studios for update to authenticated
  using (hari_private.member_role(id) = 'trainer') with check (hari_private.member_role(id) = 'trainer');
create policy hari_members_read on public.hari_members for select to authenticated
  using (user_id = (select auth.uid()) or hari_private.member_role(studio_id) = 'trainer');
create policy hari_sessions_read on public.hari_sessions for select to authenticated
  using (hari_private.member_role(studio_id) is not null);
create policy hari_sessions_create on public.hari_sessions for insert to authenticated
  with check (hari_private.member_role(studio_id) = 'trainer' and cancelled_at is null);
create policy hari_sessions_edit on public.hari_sessions for update to authenticated
  using (hari_private.member_role(studio_id) = 'trainer' and cancelled_at is null)
  with check (hari_private.member_role(studio_id) = 'trainer' and cancelled_at is null);
create policy hari_bookings_read on public.hari_bookings for select to authenticated
  using ((user_id = (select auth.uid()) and hari_private.member_role(studio_id) is not null)
    or hari_private.member_role(studio_id) = 'trainer');
create policy hari_passes_read on public.hari_passes for select to authenticated
  using ((user_id = (select auth.uid()) and hari_private.member_role(studio_id) is not null)
    or hari_private.member_role(studio_id) = 'trainer');
create policy hari_passes_create on public.hari_passes for insert to authenticated
  with check (hari_private.member_role(studio_id) = 'trainer' and exists (
    select 1 from public.hari_members m where m.studio_id = hari_passes.studio_id and m.user_id = hari_passes.user_id and m.role = 'client'));
create policy hari_passes_edit on public.hari_passes for update to authenticated
  using (hari_private.member_role(studio_id) = 'trainer')
  with check (hari_private.member_role(studio_id) = 'trainer');
create policy hari_assignments_read on public.hari_assignments for select to authenticated
  using ((user_id = (select auth.uid()) and hari_private.member_role(studio_id) is not null)
    or hari_private.member_role(studio_id) = 'trainer');
create policy hari_assignments_create on public.hari_assignments for insert to authenticated
  with check (hari_private.member_role(studio_id) = 'trainer' and exists (
    select 1 from public.hari_members m where m.studio_id = hari_assignments.studio_id and m.user_id = hari_assignments.user_id and m.role = 'client'));
create policy hari_templates_read on public.hari_templates for select to authenticated
  using (hari_private.member_role(studio_id) = 'trainer' or exists (
    select 1 from public.hari_assignments a where a.studio_id = hari_templates.studio_id and a.template_id = hari_templates.id and a.user_id = (select auth.uid())));
create policy hari_templates_create on public.hari_templates for insert to authenticated
  with check (hari_private.member_role(studio_id) = 'trainer');
create policy hari_templates_edit on public.hari_templates for update to authenticated
  using (hari_private.member_role(studio_id) = 'trainer')
  with check (hari_private.member_role(studio_id) = 'trainer');
create policy hari_logs_read on public.hari_workout_logs for select to authenticated
  using ((user_id = (select auth.uid()) and hari_private.member_role(studio_id) = 'client')
    or hari_private.member_role(studio_id) = 'trainer');
create policy hari_logs_create on public.hari_workout_logs for insert to authenticated
  with check (user_id = (select auth.uid()) and hari_private.member_role(studio_id) = 'client');
create policy hari_notices_read on public.hari_notices for select to authenticated
  using (user_id = (select auth.uid()) and hari_private.member_role(studio_id) is not null);

-- If a trainer edits capacity directly, never invalidate seats already confirmed.
-- Book/cancel/attendance use the same parent session lock.
create function hari_private.guard_session_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.capacity < old.capacity and new.capacity < (
    select count(*) from public.hari_bookings b where b.session_id = old.id and b.status in ('confirmed','attended')
  ) then raise exception 'capacity_below_existing_bookings' using errcode = '22023'; end if;
  return new;
end $$;
revoke execute on function hari_private.guard_session_update() from public, anon, authenticated;
create trigger hari_session_capacity_guard before update of capacity on public.hari_sessions
for each row execute function hari_private.guard_session_update();

-- Private implementation routines bind every protected action to auth.uid().
-- Public Data API stubs below stay SECURITY INVOKER.
create function hari_private.promote_waitlist(p_session_id uuid, p_studio_id uuid, p_limit integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_promoted integer;
begin
  if p_limit <= 0 then return 0; end if;
  with next_up as (
    select b.id
    from public.hari_bookings b
    where b.studio_id = p_studio_id and b.session_id = p_session_id and b.status = 'waitlisted'
    order by b.queue_at, b.id
    limit p_limit
  ), promoted as (
    update public.hari_bookings b set status = 'confirmed'
    from next_up n where b.id = n.id
    returning b.studio_id,b.user_id
  )
  insert into public.hari_notices(studio_id,user_id,message)
  select p.studio_id,p.user_id,'Se ha liberado una plaza. Tu reserva está confirmada.' from promoted p;
  get diagnostics v_promoted = row_count;
  return v_promoted;
end $$;

create function hari_private.after_capacity_increase() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_free integer;
begin
  if new.capacity > old.capacity and new.cancelled_at is null and new.starts_at > now() then
    select new.capacity - count(*) into v_free from public.hari_bookings b
    where b.studio_id = new.studio_id and b.session_id = new.id and b.status in ('confirmed','attended');
    perform hari_private.promote_waitlist(new.id,new.studio_id,v_free);
  end if;
  return new;
end $$;
create trigger hari_session_promotes_after_capacity_change after update of capacity on public.hari_sessions
for each row execute function hari_private.after_capacity_increase();

create function hari_private.book(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  s public.hari_sessions%rowtype;
  b public.hari_bookings%rowtype;
  v_free integer;
  v_state text;
begin
  select * into s from public.hari_sessions x
    where x.id = p_session_id and hari_private.member_role(x.studio_id) = 'client'
    for update;
  if not found then raise exception 'not_available' using errcode = 'P0002'; end if;
  if s.cancelled_at is not null or s.starts_at <= now() then
    raise exception 'session_closed' using errcode = '22023';
  end if;
  select * into b from public.hari_bookings x where x.session_id=s.id and x.user_id=v_user;
  if found and b.status <> 'cancelled' then
    return jsonb_build_object('id',b.id,'status',b.status);
  end if;
  select s.capacity-count(*) into v_free from public.hari_bookings x
    where x.session_id=s.id and x.status in ('confirmed','attended');
  v_free := v_free - hari_private.promote_waitlist(s.id,s.studio_id,v_free);
  v_state := case when v_free > 0 then 'confirmed' else 'waitlisted' end;
  insert into public.hari_bookings(studio_id,session_id,user_id,status,queue_at)
    values (s.studio_id,s.id,v_user,v_state,clock_timestamp())
  on conflict (session_id,user_id) do update set status=excluded.status,queue_at=excluded.queue_at
    returning * into b;
  return jsonb_build_object('id',b.id,'status',b.status);
end $$;

create function hari_private.cancel(p_booking_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  s public.hari_sessions%rowtype;
  b public.hari_bookings%rowtype;
  v_free integer;
begin
  -- Parent-before-child order is the same in attendance and session cancellation.
  select x.* into s from public.hari_sessions x
    join public.hari_bookings y on y.session_id=x.id and y.studio_id=x.studio_id
    where y.id=p_booking_id and (hari_private.member_role(x.studio_id)='trainer'
      or (y.user_id=v_user and hari_private.member_role(x.studio_id)='client'))
    for update of x;
  if not found then raise exception 'not_available' using errcode='P0002'; end if;
  select * into b from public.hari_bookings x where x.id=p_booking_id for update;
  if b.status='cancelled' then return jsonb_build_object('id',b.id,'status',b.status); end if;
  if b.status='attended' then raise exception 'already_attended' using errcode='22023'; end if;
  update public.hari_bookings x set status='cancelled' where x.id=b.id;
  if b.status='confirmed' and s.cancelled_at is null and s.starts_at>now() then
    select s.capacity-count(*) into v_free from public.hari_bookings x
      where x.session_id=s.id and x.status in ('confirmed','attended');
    perform hari_private.promote_waitlist(s.id,s.studio_id,v_free);
  end if;
  return jsonb_build_object('id',b.id,'status','cancelled');
end $$;

create function hari_private.attend(p_booking_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.hari_sessions%rowtype;
  b public.hari_bookings%rowtype;
  p public.hari_passes%rowtype;
begin
  select x.* into s from public.hari_sessions x
    join public.hari_bookings y on y.session_id=x.id and y.studio_id=x.studio_id
    where y.id=p_booking_id and hari_private.member_role(x.studio_id)='trainer'
    for update of x;
  if not found then raise exception 'not_available' using errcode='P0002'; end if;
  select * into b from public.hari_bookings x where x.id=p_booking_id for update;
  if b.status='attended' then
    if b.pass_id is not null then
      select * into p from public.hari_passes x where x.id=b.pass_id;
    end if;
    return jsonb_build_object('id',b.id,'status','attended','pass_consumed',b.pass_id is not null,
      'remaining_sessions',p.remaining_sessions,'already_applied',true);
  end if;
  if b.status <> 'confirmed' or s.cancelled_at is not null then
    raise exception 'not_confirmed' using errcode='22023';
  end if;
  select * into p from public.hari_passes x
    where x.studio_id=b.studio_id and x.user_id=b.user_id and x.remaining_sessions>0
      and (x.expires_at is null or x.expires_at >= s.starts_at)
    order by x.expires_at nulls last,x.created_at,x.id limit 1 for update;
  if found then
    update public.hari_passes x set remaining_sessions=x.remaining_sessions-1
      where x.id=p.id returning * into p;
  end if;
  update public.hari_bookings x set status='attended',attended_at=now(),pass_id=p.id
    where x.id=b.id;
  return jsonb_build_object('id',b.id,'status','attended','pass_consumed',p.id is not null,
    'remaining_sessions',p.remaining_sessions,'already_applied',false);
end $$;

create function hari_private.cancel_session(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.hari_sessions%rowtype;
  v_affected integer;
begin
  select * into s from public.hari_sessions x
    where x.id=p_session_id and hari_private.member_role(x.studio_id)='trainer' for update;
  if not found then raise exception 'not_available' using errcode='P0002'; end if;
  if s.cancelled_at is not null then return jsonb_build_object('id',s.id,'status','cancelled','affected',0); end if;
  if s.starts_at <= now() or exists (
    select 1 from public.hari_bookings b where b.session_id=s.id and b.status='attended'
  ) then raise exception 'session_cannot_be_cancelled' using errcode='22023'; end if;
  update public.hari_sessions x set cancelled_at=now() where x.id=s.id;
  with affected as (
    update public.hari_bookings b set status='cancelled'
      where b.session_id=s.id and b.status in ('confirmed','waitlisted')
      returning b.studio_id,b.user_id
  )
  insert into public.hari_notices(studio_id,user_id,message)
  select a.studio_id,a.user_id,'El entrenador ha cancelado una de tus sesiones.' from affected a;
  get diagnostics v_affected = row_count;
  return jsonb_build_object('id',s.id,'status','cancelled','affected',v_affected);
end $$;

create function hari_private.create_invite(p_studio_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_token text;
  v_expires timestamptz;
begin
  if hari_private.member_role(p_studio_id) is distinct from 'trainer' then
    raise exception 'not_available' using errcode='P0002';
  end if;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text,'-','');
  v_expires := now()+interval '48 hours';
  insert into hari_private.hari_invites(token_hash,studio_id,created_by,expires_at)
    values (sha256(convert_to(v_token,'UTF8')),p_studio_id,v_user,v_expires);
  return jsonb_build_object('token',v_token,'expires_at',v_expires);
end $$;

create function hari_private.accept_invite(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_studio uuid;
  v_role text;
begin
  if v_user is null or p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'invite_unavailable' using errcode='P0002';
  end if;
  update hari_private.hari_invites i set accepted_at=now(),accepted_by=v_user
    where i.token_hash=sha256(convert_to(p_token,'UTF8'))
      and i.accepted_at is null and i.expires_at>now()
      and exists (select 1 from public.hari_members m
        where m.studio_id=i.studio_id and m.user_id=i.created_by and m.role='trainer')
    returning i.studio_id into v_studio;
  if not found then raise exception 'invite_unavailable' using errcode='P0002'; end if;
  insert into public.hari_members(studio_id,user_id,role,display_name)
    values (v_studio,v_user,'client','Alumno')
    on conflict (studio_id,user_id) do nothing;
  select m.role into v_role from public.hari_members m where m.studio_id=v_studio and m.user_id=v_user;
  return jsonb_build_object('studio_id',v_studio,'role',v_role);
end $$;

create function hari_private.read_notice(p_notice_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.hari_notices n set read_at=coalesce(n.read_at,now())
    where n.id=p_notice_id and n.user_id=auth.uid() and hari_private.member_role(n.studio_id) is not null;
  return found;
end $$;
create function hari_private.set_display_name(p_studio_id uuid,p_display_name text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_display_name is null or char_length(btrim(p_display_name)) not between 1 and 80 then
    raise exception 'invalid_display_name' using errcode='22023';
  end if;
  update public.hari_members m set display_name=btrim(p_display_name)
    where m.studio_id=p_studio_id and m.user_id=auth.uid();
  return found;
end $$;

revoke execute on function
  hari_private.promote_waitlist(uuid,uuid,integer), hari_private.after_capacity_increase(),
  hari_private.book(uuid), hari_private.cancel(uuid), hari_private.attend(uuid), hari_private.cancel_session(uuid),
  hari_private.create_invite(uuid), hari_private.accept_invite(text), hari_private.read_notice(uuid),
  hari_private.set_display_name(uuid,text) from public, anon, authenticated;
grant execute on function
  hari_private.book(uuid), hari_private.cancel(uuid), hari_private.attend(uuid), hari_private.cancel_session(uuid),
  hari_private.create_invite(uuid), hari_private.accept_invite(text), hari_private.read_notice(uuid),
  hari_private.set_display_name(uuid,text) to authenticated;

create function public.hari_book(p_session_id uuid) returns jsonb
language sql security invoker set search_path='' as $$select hari_private.book(p_session_id)$$;
create function public.hari_cancel(p_booking_id uuid) returns jsonb
language sql security invoker set search_path='' as $$select hari_private.cancel(p_booking_id)$$;
create function public.hari_attend(p_booking_id uuid) returns jsonb
language sql security invoker set search_path='' as $$select hari_private.attend(p_booking_id)$$;
create function public.hari_cancel_session(p_session_id uuid) returns jsonb
language sql security invoker set search_path='' as $$select hari_private.cancel_session(p_session_id)$$;
create function public.hari_create_invite(p_studio_id uuid) returns jsonb
language sql security invoker set search_path='' as $$select hari_private.create_invite(p_studio_id)$$;
create function public.hari_accept_invite(p_token text) returns jsonb
language sql security invoker set search_path='' as $$select hari_private.accept_invite(p_token)$$;
create function public.hari_read_notice(p_notice_id uuid) returns boolean
language sql security invoker set search_path='' as $$select hari_private.read_notice(p_notice_id)$$;
create function public.hari_set_display_name(p_studio_id uuid,p_display_name text) returns boolean
language sql security invoker set search_path='' as $$select hari_private.set_display_name(p_studio_id,p_display_name)$$;

revoke execute on function
  public.hari_book(uuid), public.hari_cancel(uuid), public.hari_attend(uuid), public.hari_cancel_session(uuid),
  public.hari_create_invite(uuid), public.hari_accept_invite(text), public.hari_read_notice(uuid),
  public.hari_set_display_name(uuid,text) from public, anon, authenticated;
grant execute on function
  public.hari_book(uuid), public.hari_cancel(uuid), public.hari_attend(uuid), public.hari_cancel_session(uuid),
  public.hari_create_invite(uuid), public.hari_accept_invite(text), public.hari_read_notice(uuid),
  public.hari_set_display_name(uuid,text) to authenticated;

commit;
