-- 03: الدرجات وتكليف المعلمين بالشعب والمواد. شغّله بعد 02. يمكن إعادة تشغيله بأمان.
-- من يقرأ ومن يرصد: في 17_permissions.sql (grades.own للمعلم في شعبه ومواده، و grades.view و grades.enter و grades.config لكل الشعب). تكليف المعلمين للمدير العام فقط.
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

alter table public.grade_items enable row level security;
alter table public.teacher_classes enable row level security;
alter table public.grades enable row level security;
revoke all on public.grade_items, public.teacher_classes, public.grades from anon, authenticated;
grant select, insert, update, delete on public.grade_items, public.teacher_classes, public.grades to authenticated;

drop policy if exists teacher_classes_write on public.teacher_classes;
create policy teacher_classes_write on public.teacher_classes for all to authenticated
  using ((select public.my_role()) = 'superadmin') with check ((select public.my_role()) = 'superadmin');

commit;
