begin;

create or replace function public.issue_worker_password(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  worker public.teachers;
  secret constant text := '123456';
  initial_role text;
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  select * into strict worker from public.teachers where id=p_id for update;
  if not worker.active or worker.account_id is null or exists (
    select 1 from public.profiles where id=worker.account_id and role='superadmin'
  ) then raise insufficient_privilege; end if;

  delete from public.teacher_account_activation where user_id=worker.account_id returning target_role into initial_role;
  if initial_role='teacher' then
    update public.profiles set role='teacher' where id=worker.account_id and role='pending';
  end if;
  update public.teachers set password_change_required=true where id=p_id;
  update auth.users set encrypted_password=extensions.crypt(secret,extensions.gen_salt('bf',12)), updated_at=now()
    where id=worker.account_id;
  delete from auth.sessions where user_id=worker.account_id;
  return secret;
end;
$$;

commit;
