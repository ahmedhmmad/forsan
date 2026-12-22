-- 16: تبويبات شاشة الطلاب: الحضور والغياب، الإجازات والفصل المؤقت، الأذونات، المخالفات والإنذارات، رسائل واتساب لأولياء الأمور.
-- شغّله بعد 15، وبعده 17_permissions.sql (فيه سياسات هذه الجداول و attendance_save و attendance_clear). يمكن إعادة تشغيله بأمان: يضيف جداول ودوال فقط، ولا يغيّر أي بيانات قائمة.
-- الصلاحيات: affairs.view للاطلاع، ولكل نوع كتابة صلاحيته (attendance و leaves و permits و discipline و messages).
-- الجداول الجديدة تدخل النسخ الاحتياطي (14) تلقائيًا.
begin;

do $$ begin
  if to_regprocedure('public.my_display_name()') is null then raise exception 'شغّل الملف 15_supervision.sql أولًا، ثم أعد تشغيل هذا الملف'; end if;
end $$;

-- ---------- الجداول ----------
-- سجل لكل طالب في كل يوم. الكتابة عبر attendance_save فقط، حتى لا يُحفظ يوم ناقص.
create table if not exists public.attendance (
  student_id text not null references public.students (id),
  day date not null,
  section_id text not null references public.sections (id),   -- شعبته يوم التسجيل، فلا يتغير السجل بعد نقله
  status text not null check (status in ('present', 'absent', 'excused')),
  note text not null default '',
  recorded_by text not null default '',
  updated_at timestamptz not null default now(),
  primary key (student_id, day)
);
create index if not exists attendance_day_idx on public.attendance (day, section_id);

-- الإجازة والفصل المؤقت لا يغيّران العلامة المسجَّلة، بل تُحسب عند القراءة (attendance_view)؛ فحذف إجازة أُدخلت خطأً يعيد الأيام كما كانت.
create table if not exists public.student_leaves (
  id uuid primary key default gen_random_uuid(),
  student_id text not null references public.students (id),
  kind text not null default 'leave' check (kind in ('leave', 'suspension')),
  from_day date not null,
  to_day date not null,
  reason text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  constraint student_leaves_period_check check (to_day >= from_day and to_day - from_day <= 366)
);
create index if not exists student_leaves_student_idx on public.student_leaves (student_id, from_day, to_day);

-- أعمدة «كشف أذونات الطلاب» في السجل الإداري
create table if not exists public.student_permits (
  id uuid primary key default gen_random_uuid(),
  student_id text not null references public.students (id),
  day date not null,
  kind text not null check (kind in ('late', 'exit')),   -- تأخير أو مغادرة
  arrive_time time,
  leave_time time,
  reason text not null default '',
  notes text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  constraint student_permits_time_check check (case kind when 'late' then arrive_time is not null else leave_time is not null end)
);
create index if not exists student_permits_day_idx on public.student_permits (day);
create index if not exists student_permits_student_idx on public.student_permits (student_id);

