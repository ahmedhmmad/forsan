-- 18: استيراد الطلاب من كشف Excel (شاشة الطلاب، للمدير العام فقط). شغّله بعد 13 (قبل 17 أو بعده). يمكن إعادة تشغيله بأمان.
-- تشغيل هذا الملف يضيف دالة فقط ولا يغيّر أي بيانات. الكشف كله يُحفظ في معاملة واحدة أو لا يُحفظ منه شيء، ولا حذف فيه.
-- تعمل بصلاحيات المستخدم نفسه (security invoker)، فتبقى سياسات students و student_details سارية عليها.
begin;

-- p_rows: [{ id: معرّف الطالب أو null للجديد, national_id, name (للرسائل), student: {name, gender, phone, section_id}, details: {حقول student_details}, was: {القيمة الحالية لكل ما سيتغير، ومعها دائمًا name و gender و section_id و national_id} }]
-- الموجود تصل له الحقول المتغيرة فقط. was تكشف أي تعديل حدث بعد المعاينة، فلا يُكتب فوقه.
create or replace function public.students_import(p_rows jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  r jsonb; stu jsonb; det jsonb; patch jsonb; cur jsonb; sid text; nid text; bad text; sets text; added int := 0; changed int := 0;
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'الكشف فارغ'; end if;

  -- لا يُضاف أو يُعدَّل ملف طالب آخر حتى تنتهي هذه المعاملة، فيبقى فحص تكرار الهوية صحيحًا
  lock table public.student_details in share row exclusive mode;

  select x ->> 'national_id' into bad from jsonb_array_elements(p_rows) x where coalesce(x ->> 'national_id', '') !~ '^[0-9]{9}$' limit 1;
  if found then raise exception 'رقم هوية غير صحيح: %', coalesce(nullif(bad, ''), 'فارغ'); end if;
  select x ->> 'national_id' into bad from jsonb_array_elements(p_rows) x group by 1 having count(*) > 1 limit 1;
  if found then raise exception 'رقم الهوية % مكرر في الكشف', bad; end if;

  for r in select e from jsonb_array_elements(p_rows) e loop
    sid := r ->> 'id'; nid := r ->> 'national_id'; stu := coalesce(r -> 'student', '{}'); det := coalesce(r -> 'details', '{}'); patch := stu || det;

    select k into bad from jsonb_object_keys(stu) k where k not in ('name', 'gender', 'phone', 'section_id') limit 1;
    if not found then
      select k into bad from jsonb_object_keys(det) k where k in ('student_id', 'updated_at', 'updated_by') or not exists (
        select 1 from pg_catalog.pg_attribute a where a.attrelid = 'public.student_details'::regclass and a.attnum > 0 and not a.attisdropped and a.attname::text = k) limit 1;
    end if;
    if found then raise exception 'حقل لا يُستورد: %', bad; end if;

    select s.name into bad from public.student_details d join public.students s on s.id = d.student_id
    where d.national_id = nid and d.student_id is distinct from sid limit 1;
    if found then raise exception 'رقم الهوية % مسجّل للطالب «%». أعد اختيار الملف لفحصه من جديد.', nid, bad; end if;

    -- الجديد يلزمه كل ذلك، والموجود لا يُفرَّغ له ما أُرسل منه
    if exists (select 1 from unnest(array['name', 'gender', 'section_id']) k where (sid is null or stu ? k) and btrim(coalesce(stu ->> k, '')) = '')
      or (stu ? 'gender' and stu ->> 'gender' not in ('ذكر', 'أنثى')) then
      raise exception 'بيانات ناقصة للطالب «%»: الاسم والجنس والشعبة مطلوبة', r ->> 'name';
    end if;

    if sid is null then
      sid := gen_random_uuid()::text; added := added + 1;
      det := det || jsonb_build_object('national_id', nid);
      insert into public.students (id, name, gender, phone, status, section_id, section_inferred)
      values (sid, btrim(stu ->> 'name'), stu ->> 'gender', coalesce(stu ->> 'phone', ''), 'نشط', stu ->> 'section_id', false);
    else
      select to_jsonb(s) || coalesce(to_jsonb(d), '{}') into cur from public.students s left join public.student_details d on d.student_id = s.id where s.id = sid for update of s;
      if not found then raise exception 'الطالب «%» لم يعد موجودًا. أعد اختيار الملف.', r ->> 'name'; end if;
      select k into bad from (select jsonb_object_keys(patch) union select unnest(array['name', 'gender', 'section_id', 'national_id'])) x (k) where not coalesce(r -> 'was', '{}') ? k limit 1;
      if found then raise exception 'القيمة السابقة للحقل % غير مرسلة', bad; end if;
      -- الفارغ و null سواء. الأرقام تُقارن بقيمتها لا بكتابتها (3 = 3.0)
      select k into bad from jsonb_each(r -> 'was') w (k, v)
      where cur -> k is distinct from v and coalesce(cur ->> k, '') is distinct from coalesce(v #>> '{}', '') limit 1;
      if found or (not det ? 'national_id' and cur ->> 'national_id' is distinct from nid) then raise exception 'تغيّرت بيانات الطالب «%» بعد المعاينة، فلم يُحفظ شيء. أعد اختيار الملف.', r ->> 'name'; end if;
      changed := changed + 1;
      update public.students s set
        name = case when stu ? 'name' then btrim(stu ->> 'name') else s.name end,
        gender = case when stu ? 'gender' then stu ->> 'gender' else s.gender end,
        phone = case when stu ? 'phone' then stu ->> 'phone' else s.phone end,
        section_id = case when stu ? 'section_id' then stu ->> 'section_id' else s.section_id end,
        section_inferred = s.section_inferred and not stu ? 'section_id'
      where s.id = sid and stu <> '{}';
    end if;

    if det <> '{}' then
      insert into public.student_details (student_id) values (sid) on conflict (student_id) do nothing;
      select string_agg(format('%1$I = n.%1$I', k), ', ') into sets from jsonb_object_keys(det) k;
      execute format('update public.student_details d set %s from jsonb_populate_record(null::public.student_details, $1) n where d.student_id = $2', sets) using det, sid;
    end if;
  end loop;
  return jsonb_build_object('added', added, 'changed', changed);
end $$;
revoke all on function public.students_import(jsonb) from public, anon;
grant execute on function public.students_import(jsonb) to authenticated;

commit;
