begin;
create table if not exists public.staff_attendance (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers(id),
  day date not null,
  status text not null check (status in ('present','absent','late','leave')),
  unique(teacher_id,day)
);
create index if not exists staff_attendance_day_idx on public.staff_attendance(day);
alter table public.staff_attendance enable row level security;
revoke all on public.staff_attendance from public, anon, authenticated;
grant select on public.staff_attendance to authenticated;
drop policy if exists staff_attendance_read on public.staff_attendance;
create policy staff_attendance_read on public.staff_attendance for select to authenticated
using ((select public.can_manage_records('teachers', false)));
drop trigger if exists forsan_audit_change on public.staff_attendance;
create trigger forsan_audit_change after insert or update on public.staff_attendance
for each row execute function public.audit_record_change();

create or replace function public.save_staff_attendance(requested_day date, entries jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare saved integer;
begin
  if not public.can_manage_records('teachers', true) then
    raise insufficient_privilege using message='Staff attendance write permission required';
  end if;
  if requested_day is null or requested_day > timezone('Africa/Cairo', now())::date
     or jsonb_typeof(entries) is distinct from 'array' then
    raise exception 'Invalid staff attendance date or entries';
  end if;
  if jsonb_array_length(entries) not between 1 and 1000 then
    raise exception 'Invalid staff attendance entry count';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(17614, requested_day - date '2000-01-01');
  perform 1 from public.teachers t
    join jsonb_to_recordset(entries) as e(teacher_id uuid) on t.id=e.teacher_id
    order by t.id for share of t;
  if exists (
    select 1 from jsonb_to_recordset(entries) as e(teacher_id uuid, status text, previous_status text)
    left join public.teachers t on t.id=e.teacher_id
    left join public.staff_attendance a on a.teacher_id=e.teacher_id and a.day=requested_day
    where t.id is null or e.status is null or e.status not in ('present','absent','late','leave')
      or a.status is distinct from e.previous_status or (a.id is null and not t.active)
  ) then raise exception 'The staff roster or attendance has changed'; end if;
  insert into public.staff_attendance(teacher_id,day,status)
  select e.teacher_id,requested_day,e.status from jsonb_to_recordset(entries) as e(teacher_id uuid,status text)
  on conflict(teacher_id,day) do update set status=excluded.status;
  get diagnostics saved=row_count;
  return saved;
end;
$$;
revoke all on function public.save_staff_attendance(date,jsonb) from public, anon, authenticated;
grant execute on function public.save_staff_attendance(date,jsonb) to authenticated;
commit;
