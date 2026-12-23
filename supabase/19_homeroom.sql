-- 19: مربو الفصول: كل مربٍّ يسجّل حضور شعبته من صفحة مخصوصة، لليوم أو ليوم سابق. شغّله بعد 17. يمكن إعادة تشغيله بأمان.
-- يضيف دوال وجدولًا واحدًا للروابط السرية، ولا يغيّر أي بيانات عند تشغيله ولا يحذف.
-- الشعبة لمن هو مربيها في sections.homeroom_staff_id، ما دام سجله في العاملين «نشط». الدخول بطريقتين:
--   أ) حساب مفعّل مربوط بسجل العامل (profiles.staff_id): homeroom_sheet و homeroom_save.
--   ب) رابط سري يصدره المدير العام: homeroom_link_sheet و homeroom_link_save. لا رابط يعمل قبل إصداره.
-- لا يخرج منها إلا أسماء طلاب الشعبة وعلاماتهم: بلا هواتف ولا سبب الإجازة.
begin;

do $$ begin
  if to_regclass('public.attendance') is null or to_regprocedure('public.has_perm(text)') is null then
    raise exception 'شغّل 16_student_affairs.sql ثم 17_permissions.sql أولًا، ثم أعد تشغيل هذا الملف';
  end if;
end $$;

-- خارج public: لا يصل إليه الموقع مباشرة، ولا يدخل النسخة الاحتياطية، فلا تعيد الاستعادة رابطًا أُلغي
create schema if not exists homeroom_private;
revoke all on schema homeroom_private from public, anon, authenticated;
-- يُحفظ بصمة الرمز لا الرمز نفسه، فلا يمكن عرض الرابط ثانيةً: يُصدر غيره
create table if not exists homeroom_private.links (
  staff_id text primary key references public.staff (id) on delete cascade,
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  last_used timestamptz
);
revoke all on homeroom_private.links from public, anon, authenticated;

create or replace function homeroom_private.today() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Africa/Cairo')::date $$;

-- العامل صاحب الحساب الحالي
create or replace function homeroom_private.me() returns text language sql stable set search_path = '' as $$
  select s.id from public.profiles p join public.staff s on s.id = p.staff_id
  where p.id = auth.uid() and p.role <> 'pending' and s.status = 'نشط'
$$;

-- العامل صاحب الرابط
create or replace function homeroom_private.by_token(p_token text) returns text language plpgsql set search_path = '' as $$
declare v text;
begin
  update homeroom_private.links l set last_used = now() from public.staff s
  where l.token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) and s.id = l.staff_id and s.status = 'نشط' returning l.staff_id into v;
  if v is null then raise exception 'هذا الرابط غير صالح أو أُلغي. اطلب رابطًا جديدًا من إدارة المركز.'; end if;
  return v;
end $$;

-- الصيغ السابقة بلا يوم (قبل السماح بالأيام السابقة)
drop function if exists public.homeroom_sheet();
drop function if exists public.homeroom_link_sheet(text);
drop function if exists homeroom_private.sheet(text);

create or replace function homeroom_private.sheet(p_staff text, p_day date) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('day', p_day, 'today', homeroom_private.today(), 'name', coalesce((select name from public.staff where id = p_staff), ''), 'sections', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
      'recorded_by', (select max(a.recorded_by) from public.attendance a where a.section_id = c.id and a.day = p_day),
      'recorded', exists (select 1 from public.attendance a where a.section_id = c.id and a.day = p_day),
      'students', coalesce((
        select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'mark', a.status, 'note', coalesce(a.note, ''),
          'leave', (select l.kind from public.student_leaves l where l.student_id = s.id and p_day between l.from_day and l.to_day order by (l.kind = 'suspension') desc limit 1)) order by s.name)
        from public.students s left join public.attendance a on a.student_id = s.id and a.day = p_day
        where s.section_id = c.id and s.status = 'نشط'), '[]')) order by c.sort)
    from public.sections c where c.homeroom_staff_id = p_staff), '[]'))
