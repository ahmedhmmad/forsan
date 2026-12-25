-- 22: طلبات إجازة العاملين. شغّله بعد 21، ثم أعد تشغيل 17_permissions.sql (فيه الصلاحيتان وسياسة القراءة ودوال الطلب والبتّ والإلغاء).
-- يمكن إعادة تشغيله بأمان: يضيف جدولًا واحدًا فقط، ولا يغيّر أي بيانات قائمة. الجدول يدخل النسخ الاحتياطي (14) تلقائيًا.
begin;

do $$ begin
  if to_regclass('public.staff_attendance') is null then raise exception 'شغّل الملف 21_staff_attendance.sql أولًا، ثم أعد تشغيل هذا الملف'; end if;

  -- أول تشغيل فقط: تُمنح المجموعتان مرة واحدة، فلا تعود الصلاحية إن أزالها المدير العام بعدها
  if to_regclass('public.leave_requests') is null then
    -- الكتابة عبر leave_request و leave_decide و leave_cancel فقط. لا يُعدَّل الطلب ولا يُحذف.
    create table public.leave_requests (
      id uuid primary key default gen_random_uuid(),
      staff_id text not null references public.staff (id),
      kind text not null check (kind in ('days', 'periods')),   -- أيام كاملة، أو إذن لحصص في يوم
      from_day date not null,
      to_day date not null,
      periods int[] not null default '{}',
      reason text not null check (length(btrim(reason)) between 1 and 500),
      status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
      decision_note text not null default '',   -- سبب الرفض
      created_by text not null default '',
      created_at timestamptz not null default now(),
      decided_by text not null default '',      -- من وافق أو رفض أو ألغى
      decided_at timestamptz,
      constraint leave_requests_period_check check (to_day >= from_day and to_day - from_day <= 366),
      constraint leave_requests_periods_check check (case kind
        when 'days' then periods = '{}'
        else from_day = to_day and cardinality(periods) > 0 and periods <@ array[1, 2, 3, 4, 5, 6, 7, 8, 9] end)
    );
    if to_regclass('public.user_groups') is not null then
      update public.user_groups g set perms = g.perms || array[case g.key when 'teacher' then 'leave.own' else 'leave.approve' end], updated_at = now()
      where g.key in ('teacher', 'manager') and not (case g.key when 'teacher' then 'leave.own' else 'leave.approve' end = any (g.perms));
    end if;
  end if;
end $$;

create index if not exists leave_requests_staff_idx on public.leave_requests (staff_id, from_day, to_day);
alter table public.leave_requests enable row level security;
revoke all on public.leave_requests from anon, authenticated;
grant select on public.leave_requests to authenticated;

commit;
notify pgrst, 'reload schema';
