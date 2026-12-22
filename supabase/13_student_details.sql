-- 13: ملف الطالب الكامل (جدول student_details). شغّله بعد 12. يمكن إعادة تشغيله بأمان.
-- فيه بيانات حساسة (هوية/صحة/وضع مادي): القراءة مؤقتًا للمدير العام والمدير، والكتابة للمدير العام، حتى يُبنى نظام الصلاحيات.
-- الحقول معرّفة للواجهة في js/student-fields.js.
begin;

create table if not exists public.student_details (
  student_id text primary key references public.students (id) on delete cascade,
  national_id text not null default '',
  birth_date date,
  student_phone text not null default '',
  last_grade text not null default '',
  prev_school text not null default '',
  quran_parts numeric check (quran_parts between 0 and 30),
  quran_level text not null default '',
  test_level text not null default '',
  teams_status text not null default '',
  talents text not null default '',
  guardian_name text not null default '',
  guardian_relation text not null default '',
  guardian_id text not null default '',
  alt_phone text not null default '',
  whatsapp text not null default '',
  father_status text not null default '',
  father_job text not null default '',
  mother_job text not null default '',
  left_gaza_date date,
  family_count int check (family_count between 0 and 40),
  siblings_count int check (siblings_count between 0 and 15),
  martyr_relation text not null default '',
  neighborhood text not null default '',
  address text not null default '',
  war_injury text not null default '',
  illness text not null default '',
  disability text not null default '',
  family_illness text not null default '',
  financial_status text not null default '',
  housing_status text not null default '',
  rent numeric check (rent between 0 and 1000000),
  sponsorship text not null default '',
  filled_by text not null default '',
  notes text not null default '',
  review_notes text,   -- ما يحتاج مراجعة الإدارة: null لم يُفحص، '' تمت مراجعته
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
alter table public.student_details add column if not exists review_notes text;
-- «مبدئي»: مسجّل بانتظار قرار الإدارة، ولا يظهر في الأعمال اليومية (كلها تعتمد على «نشط» فقط)
alter table public.students drop constraint if exists students_status_check;
alter table public.students add constraint students_status_check check (status in ('نشط', 'موقوف', 'مبدئي'));
alter table public.student_details enable row level security;
revoke all on public.student_details from anon, authenticated;
grant select, insert, update on public.student_details to authenticated;
grant select, insert, update on public.student_details to service_role;

drop policy if exists student_details_read on public.student_details;
create policy student_details_read on public.student_details for select to authenticated
  using ((select public.my_role()) in ('superadmin', 'manager'));
drop policy if exists student_details_insert on public.student_details;
create policy student_details_insert on public.student_details for insert to authenticated
  with check ((select public.my_role()) = 'superadmin');
drop policy if exists student_details_update on public.student_details;
create policy student_details_update on public.student_details for update to authenticated
  using ((select public.my_role()) = 'superadmin') with check ((select public.my_role()) = 'superadmin');

create or replace function public.student_details_touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $$;
drop trigger if exists student_details_touch on public.student_details;
create trigger student_details_touch before insert or update on public.student_details for each row execute function public.student_details_touch();

commit;
