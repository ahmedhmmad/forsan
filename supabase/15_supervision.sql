-- 15: نظام الإشراف (منقول من الركيزة): الزيارات الإشرافية، تقييم المعلمين.
-- شغّله بعد 14، وبعده 16 ثم 17_permissions.sql (فيه سياسات هذه الجداول ودوال الاعتماد والنشر). يمكن إعادة تشغيله بأمان.
-- يضيف جداول فقط، ولا يغيّر أي بيانات قائمة. الجداول الجديدة تدخل النسخ الاحتياطي (14) تلقائيًا.
-- الكتابة لمن له supervision.write. الاعتماد والنشر لمن له supervision.approve عبر الدوال فقط (أعمدة الاعتماد غير ممنوحة لأحد).
begin;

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

commit;
