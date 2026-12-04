begin;
alter table public.teachers
  add column if not exists job_category text check (job_category in ('administrative','teacher','support')),
  add column if not exists teaching_subject text not null default '' check (length(teaching_subject) <= 100),
  add column if not exists account_id uuid unique references public.profiles(id) on delete set null;
alter table public.teacher_account_activation
  add column if not exists target_role text not null default 'teacher' check (target_role in ('teacher','pending'));

create or replace function public.save_worker(
  p_id uuid, p_name text, p_specialty text, p_subject text,
  p_category text, p_phone text, p_active boolean, p_login text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  saved_id uuid;
  linked_id uuid;
  code text;
begin
  if not public.can_manage_records('teachers', true) then raise insufficient_privilege; end if;
  if p_login is not null and public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  if p_category is null or p_category not in ('administrative','teacher','support')
     or length(trim(coalesce(p_name,''))) not between 1 and 160
     or length(coalesce(p_specialty,'')) > 100 or length(coalesce(p_subject,'')) > 100
     or length(coalesce(p_phone,'')) > 32 or p_active is null then
    raise exception 'Invalid worker details' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.teachers(full_name,specialty,teaching_subject,job_category,is_teacher,phone,active)
    values(trim(p_name),coalesce(p_specialty,''),case when p_category='teacher' then coalesce(p_subject,'') else '' end,
      p_category,p_category='teacher',coalesce(p_phone,''),p_active)
    returning id into saved_id;
  else
    update public.teachers set full_name=trim(p_name), specialty=coalesce(p_specialty,''),
      teaching_subject=case when p_category='teacher' then coalesce(p_subject,'') else '' end,
      job_category=p_category, is_teacher=p_category='teacher', phone=coalesce(p_phone,''), active=p_active
    where id=p_id returning id,account_id into saved_id,linked_id;
    if saved_id is null then raise no_data_found; end if;
  end if;
  if p_login is not null then
    if linked_id is not null or not p_active then
      raise exception 'Worker account already linked or worker inactive' using errcode = '22023';
    end if;
    code:=public.create_teacher_account(p_login,trim(p_name));
    select a.user_id into strict linked_id from public.teacher_account_activation a
      where a.code_hash=extensions.digest(code,'sha256');
    update public.teachers set account_id=linked_id where id=saved_id;
  end if;
  if linked_id is not null then
    update public.teacher_account_activation
      set target_role=case when p_category='teacher' then 'teacher' else 'pending' end
      where user_id=linked_id;
  end if;
  return jsonb_build_object('id',saved_id,'activation_code',code);
end;
$$;
revoke all on function public.save_worker(uuid,text,text,text,text,text,boolean,text) from public, anon, authenticated;
grant execute on function public.save_worker(uuid,text,text,text,text,text,boolean,text) to authenticated;

create or replace function public.activate_teacher_account(p_login text, p_temporary_password text, p_code text, p_password text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  account_id uuid;
  account_role text;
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

  select a.user_id, a.target_role into account_id, account_role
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
  update public.profiles set role = account_role where id = account_id;
  delete from public.teacher_account_activation where user_id = account_id;
end;
$$;


notify pgrst, 'reload schema';
commit;
