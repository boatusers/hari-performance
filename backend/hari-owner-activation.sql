-- Isolated HARI project only. The operator seeds the first owner's email separately.
begin;
create table hari_private.hari_owner_setup (
  studio_id uuid primary key references public.hari_studios(id),
  owner_email text not null unique check (owner_email=lower(btrim(owner_email)) and char_length(owner_email) between 4 and 254),
  consumed_at timestamptz,
  consumed_by uuid references auth.users(id),
  check ((consumed_at is null)=(consumed_by is null))
);
alter table hari_private.hari_owner_setup enable row level security;
revoke all on hari_private.hari_owner_setup from public,anon,authenticated;

create function hari_private.claim_owner() returns boolean
language plpgsql security definer set search_path=''
as $$
declare
  candidate uuid := auth.uid();
  confirmed_email text;
  setup hari_private.hari_owner_setup%rowtype;
begin
  if candidate is null then return false; end if;
  select lower(btrim(u.email)) into confirmed_email from auth.users u
    where u.id=candidate and u.email_confirmed_at is not null;
  if confirmed_email is null then return false; end if;
  select * into setup from hari_private.hari_owner_setup
    where owner_email=confirmed_email for update;
  if not found then return false; end if;
  if setup.consumed_at is not null then return setup.consumed_by=candidate; end if;
  if exists(select from public.hari_members where studio_id=setup.studio_id and role='trainer') then
    return false;
  end if;
  insert into public.hari_members (studio_id,user_id,role,display_name)
    values (setup.studio_id,candidate,'trainer','Titular del estudio')
    on conflict(studio_id,user_id) do update set role='trainer';
  update hari_private.hari_owner_setup set consumed_at=now(),consumed_by=candidate
    where studio_id=setup.studio_id;
  return true;
end;
$$;
revoke all on function hari_private.claim_owner() from public,anon,authenticated;
grant execute on function hari_private.claim_owner() to authenticated;
create function public.hari_claim_owner() returns boolean
language sql security invoker set search_path=''
as $$ select hari_private.claim_owner(); $$;
revoke all on function public.hari_claim_owner() from public,anon,authenticated;
grant execute on function public.hari_claim_owner() to authenticated;
commit;
