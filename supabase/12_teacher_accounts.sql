begin;
create extension if not exists pgcrypto with schema extensions;

create or replace function public.create_teacher_account(p_login text, p_name text, p_password text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  login text := lower(trim(coalesce(p_login, '')));
  teacher_name text := trim(coalesce(p_name, ''));
  internal_email text;
  account_id uuid := gen_random_uuid();
begin
  if public.my_role() is distinct from 'superadmin' then
    raise insufficient_privilege;
  end if;
  if login !~ '^[a-z0-9]([a-z0-9_.-]{0,62}[a-z0-9])?$' or position('..' in login) > 0
     or length(teacher_name) not between 1 and 160
     or octet_length(coalesce(p_password, '')) not between 12 and 72 then
    raise exception 'Invalid teacher account fields' using errcode = '22023';
  end if;
  internal_email := login || '@ahmedhmmad.github.io';

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000', account_id, 'authenticated', 'authenticated',
    internal_email, extensions.crypt(p_password, extensions.gen_salt('bf', 12)), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
    '', '', '', ''
  );

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
  values (gen_random_uuid(), account_id, account_id::text,
    jsonb_build_object('sub', account_id::text, 'email', internal_email, 'email_verified', true),
    'email', now(), now());

  insert into public.profiles (id, display_name, role)
  values (account_id, teacher_name, 'teacher')
  on conflict (id) do update set display_name = excluded.display_name, role = excluded.role;
end;
$$;

revoke all on function public.create_teacher_account(text, text, text) from public, anon, authenticated;
grant execute on function public.create_teacher_account(text, text, text) to authenticated;
commit;
