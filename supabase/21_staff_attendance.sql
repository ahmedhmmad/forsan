-- 21: حضور وغياب العاملين. شغّله، ثم أعد تشغيل 17_permissions.sql (فيه الصلاحيتان وسياسة القراءة و staff_attendance_save و staff_attendance_clear).
-- يمكن إعادة تشغيله بأمان: يضيف جدولًا واحدًا فقط، ولا يغيّر أي بيانات قائمة. الجدول يدخل النسخ الاحتياطي (14) تلقائيًا.
begin;

do $$ begin
  if to_regclass('public.staff') is null then raise exception 'شغّل الملف 02_school_data.sql أولًا، ثم أعد تشغيل هذا الملف'; end if;

  -- أول تشغيل فقط: تُمنح المجموعتان الصلاحيتين مرة واحدة، فلا تعودان إن أزالهما المدير العام بعدها.
  -- في قاعدة جديدة لا مجموعات بعد، فيضعها 17 مع المجموعتين.
  if to_regclass('public.staff_attendance') is null then
    -- سجل لكل عامل في كل يوم. الكتابة عبر staff_attendance_save فقط.
    create table public.staff_attendance (
      staff_id text not null references public.staff (id),
      day date not null,
      status text not null check (status in ('present', 'absent', 'excused', 'leave')),
      arrive_time time,   -- لمن تأخر
      leave_time time,    -- لمن غادر مبكرًا
      note text not null default '',
      recorded_by text not null default '',
      updated_at timestamptz not null default now(),
      primary key (staff_id, day),
      constraint staff_attendance_time_check check (status = 'present' or (arrive_time is null and leave_time is null))
    );
    if to_regclass('public.user_groups') is not null then
      update public.user_groups g set perms = g.perms || array(select k from unnest(case g.key
          when 'manager' then array['staff.att_view'] else array['staff.att_view', 'staff.attendance'] end) k where k <> all (g.perms)),
        updated_at = now()
      where g.key in ('manager', 'registrar');
    end if;
  end if;
end $$;

create index if not exists staff_attendance_day_idx on public.staff_attendance (day);
alter table public.staff_attendance enable row level security;
revoke all on public.staff_attendance from anon, authenticated;
grant select on public.staff_attendance to authenticated;

commit;