$$;

-- p_marks ما غيّره المربي فقط، و p_roll من رآهم في الكشف: أول تسجيل لليوم المختار يجعل بقيتهم حاضرين (كما في attendance_save بالملف 17)
create or replace function homeroom_private.save(p_staff text, p_who text, p_section text, p_day date, p_marks jsonb, p_roll jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare m jsonb; fresh boolean;
begin
  if not exists (select 1 from public.sections where id = p_section and homeroom_staff_id = p_staff) then raise exception 'لم تعد هذه الشعبة مسندة إليك. حدّث الصفحة.'; end if;
  if p_day is null then raise exception 'اختر اليوم'; end if;
  if p_day > homeroom_private.today() then raise exception 'لا يُسجَّل الحضور ليوم لم يأتِ بعد'; end if;
  if jsonb_typeof(p_marks) is distinct from 'array' or jsonb_typeof(p_roll) is distinct from 'array' then raise exception 'بيانات الحضور غير صالحة'; end if;
  fresh := not exists (select 1 from public.attendance where section_id = p_section and day = p_day);
  for m in select * from jsonb_array_elements(p_marks) loop
    if coalesce(m ->> 'status', '') not in ('present', 'absent', 'excused') then raise exception 'علامة غير صالحة'; end if;
    if not exists (select 1 from public.students s where s.id = m ->> 'id' and s.section_id = p_section and s.status = 'نشط') then
      raise exception 'تغيّرت قائمة الشعبة بعد أن فتحتها. حدّث الصفحة ثم أعد المحاولة.';
    end if;
    insert into public.attendance as a (student_id, day, section_id, status, note, recorded_by)
    values (m ->> 'id', p_day, p_section, m ->> 'status', case when m ->> 'status' = 'present' then '' else left(btrim(coalesce(m ->> 'note', '')), 300) end, p_who)
    on conflict (student_id, day) do update set status = excluded.status, recorded_by = excluded.recorded_by, updated_at = now(),
      note = case when excluded.status <> 'present' and m ->> 'note' is null then a.note else excluded.note end;
  end loop;
  if fresh then
    insert into public.attendance (student_id, day, section_id, status, recorded_by)
    select s.id, p_day, p_section, case when exists (select 1 from public.student_leaves l where l.student_id = s.id and p_day between l.from_day and l.to_day) then 'absent' else 'present' end, p_who
    from public.students s where s.section_id = p_section and s.status = 'نشط' and p_roll ? s.id
    on conflict (student_id, day) do nothing;
  end if;
  return homeroom_private.sheet(p_staff, p_day);
end $$;
revoke all on all functions in schema homeroom_private from public, anon, authenticated;

-- ---------- أ) بالحساب ----------
create or replace function public.homeroom_sheet(p_day date default null) returns jsonb language sql stable security definer set search_path = '' as $$ select homeroom_private.sheet(homeroom_private.me(), coalesce(p_day, homeroom_private.today())) $$;
create or replace function public.homeroom_save(p_section text, p_day date, p_marks jsonb, p_roll jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v text := homeroom_private.me();
begin
  if v is null then raise insufficient_privilege; end if;
  return homeroom_private.save(v, (select name from public.staff where id = v), p_section, p_day, p_marks, p_roll);
end $$;
revoke all on function public.homeroom_sheet(date) from public, anon;
revoke all on function public.homeroom_save(text, date, jsonb, jsonb) from public, anon;
grant execute on function public.homeroom_sheet(date) to authenticated;
grant execute on function public.homeroom_save(text, date, jsonb, jsonb) to authenticated;

-- ---------- ب) بالرابط السري (بلا تسجيل دخول) ----------
create or replace function public.homeroom_link_sheet(p_token text, p_day date default null) returns jsonb language plpgsql security definer set search_path = '' as $$
begin return homeroom_private.sheet(homeroom_private.by_token(p_token), coalesce(p_day, homeroom_private.today())); end $$;
create or replace function public.homeroom_link_save(p_token text, p_section text, p_day date, p_marks jsonb, p_roll jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v text := homeroom_private.by_token(p_token);
begin return homeroom_private.save(v, (select name from public.staff where id = v) || ' (رابط)', p_section, p_day, p_marks, p_roll); end $$;
revoke all on function public.homeroom_link_sheet(text, date) from public;
revoke all on function public.homeroom_link_save(text, text, date, jsonb, jsonb) from public;
grant execute on function public.homeroom_link_sheet(text, date) to anon, authenticated;
grant execute on function public.homeroom_link_save(text, text, date, jsonb, jsonb) to anon, authenticated;

-- ---------- الإدارة: المدير العام وحده ----------
create or replace function public.homeroom_admin() returns table (section_id text, staff_id text, has_account boolean, link_at timestamptz, last_used timestamptz, recorded_by text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  return query select c.id, c.homeroom_staff_id, exists (select 1 from public.profiles p where p.staff_id = c.homeroom_staff_id and p.role <> 'pending'), l.created_at, l.last_used,
    (select max(a.recorded_by) from public.attendance a where a.section_id = c.id and a.day = homeroom_private.today())
  from public.sections c left join homeroom_private.links l on l.staff_id = c.homeroom_staff_id order by c.sort;
end $$;

create or replace function public.homeroom_assign(p_section text, p_staff text) returns void language plpgsql security definer set search_path = '' as $$
declare v_name text; v_staff text := nullif(p_staff, '');
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  if v_staff is not null then
    select name into v_name from public.staff where id = v_staff and status = 'نشط';
    if v_name is null then raise exception 'العامل غير موجود أو غير نشط'; end if;
  end if;
  update public.sections set homeroom_staff_id = v_staff, homeroom = coalesce(v_name, '') where id = p_section;
  if not found then raise exception 'الشعبة غير موجودة'; end if;
  -- الشعبة المعروضة في سجل العامل: للمربي السابق شعبة أخرى إن كانت له، وإلا فلا شيء
  update public.staff s set homeroom_section_id = (select c.id from public.sections c where c.homeroom_staff_id = s.id order by c.sort limit 1) where s.homeroom_section_id = p_section and s.id is distinct from v_staff;
  update public.staff set homeroom_section_id = p_section where id = v_staff;
end $$;

-- رابط جديد: يُبطل السابق، ويُعرض الرمز مرة واحدة
create or replace function public.homeroom_link_new(p_staff text) returns text language plpgsql security definer set search_path = '' as $$
declare v text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  if not exists (select 1 from public.staff s join public.sections c on c.homeroom_staff_id = s.id where s.id = p_staff and s.status = 'نشط') then raise exception 'هذا العامل ليس مربيًا لأي شعبة، أو سجله غير نشط'; end if;
  insert into homeroom_private.links (staff_id, token_hash) values (p_staff, sha256(convert_to(v, 'UTF8')))
  on conflict (staff_id) do update set token_hash = excluded.token_hash, created_at = now(), last_used = null;
  return v;
end $$;
create or replace function public.homeroom_link_off(p_staff text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  delete from homeroom_private.links where staff_id = p_staff;
end $$;
revoke all on function public.homeroom_admin() from public, anon;
revoke all on function public.homeroom_assign(text, text) from public, anon;
revoke all on function public.homeroom_link_new(text) from public, anon;
revoke all on function public.homeroom_link_off(text) from public, anon;
grant execute on function public.homeroom_admin() to authenticated;
grant execute on function public.homeroom_assign(text, text) to authenticated;
grant execute on function public.homeroom_link_new(text) to authenticated;
grant execute on function public.homeroom_link_off(text) to authenticated;

commit;
notify pgrst, 'reload schema';
