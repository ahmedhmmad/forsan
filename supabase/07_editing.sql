-- 07: تعديل بيانات الطلاب (المدير العام) + بيانات المعلمين التفصيلية (جدول staff_details). شغّله بعد 06. يمكن إعادة تشغيله بأمان.
-- staff_details فيها بيانات شخصية حساسة (صحة/حالة اجتماعية/وضع مادي...): القراءة للمدير العام والمدير فقط، والكتابة للمدير العام فقط.
begin;

grant update on public.students to authenticated;
drop policy if exists students_update on public.students;
create policy students_update on public.students for update to authenticated
  using ((select public.my_role()) = 'superadmin')
  with check ((select public.my_role()) = 'superadmin' and length(btrim(name)) between 1 and 200);

create table if not exists public.staff_details (
  staff_id text primary key references public.staff (id) on delete cascade,
  whatsapp text not null default '',
  housing_rent text not null default '',
  prev_work_gaza text not null default '',
  prev_work_egypt text not null default '',
  experience_years numeric check (experience_years is null or experience_years >= 0),
  prev_grades text not null default '',
  talents text not null default '',
  committee text not null default '',
  marital_status text not null default '',
  children_count int check (children_count is null or children_count >= 0),
  supports_family text not null default '',
  health_condition text not null default '',
  martyr_in_family text not null default '',
  financial_status text not null default '',
  feedback text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
alter table public.staff_details enable row level security;
revoke all on public.staff_details from anon, authenticated;
grant select, insert, update on public.staff_details to authenticated;
grant select, insert, update on public.staff_details to service_role;

drop policy if exists staff_details_read on public.staff_details;
create policy staff_details_read on public.staff_details for select to authenticated
  using ((select public.my_role()) in ('superadmin', 'manager'));
drop policy if exists staff_details_insert on public.staff_details;
create policy staff_details_insert on public.staff_details for insert to authenticated
  with check ((select public.my_role()) = 'superadmin');
drop policy if exists staff_details_update on public.staff_details;
create policy staff_details_update on public.staff_details for update to authenticated
  using ((select public.my_role()) = 'superadmin') with check ((select public.my_role()) = 'superadmin');

create or replace function public.staff_details_touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $$;
drop trigger if exists staff_details_touch on public.staff_details;
create trigger staff_details_touch before insert or update on public.staff_details for each row execute function public.staff_details_touch();

commit;