create table if not exists public.discipline_records (
  id uuid primary key default gen_random_uuid(),
  student_id text not null references public.students (id),
  day date not null,
  kind text not null default 'violation' check (kind in ('violation', 'warning')),   -- مخالفة أو إنذار
  violation text not null check (length(btrim(violation)) between 1 and 2000),
  action text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists discipline_records_student_idx on public.discipline_records (student_id, day);

create table if not exists public.wa_templates (
  key text primary key,
  title text not null check (length(btrim(title)) between 1 and 120),
  body text not null check (length(btrim(body)) between 1 and 3500),
  sort int not null default 100,
  fixed boolean not null default false,   -- تستعمله أزرار الموقع: يُعدَّل نصه ولا يُحذف
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);

-- أرشيف الرسائل: تكتبه الدالة send-whatsapp، والموقع يضيف فقط ما فُتح يدويًا في واتساب (opened)
create table if not exists public.wa_messages (
  id uuid primary key default gen_random_uuid(),
  batch_id text not null,
  external_id text not null,       -- معرّف الرسالة داخل الدفعة؛ يمنع تكرارها
  kind text not null,              -- مفتاح القالب، أو custom
  title text not null default '',
  student_ids text[] not null default '{}',
  names text not null default '',
  phone text not null default '',
  body text not null default '',
  status text not null default 'queued',   -- queued sending sent delivered read failed cancelled rejected nophone opened
  error text,
  sent_at timestamptz,
  delivered_at timestamptz,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  unique (batch_id, external_id)
);
create index if not exists wa_messages_created_idx on public.wa_messages (created_at desc);
create index if not exists wa_messages_students_idx on public.wa_messages using gin (student_ids);

-- ---------- من سجّل ----------
-- الاسم من الحساب لا من المتصفح. دالة الإرسال تكتب بمفتاح الخدمة (بلا مستخدم) فيبقى ما أرسلته.
create or replace function public.affairs_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then new.created_by := public.my_display_name(); end if;
  return new;
end $$;
revoke all on function public.affairs_stamp() from public, anon, authenticated;
drop trigger if exists affairs_stamp on public.student_leaves;
create trigger affairs_stamp before insert on public.student_leaves for each row execute function public.affairs_stamp();
drop trigger if exists affairs_stamp on public.student_permits;
create trigger affairs_stamp before insert on public.student_permits for each row execute function public.affairs_stamp();
drop trigger if exists affairs_stamp on public.discipline_records;
create trigger affairs_stamp before insert on public.discipline_records for each row execute function public.affairs_stamp();
drop trigger if exists affairs_stamp on public.wa_messages;
create trigger affairs_stamp before insert on public.wa_messages for each row execute function public.affairs_stamp();

create or replace function public.wa_templates_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin new.updated_at := now(); new.updated_by := coalesce(public.my_display_name(), ''); return new; end $$;
revoke all on function public.wa_templates_touch() from public, anon, authenticated;
drop trigger if exists wa_templates_touch on public.wa_templates;
create trigger wa_templates_touch before insert or update on public.wa_templates for each row execute function public.wa_templates_touch();

-- ---------- الصلاحيات ----------
alter table public.attendance enable row level security;
alter table public.student_leaves enable row level security;
alter table public.student_permits enable row level security;
alter table public.discipline_records enable row level security;
alter table public.wa_templates enable row level security;
alter table public.wa_messages enable row level security;
revoke all on public.attendance, public.student_leaves, public.student_permits, public.discipline_records, public.wa_templates, public.wa_messages from anon, authenticated;

grant select on public.attendance to authenticated;
grant select, delete on public.student_leaves, public.student_permits, public.discipline_records to authenticated;
grant insert (student_id, kind, from_day, to_day, reason), update (kind, from_day, to_day, reason) on public.student_leaves to authenticated;
grant insert (student_id, day, kind, arrive_time, leave_time, reason, notes), update (day, kind, arrive_time, leave_time, reason, notes) on public.student_permits to authenticated;
grant insert (student_id, day, kind, violation, action), update (day, kind, violation, action) on public.discipline_records to authenticated;
grant select, delete, insert (key, title, body, sort), update (title, body, sort) on public.wa_templates to authenticated;
grant select, insert (batch_id, external_id, kind, title, student_ids, names, phone, body, status) on public.wa_messages to authenticated;
grant select, insert, update on public.wa_messages to service_role;

-- ---------- الحضور ----------
-- الحالة الفعلية: الغائب في يوم إجازة أو فصل مؤقت يصير leave أو suspension. من حضر في إجازته يبقى حاضرًا. mark: العلامة المسجَّلة.
create or replace view public.attendance_view with (security_invoker = true) as
  select a.student_id, a.day, a.section_id, a.status as mark,
    case when a.status = 'absent' then coalesce(l.kind, 'absent') else a.status end as status,
    a.note, coalesce(l.reason, '') as leave_reason, a.recorded_by, a.updated_at
  from public.attendance a
  left join lateral (
    select v.kind, v.reason from public.student_leaves v
    where v.student_id = a.student_id and a.day between v.from_day and v.to_day
    order by (v.kind = 'suspension') desc, v.created_at desc limit 1) l on true;
revoke all on public.attendance_view from public, anon, authenticated;
grant select on public.attendance_view to authenticated;

-- ملخص فترة لكل طالب (بصلاحيات المنادي). longest: أطول غياب متصل في الأيام المسجَّلة.
create or replace function public.attendance_summary(p_from date, p_to date)
returns table (student_id text, present int, absent int, excused int, leave int, suspension int, absent_days date[], longest int)
language sql stable set search_path = '' as $$
  with v as (
    select x.student_id, x.day, x.status, row_number() over (partition by x.student_id order by x.day) as rn
    from public.attendance_view x where x.day between p_from and p_to
  ), runs as materialized (   -- بلا materialized يُعاد حسابها لكل طالب، فيبطؤ تقرير العام
    select g.student_id, count(*)::int as n from (
      select v.student_id, v.rn - row_number() over (partition by v.student_id order by v.day) as grp from v where v.status = 'absent') g
    group by g.student_id, g.grp
  )
  select v.student_id, count(*) filter (where v.status = 'present')::int, count(*) filter (where v.status = 'absent')::int,
    count(*) filter (where v.status = 'excused')::int, count(*) filter (where v.status = 'leave')::int, count(*) filter (where v.status = 'suspension')::int,
    coalesce(array_agg(v.day order by v.day) filter (where v.status = 'absent'), '{}'),
    coalesce((select max(r.n) from runs r where r.student_id = v.student_id), 0)
  from v group by v.student_id order by v.student_id
$$;
revoke all on function public.attendance_summary(date, date) from public, anon;
grant execute on function public.attendance_summary(date, date) to authenticated;

-- ---------- قوالب الرسائل ----------
-- تُعدَّل من الطلاب ← الرسائل ← القوالب، وإعادة تشغيل هذا الملف لا تغيّر نصًا عُدّل.
-- لكل الرسائل: {الاسم} {الاسم_الأول} {الشعبة} {التاريخ} {المركز}
insert into public.wa_templates (key, title, body, sort, fixed) values
  ('absence', 'غياب اليوم', E'السلام عليكم ورحمة الله وبركاته،\nولي الأمر الكريم، نحيطكم علمًا بغياب الطالب/ة {الاسم} عن الدوام اليوم {التاريخ}.\nنرجو إبلاغ الإدارة بسبب الغياب.\nإدارة {المركز}', 1, true),
  ('repeat', 'تكرار الغياب', E'السلام عليكم ورحمة الله وبركاته،\nولي الأمر الكريم، نحيطكم علمًا بتكرار غياب الطالب/ة {الاسم}، وعدد أيام الغياب {العدد} في الفترة من {من} إلى {إلى}.\nنأمل متابعة الانتظام في الدوام والتواصل مع الإدارة عند وجود ظرف.\nإدارة {المركز}', 2, true),
  ('leave', 'إجازة طالب', E'السلام عليكم ورحمة الله وبركاته،\nولي الأمر الكريم، سُجّلت إجازة للطالب/ة {الاسم} من {من} إلى {إلى}، ولن تُحتسب أيامها غيابًا.\nإدارة {المركز}', 3, true),
  ('suspension', 'فصل مؤقت', E'السلام عليكم ورحمة الله وبركاته،\nولي الأمر الكريم، نحيطكم علمًا بأنه تقرر فصل الطالب/ة {الاسم} فصلًا مؤقتًا من {من} إلى {إلى}، والسبب: {السبب}.\nنرجو مراجعة الإدارة.\nإدارة {المركز}', 4, true),
  ('permit', 'إذن طالب', E'السلام عليكم ورحمة الله وبركاته،\nولي الأمر الكريم، سُجّل إذن {النوع} للطالب/ة {الاسم} يوم {اليوم} الساعة {الوقت}، والسبب: {السبب}.\nإدارة {المركز}', 5, true),
  ('discipline', 'مخالفة أو إنذار', E'السلام عليكم ورحمة الله وبركاته،\nولي الأمر الكريم، نحيطكم علمًا بتسجيل {النوع} على الطالب/ة {الاسم} يوم {اليوم}: {المخالفة}.\nالإجراء: {الإجراء}.\nنأمل تعاونكم لما فيه مصلحة الطالب/ة.\nإدارة {المركز}', 6, true),
  ('urgent', 'تنويه عام', E'السلام عليكم ورحمة الله وبركاته،\nأولياء الأمور الكرام،\n(اكتب التنويه هنا)\nإدارة {المركز}', 7, false)
on conflict (key) do nothing;

commit;
