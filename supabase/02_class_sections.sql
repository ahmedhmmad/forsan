begin;
create table if not exists public.class_sections (
  grade text not null check (length(btrim(grade)) between 1 and 80),
  name text not null check (length(btrim(name)) between 1 and 80),
  sort_order integer not null check (sort_order > 0),
  expected_count integer not null check (expected_count >= 0),
  primary key (grade, name)
);
alter table public.class_sections enable row level security;
revoke all on public.class_sections from public, anon, authenticated;
grant select on public.class_sections to authenticated;
drop policy if exists sections_read on public.class_sections;
create policy sections_read on public.class_sections for select to authenticated
using ((select public.can_manage_records('students', false)));

alter table public.students add column if not exists assigned_section text
generated always as (nullif(class_name, '')) stored;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'students_section_grade_fk'
                 and conrelid = 'public.students'::regclass) then
    alter table public.students add constraint students_section_grade_fk
      foreign key (grade, assigned_section) references public.class_sections(grade, name)
      not valid;
  end if;
end;
$$;
create index if not exists students_grade_section_idx on public.students(grade, class_name);

create or replace view public.class_section_totals with (security_invoker = true) as
select c.grade, c.name, c.sort_order, c.expected_count, count(s.id) as assigned_count
from public.class_sections c
left join public.students s on s.grade = c.grade and s.class_name = c.name and s.active
group by c.grade, c.name, c.sort_order, c.expected_count;

revoke all on public.class_section_totals from public, anon, authenticated;
grant select on public.class_section_totals to authenticated;
commit;
