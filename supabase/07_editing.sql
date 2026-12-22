-- 07: تعديل بيانات الطلاب + بيانات المعلمين التفصيلية (جدول staff_details). شغّله بعد 06. يمكن إعادة تشغيله بأمان.
-- staff_details فيها بيانات شخصية حساسة (صحة/حالة اجتماعية/وضع مادي...): القراءة لمن له staff.private، والكتابة لمن له staff.add أو staff.edit (السياسات في 17_permissions.sql).
begin;

grant update on public.students to authenticated;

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

create or replace function public.staff_details_touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $$;
drop trigger if exists staff_details_touch on public.staff_details;
create trigger staff_details_touch before insert or update on public.staff_details for each row execute function public.staff_details_touch();

commit;
