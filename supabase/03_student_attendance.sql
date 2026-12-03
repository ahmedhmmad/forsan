begin;
create table if not exists public.student_attendance (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id),
  attendance_date date not null,
  grade text not null,
  section_name text not null,
  status text not null check (status in ('present','absent','excused')),
  unique (student_id, attendance_date),
  foreign key (grade, section_name) references public.class_sections(grade, name)
);
create index if not exists student_attendance_section_date
  on public.student_attendance(grade, section_name, attendance_date);
alter table public.student_attendance enable row level security;
revoke all on public.student_attendance from public, anon, authenticated;
grant select on public.student_attendance to authenticated;
drop policy if exists attendance_read on public.student_attendance;
create policy attendance_read on public.student_attendance for select to authenticated
using ((select public.can_manage_records('students', false)));

drop trigger if exists forsan_audit_change on public.student_attendance;
create trigger forsan_audit_change after insert or update on public.student_attendance
for each row execute function public.audit_record_change();

create or replace function public.save_student_attendance(
  requested_date date, requested_grade text, requested_section text, entries jsonb
) returns integer language plpgsql security definer set search_path = '' as $$
declare saved integer;
begin
  if not public.can_manage_records('students',true) then
    raise insufficient_privilege using message = 'Attendance write permission required';
  end if;
  if requested_date is null or requested_date > timezone('Africa/Cairo', now())::date
     or jsonb_typeof(entries) is distinct from 'array' then
    raise exception 'Invalid attendance date or payload';
  end if;
  if jsonb_array_length(entries) not between 1 and 1000 then
    raise exception 'Invalid attendance entry count';
  end if;

  -- Serialize saves for the same day, including a student moved between sections.
  perform pg_catalog.pg_advisory_xact_lock(17613, requested_date - date '2000-01-01');
  perform 1 from public.students s
    join jsonb_to_recordset(entries) as x(student_id uuid) on s.id=x.student_id
    order by s.id for share of s;

  if exists (
    select 1 from jsonb_to_recordset(entries) as x(student_id uuid, status text, previous_status text)
    left join public.students s on s.id=x.student_id
    left join public.student_attendance a
      on a.student_id=x.student_id and a.attendance_date=requested_date
    where s.id is null or x.status is null or x.status not in ('present','absent','excused')
      or a.status is distinct from x.previous_status
      or (a.id is null and (not s.active or s.grade is distinct from requested_grade or s.class_name is distinct from requested_section))
      or (a.id is not null and (a.grade is distinct from requested_grade or a.section_name is distinct from requested_section))
  ) then
    raise exception 'The roster or attendance has changed; reload before saving';
  end if;

  insert into public.student_attendance(student_id,attendance_date,grade,section_name,status)
  select x.student_id, requested_date, requested_grade, requested_section, x.status
  from jsonb_to_recordset(entries) as x(student_id uuid, status text)
  on conflict (student_id,attendance_date) do update set status=excluded.status;
  get diagnostics saved = row_count;
  return saved;
end;
$$;
revoke all on function public.save_student_attendance(date,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.save_student_attendance(date,text,text,jsonb) to authenticated;
commit;
