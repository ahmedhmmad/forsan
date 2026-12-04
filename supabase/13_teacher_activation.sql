begin;

create table if not exists public.teacher_account_activation (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code_hash bytea not null
);
alter table public.teacher_account_activation enable row level security;
revoke all on public.teacher_account_activation from public, anon, authenticated;

drop function if exists public.create_teacher_account(text, text, text);
create or replace function public.create_teacher_account(p_login text, p_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  login text := lower(trim(coalesce(p_login, '')));
  teacher_name text := trim(coalesce(p_name, ''));
  internal_email text;
  account_id uuid := gen_random_uuid();
  activation_code text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  if public.my_role() is distinct from 'superadmin' then
    raise insufficient_privilege;
  end if;
  if login !~ '^[a-z0-9]([a-z0-9_.-]{0,62}[a-z0-9])?$' or position('..' in login) > 0
     or length(teacher_name) not between 1 and 160 then
    raise exception 'Invalid teacher account fields' using errcode = '22023';
  end if;
  internal_email := login || '@ahmedhmmad.github.io';

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000', account_id, 'authenticated', 'authenticated',
    internal_email, extensions.crypt(encode(extensions.gen_random_bytes(32), 'hex'), extensions.gen_salt('bf', 12)), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
    '', '', '', ''
  );

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
  values (gen_random_uuid(), account_id, account_id::text,
    jsonb_build_object('sub', account_id::text, 'email', internal_email, 'email_verified', true),
    'email', now(), now());

  insert into public.profiles (id, display_name, role)
  values (account_id, teacher_name, 'pending')
  on conflict (id) do update set display_name = excluded.display_name;

  insert into public.teacher_account_activation(user_id, code_hash)
    values (account_id, extensions.digest(activation_code, 'sha256'));
  return activation_code;
end;
$$;

create or replace function public.activate_teacher_account(p_login text, p_temporary_password text, p_code text, p_password text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  account_id uuid;
  numeric_password text := translate(coalesce(p_password, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
begin
  if p_temporary_password is distinct from '123456' or coalesce(p_code, '') !~ '^[0-9a-f]{32}$' then
    raise exception 'Invalid teacher activation' using errcode = '22023';
  end if;
  if octet_length(coalesce(p_password, '')) not between 1 and 72
     or numeric_password = '123456'
     or numeric_password ~ '^[0-9]{1,3}$'
     or numeric_password ~ '^([0-9]{1,3})\1+$'
     or position(numeric_password in '01234567890123456789') > 0
     or position(numeric_password in '98765432109876543210') > 0 then
    raise exception 'Invalid permanent password' using errcode = '22023';
  end if;

  select a.user_id into account_id
  from public.teacher_account_activation a
  join auth.users u on u.id = a.user_id
  join public.profiles p on p.id = a.user_id
  where u.email = p_login || '@ahmedhmmad.github.io' and p.role = 'pending'
    and a.code_hash = extensions.digest(p_code, 'sha256')
  for update of a, p;

  if account_id is null then
    raise exception 'Invalid teacher activation' using errcode = '22023';
  end if;

  update auth.users
    set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 12)), updated_at = now()
    where id = account_id;
  update public.profiles set role = 'teacher' where id = account_id;
  delete from public.teacher_account_activation where user_id = account_id;
end;
$$;

revoke all on function public.create_teacher_account(text, text) from public, anon, authenticated;
grant execute on function public.create_teacher_account(text, text) to authenticated;
revoke all on function public.activate_teacher_account(text, text, text, text) from public, anon, authenticated;
grant execute on function public.activate_teacher_account(text, text, text, text) to anon, authenticated;
commit;
