-- 02: بيانات المركز (الشعب والطلاب والعاملون) وسياسات القراءة. شغّله بعد 01. يمكن إعادة تشغيله بأمان.
-- الكتابة في هذه الجداول تتم الآن بالاستيراد (tools/import-supabase.mjs بمفتاح service_role) فقط.
begin;

create table if not exists public.sections (
  id text primary key,
  sort int not null,
  name text not null,
  level int,
  stage text not null,
  gender text not null default 'مختلط',
  track text not null default '',
  homeroom text not null default '',
  homeroom_staff_id text,
  planned_total int not null default 0,
  planned_male int not null default 0,
  planned_female int not null default 0
);
create table if not exists public.staff (
  id text primary key,
  name text not null,
  category text not null,
  is_teacher boolean not null default true,
  job text not null default '',
  specialty text not null default '',
  subject text not null default '',
  qualification text not null default '',
  phone text not null default '',
  status text not null default 'نشط',
  start_date date,
  end_date date,
  homeroom_section_id text
);
create table if not exists public.students (
  id text primary key,
  name text not null,
  gender text not null default '',
  phone text not null default '',
  status text not null default 'نشط',
  section_id text references public.sections (id),
  section_inferred boolean not null default false
);
create index if not exists students_section_idx on public.students (section_id);

alter table public.sections enable row level security;
alter table public.staff enable row level security;
alter table public.students enable row level security;
revoke all on public.sections, public.staff, public.students from anon, authenticated;
grant select on public.sections, public.staff, public.students to authenticated;
-- الاستيراد (tools/import-supabase.mjs) يعمل بدور service_role ويحتاج هذه الصلاحيات.
grant select, insert, update on public.sections, public.staff, public.students to service_role;

-- الشعب: كل حساب مفعّل. الطلاب (بهواتفهم) والعاملون: المدير العام والمدير والسكرتارية فقط.
drop policy if exists sections_read on public.sections;
create policy sections_read on public.sections for select to authenticated using ((select public.my_role()) <> 'pending');
drop policy if exists staff_read on public.staff;
create policy staff_read on public.staff for select to authenticated using ((select public.my_role()) in ('superadmin', 'manager', 'registrar'));
drop policy if exists students_read on public.students;
create policy students_read on public.students for select to authenticated using ((select public.my_role()) in ('superadmin', 'manager', 'registrar'));

commit;
