-- 23: الدعم النفسي (وحدة الإرشاد النفسي والتوجيه الطلابي): الاستشارات، المتابعة، الجلسات الفردية، حصص التوجيه الجمعي.
-- شغّله، ثم أعد تشغيل 17_permissions.sql (فيه الصلاحيات الثلاث وسياسات هذه الجداول ودالة الاعتماد set_psych_status). قبل ذلك لا يقرؤها أحد.
-- يمكن إعادة تشغيله بأمان: يضيف أربعة جداول فقط، ولا يغيّر أي بيانات قائمة. الجداول تدخل النسخ الاحتياطي (14) تلقائيًا.
-- الأعمدة التي تملؤها القاعدة (الشعبة، من سجّل، الحالة، الاعتماد) غير ممنوحة للمتصفح.
begin;

do $$ begin
  if to_regclass('public.students') is null or to_regprocedure('public.my_display_name()') is null then
    raise exception 'شغّل 02_school_data.sql و15_supervision.sql أولًا، ثم أعد تشغيل هذا الملف';
  end if;

  -- أول تشغيل فقط: تُمنح المجموعتان مرة واحدة، فلا تعود الصلاحية إن أزالها المدير العام بعدها.
  -- في قاعدة جديدة لا مجموعات بعد، فيضعها 17 مع المجموعتين.
  if to_regclass('public.psych_sessions') is null then
    create table public.psych_consultations (
      id uuid primary key default gen_random_uuid(),
      student_id text not null references public.students (id),
      section_name text not null default '',   -- شعبته وقت التسجيل، فلا يتغير السجل بعد نقله
      day date not null,
      kind text not null check (kind in ('individual', 'group', 'family', 'urgent', 'followup')),
      problem text not null default '' check (length(problem) <= 4000),
      note text not null default '' check (length(note) <= 4000),
      source text not null check (source in ('self', 'teacher', 'admin', 'parent', 'observed')),
      created_by uuid,
      created_by_name text not null default '',
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    create table public.psych_followups (
      id uuid primary key default gen_random_uuid(),
      student_id text not null references public.students (id),
      section_name text not null default '',
      day date not null,
      problem text not null check (problem in ('psych', 'social', 'educational', 'behavior', 'health', 'other')),
      note text not null default '' check (length(note) <= 4000),
      created_by uuid,
      created_by_name text not null default '',
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    create table public.psych_sessions (
      id uuid primary key default gen_random_uuid(),
      student_id text not null references public.students (id),
      section_name text not null default '',
      day date not null,
      domain text not null check (domain in ('psych', 'social', 'educational', 'behavior', 'health')),
      goal text not null default '' check (length(goal) <= 4000),
      techniques text not null default '' check (length(techniques) <= 4000),
      process text not null default '' check (length(process) <= 4000),   -- سير الجلسة
      recommendations text not null default '' check (length(recommendations) <= 4000),
      status text not null default 'draft' check (status in ('draft', 'review', 'approved')),
      sent_by text not null default '',
      approver_note text not null default '',
      approved_by text not null default '',
      approved_at timestamptz,
      created_by uuid,
      created_by_name text not null default '',
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    create table public.psych_groups (
      id uuid primary key default gen_random_uuid(),
      day date not null,
      section_ids text[] not null check (cardinality(section_ids) between 1 and 30),
      section_names text not null default '',
      topic text not null default '' check (length(topic) <= 4000),
      goals text not null default '' check (length(goals) <= 4000),
      tools text not null default '' check (length(tools) <= 4000),
      points text not null default '' check (length(points) <= 4000),
      recommendations text not null default '' check (length(recommendations) <= 4000),
      status text not null default 'draft' check (status in ('draft', 'review', 'approved')),
      sent_by text not null default '',
      approver_note text not null default '',
      approved_by text not null default '',
      approved_at timestamptz,
      created_by uuid,
      created_by_name text not null default '',
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    if to_regclass('public.user_groups') is not null then
      update public.user_groups g set perms = g.perms || array(select k from unnest(case g.key
          when 'manager' then array['psych.view', 'psych.approve'] else array['psych.view', 'psych.write'] end) k where k <> all (g.perms)),
        updated_at = now()
      where g.key in ('manager', 'supervisor');
    end if;
  end if;
end $$;

create index if not exists psych_consultations_day_idx on public.psych_consultations (day);
create index if not exists psych_followups_day_idx on public.psych_followups (day);
create index if not exists psych_sessions_day_idx on public.psych_sessions (day);
create index if not exists psych_groups_day_idx on public.psych_groups (day);

-- من سجّل وشعبة الطالب تكتبهما القاعدة
create or replace function public.psych_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_by_name := coalesce(public.my_display_name(), '');
  end if;
  if tg_table_name = 'psych_groups' then
    if tg_op = 'INSERT' or new.section_ids is distinct from old.section_ids then
      if exists (select 1 from unnest(new.section_ids) x where x is null or not exists (select 1 from public.sections s where s.id = x)) then
        raise exception 'الشعبة غير موجودة. حدّث الصفحة.';
      end if;
      new.section_names := coalesce((select string_agg(s.name, '، ' order by s.sort) from public.sections s where s.id = any (new.section_ids)), '');
    end if;
  elsif tg_op = 'INSERT' or new.student_id is distinct from old.student_id then
    new.section_name := coalesce((select s.name from public.students t join public.sections s on s.id = t.section_id where t.id = new.student_id), '');
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
revoke all on function public.psych_stamp() from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['psych_consultations', 'psych_followups', 'psych_sessions', 'psych_groups'] loop
    execute format('drop trigger if exists psych_stamp on public.%I', t);
    execute format('create trigger psych_stamp before insert or update on public.%I for each row execute function public.psych_stamp()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, delete on public.%I to authenticated', t);
  end loop;
end $$;

grant insert (student_id, day, kind, problem, note, source), update (day, kind, problem, note, source) on public.psych_consultations to authenticated;
grant insert (student_id, day, problem, note), update (day, problem, note) on public.psych_followups to authenticated;
grant insert (student_id, day, domain, goal, techniques, process, recommendations), update (day, domain, goal, techniques, process, recommendations) on public.psych_sessions to authenticated;
grant insert (day, section_ids, topic, goals, tools, points, recommendations), update (day, section_ids, topic, goals, tools, points, recommendations) on public.psych_groups to authenticated;

commit;
