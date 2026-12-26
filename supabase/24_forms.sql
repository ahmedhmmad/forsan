-- 24: قسم النماذج: سجل النماذج الصادرة، ودالة تنفيذ أثر قرارات الفصل على سجل الطالب.
-- شغّله ثم أعد تشغيل 17_permissions.sql (فيه الصلاحيتان وسياسات القراءة والكتابة). يمكن إعادة تشغيله بأمان: يضيف فقط، ولا يغيّر أي بيانات قائمة.
-- الجدول يدخل النسخ الاحتياطي (14) تلقائيًا.
begin;

do $$ begin
  if to_regclass('public.student_leaves') is null or to_regprocedure('public.affairs_stamp()') is null then
    raise exception 'شغّل الملف 16_student_affairs.sql أولًا، ثم أعد تشغيل هذا الملف';
  end if;

  -- أول تشغيل فقط: تُمنح المجموعتان الصلاحيتين مرة واحدة، فلا تعودان إن أزالهما المدير العام بعدها.
  -- في قاعدة جديدة لا مجموعات بعد، فيضعها 17 مع المجموعتين.
  if to_regclass('public.form_records') is null then
    create table public.form_records (
      id uuid primary key default gen_random_uuid(),
      kind text not null,
      student_id text not null references public.students (id),
      section_id text references public.sections (id),   -- شعبته وقت الإصدار
      issued_on date not null,
      data jsonb not null default '{}',                  -- حقول النموذج
      status text not null,
      status_date date,                                  -- تاريخ التوقيع أو التسليم
      notes text not null default '',
      effect_at timestamptz,                             -- متى نُفّذ أثره على سجل الطالب
      leave_id uuid,                                     -- سجل الفصل المؤقت، بلا مفتاح أجنبي كي لا يتعثر حذف الإجازة أو الاستعادة
      voided_at timestamptz,                             -- قرار لم يُنفَّذ ثم تغيّرت حالة الطالب، فلا يُنفَّذ بعدها
      created_by text not null default '',
      created_at timestamptz not null default now(),
      -- قيم القوائم المنسدلة في سجلات الملفات
      constraint form_records_status_check check (case kind
        when 'no_transfer' then status in ('بانتظار التوقيع', 'تم التوقيع', 'مرفوض')
        when 'return_pledge' then status in ('تحت الملاحظة', 'ملتزم', 'إنذار نهائي', 'مخالف / فصل نهائي')
        when 'suspend_week' then status in ('قيد الانتظار', 'نعم', 'لا')
        when 'dismissal' then status in ('قيد الإبلاغ', 'تم الإبلاغ وتسليم النسخة', 'لم يحضر ولي الأمر')
        when 'responsibility' then status in ('بانتظار التوقيع', 'تم التوقيع والتسليم', 'مرفوض / يحتاج مراجعة')
        else false end)
    );
    if to_regclass('public.user_groups') is not null then
      update public.user_groups g set perms = g.perms || array(select k from unnest(array['forms.view', 'forms.issue']) k where k <> all (g.perms)),
        updated_at = now()
      where g.key in ('manager', 'registrar');
    end if;
  end if;
end $$;

create index if not exists form_records_kind_idx on public.form_records (kind, issued_on);
create index if not exists form_records_student_idx on public.form_records (student_id);
drop trigger if exists affairs_stamp on public.form_records;
create trigger affairs_stamp before insert on public.form_records for each row execute function public.affairs_stamp();

alter table public.form_records enable row level security;
revoke all on public.form_records from anon, authenticated;
grant select, delete on public.form_records to authenticated;
grant insert (kind, student_id, section_id, issued_on, data, status, status_date, notes),
  update (issued_on, data, status, status_date, notes, effect_at, leave_id) on public.form_records to authenticated;

-- قرار الفصل النهائي وتعهد العودة يخصّان حالة الطالب وقت إصدارهما: إن تغيّرت حالته (بنموذج أو من ملفه أو بالاستيراد)
-- أُلغي ما لم يُنفَّذ منهما، كي لا يُنفَّذ بعد أشهر فينقض ما جدّ بعده.
create or replace function public.form_records_void() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.form_records set voided_at = now()
  where student_id = new.id and kind in ('dismissal', 'return_pledge') and effect_at is null and voided_at is null;
  return null;
end $$;
revoke all on function public.form_records_void() from public, anon, authenticated;
drop trigger if exists form_records_void on public.students;
create trigger form_records_void after update of status on public.students
  for each row when (old.status is distinct from new.status) execute function public.form_records_void();

-- أثر القرار على سجل الطالب، مرة واحدة. security invoker: يمر بسياسات student_leaves و students، فلا يمنح إصدار النماذج صلاحية جديدة.
-- ترجع: leave (أضيف فصل مؤقت) | stopped | activated | done (نُفّذ من قبل) | void (أُلغي لتغيّر الحالة) | none (لا أثر للنوع، أو الحالة قائمة أصلًا)
-- p_stamp: يختم ما لا أثر له فقط، ويرجع pending بلا تغيير إن كان سيغيّر شيئًا. للختم الذي لا يسبقه سؤال.
create or replace function public.form_apply(p_id uuid, p_stamp boolean default false) returns text
language plpgsql security invoker set search_path = '' as $$
declare r public.form_records; st text; target text; res text := 'none'; lid uuid; a date; b date;
begin
  select * into r from public.form_records where id = p_id for update;
  if not found then raise insufficient_privilege; end if;
  if r.effect_at is not null then return 'done'; end if;
  if r.voided_at is not null then return 'void'; end if;
  a := nullif(r.data ->> 'from_day', '')::date;
  if r.kind = 'suspend_week' then
    if p_stamp then return 'pending'; end if;
    b := nullif(r.data ->> 'to_day', '')::date;
    if a is null or b is null then raise exception 'حدّد مدة الفصل أولًا'; end if;
    insert into public.student_leaves (student_id, kind, from_day, to_day, reason) values (r.student_id, 'suspension', a, b, coalesce(r.data ->> 'reasons', '')) returning id into lid;
    res := 'leave';
  elsif r.kind in ('dismissal', 'return_pledge') then
    if r.kind = 'dismissal' and a > (now() at time zone 'Africa/Cairo')::date then raise exception 'لم يحل تاريخ بدء الفصل بعد'; end if;
    target := case r.kind when 'dismissal' then 'موقوف' else 'نشط' end;
    select s.status into st from public.students s where s.id = r.student_id;
    if (r.kind = 'dismissal' and st is distinct from 'موقوف') or (r.kind = 'return_pledge' and st = 'موقوف') then
      if p_stamp then return 'pending'; end if;
      update public.form_records set effect_at = now() where id = p_id;   -- قبل تغيير الحالة، كي لا يُلغي المشغّل هذا القرار نفسه
      update public.students set status = target where id = r.student_id;
      if not found then raise insufficient_privilege; end if;
      res := case r.kind when 'dismissal' then 'stopped' else 'activated' end;
    end if;
  else
    return 'none';
  end if;
  update public.form_records set effect_at = now(), leave_id = lid where id = p_id;
  return res;
end $$;
revoke all on function public.form_apply(uuid, boolean) from public, anon;
grant execute on function public.form_apply(uuid, boolean) to authenticated;

commit;
