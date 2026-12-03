begin;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null default 'pending' check (role in
    ('pending','superadmin','manager','registrar','supervisor','teacher','parent','student')),
  students_read boolean not null default false,
  students_write boolean not null default false,
  teachers_read boolean not null default false,
  teachers_write boolean not null default false,
  check (not students_write or students_read),
  check (not teachers_write or teachers_read),
  check (role not in ('pending','parent','student') or not (students_read or teachers_read))
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(btrim(full_name)) between 1 and 160),
  grade text not null check (length(btrim(grade)) between 1 and 80),
  class_name text not null default '' check (length(class_name) <= 80),
  phone text not null default '' check (length(phone) <= 32),
  active boolean not null default true
);

create table if not exists public.teachers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(btrim(full_name)) between 1 and 160),
  specialty text not null default '' check (length(specialty) <= 100),
  phone text not null default '' check (length(phone) <= 32),
  active boolean not null default true
);

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  record_id uuid not null,
  table_name text not null,
  operation text not null
);

create or replace function public.create_pending_profile()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles(id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists forsan_auth_profile on auth.users;
create trigger forsan_auth_profile after insert on auth.users
  for each row execute function public.create_pending_profile();
insert into public.profiles(id) select id from auth.users on conflict (id) do nothing;

create or replace function public.my_role()
returns text language sql stable security definer set search_path = ''
as $$ select role from public.profiles where id = (select auth.uid()); $$;

create or replace function public.can_manage_records(resource text, editing boolean)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case
      when role = 'superadmin' then true
      when role in ('pending','parent','student') then false
      when resource = 'students' then case when editing then students_write else students_read end
      when resource = 'teachers' then case when editing then teachers_write else teachers_read end
      else false
    end
    from public.profiles where id = (select auth.uid())
  ), false);
$$;

create or replace function public.audit_record_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.audit_log(actor_id, record_id, table_name, operation)
  values (auth.uid(), new.id, tg_table_name, tg_op);
  return new;
end;
$$;

revoke all on function public.create_pending_profile(), public.audit_record_change(),
  public.my_role(), public.can_manage_records(text, boolean) from public, anon, authenticated;
grant execute on function public.my_role(), public.can_manage_records(text, boolean) to authenticated;

revoke all on public.profiles, public.students, public.teachers, public.audit_log from public, anon, authenticated;
grant select on public.profiles, public.students, public.teachers, public.audit_log to authenticated;
grant update (display_name, role, students_read, students_write, teachers_read, teachers_write)
  on public.profiles to authenticated;
grant insert (full_name, grade, class_name, phone, active),
  update (full_name, grade, class_name, phone, active) on public.students to authenticated;
grant insert (full_name, specialty, phone, active),
  update (full_name, specialty, phone, active) on public.teachers to authenticated;

alter table public.profiles enable row level security;
alter table public.audit_log enable row level security;
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.my_role()) = 'superadmin');
drop policy if exists profiles_assign on public.profiles;
create policy profiles_assign on public.profiles for update to authenticated
  using ((select public.my_role()) = 'superadmin' and role <> 'superadmin')
  with check ((select public.my_role()) = 'superadmin' and role <> 'superadmin');
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated
  using ((select public.my_role()) = 'superadmin');

do $$
declare resource text;
begin
  foreach resource in array array['students', 'teachers'] loop
    execute format('alter table public.%I enable row level security', resource);
    execute format('drop policy if exists records_read on public.%I', resource);
    execute format('create policy records_read on public.%I for select to authenticated using ((select public.can_manage_records(%L, false)))', resource, resource);
    execute format('drop policy if exists records_create on public.%I', resource);
    execute format('create policy records_create on public.%I for insert to authenticated with check ((select public.can_manage_records(%L, true)))', resource, resource);
    execute format('drop policy if exists records_update on public.%I', resource);
    execute format('create policy records_update on public.%I for update to authenticated using ((select public.can_manage_records(%L, true))) with check ((select public.can_manage_records(%L, true)))', resource, resource, resource);
  end loop;

  foreach resource in array array['profiles', 'students', 'teachers'] loop
    execute format('drop trigger if exists forsan_audit_change on public.%I', resource);
    execute format('create trigger forsan_audit_change after insert or update on public.%I for each row execute function public.audit_record_change()', resource);
  end loop;
end;
$$;

commit;
