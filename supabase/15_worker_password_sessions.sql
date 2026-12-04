begin;

alter table public.teachers add column if not exists password_change_required boolean not null default false;
update public.teachers w set password_change_required = true
where exists (select 1 from public.teacher_account_activation a where a.user_id=w.account_id);

create or replace function public.worker_session_allowed()
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.teachers w where w.account_id=auth.uid()
      and (not w.active or w.password_change_required or not exists (
        select 1 from auth.sessions s where s.user_id=w.account_id and s.id::text=auth.jwt()->>'session_id'
      ))
  );
$$;
revoke all on function public.worker_session_allowed() from public, anon, authenticated;

create or replace function public.my_role()
returns text language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id=(select auth.uid()) and public.worker_session_allowed();
$$;

create or replace function public.can_manage_records(resource text, editing boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when role='superadmin' then true
      when role in ('pending','parent','student') then false
      when resource='students' then case when editing then students_write else students_read end
      when resource='teachers' then case when editing then teachers_write else teachers_read end
      else false
    end from public.profiles where id=(select auth.uid()) and public.worker_session_allowed()
  ),false);
$$;

create or replace function public.worker_account_state()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when not w.active or not exists (
        select 1 from auth.sessions s where s.user_id=w.account_id and s.id::text=auth.jwt()->>'session_id'
      ) then 'disabled'
      when w.password_change_required then 'password_required'
      else 'ready'
    end from public.teachers w where w.account_id=auth.uid()
  ),'ready');
$$;

create or replace function public.worker_access_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.account_id is not null and new.active is distinct from old.active then
    update auth.users set banned_until=case when new.active then null else now()+interval '100 years' end
      where id=new.account_id;
    delete from auth.sessions where user_id=new.account_id;
  end if;
  return new;
end;
$$;
drop trigger if exists forsan_worker_access_changed on public.teachers;
create trigger forsan_worker_access_changed after update of active on public.teachers
for each row execute function public.worker_access_changed();
revoke all on function public.worker_access_changed() from public, anon, authenticated;

create or replace function public.issue_worker_password(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  worker public.teachers;
  secret text := encode(extensions.gen_random_bytes(12),'hex');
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

alter function public.save_worker(uuid,text,text,text,text,text,boolean,text) rename to save_worker_record;
revoke all on function public.save_worker_record(uuid,text,text,text,text,text,boolean,text) from public, anon, authenticated;
revoke all on function public.create_teacher_account(text,text) from public, anon, authenticated;
revoke all on function public.activate_teacher_account(text,text,text,text) from public, anon, authenticated;

create function public.save_worker(
  p_id uuid, p_name text, p_specialty text, p_subject text,
  p_category text, p_phone text, p_active boolean, p_login text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  result:=public.save_worker_record(p_id,p_name,p_specialty,p_subject,p_category,p_phone,p_active,p_login);
  return jsonb_build_object('id',result->>'id','temporary_password',
    case when p_login is not null then public.issue_worker_password((result->>'id')::uuid) end);
end;
$$;

create or replace function public.finish_worker_password_change(p_password text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  worker public.teachers;
  numeric_password text:=translate(coalesce(p_password,''),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789');
begin
  select * into worker from public.teachers where account_id=auth.uid() for update;
  if worker.id is null or public.worker_account_state() is distinct from 'password_required' then raise insufficient_privilege; end if;
  if octet_length(coalesce(p_password,'')) not between 1 and 72
     or numeric_password ~ '^[0-9]{1,3}$' or numeric_password ~ '^([0-9]{1,3})\1+$'
     or position(numeric_password in '01234567890123456789') > 0
     or position(numeric_password in '98765432109876543210') > 0
     or exists (select 1 from auth.users where id=worker.account_id
       and encrypted_password=extensions.crypt(p_password,encrypted_password)) then
    raise exception 'Invalid replacement password' using errcode='22023';
  end if;
  update auth.users set encrypted_password=extensions.crypt(p_password,extensions.gen_salt('bf',12)),updated_at=now()
    where id=worker.account_id;
  delete from auth.sessions where user_id=worker.account_id;
  update public.teachers set password_change_required=false where id=worker.id;
end;
$$;

revoke all on function public.worker_account_state(), public.issue_worker_password(uuid),
  public.save_worker(uuid,text,text,text,text,text,boolean,text),
  public.finish_worker_password_change(text) from public, anon, authenticated;
grant execute on function public.worker_account_state(), public.issue_worker_password(uuid),
  public.save_worker(uuid,text,text,text,text,text,boolean,text),
  public.finish_worker_password_change(text) to authenticated;
notify pgrst, 'reload schema';
commit;
