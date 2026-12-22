-- 15: نظام الإشراف (منقول من الركيزة): دور «مشرف تربوي»، الزيارات الإشرافية، تقييم المعلمين.
-- على قاعدة قائمة: أعد تشغيل 01_foundation.sql أولًا (فيه set_user_role بالدور الجديد)، ثم شغّل هذا الملف. يمكن إعادة تشغيله بأمان.
-- يضيف جداول وسياسات ودوال فقط، ولا يغيّر أي بيانات قائمة. الجداول الجديدة تدخل النسخ الاحتياطي (14) تلقائيًا.
-- المشرف والمدير العام يكتبان. الاعتماد والنشر للمدير والمدير العام عبر الدوال أدناه فقط (أعمدة الاعتماد غير ممنوحة لأحد).
begin;

do $$ begin
  if position('supervisor' in (select prosrc from pg_catalog.pg_proc where oid = 'public.set_user_role(uuid,text,text,text)'::regprocedure)) = 0 then
    raise exception 'شغّل الملف 01_foundation.sql المحدَّث أولًا، ثم أعد تشغيل هذا الملف';
  end if;
end $$;

-- ---------- الدور وقراءة المشرف ----------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('pending', 'superadmin', 'manager', 'registrar', 'teacher', 'supervisor'));

drop policy if exists students_supervisor_read on public.students;
create policy students_supervisor_read on public.students for select to authenticated using ((select public.my_role()) = 'supervisor');

-- العاملون للمشرف: بلا رقم الهوية (اسم الدخول) وتاريخ الميلاد والعنوان، فلا سياسة قراءة له على staff نفسه.
create or replace function public.supervisor_staff() returns table (id text, name text, category text, is_teacher boolean, job text, specialty text,
  subject text, qualification text, phone text, status text, start_date date, end_date date, homeroom_section_id text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, s.category, s.is_teacher, s.job, s.specialty, s.subject, s.qualification, s.phone, s.status, s.start_date, s.end_date, s.homeroom_section_id
  from public.staff s where public.my_role() = 'supervisor' order by s.name
$$;
revoke all on function public.supervisor_staff() from public, anon;
grant execute on function public.supervisor_staff() to authenticated;

-- شعب كل معلم ومواده، لتعبئة قوائم تقرير الزيارة
create or replace function public.teacher_loads() returns table (staff_id text, section_id text, subject text)
language sql stable security definer set search_path = '' as $$
  select p.staff_id, tc.section_id, tc.subject from public.teacher_classes tc join public.profiles p on p.id = tc.user_id
  where public.my_role() in ('superadmin', 'manager', 'supervisor') and p.staff_id is not null
$$;
revoke all on function public.teacher_loads() from public, anon;
grant execute on function public.teacher_loads() to authenticated;

create or replace function public.my_display_name() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(p.full_name), ''), p.email, '') from public.profiles p where p.id = auth.uid()
$$;
revoke all on function public.my_display_name() from public, anon, authenticated;

