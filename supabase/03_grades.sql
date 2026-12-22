-- 03: الدرجات وتكليف المعلمين بالشعب والمواد. شغّله بعد 02. يمكن إعادة تشغيله بأمان.
-- المدير العام: إعداد البنود ورصد كل شيء. المدير: اطلاع فقط. المعلم: يرصد شعبه ومواده المكلّف بها فقط. السكرتارية: لا درجات.
begin;

create table if not exists public.grade_items (
  id uuid primary key default gen_random_uuid(),
  term text not null,
  name text not null check (length(btrim(name)) between 1 and 100),
  max_score numeric not null check (max_score > 0),
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.teacher_classes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  section_id text not null references public.sections (id) on delete cascade,
  subject text not null,
  unique (user_id, section_id, subject)
);
create table if not exists public.grades (
  item_id uuid not null references public.grade_items (id) on delete cascade,
  student_id text not null references public.students (id) on delete cascade,
  subject text not null,
  score numeric not null check (score >= 0),
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (item_id, student_id, subject)
);
create index if not exists grades_student_idx on public.grades (student_id);

-- هل يحق للمستخدم الحالي رصد درجة هذا الطالب في هذه المادة؟
create or replace function public.can_grade(stu text, subj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case public.my_role()
    when 'superadmin' then true
    when 'teacher' then exists (
      select 1 from public.teacher_classes tc join public.students s on s.section_id = tc.section_id
      where tc.user_id = auth.uid() and s.id = stu and s.status = 'نشط' and tc.subject = subj)
    else false end
$$;
revoke all on function public.can_grade(text, text) from public, anon;
grant execute on function public.can_grade(text, text) to authenticated;

-- الدرجة لا تتجاوز درجة البند العظمى
create or replace function public.grades_check() returns trigger
language plpgsql set search_path = '' as $$
declare m numeric;
begin
  select max_score into m from public.grade_items where id = new.item_id;
  if new.score > m then raise exception 'الدرجة % أكبر من الدرجة العظمى %', new.score, m; end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists grades_check on public.grades;
create trigger grades_check before insert or update on public.grades for each row execute function public.grades_check();

-- طلاب المعلم (بلا هواتف): النشطون في الشعب المكلّف بها فقط (الموقوف لا يصل إلى المعلم)
create or replace function public.my_students() returns table (id text, name text, gender text, status text, section_id text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, s.gender, s.status, s.section_id from public.students s
  where public.my_role() = 'teacher' and s.status = 'نشط'
    and s.section_id in (select tc.section_id from public.teacher_classes tc where tc.user_id = auth.uid())
$$;
revoke all on function public.my_students() from public, anon;
grant execute on function public.my_students() to authenticated;

alter table public.grade_items enable row level security;
alter table public.teacher_classes enable row level security;
alter table public.grades enable row level security;
revoke all on public.grade_items, public.teacher_classes, public.grades from anon, authenticated;
grant select, insert, update, delete on public.grade_items, public.teacher_classes, public.grades to authenticated;

drop policy if exists grade_items_read on public.grade_items;
create policy grade_items_read on public.grade_items for select to authenticated using ((select public.my_role()) in ('superadmin', 'manager', 'teacher'));
drop policy if exists grade_items_write on public.grade_items;
create policy grade_items_write on public.grade_items for all to authenticated
  using ((select public.my_role()) = 'superadmin') with check ((select public.my_role()) = 'superadmin');

drop policy if exists teacher_classes_read on public.teacher_classes;
create policy teacher_classes_read on public.teacher_classes for select to authenticated
  using (user_id = (select auth.uid()) or (select public.my_role()) in ('superadmin', 'manager'));
drop policy if exists teacher_classes_write on public.teacher_classes;
create policy teacher_classes_write on public.teacher_classes for all to authenticated
  using ((select public.my_role()) = 'superadmin') with check ((select public.my_role()) = 'superadmin');

drop policy if exists grades_read on public.grades;
create policy grades_read on public.grades for select to authenticated
  using ((select public.my_role()) in ('superadmin', 'manager') or public.can_grade(student_id, subject));
drop policy if exists grades_insert on public.grades;
create policy grades_insert on public.grades for insert to authenticated with check (public.can_grade(student_id, subject));
drop policy if exists grades_update on public.grades;
create policy grades_update on public.grades for update to authenticated
  using (public.can_grade(student_id, subject)) with check (public.can_grade(student_id, subject));
drop policy if exists grades_delete on public.grades;
create policy grades_delete on public.grades for delete to authenticated using (public.can_grade(student_id, subject));

commit;
