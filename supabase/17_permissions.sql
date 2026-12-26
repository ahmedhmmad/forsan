-- 17: نظام الصلاحيات: قائمة صلاحيات محددة، ومجموعات (الأدوار الحالية ومجموعات جديدة مثل «نائب مدير»)، وتفعيل صلاحية أو تعطيلها لشخص بعينه.
-- شغّله بعد 16 (على قاعدة قائمة: 01 المحدَّث ثم 15 ثم 16 إن لم تُشغَّل من قبل، ثم هذا الملف). يمكن إعادة تشغيله بأمان.
-- يضيف جدول user_groups وعمودين في profiles، ويستبدل سياسات القراءة والكتابة. لا يغيّر بيانات الطلاب والعاملين والدرجات، ولا مجموعة عُدّلت من الموقع.
-- «مالك واحد»: كل سياسة أو دالة تفحص صلاحية معرّفة هنا فقط، فإعادة تشغيل الملفات السابقة لا تعيد القواعد القديمة.
-- الفحص دائمًا بـ has_perm('مفتاح')، والمدير العام له كل الصلاحيات. إدارة المستخدمين والمجموعات والنسخ الاحتياطي له وحده: من يملكها يستطيع منح نفسه كل شيء.
begin;

do $$ begin
  if to_regclass('public.student_details') is null or to_regclass('public.staff_details') is null or to_regclass('public.teacher_evals') is null or to_regclass('public.wa_messages') is null then
    raise exception 'شغّل الملفات السابقة بالترتيب أولًا (آخرها 15_supervision.sql ثم 16_student_affairs.sql)، ثم أعد تشغيل هذا الملف';
  end if;
  if position('x-act-role' in (select prosrc from pg_catalog.pg_proc where oid = 'public.my_role()'::regprocedure)) = 0 then
    raise exception 'شغّل الملف 01_foundation.sql المحدَّث أولًا، ثم أعد تشغيل هذا الملف';
  end if;
end $$;

-- ---------- قائمة الصلاحيات ----------
-- needs: ما لا تعمل الصلاحية بدونه (القائمة كاملة، لا المباشر فقط). الأسماء المعروضة في js/permissions.js، والمفاتيح و needs فيه مطابقة لهذه.
create or replace function public.perm_catalog() returns table (sort int, key text, needs text[])
language sql immutable set search_path = '' as $$
  values
    (1, 'students.view', '{}'::text[]),
    (2, 'students.file', '{students.view}'),
    (3, 'students.add', '{students.view,students.file}'),
    (4, 'students.edit', '{students.view,students.file}'),
    (5, 'affairs.view', '{students.view}'),
    (6, 'affairs.attendance', '{students.view,affairs.view}'),
    (7, 'affairs.clear', '{students.view,affairs.view,affairs.attendance}'),
    (8, 'affairs.leaves', '{students.view,affairs.view}'),
    (9, 'affairs.permits', '{students.view,affairs.view}'),
    (10, 'affairs.discipline', '{students.view,affairs.view}'),
    (11, 'affairs.messages', '{students.view,affairs.view}'),
    (12, 'staff.view', '{}'),
    (13, 'staff.private', '{staff.view}'),
    (14, 'staff.add', '{staff.view,staff.private}'),
    (15, 'staff.edit', '{staff.view,staff.private}'),
    (16, 'grades.own', '{}'),
    (17, 'grades.view', '{students.view}'),
    (18, 'grades.enter', '{students.view,grades.view}'),
    (19, 'grades.config', '{students.view,grades.view}'),
    (20, 'reports.view', '{students.view,students.file}'),
    (21, 'supervision.view', '{staff.view}'),
    (22, 'supervision.write', '{staff.view,supervision.view}'),
    (23, 'supervision.approve', '{staff.view,supervision.view}'),
    (24, 'supervision.settings', '{staff.view,supervision.view}'),
    (25, 'supervision.own', '{}'),
    (26, 'staff.att_view', '{staff.view}'),
    (27, 'staff.attendance', '{staff.view,staff.att_view}'),
    (28, 'leave.own', '{}'),
    (29, 'leave.approve', '{staff.view}'),
    (30, 'psych.view', '{students.view}'),
    (31, 'psych.write', '{students.view,psych.view}'),
    (32, 'psych.approve', '{students.view,psych.view}'),
    (33, 'forms.view', '{students.view}'),
    (34, 'forms.issue', '{students.view,forms.view}')
$$;
revoke all on function public.perm_catalog() from public, anon, authenticated;

-- ---------- المجموعات ----------
-- المفتاح هو قيمة profiles.role و extra_roles. المجموعات الأساسية (builtin) تُعدَّل صلاحياتها ولا يُغيَّر اسمها ولا تُحذف.
-- «مدير عام» و«بانتظار التفعيل» ليستا هنا: الأولى لها كل شيء، والثانية لا شيء.
create table if not exists public.user_groups (
  key text primary key check (key ~ '^[a-z][a-z0-9]{1,30}$' and key not in ('superadmin', 'pending')),
  name text not null unique check (length(btrim(name)) between 1 and 60),
  perms text[] not null default '{}',
  builtin boolean not null default false,
  sort int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into public.user_groups (key, name, builtin, sort, perms) values
  ('manager', 'مدير', true, 1, '{students.view,students.file,affairs.view,staff.view,staff.private,grades.view,reports.view,supervision.view,supervision.approve,staff.att_view,leave.approve,psych.view,psych.approve,forms.view,forms.issue}'),
  ('supervisor', 'مشرف تربوي', true, 2, '{students.view,affairs.view,staff.view,supervision.view,supervision.write,psych.view,psych.write}'),
  ('registrar', 'سكرتارية', true, 3, '{students.view,affairs.view,affairs.attendance,affairs.leaves,affairs.permits,affairs.discipline,affairs.messages,staff.view,staff.att_view,staff.attendance,forms.view,forms.issue}'),
  ('teacher', 'معلم', true, 4, '{grades.own,supervision.own,leave.own}')
on conflict (key) do nothing;

alter table public.user_groups enable row level security;
revoke all on public.user_groups from anon, authenticated;
grant select on public.user_groups to authenticated;   -- الكتابة عبر save_group و delete_group فقط
drop policy if exists user_groups_read on public.user_groups;
create policy user_groups_read on public.user_groups for select to authenticated using ((select public.my_role()) <> 'pending');

-- ما فُعّل لهذا الشخص زيادة على مجموعته، وما عُطّل عنه منها
alter table public.profiles add column if not exists perm_on text[] not null default '{}';
alter table public.profiles add column if not exists perm_off text[] not null default '{}';
-- الدور صار مفتاح مجموعة، فتتحقق منه الدوال أدناه. مفتاح بلا مجموعة لا صلاحيات له.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles drop constraint if exists profiles_extra_roles_check;
alter table public.profiles add constraint profiles_extra_roles_check check (not extra_roles && array['superadmin', 'pending']);

-- ---------- الصلاحيات الفعلية ----------
-- صلاحيات المجموعة + ما فُعّل للشخص − ما عُطّل عنه، ثم يسقط كل ما ينقصه شيء مما يحتاجه
create or replace function public.perms_for(p_role text, p_on text[], p_off text[]) returns text[]
language sql stable set search_path = '' as $$
  select case when p_role = 'superadmin' then (select array_agg(c.key order by c.sort) from public.perm_catalog() c)
    else coalesce((
      select array_agg(c.key order by c.sort)
      from public.user_groups g
      cross join lateral (select array(select unnest(g.perms) union select unnest(p_on) except select unnest(p_off)) as has) b
      join public.perm_catalog() c on c.key = any (b.has) and c.needs <@ b.has
      where g.key = p_role), '{}') end
$$;
revoke all on function public.perms_for(text, text[], text[]) from public, anon, authenticated;

create or replace function public.has_perm(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p = any (public.perms_for(public.my_role(), x.perm_on, x.perm_off)) from public.profiles x where x.id = (select auth.uid())), false)
$$;
revoke all on function public.has_perm(text) from public, anon;
grant execute on function public.has_perm(text) to authenticated;