-- ---------- الزيارات الإشرافية ----------
create table if not exists public.visits (
  id uuid primary key default gen_random_uuid(),
  staff_id text not null references public.staff (id),
  visit_date date not null default current_date,
  subject text not null default '',
  class_section text not null default '',
  period text not null default '',
  lesson_title text not null default '',
  visit_number int not null default 1 check (visit_number >= 1),
  strengths jsonb not null default '{}'::jsonb,   -- نص لكل مجال، بمفاتيح "0".."6"
  development text not null default '',
  recommendations text not null default '',
  supervisor_name text not null default '',
  principal_name text not null default '',
  approved_by text not null default '',
  approved_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists visits_staff_idx on public.visits (staff_id, visit_date desc);

-- تعديل محتوى تقرير معتمد يلغي اعتماده: الاعتماد لما رآه المدير فقط
create or replace function public.visits_touch() returns trigger
language plpgsql set search_path = '' as $$
declare skip text[] := '{approved_by,approved_at,updated_at}';
begin
  if (to_jsonb(new) - skip) is distinct from (to_jsonb(old) - skip) then
    new.approved_by := ''; new.approved_at := null;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists visits_touch on public.visits;
create trigger visits_touch before update on public.visits for each row execute function public.visits_touch();

-- عبارات يضيفها المستخدمون إلى القوائم المقترحة. field: d0..d6 أو development أو recommendations
create table if not exists public.visit_statements (
  id uuid primary key default gen_random_uuid(),
  field text not null check (field ~ '^(d[0-6]|development|recommendations)$'),
  body text not null check (length(btrim(body)) between 1 and 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (field, body)
);

alter table public.visits enable row level security;
alter table public.visit_statements enable row level security;
revoke all on public.visits, public.visit_statements from anon, authenticated;
grant select, delete on public.visits, public.visit_statements to authenticated;
grant insert (staff_id, visit_date, subject, class_section, period, lesson_title, visit_number, strengths, development, recommendations, supervisor_name, principal_name) on public.visits to authenticated;
grant update (visit_date, subject, class_section, period, lesson_title, visit_number, strengths, development, recommendations, supervisor_name, principal_name) on public.visits to authenticated;
grant insert (field, body) on public.visit_statements to authenticated;

drop policy if exists visits_read on public.visits;
create policy visits_read on public.visits for select to authenticated using ((select public.my_role()) in ('superadmin', 'manager', 'supervisor'));
drop policy if exists visits_write on public.visits;
create policy visits_write on public.visits for all to authenticated
  using ((select public.my_role()) in ('superadmin', 'supervisor')) with check ((select public.my_role()) in ('superadmin', 'supervisor'));
drop policy if exists visit_statements_read on public.visit_statements;
create policy visit_statements_read on public.visit_statements for select to authenticated using ((select public.my_role()) in ('superadmin', 'manager', 'supervisor'));
drop policy if exists visit_statements_write on public.visit_statements;
create policy visit_statements_write on public.visit_statements for all to authenticated
  using ((select public.my_role()) in ('superadmin', 'supervisor')) with check ((select public.my_role()) in ('superadmin', 'supervisor'));

-- p_seen: قيمة updated_at للنسخة المفتوحة أمام المدير؛ إن عُدّل التقرير بعدها يُرفض الاعتماد.
create or replace function public.set_visit_approval(p_id uuid, p_approve boolean, p_seen timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.visits;
begin
  if public.my_role() not in ('superadmin', 'manager') then raise insufficient_privilege; end if;
  select * into v from public.visits where id = p_id for update;
  if not found then raise exception 'التقرير لم يعد موجودًا'; end if;
  if v.updated_at is distinct from p_seen then raise exception 'عُدّل التقرير بعد أن فتحته. راجع النسخة الأخيرة ثم أعد المحاولة.'; end if;
  update public.visits set approved_by = case when p_approve then public.my_display_name() else '' end,
    approved_at = case when p_approve then now() end where id = p_id;
end $$;
revoke all on function public.set_visit_approval(uuid, boolean, timestamptz) from public, anon;
grant execute on function public.set_visit_approval(uuid, boolean, timestamptz) to authenticated;

-- ---------- تقييم المعلمين ----------
-- عدد البنود 22 (CRITERIA في js/supervision-data.js)، والدرجة من 1 إلى 5. مفاتيح ratings: "0".."21"
create or replace function public.eval_ratings_ok(r jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(r) = 'object' and not exists (
    select 1 from jsonb_each(case when jsonb_typeof(r) = 'object' then r else '{}' end) e
    where e.key !~ '^([0-9]|1[0-9]|2[01])$' or e.value::text !~ '^[1-5]$')
$$;
revoke all on function public.eval_ratings_ok(jsonb) from public, anon;
grant execute on function public.eval_ratings_ok(jsonb) to authenticated;

create table if not exists public.teacher_evals (
  staff_id text primary key references public.staff (id),
  status text not null default 'edit' check (status in ('edit', 'review', 'approved', 'published')),
  ratings jsonb not null default '{}'::jsonb check (public.eval_ratings_ok(ratings)),
  notes text not null default '',
  approver_notes text not null default '',
  supervisor_name text not null default '',   -- من أرسله للاعتماد
  approved_by text not null default '',
  approved_at timestamptz,
  published_at timestamptz,
  visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create or replace function public.teacher_evals_touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists teacher_evals_touch on public.teacher_evals;
create trigger teacher_evals_touch before update on public.teacher_evals for each row execute function public.teacher_evals_touch();

-- ما يظهر للمعلم من تقييمه المنشور
create table if not exists public.supervision_settings (
  id int primary key default 1 check (id = 1),
  show_totals boolean not null default true,
  show_items boolean not null default true,
  show_notes boolean not null default false,
  show_approver_notes boolean not null default false
);
insert into public.supervision_settings (id) values (1) on conflict (id) do nothing;

alter table public.teacher_evals enable row level security;
alter table public.supervision_settings enable row level security;
revoke all on public.teacher_evals, public.supervision_settings from anon, authenticated;
grant select on public.teacher_evals, public.supervision_settings to authenticated;
grant insert (staff_id, ratings, notes), update (ratings, notes) on public.teacher_evals to authenticated;
grant update (show_totals, show_items, show_notes, show_approver_notes) on public.supervision_settings to authenticated;

drop policy if exists teacher_evals_read on public.teacher_evals;
create policy teacher_evals_read on public.teacher_evals for select to authenticated using ((select public.my_role()) in ('superadmin', 'manager', 'supervisor'));
drop policy if exists teacher_evals_insert on public.teacher_evals;
create policy teacher_evals_insert on public.teacher_evals for insert to authenticated with check ((select public.my_role()) in ('superadmin', 'supervisor'));
drop policy if exists teacher_evals_update on public.teacher_evals;
create policy teacher_evals_update on public.teacher_evals for update to authenticated   -- في مرحلة التحرير فقط
  using ((select public.my_role()) in ('superadmin', 'supervisor') and status = 'edit') with check ((select public.my_role()) in ('superadmin', 'supervisor') and status = 'edit');
drop policy if exists supervision_settings_read on public.supervision_settings;
create policy supervision_settings_read on public.supervision_settings for select to authenticated using ((select public.my_role()) in ('superadmin', 'manager', 'supervisor'));
drop policy if exists supervision_settings_update on public.supervision_settings;
create policy supervision_settings_update on public.supervision_settings for update to authenticated
  using ((select public.my_role()) = 'superadmin') with check ((select public.my_role()) = 'superadmin');

-- المراحل: edit ← review (المشرف) ← approved ← published (المدير). الإعادة إلى edit: المدير من أي مرحلة، والمشرف قبل الاعتماد فقط.
create or replace function public.set_eval_status(p_staff text, p_to text, p_note text, p_seen timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare r text := public.my_role(); e public.teacher_evals; boss boolean := r in ('superadmin', 'manager');
begin
  if r not in ('superadmin', 'manager', 'supervisor') then raise insufficient_privilege; end if;
  select * into e from public.teacher_evals where staff_id = p_staff for update;
  if not found then raise exception 'لا يوجد تقييم لهذا المعلم بعد'; end if;
  if e.updated_at is distinct from p_seen then raise exception 'تغيّر التقييم بعد أن فتحته. راجع النسخة الأخيرة ثم أعد المحاولة.'; end if;

  if e.status = 'edit' and p_to = 'review' then
    if r = 'manager' then raise insufficient_privilege; end if;
    if (select count(*) from jsonb_object_keys(e.ratings)) < 22 then raise exception 'يجب تقييم جميع البنود قبل الإرسال للاعتماد'; end if;
    update public.teacher_evals set status = 'review', supervisor_name = public.my_display_name() where staff_id = p_staff;
  elsif e.status = 'review' and p_to = 'approved' and boss then
    update public.teacher_evals set status = 'approved', approver_notes = btrim(coalesce(p_note, '')), approved_by = public.my_display_name(), approved_at = now() where staff_id = p_staff;
  elsif e.status = 'approved' and p_to = 'published' and boss then
    update public.teacher_evals set status = 'published', published_at = now() where staff_id = p_staff;
  elsif p_to = 'edit' and e.status <> 'edit' and (boss or e.status = 'review') then
    update public.teacher_evals set status = 'edit', approver_notes = case when boss and p_note is not null then btrim(p_note) else approver_notes end,
      approved_by = '', approved_at = null, published_at = null where staff_id = p_staff;
  elsif not boss then raise insufficient_privilege;
  else raise exception 'لا يمكن نقل التقييم إلى هذه المرحلة';
  end if;
end $$;
revoke all on function public.set_eval_status(text, text, text, timestamptz) from public, anon;
grant execute on function public.set_eval_status(text, text, text, timestamptz) to authenticated;

-- إخفاء تقييم منشور عن المعلم أو إظهاره: المدير العام فقط
create or replace function public.set_eval_visible(p_staff text, p_visible boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  update public.teacher_evals set visible = p_visible where staff_id = p_staff;
end $$;
revoke all on function public.set_eval_visible(text, boolean) from public, anon;
grant execute on function public.set_eval_visible(text, boolean) to authenticated;

-- النتائج المنشورة بعد حذف ما أُخفي منها على الخادم. المعلم يصله تقييمه وحده؛ وغيره من المخوّلين يرون ما يراه المعلمون.
create or replace function public.eval_results() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r text := public.my_role(); s public.supervision_settings; own text;
begin
  if r not in ('superadmin', 'manager', 'supervisor', 'teacher') then return '[]'::jsonb; end if;
  select * into s from public.supervision_settings where id = 1;
  select p.staff_id into own from public.profiles p where p.id = auth.uid();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'staff_id', e.staff_id, 'name', t.name, 'subject', t.subject, 'published_at', e.published_at,
      'supervisor_name', e.supervisor_name, 'approved_by', e.approved_by,
      'total', case when s.show_totals then (select coalesce(sum(x.value::int), 0) from jsonb_each_text(e.ratings) x) end,
      'ratings', case when s.show_items then e.ratings end,
      'notes', case when s.show_notes then e.notes end,
      'approver_notes', case when s.show_approver_notes then e.approver_notes end) order by t.name)
    from public.teacher_evals e join public.staff t on t.id = e.staff_id
    where e.status = 'published' and e.visible and (r <> 'teacher' or e.staff_id = own)), '[]'::jsonb);
end $$;
revoke all on function public.eval_results() from public, anon;
grant execute on function public.eval_results() to authenticated;

commit;
