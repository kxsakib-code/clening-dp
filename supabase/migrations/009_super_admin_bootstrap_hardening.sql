-- ============================================================================
-- Migration 009: Initial Super Admin Bootstrap Hardening
-- Enforces verified email, optional server-expected email matching, exclusive
-- table locking against race conditions, and strict auth.users UUID binding.
-- ============================================================================

drop function if exists public.initialize_first_super_admin(uuid);

create or replace function public.initialize_first_super_admin(
  p_uid uuid,
  p_expected_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid;
  v_email text;
  v_email_confirmed_at timestamptz;
  v_expected text := lower(trim(coalesce(p_expected_email, '')));
begin
  if p_uid is null then
    raise exception 'Target Supabase Auth user UUID is required.';
  end if;

  lock table public.admins in exclusive mode;

  if exists (select 1 from public.admins) then
    raise exception 'Initial super admin has already been provisioned.';
  end if;

  select
    u.id,
    lower(trim(coalesce(u.email, ''))),
    u.email_confirmed_at
  into
    v_uid,
    v_email,
    v_email_confirmed_at
  from auth.users u
  where u.id = p_uid;

  if v_uid is null or v_email = '' then
    raise exception 'Target Supabase Auth user % does not exist or has no email.', p_uid;
  end if;

  if v_email_confirmed_at is null then
    raise exception 'Initial super admin bootstrap requires a verified email address.';
  end if;

  if v_expected <> '' and v_email <> v_expected then
    raise exception 'Authenticated account email is not authorized for initial super admin bootstrap.';
  end if;

  insert into public.admins (uid, email, role, created_at, updated_at)
  values (v_uid, v_email, 'super_admin', now(), now());

  return jsonb_build_object(
    'ok', true,
    'uid', v_uid,
    'email', v_email,
    'role', 'super_admin'
  );
end;
$$;

revoke all on function public.initialize_first_super_admin(uuid, text) from public, anon, authenticated;
grant execute on function public.initialize_first_super_admin(uuid, text) to service_role;