-- صلاحيات المستخدم الحالي في كل مجموعة له: { "teacher": [...], "supervisor": [...] }. للواجهة فقط.
create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_object_agg(r.role, to_jsonb(public.perms_for(r.role, x.perm_on, x.perm_off)))
    from public.profiles x, lateral (select x.role union select unnest(x.extra_roles)) r (role)
    where x.id = (select auth.uid()) and x.role <> 'pending'), '{}')
$$;
revoke all on function public.my_access() from public, anon;
grant execute on function public.my_access() to authenticated;

-- ---------- إدارة المستخدمين والمجموعات (المدير العام فقط) ----------
create or replace function public.check_perms(p text[]) returns text[]
language plpgsql stable set search_path = '' as $$
declare bad text;
begin
  select x into bad from unnest(coalesce(p, '{}')) x where x is null or x not in (select c.key from public.perm_catalog() c) limit 1;
  if found then raise exception 'صلاحية غير معروفة: %', coalesce(bad, '—'); end if;
  return array(select c.key from public.perm_catalog() c where c.key = any (coalesce(p, '{}')) order by c.sort);
end $$;
revoke all on function public.check_perms(text[]) from public, anon, authenticated;

-- p_key فارغ: مجموعة جديدة. ترجع المفتاح.
create or replace function public.save_group(p_key text, p_name text, p_perms text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare k text := nullif(p_key, ''); nm text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'); ps text[] := public.check_perms(p_perms); g public.user_groups;
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  if length(nm) not between 1 and 60 then raise exception 'اكتب اسم المجموعة (60 حرفًا على الأكثر)'; end if;
  if nm in ('مدير عام', 'بانتظار التفعيل') or exists (select 1 from public.user_groups x where x.name = nm and x.key is distinct from k) then raise exception 'اسم المجموعة مستعمل من قبل'; end if;
  if k is null then
    insert into public.user_groups (key, name, perms) values ('g' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), nm, ps) returning key into k;
    return k;
  end if;
  select * into g from public.user_groups where key = k for update;
  if not found then raise exception 'المجموعة لم تعد موجودة'; end if;
  if g.builtin and nm <> g.name then raise exception 'لا يمكن تغيير اسم مجموعة أساسية'; end if;
  update public.user_groups set name = nm, perms = ps, updated_at = now() where key = k;
  return k;
end $$;
revoke all on function public.save_group(text, text, text[]) from public, anon;
grant execute on function public.save_group(text, text, text[]) to authenticated;

create or replace function public.delete_group(p_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare c int;
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  lock table public.profiles in share row exclusive mode;   -- لا تُمنح لأحد أثناء حذفها
  select count(*) into c from public.profiles where role = p_key or p_key = any (extra_roles);
  if c > 0 then raise exception 'المجموعة مستعملة في % من الحسابات. انقلهم إلى مجموعة أخرى أولًا.', c; end if;
  delete from public.user_groups where key = p_key and not builtin;
  if not found then raise exception 'لا يمكن حذف هذه المجموعة'; end if;
end $$;
revoke all on function public.delete_group(text) from public, anon;
grant execute on function public.delete_group(text) to authenticated;

-- صلاحيات خاصة بشخص. القائمتان المرسلتان تحلان محل السابقتين؛ وفارغتان: يعود إلى صلاحيات مجموعته.
create or replace function public.set_user_perms(target uuid, p_on text[], p_off text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare a text[] := public.check_perms(p_on); b text[] := public.check_perms(p_off); r text;
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  if a && b then raise exception 'لا تكون الصلاحية مفعّلة ومعطّلة معًا'; end if;
  select role into r from public.profiles where id = target for update;
  if not found then raise exception 'الحساب غير موجود'; end if;
  if r = 'superadmin' then raise exception 'المدير العام له كل الصلاحيات دائمًا'; end if;
  update public.profiles set perm_on = a, perm_off = b where id = target;
end $$;
revoke all on function public.set_user_perms(uuid, text[], text[]) from public, anon;
grant execute on function public.set_user_perms(uuid, text[], text[]) to authenticated;

create or replace function public.set_user_role(target uuid, new_role text, new_name text, new_staff text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  if new_role is null or (new_role not in ('pending', 'superadmin') and not exists (select 1 from public.user_groups g where g.key = new_role)) then raise exception 'دور غير صالح'; end if;
  if target = auth.uid() and new_role <> 'superadmin' then raise exception 'لا يمكنك إزالة صلاحية المدير العام عن نفسك'; end if;
  update public.profiles set role = new_role, full_name = btrim(coalesce(new_name, '')), staff_id = nullif(btrim(coalesce(new_staff, '')), ''),
    extra_roles = array_remove(extra_roles, new_role)
  where id = target;
end $$;
revoke all on function public.set_user_role(uuid, text, text, text) from public, anon;
grant execute on function public.set_user_role(uuid, text, text, text) to authenticated;

-- المجموعات الإضافية لمن له أكثر من مهمة؛ القائمة المرسلة تحل محل السابقة
create or replace function public.set_extra_roles(target uuid, roles text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  if exists (select 1 from unnest(coalesce(roles, '{}')) r where r is null or not exists (select 1 from public.user_groups g where g.key = r)) then raise exception 'دور إضافي غير صالح'; end if;
  update public.profiles p set extra_roles = array(select distinct r from unnest(coalesce(roles, '{}')) r where r <> p.role order by r)
  where p.id = target;
  if not found then raise exception 'الحساب غير موجود'; end if;
end $$;
revoke all on function public.set_extra_roles(uuid, text[]) from public, anon;
grant execute on function public.set_extra_roles(uuid, text[]) to authenticated;

-- الملف الشخصي: صاحبه والمدير العام
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (id = (select auth.uid()) or (select public.my_role()) = 'superadmin');

-- ---------- الطلاب ----------
drop policy if exists students_read on public.students;
drop policy if exists students_supervisor_read on public.students;
create policy students_read on public.students for select to authenticated using ((select public.has_perm('students.view')));
drop policy if exists students_insert on public.students;
create policy students_insert on public.students for insert to authenticated
  with check ((select public.has_perm('students.add')) and length(btrim(name)) between 1 and 200);
drop policy if exists students_update on public.students;
create policy students_update on public.students for update to authenticated
  using ((select public.has_perm('students.edit')))
  with check ((select public.has_perm('students.edit')) and length(btrim(name)) between 1 and 200);

drop policy if exists student_details_read on public.student_details;
create policy student_details_read on public.student_details for select to authenticated using ((select public.has_perm('students.file')));
drop policy if exists student_details_insert on public.student_details;
create policy student_details_insert on public.student_details for insert to authenticated
  with check ((select public.has_perm('students.add')) or (select public.has_perm('students.edit')));
drop policy if exists student_details_update on public.student_details;
create policy student_details_update on public.student_details for update to authenticated
  using ((select public.has_perm('students.edit'))) with check ((select public.has_perm('students.edit')));

-- ---------- العاملون ----------
-- الجدول نفسه فيه رقم الهوية (اسم الدخول) والميلاد والعنوان، فقراءته لمن له staff.private. وغيره يقرأ القائمة من supervisor_staff().
drop policy if exists staff_read on public.staff;
create policy staff_read on public.staff for select to authenticated using ((select public.has_perm('staff.private')));
drop policy if exists staff_insert on public.staff;
create policy staff_insert on public.staff for insert to authenticated
  with check ((select public.has_perm('staff.add')) and length(btrim(name)) between 1 and 200);
drop policy if exists staff_update on public.staff;
create policy staff_update on public.staff for update to authenticated
  using ((select public.has_perm('staff.edit')))
  with check ((select public.has_perm('staff.edit')) and length(btrim(name)) between 1 and 200);

drop policy if exists staff_details_read on public.staff_details;
create policy staff_details_read on public.staff_details for select to authenticated using ((select public.has_perm('staff.private')));
drop policy if exists staff_details_insert on public.staff_details;
create policy staff_details_insert on public.staff_details for insert to authenticated
  with check ((select public.has_perm('staff.add')) or (select public.has_perm('staff.edit')));
drop policy if exists staff_details_update on public.staff_details;
create policy staff_details_update on public.staff_details for update to authenticated
  using ((select public.has_perm('staff.edit'))) with check ((select public.has_perm('staff.edit')));

-- قائمة العاملين بلا رقم الهوية وتاريخ الميلاد والعنوان
create or replace function public.supervisor_staff() returns table (id text, name text, category text, is_teacher boolean, job text, specialty text,
  subject text, qualification text, phone text, status text, start_date date, end_date date, homeroom_section_id text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, s.category, s.is_teacher, s.job, s.specialty, s.subject, s.qualification, s.phone, s.status, s.start_date, s.end_date, s.homeroom_section_id
  from public.staff s where (select public.has_perm('staff.view')) order by s.name
$$;
revoke all on function public.supervisor_staff() from public, anon;
grant execute on function public.supervisor_staff() to authenticated;

-- ---------- دوام العاملين (الجدول في 21_staff_attendance.sql؛ بعد تشغيله يُعاد تشغيل هذا الملف) ----------
do $$ begin
  if to_regclass('public.staff_attendance') is not null then
    drop policy if exists staff_attendance_read on public.staff_attendance;
    create policy staff_attendance_read on public.staff_attendance for select to authenticated using ((select public.has_perm('staff.att_view')));
  end if;
end $$;

-- حفظ يوم، كله أو لا شيء. p_rows: ما غيّره المستخدم [{ id, status, arrive, leave, note, was }]، فلا يعيد علامات سجّلها غيره.
-- was: ما كان أمامه عند فتح الكشف { status, arrive, leave, note }، أو null إن لم يكن للعامل سجل. إن غيّره غيره بعدها يُرفض الحفظ.
-- أول تسجيل لليوم: بقية من في p_roll (من رآهم في الكشف) يُسجَّلون حاضرين. اليوم المسجَّل من قبل لا يُضاف إليه إلا p_rows.
create or replace function public.staff_attendance_save(p_day date, p_rows jsonb, p_roll jsonb default '[]') returns int
language plpgsql security definer set search_path = '' as $$
declare m jsonb; who text; fresh boolean; here boolean; old record; seen jsonb; same boolean;
begin
  if not public.has_perm('staff.attendance') then raise insufficient_privilege; end if;
  if p_day is null then raise exception 'اختر اليوم'; end if;
  if p_day > (now() at time zone 'Africa/Cairo')::date then raise exception 'لا يُسجَّل الحضور ليوم لم يأتِ بعد'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'بيانات الحضور غير صالحة'; end if;
  -- بلا سياسة القراءة (17 شُغّل قبل 21 ولم يُعَد) يُحفظ ما لا يراه أحد
  if not exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'staff_attendance' and policyname = 'staff_attendance_read') then
    raise exception 'دوام العاملين لم يُجهَّز بعد: أعد تشغيل 17_permissions.sql بعد 21_staff_attendance.sql، ثم حدّث الصفحة.';
  end if;
  perform pg_advisory_xact_lock(hashtext('staff_attendance ' || p_day));   -- حفظان لليوم نفسه يتتابعان
  who := public.my_display_name();
  fresh := not exists (select 1 from public.staff_attendance x where x.day = p_day);
  for m in select * from jsonb_array_elements(p_rows) loop
    if not exists (select 1 from public.staff s where s.id = m ->> 'id' and s.status = 'نشط' and (s.start_date is null or s.start_date <= p_day)) then
      raise exception 'تغيّرت قائمة العاملين بعد أن فتحتها. حدّث الصفحة ثم أعد المحاولة.';
    end if;
    here := m ->> 'status' = 'present';
    select * into old from public.staff_attendance x where x.staff_id = m ->> 'id' and x.day = p_day;
    if found then
      seen := m -> 'was';
      -- بلا was: لم يرَ سجلًا، فلا يُستبدل إلا «حاضر» بلا وقت ولا ملاحظة (ما يُسجَّل تلقائيًا)
      if jsonb_typeof(seen) is distinct from 'object' then seen := '{"status": "present"}'; end if;
      same := old.status = seen ->> 'status' and old.arrive_time is not distinct from nullif(seen ->> 'arrive', '')::time
        and old.leave_time is not distinct from nullif(seen ->> 'leave', '')::time and old.note = btrim(coalesce(seen ->> 'note', ''));
      -- من طابق تعديلُه المحفوظَ لا يخسر أحد شيئًا
      if not same and not (old.status = m ->> 'status' and old.note = btrim(coalesce(m ->> 'note', ''))
          and old.arrive_time is not distinct from case when here then nullif(m ->> 'arrive', '')::time end
          and old.leave_time is not distinct from case when here then nullif(m ->> 'leave', '')::time end) then
        raise exception 'عدّل شخص آخر دوام «%» بعد أن فتحت الكشف. حدّث الصفحة ثم أعد المحاولة.', (select s.name from public.staff s where s.id = m ->> 'id');
      end if;
    end if;
    insert into public.staff_attendance (staff_id, day, status, arrive_time, leave_time, note, recorded_by)
    values (m ->> 'id', p_day, m ->> 'status', case when here then nullif(m ->> 'arrive', '')::time end,
      case when here then nullif(m ->> 'leave', '')::time end, btrim(coalesce(m ->> 'note', '')), who)
    on conflict (staff_id, day) do update set status = excluded.status, arrive_time = excluded.arrive_time, leave_time = excluded.leave_time,
      note = excluded.note, recorded_by = excluded.recorded_by, updated_at = now();
  end loop;
  if fresh then
    -- من له إجازة أيام موافق عليها يُسجَّل غائبًا، وتظهر «إجازة» عند العرض. داخل if: الجدول في 22 وقد لا يكون شُغّل
    if to_regclass('public.leave_requests') is not null and extract(dow from p_day) not in (4, 5) then
      insert into public.staff_attendance (staff_id, day, status, recorded_by)
      select s.id, p_day, 'absent', who from public.staff s
      where s.status = 'نشط' and (s.start_date is null or s.start_date <= p_day) and coalesce(p_roll, '[]'::jsonb) ? s.id
        and exists (select 1 from public.leave_requests l where l.staff_id = s.id and l.status = 'approved' and l.kind = 'days' and p_day between l.from_day and l.to_day)
      on conflict (staff_id, day) do nothing;
    end if;
    insert into public.staff_attendance (staff_id, day, status, recorded_by)
    select s.id, p_day, 'present', who from public.staff s
    where s.status = 'نشط' and (s.start_date is null or s.start_date <= p_day) and coalesce(p_roll, '[]'::jsonb) ? s.id
    on conflict (staff_id, day) do nothing;
  end if;
  return (select count(*) from public.staff_attendance x where x.day = p_day);
end $$;
revoke all on function public.staff_attendance_save(date, jsonb, jsonb) from public, anon;
grant execute on function public.staff_attendance_save(date, jsonb, jsonb) to authenticated;

-- إلغاء تسجيل يوم سُجّل خطأً
create or replace function public.staff_attendance_clear(p_day date) returns int
language plpgsql security definer set search_path = '' as $$
declare c int;
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  delete from public.staff_attendance where day = p_day;
  get diagnostics c = row_count;
  return c;
end $$;
revoke all on function public.staff_attendance_clear(date) from public, anon;
grant execute on function public.staff_attendance_clear(date) to authenticated;

-- ---------- الدرجات ----------
-- هل الطالب نشط وفي شعبة كُلّف بها المستخدم الحالي في هذه المادة؟
create or replace function public.is_my_class(stu text, subj text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.teacher_classes tc join public.students s on s.section_id = tc.section_id
    where tc.user_id = auth.uid() and s.id = stu and s.status = 'نشط' and tc.subject = subj)
$$;
revoke all on function public.is_my_class(text, text) from public, anon;
grant execute on function public.is_my_class(text, text) to authenticated;

-- طلاب المعلم (بلا هواتف): النشطون في الشعب المكلّف بها فقط (الموقوف لا يصل إلى المعلم)
create or replace function public.my_students() returns table (id text, name text, gender text, status text, section_id text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, s.gender, s.status, s.section_id from public.students s
  where (select public.has_perm('grades.own')) and s.status = 'نشط'
    and s.section_id in (select tc.section_id from public.teacher_classes tc where tc.user_id = auth.uid())
$$;
revoke all on function public.my_students() from public, anon;
grant execute on function public.my_students() to authenticated;

-- أسماء المعلمين المكلّفين، لشاشة متابعة الرصد (بلا بقية بيانات حساباتهم)
create or replace function public.assigned_teachers() returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(nullif(btrim(p.full_name), ''), split_part(p.email, '@', 1)) from public.profiles p
  where (select public.has_perm('grades.view')) and exists (select 1 from public.teacher_classes tc where tc.user_id = p.id)
$$;
revoke all on function public.assigned_teachers() from public, anon;
grant execute on function public.assigned_teachers() to authenticated;

drop policy if exists grade_items_read on public.grade_items;
create policy grade_items_read on public.grade_items for select to authenticated using ((select public.has_perm('grades.view')) or (select public.has_perm('grades.own')));
drop policy if exists grade_items_write on public.grade_items;
create policy grade_items_write on public.grade_items for all to authenticated
  using ((select public.has_perm('grades.config'))) with check ((select public.has_perm('grades.config')));

drop policy if exists teacher_classes_read on public.teacher_classes;
create policy teacher_classes_read on public.teacher_classes for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_perm('grades.view')));

drop policy if exists grades_read on public.grades;
create policy grades_read on public.grades for select to authenticated
  using ((select public.has_perm('grades.view')) or ((select public.has_perm('grades.own')) and public.is_my_class(student_id, subject)));
drop policy if exists grades_insert on public.grades;
create policy grades_insert on public.grades for insert to authenticated
  with check ((select public.has_perm('grades.enter')) or ((select public.has_perm('grades.own')) and public.is_my_class(student_id, subject)));
drop policy if exists grades_update on public.grades;
create policy grades_update on public.grades for update to authenticated
  using ((select public.has_perm('grades.enter')) or ((select public.has_perm('grades.own')) and public.is_my_class(student_id, subject)))
  with check ((select public.has_perm('grades.enter')) or ((select public.has_perm('grades.own')) and public.is_my_class(student_id, subject)));
drop policy if exists grades_delete on public.grades;
create policy grades_delete on public.grades for delete to authenticated
  using ((select public.has_perm('grades.enter')) or ((select public.has_perm('grades.own')) and public.is_my_class(student_id, subject)));
drop function if exists public.can_grade(text, text);   -- حلّت محلها is_my_class مع has_perm

-- ---------- الإشراف ----------
-- شعب كل معلم ومواده، لتعبئة قوائم تقرير الزيارة
create or replace function public.teacher_loads() returns table (staff_id text, section_id text, subject text)
language sql stable security definer set search_path = '' as $$
  select p.staff_id, tc.section_id, tc.subject from public.teacher_classes tc join public.profiles p on p.id = tc.user_id
  where (select public.has_perm('supervision.view')) and p.staff_id is not null
$$;
revoke all on function public.teacher_loads() from public, anon;
grant execute on function public.teacher_loads() to authenticated;

drop policy if exists visits_read on public.visits;
create policy visits_read on public.visits for select to authenticated using ((select public.has_perm('supervision.view')));
drop policy if exists visits_write on public.visits;
create policy visits_write on public.visits for all to authenticated
  using ((select public.has_perm('supervision.write'))) with check ((select public.has_perm('supervision.write')));
drop policy if exists visit_statements_read on public.visit_statements;
create policy visit_statements_read on public.visit_statements for select to authenticated using ((select public.has_perm('supervision.view')));
drop policy if exists visit_statements_write on public.visit_statements;
create policy visit_statements_write on public.visit_statements for all to authenticated
  using ((select public.has_perm('supervision.write'))) with check ((select public.has_perm('supervision.write')));

drop policy if exists teacher_evals_read on public.teacher_evals;
create policy teacher_evals_read on public.teacher_evals for select to authenticated using ((select public.has_perm('supervision.view')));
drop policy if exists teacher_evals_insert on public.teacher_evals;
create policy teacher_evals_insert on public.teacher_evals for insert to authenticated with check ((select public.has_perm('supervision.write')));
drop policy if exists teacher_evals_update on public.teacher_evals;
create policy teacher_evals_update on public.teacher_evals for update to authenticated   -- في مرحلة التحرير فقط
  using ((select public.has_perm('supervision.write')) and status = 'edit') with check ((select public.has_perm('supervision.write')) and status = 'edit');
drop policy if exists supervision_settings_read on public.supervision_settings;
create policy supervision_settings_read on public.supervision_settings for select to authenticated using ((select public.has_perm('supervision.view')));
drop policy if exists supervision_settings_update on public.supervision_settings;
create policy supervision_settings_update on public.supervision_settings for update to authenticated
  using ((select public.has_perm('supervision.settings'))) with check ((select public.has_perm('supervision.settings')));

-- p_seen: قيمة updated_at للنسخة المفتوحة أمام المدير؛ إن عُدّل التقرير بعدها يُرفض الاعتماد.
create or replace function public.set_visit_approval(p_id uuid, p_approve boolean, p_seen timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.visits;
begin
  if not public.has_perm('supervision.approve') then raise insufficient_privilege; end if;
  select * into v from public.visits where id = p_id for update;
  if not found then raise exception 'التقرير لم يعد موجودًا'; end if;
  if v.updated_at is distinct from p_seen then raise exception 'عُدّل التقرير بعد أن فتحته. راجع النسخة الأخيرة ثم أعد المحاولة.'; end if;
  update public.visits set approved_by = case when p_approve then public.my_display_name() else '' end,
    approved_at = case when p_approve then now() end where id = p_id;
end $$;
revoke all on function public.set_visit_approval(uuid, boolean, timestamptz) from public, anon;
grant execute on function public.set_visit_approval(uuid, boolean, timestamptz) to authenticated;

-- المراحل: edit ← review (من يكتب) ← approved ← published (من يعتمد). الإعادة إلى edit: من يعتمد من أي مرحلة، ومن يكتب قبل الاعتماد فقط.
create or replace function public.set_eval_status(p_staff text, p_to text, p_note text, p_seen timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.teacher_evals; boss boolean := public.has_perm('supervision.approve'); writer boolean := public.has_perm('supervision.write');
begin
  if not (boss or writer) then raise insufficient_privilege; end if;
  select * into e from public.teacher_evals where staff_id = p_staff for update;
  if not found then raise exception 'لا يوجد تقييم لهذا المعلم بعد'; end if;
  if e.updated_at is distinct from p_seen then raise exception 'تغيّر التقييم بعد أن فتحته. راجع النسخة الأخيرة ثم أعد المحاولة.'; end if;

  if e.status = 'edit' and p_to = 'review' then
    if not writer then raise insufficient_privilege; end if;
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

-- إخفاء تقييم منشور عن المعلم أو إظهاره
create or replace function public.set_eval_visible(p_staff text, p_visible boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_perm('supervision.settings') then raise insufficient_privilege; end if;
  update public.teacher_evals set visible = p_visible where staff_id = p_staff;
end $$;
revoke all on function public.set_eval_visible(text, boolean) from public, anon;
grant execute on function public.set_eval_visible(text, boolean) to authenticated;

-- النتائج المنشورة بعد حذف ما أُخفي منها على الخادم. من له supervision.view يرى الكل كما يراه المعلمون، ومن له supervision.own يصله تقييمه وحده.
create or replace function public.eval_results() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare everyone boolean := public.has_perm('supervision.view'); s public.supervision_settings; own text;
begin
  if not everyone and not public.has_perm('supervision.own') then return '[]'::jsonb; end if;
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
    where e.status = 'published' and e.visible and (everyone or e.staff_id = own)), '[]'::jsonb);
end $$;
revoke all on function public.eval_results() from public, anon;
grant execute on function public.eval_results() to authenticated;

-- ---------- شؤون الطلاب ----------
drop policy if exists attendance_read on public.attendance;
create policy attendance_read on public.attendance for select to authenticated using ((select public.has_perm('affairs.view')));

drop policy if exists student_leaves_read on public.student_leaves;
create policy student_leaves_read on public.student_leaves for select to authenticated using ((select public.has_perm('affairs.view')));
drop policy if exists student_leaves_write on public.student_leaves;
create policy student_leaves_write on public.student_leaves for all to authenticated
  using ((select public.has_perm('affairs.leaves'))) with check ((select public.has_perm('affairs.leaves')));

drop policy if exists student_permits_read on public.student_permits;
create policy student_permits_read on public.student_permits for select to authenticated using ((select public.has_perm('affairs.view')));
drop policy if exists student_permits_write on public.student_permits;
create policy student_permits_write on public.student_permits for all to authenticated
  using ((select public.has_perm('affairs.permits'))) with check ((select public.has_perm('affairs.permits')));

drop policy if exists discipline_records_read on public.discipline_records;
create policy discipline_records_read on public.discipline_records for select to authenticated using ((select public.has_perm('affairs.view')));
drop policy if exists discipline_records_write on public.discipline_records;
create policy discipline_records_write on public.discipline_records for all to authenticated
  using ((select public.has_perm('affairs.discipline'))) with check ((select public.has_perm('affairs.discipline')));

drop policy if exists wa_templates_read on public.wa_templates;
create policy wa_templates_read on public.wa_templates for select to authenticated using ((select public.has_perm('affairs.messages')));
drop policy if exists wa_templates_insert on public.wa_templates;
create policy wa_templates_insert on public.wa_templates for insert to authenticated with check ((select public.has_perm('affairs.messages')));
drop policy if exists wa_templates_update on public.wa_templates;
create policy wa_templates_update on public.wa_templates for update to authenticated
  using ((select public.has_perm('affairs.messages'))) with check ((select public.has_perm('affairs.messages')));
drop policy if exists wa_templates_delete on public.wa_templates;
create policy wa_templates_delete on public.wa_templates for delete to authenticated using ((select public.has_perm('affairs.messages')) and not fixed);

drop policy if exists wa_messages_read on public.wa_messages;
create policy wa_messages_read on public.wa_messages for select to authenticated using ((select public.has_perm('affairs.messages')));
drop policy if exists wa_messages_opened on public.wa_messages;
create policy wa_messages_opened on public.wa_messages for insert to authenticated with check ((select public.has_perm('affairs.messages')) and status = 'opened');

-- حفظ يوم أو أكثر لشعبة، كلها أو لا شيء. p_days: [{ day, marks: [{ id, status, note }], roll: [id] }]
-- marks ما غيّره المستخدم فقط، فلا يعيد شخص علامات سجّلها غيره. status = 'none' يحذف سجل الطالب في اليوم (لم يكن ملتحقًا بعد).
-- أول تسجيل لليوم: بقية من في roll يُسجَّلون حاضرين (والمجاز غائبًا، فيظهر مجازًا). roll هم من رآهم المستخدم في الكشف، فلا يُسجَّل حاضرًا
-- من أُضيف إلى الشعبة بعد فتحه؛ وبلا roll: كل النشطين في الشعبة. اليوم المسجَّل من قبل لا تُضاف إليه إلا marks.
-- note إن لم تُرسل تبقى كما هي، وتُمسح عند تحويل الطالب إلى حاضر.
create or replace function public.attendance_save(p_section text, p_days jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare d jsonb; m jsonb; v_day date; who text; fresh boolean; saved int := 0; today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if not public.has_perm('affairs.attendance') then raise insufficient_privilege; end if;
  if jsonb_typeof(p_days) is distinct from 'array' then raise exception 'بيانات الحضور غير صالحة'; end if;
  if not exists (select 1 from public.sections where id = p_section) then raise exception 'الشعبة غير موجودة'; end if;
  who := public.my_display_name();
  for d in select * from jsonb_array_elements(p_days) loop
    v_day := (d ->> 'day')::date;
    if v_day is null then raise exception 'اختر اليوم'; end if;
    if v_day > today then raise exception 'لا يُسجَّل الحضور ليوم لم يأتِ بعد'; end if;
    fresh := not exists (select 1 from public.attendance x where x.section_id = p_section and x.day = v_day);
    for m in select * from jsonb_array_elements(coalesce(d -> 'marks', '[]'::jsonb)) loop
      -- الموقوف حاليًا يُسجَّل له ما قبل اليوم فقط (نقل كشف قديم)
      if not exists (select 1 from public.students s where s.id = m ->> 'id' and s.section_id = p_section and (s.status = 'نشط' or (s.status = 'موقوف' and v_day < today))) then
        raise exception 'تغيّرت قائمة الشعبة بعد أن فتحتها. حدّث الصفحة ثم أعد المحاولة.';
      end if;
      if m ->> 'status' = 'none' then delete from public.attendance x where x.student_id = m ->> 'id' and x.day = v_day; continue; end if;
      insert into public.attendance as a (student_id, day, section_id, status, note, recorded_by)
      values (m ->> 'id', v_day, p_section, m ->> 'status', case when m ->> 'status' = 'present' then '' else btrim(coalesce(m ->> 'note', '')) end, who)
      on conflict (student_id, day) do update set status = excluded.status, recorded_by = excluded.recorded_by, updated_at = now(),
        note = case when excluded.status <> 'present' and m ->> 'note' is null then a.note else excluded.note end;
    end loop;
    if fresh then insert into public.attendance (student_id, day, section_id, status, recorded_by)
    select s.id, v_day, p_section,
      case when exists (select 1 from public.student_leaves l where l.student_id = s.id and v_day between l.from_day and l.to_day) then 'absent' else 'present' end, who
    from public.students s where s.section_id = p_section and s.status = 'نشط' and (d -> 'roll' is null or d -> 'roll' ? s.id)
      and not coalesce(d -> 'marks', '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('id', s.id, 'status', 'none'))
    on conflict (student_id, day) do nothing; end if;
    saved := saved + (select count(*) from public.attendance x where x.section_id = p_section and x.day = v_day);
  end loop;
  return saved;
end $$;
revoke all on function public.attendance_save(text, jsonb) from public, anon;
grant execute on function public.attendance_save(text, jsonb) to authenticated;

-- إلغاء تسجيل يوم سُجّل خطأً (عطلة مثلًا)
create or replace function public.attendance_clear(p_section text, p_day date) returns int
language plpgsql security definer set search_path = '' as $$
declare c int;
begin
  if not public.has_perm('affairs.clear') then raise insufficient_privilege; end if;
  delete from public.attendance where section_id = p_section and day = p_day;
  get diagnostics c = row_count;
  return c;
end $$;
revoke all on function public.attendance_clear(text, date) from public, anon;
grant execute on function public.attendance_clear(text, date) to authenticated;

-- ---------- طلبات الإجازة (الجدول في 22_leave_requests.sql؛ بعد تشغيله يُعاد تشغيل هذا الملف) ----------
-- سجل العامل لصاحب الحساب الحالي، ما دام مفعّلًا وسجله نشطًا
create or replace function public.my_staff_id() returns text
language sql stable security definer set search_path = '' as $$
  select s.id from public.profiles p join public.staff s on s.id = p.staff_id
  where p.id = auth.uid() and p.role <> 'pending' and s.status = 'نشط'
$$;
revoke all on function public.my_staff_id() from public, anon;
grant execute on function public.my_staff_id() to authenticated;

do $$ begin
  if to_regclass('public.leave_requests') is not null then
    drop policy if exists leave_requests_read on public.leave_requests;
    create policy leave_requests_read on public.leave_requests for select to authenticated using (
      ((select public.has_perm('leave.own')) and staff_id = (select public.my_staff_id()))
      or (select public.has_perm('leave.approve'))
      or (status = 'approved' and (select public.has_perm('staff.att_view'))));
  end if;
end $$;

create or replace function public.leave_request(p_kind text, p_from date, p_to date, p_periods int[], p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v text; today date := (now() at time zone 'Africa/Cairo')::date; ps int[]; why text := btrim(coalesce(p_reason, '')); new_id uuid;
begin
  if not public.has_perm('leave.own') then raise insufficient_privilege; end if;
  -- بلا سياسة القراءة (17 شُغّل قبل 22 ولم يُعَد) يُكتب طلب لا يراه صاحبه
  if not exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'leave_requests' and policyname = 'leave_requests_read') then
    raise exception 'طلبات الإجازة لم تُجهَّز بعد: أعد تشغيل 17_permissions.sql بعد 22_leave_requests.sql، ثم حدّث الصفحة.';
  end if;
  v := public.my_staff_id();
  if v is null then raise exception 'حسابك غير مربوط بسجل عامل نشط. راجع الإدارة.'; end if;
  if p_kind is null or p_kind not in ('days', 'periods') then raise exception 'اختر نوع الطلب'; end if;
  if p_from is null or p_to is null or p_to < p_from or (p_kind = 'periods' and p_to <> p_from) then raise exception 'تحقق من التاريخ'; end if;
  if why = '' then raise exception 'اكتب السبب'; end if;
  if length(why) > 500 then raise exception 'السبب أطول من 500 حرف'; end if;
  if p_from < today - 30 then raise exception 'لا يُقبل طلب لتاريخ أقدم من 30 يومًا'; end if;
  if p_from > today + 366 or p_to - p_from > 366 then raise exception 'التاريخ بعيد جدًا'; end if;
  -- الخميس 4 والجمعة 5 عطلة
  if not exists (select 1 from generate_series(0, p_to - p_from) k where extract(dow from p_from + k) not in (4, 5)) then raise exception 'لا يوجد يوم دوام في هذه المدة'; end if;
  ps := case when p_kind = 'periods' then array(select distinct x from unnest(p_periods) x order by x) else '{}' end;
  if p_kind = 'periods' and (cardinality(ps) = 0 or exists (select 1 from unnest(ps) x where x is null or x not between 1 and 9)) then raise exception 'اختر الحصص من 1 إلى 9'; end if;
  perform pg_advisory_xact_lock(hashtext('leave_requests ' || v));   -- طلبان للشخص نفسه يتتابعان
  if exists (select 1 from public.leave_requests l where l.staff_id = v and l.status in ('pending', 'approved') and l.from_day <= p_to and l.to_day >= p_from
      and (l.kind = 'days' or p_kind = 'days' or l.periods && ps)) then
    raise exception 'يتعارض مع طلب آخر لك (منتظر أو موافق عليه)';
  end if;
  insert into public.leave_requests (staff_id, kind, from_day, to_day, periods, reason, created_by)
  values (v, p_kind, p_from, p_to, ps, why, public.my_display_name()) returning id into new_id;
  return new_id;
end $$;
revoke all on function public.leave_request(text, date, date, int[], text) from public, anon;
grant execute on function public.leave_request(text, date, date, int[], text) to authenticated;

create or replace function public.leave_decide(p_id uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; note text := left(btrim(coalesce(p_note, '')), 500); me text;
begin
  if not public.has_perm('leave.approve') then raise insufficient_privilege; end if;
  select * into r from public.leave_requests l where l.id = p_id for update;
  if not found or r.status <> 'pending' then raise exception 'بُتّ في هذا الطلب أو أُلغي. حدّث الصفحة.'; end if;
  -- من profiles مباشرة: يبقى الطلب طلبه ولو صار سجله غير نشط
  select x.staff_id into me from public.profiles x where x.id = auth.uid();
  if r.staff_id = me and public.my_role() is distinct from 'superadmin' then raise exception 'لا تبتّ في طلبك أنت'; end if;
  if p_approve is null then raise exception 'اختر الموافقة أو الرفض'; end if;
  if not p_approve and note = '' then raise exception 'اكتب سبب الرفض'; end if;
  update public.leave_requests l set status = case when p_approve then 'approved' else 'rejected' end,
    decision_note = case when p_approve then '' else note end, decided_by = public.my_display_name(), decided_at = now() where l.id = p_id;
end $$;
revoke all on function public.leave_decide(uuid, boolean, text) from public, anon;
grant execute on function public.leave_decide(uuid, boolean, text) to authenticated;

-- المنتظر يلغيه صاحبه، والموافق عليه يلغيه من يبتّ
create or replace function public.leave_cancel(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; mine boolean; boss boolean := public.has_perm('leave.approve');
begin
  select * into r from public.leave_requests l where l.id = p_id for update;
  if not found then raise insufficient_privilege; end if;
  mine := coalesce(r.staff_id = (select x.staff_id from public.profiles x where x.id = auth.uid()), false);
  if not ((mine and public.has_perm('leave.own')) or boss) then raise insufficient_privilege; end if;
  if r.status = 'pending' then
    if not (mine and public.has_perm('leave.own')) then raise exception 'الطلب المنتظر يلغيه صاحبه. يمكنك رفضه.'; end if;
  elsif r.status = 'approved' then
    if not boss then raise exception 'إلغاء الطلب الموافق عليه للمدير'; end if;
    if mine and public.my_role() is distinct from 'superadmin' then raise exception 'لا تلغِ طلبك الموافق عليه أنت'; end if;
  else
    raise exception 'بُتّ في هذا الطلب أو أُلغي. حدّث الصفحة.';
  end if;
  update public.leave_requests l set status = 'cancelled', decided_by = public.my_display_name(), decided_at = now() where l.id = p_id;
end $$;
revoke all on function public.leave_cancel(uuid) from public, anon;
grant execute on function public.leave_cancel(uuid) to authenticated;

-- ---------- النماذج (الجدول في 24_forms.sql؛ بعد تشغيله يُعاد تشغيل هذا الملف) ----------
do $$ begin
  if to_regclass('public.form_records') is not null then
    drop policy if exists form_records_read on public.form_records;
    create policy form_records_read on public.form_records for select to authenticated using ((select public.has_perm('forms.view')));
    drop policy if exists form_records_write on public.form_records;
    create policy form_records_write on public.form_records for all to authenticated
      using ((select public.has_perm('forms.issue'))) with check ((select public.has_perm('forms.issue')));
  end if;
end $$;

-- ---------- الدعم النفسي (الجداول في 23_psych_support.sql؛ بعد تشغيله يُعاد تشغيل هذا الملف) ----------
-- الاستشارات والمتابعة: يكتبها من له psych.write. الجلسات والحصص: يعدّلها ما دامت مسودة، ثم تنتقل بالدالة أدناه.
do $$ declare t text; extra text; begin
  if to_regclass('public.psych_sessions') is not null then
    foreach t in array array['psych_consultations', 'psych_followups', 'psych_sessions', 'psych_groups'] loop
      extra := case when t in ('psych_sessions', 'psych_groups') then $q$ and status = 'draft'$q$ else '' end;
      execute format('drop policy if exists %I on public.%I', t || '_read', t);
      execute format('create policy %I on public.%I for select to authenticated using ((select public.has_perm(''psych.view'')))', t || '_read', t);
      execute format('drop policy if exists %I on public.%I', t || '_insert', t);
      execute format('create policy %I on public.%I for insert to authenticated with check ((select public.has_perm(''psych.write'')))', t || '_insert', t);
      execute format('drop policy if exists %I on public.%I', t || '_update', t);
      execute format('create policy %I on public.%I for update to authenticated using ((select public.has_perm(''psych.write''))%s) with check ((select public.has_perm(''psych.write''))%s)', t || '_update', t, extra, extra);
      execute format('drop policy if exists %I on public.%I', t || '_delete', t);
      execute format('create policy %I on public.%I for delete to authenticated using ((select public.has_perm(''psych.write''))%s)', t || '_delete', t, extra);
    end loop;
  end if;
end $$;

-- draft ← review (من يكتب) ← approved (من يعتمد). الإعادة إلى draft لمن يعتمد وحده، بملاحظة.
-- p_seen: قيمة updated_at للنسخة المفتوحة؛ إن تغيّر السجل بعدها يُرفض.
create or replace function public.set_psych_status(p_kind text, p_id uuid, p_to text, p_note text, p_seen timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare t text; cur text; at timestamptz; note text := left(btrim(coalesce(p_note, '')), 1000);
  boss boolean := public.has_perm('psych.approve'); writer boolean := public.has_perm('psych.write');
begin
  if not (boss or writer) then raise insufficient_privilege; end if;
  t := case p_kind when 'session' then 'psych_sessions' when 'group' then 'psych_groups' end;
  if t is null then raise exception 'نوع سجل غير معروف'; end if;
  if not exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_read') then
    raise exception 'الدعم النفسي لم يُجهَّز بعد: أعد تشغيل 17_permissions.sql بعد 23_psych_support.sql، ثم حدّث الصفحة.';
  end if;
  execute format('select status, updated_at from public.%I where id = $1 for update', t) into cur, at using p_id;
  if cur is null then raise exception 'السجل لم يعد موجودًا'; end if;
  if at is distinct from p_seen then raise exception 'تغيّر السجل بعد أن فتحته. راجع النسخة الأخيرة ثم أعد المحاولة.'; end if;

  if cur = 'draft' and p_to = 'review' then
    if not writer then raise insufficient_privilege; end if;
    execute format('update public.%I set status = ''review'', sent_by = public.my_display_name() where id = $1', t) using p_id;
  elsif cur = 'review' and p_to = 'approved' then
    if not boss then raise insufficient_privilege; end if;
    execute format('update public.%I set status = ''approved'', approver_note = $2, approved_by = public.my_display_name(), approved_at = now() where id = $1', t) using p_id, note;
  elsif cur in ('review', 'approved') and p_to = 'draft' then
    if not boss then raise insufficient_privilege; end if;
    if note = '' then raise exception 'اكتب ملاحظة تبيّن المطلوب تعديله'; end if;
    execute format('update public.%I set status = ''draft'', approver_note = $2, approved_by = '''', approved_at = null where id = $1', t) using p_id, note;
  else
    raise exception 'لا يمكن نقل السجل إلى هذه المرحلة';
  end if;
end $$;
revoke all on function public.set_psych_status(text, uuid, text, text, timestamptz) from public, anon;
grant execute on function public.set_psych_status(text, uuid, text, text, timestamptz) to authenticated;

commit;
