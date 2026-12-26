-- 26: سجل التعديلات (من فعل ماذا ومتى) لشاشة «الإعدادات». شغّله بعد 25 ثم أعد تشغيل 14.
-- إضافة فقط: لا يغيّر أي بيانات، ويمكن إعادة تشغيله بأمان. أعد تشغيله بعد إضافة أي جدول جديد.
-- السجل خارج public: لا يصل إليه الموقع مباشرة، ولا يدخل النسخة الاحتياطية.
begin;

create schema if not exists audit_private;
revoke all on schema audit_private from public, anon, authenticated;

create table if not exists audit_private.log (
  id bigint generated always as identity primary key,
  at timestamptz not null default clock_timestamp(),
  actor uuid,
  actor_name text not null default '',
  actor_role text not null default '',
  action text not null check (action in ('insert', 'update', 'delete', 'restore')),
  table_name text not null default '',
  row_key jsonb,
  old_data jsonb,
  new_data jsonb,
  student_id text,
  staff_id text
);
create index if not exists log_table_idx on audit_private.log (table_name, id);
create index if not exists log_actor_idx on audit_private.log (actor_name, id);
create index if not exists log_at_idx on audit_private.log (at);
revoke all on audit_private.log from public, anon, authenticated;

-- اسم صاحب الطلب الحالي من ملفه
create or replace function audit_private.name_of(p_uid uuid) returns text language sql stable set search_path = '' as $$
  select coalesce(nullif(btrim(p.full_name), ''), p.email) from public.profiles p where p.id = p_uid
$$;

create or replace function audit_private.capture() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb; n jsonb; r jsonb; k jsonb; uid uuid := auth.uid(); who text; act_as text := '';
  t text := case when tg_table_schema = 'public' then tg_table_name else tg_table_schema || '.' || tg_table_name end;
begin
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  r := coalesce(n, o);
  if tg_op = 'UPDATE' then
    -- الأعمدة المتغيرة وحدها
    select jsonb_object_agg(e.key, o -> e.key), jsonb_object_agg(e.key, e.value) into o, n
    from jsonb_each(n) e where e.value is distinct from o -> e.key and e.key not in ('updated_at', 'updated_by', 'last_used');
    if n is null then return null; end if;
  end if;
  select jsonb_object_agg(x, r -> x) into k from unnest(tg_argv) x;

  if uid is not null then
    who := audit_private.name_of(uid);
    act_as := public.my_role();
  elsif current_setting('role') in ('anon', 'service_role') then
    -- طلب من الموقع بلا حساب: رابط مربي الفصل، أو دالة في الخادم ترسل رسالة
    who := case when tg_op = 'DELETE' then null
      when t = 'attendance' then r ->> 'recorded_by'
      when t = 'wa_messages' then r ->> 'created_by' end;
  end if;

  -- رموز الروابط لا تُحفظ، وسجلات الدعم النفسي سرية: من ومتى فقط
  if t like 'psych\_%' then o := null; n := null;
  else o := o - 'token' - 'token_hash'; n := n - 'token' - 'token_hash';
  end if;

  insert into audit_private.log (actor, actor_name, actor_role, action, table_name, row_key, old_data, new_data, student_id, staff_id)
  values (uid, coalesce(nullif(who, ''), 'خارج الموقع'), coalesce(act_as, ''), lower(tg_op), t, k, o, n,
    coalesce(r ->> 'student_id', case when t = 'students' then r ->> 'id' end),
    coalesce(r ->> 'staff_id', case when t = 'staff' then r ->> 'id' end));
  return null;
end $$;

-- سطر لعملية لا تمر بالمشغّلات (استعادة النسخة الاحتياطية في 14)
create or replace function audit_private.note(p_action text, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into audit_private.log (actor, actor_name, actor_role, action, new_data)
  values (auth.uid(), coalesce(nullif(audit_private.name_of(auth.uid()), ''), 'خارج الموقع'),
    case when auth.uid() is null then '' else public.my_role() end, p_action, p_data);
end $$;
revoke all on all functions in schema audit_private from public, anon, authenticated;

-- القراءة (المدير العام): الأحدث أولًا، 100 في كل مرة، و p_before آخر id معروض. التاريخ بتوقيت القاهرة.
create or replace function public.audit_list(p_actor text default null, p_table text default null,
  p_from date default null, p_to date default null, p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare found jsonb; n int;
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  with page as (
    select * from audit_private.log l
    where (coalesce(p_actor, '') = '' or l.actor_name = p_actor)
      and (coalesce(p_table, '') = '' or l.table_name = p_table)
      and (p_from is null or l.at >= p_from::timestamp at time zone 'Africa/Cairo')
      and (p_to is null or l.at < (p_to + 1)::timestamp at time zone 'Africa/Cairo')
      and (p_before is null or l.id < p_before)
    order by l.id desc limit 101)
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', l.id, 'at', l.at, 'actor_name', l.actor_name, 'actor_role', l.actor_role, 'action', l.action,
      'table_name', l.table_name, 'row_key', l.row_key, 'old_data', l.old_data, 'new_data', l.new_data,
      -- الاسم الحالي، وإلا اسمه وقت حذفه، وإلا ما في القيم
      'who', coalesce(s.name, t.name,
        (select d.old_data ->> 'name' from audit_private.log d where d.table_name = 'students' and d.action = 'delete' and d.student_id = l.student_id order by d.id desc limit 1),
        (select d.old_data ->> 'name' from audit_private.log d where d.table_name = 'staff' and d.action = 'delete' and d.staff_id = l.staff_id order by d.id desc limit 1),
        coalesce(l.new_data, l.old_data) ->> 'names', coalesce(l.new_data, l.old_data) ->> 'name',
        coalesce(l.new_data, l.old_data) ->> 'full_name',
        -- ما لا يحمل اسمًا: صاحب التكليف، أو اسم الأسرة (أو هاتفها)
        audit_private.name_of((coalesce(l.new_data, l.old_data) ->> 'user_id')::uuid),
        (select coalesce(nullif(f.label, ''), f.phone) from public.parent_families f where f.id::text = l.row_key ->> 'family_id'),
        -- ثم اسم السجل نفسه من مفتاحه (صاحب الحساب، الشعبة، المجموعة…)، وإن حُذف فمن سطر حذفه، وإلا المفتاح
        case l.table_name
          when 'profiles' then audit_private.name_of((l.row_key ->> 'id')::uuid)
          when 'sections' then (select x.name from public.sections x where x.id = l.row_key ->> 'id')
          when 'grade_items' then (select x.name from public.grade_items x where x.id::text = l.row_key ->> 'id')
          when 'user_groups' then (select x.name from public.user_groups x where x.key = l.row_key ->> 'key')
          when 'wa_templates' then (select x.title from public.wa_templates x where x.key = l.row_key ->> 'key')
          when 'wa_messages' then (select nullif(x.names, '') from public.wa_messages x where x.id::text = l.row_key ->> 'id')
          when 'parent_families' then (select coalesce(nullif(x.label, ''), x.phone) from public.parent_families x where x.id::text = l.row_key ->> 'id')
        end,
        case when l.table_name in ('profiles', 'sections', 'grade_items', 'user_groups', 'wa_templates', 'wa_messages', 'parent_families') then coalesce(
          (select coalesce(d.old_data ->> 'name', d.old_data ->> 'title', nullif(d.old_data ->> 'full_name', ''), d.old_data ->> 'email', d.old_data ->> 'names', nullif(d.old_data ->> 'label', ''))
             from audit_private.log d where d.table_name = l.table_name and d.action = 'delete' and d.row_key = l.row_key order by d.id desc limit 1),
          l.row_key ->> 'id', l.row_key ->> 'key') end,
        l.student_id, l.staff_id, ''),
      'who_kind', case when l.student_id is not null then 'student' when l.staff_id is not null then 'staff' else '' end,
      'item', coalesce(g.name, case when l.table_name = 'grades' then
        (select d.old_data ->> 'name' from audit_private.log d where d.table_name = 'grade_items' and d.action = 'delete' and d.row_key ->> 'id' = l.row_key ->> 'item_id' order by d.id desc limit 1) end)) order by l.id desc), '[]'), count(*) into found, n
  from page l
  left join public.students s on s.id = l.student_id
  left join public.staff t on t.id = l.staff_id
  left join public.grade_items g on l.table_name = 'grades' and g.id::text = l.row_key ->> 'item_id';

  return jsonb_build_object(
    'rows', case when n > 100 then found - 100 else found end,
    'more', n > 100,
    'actors', (select coalesce(jsonb_agg(x order by x), '[]') from (select distinct actor_name x from audit_private.log) a),
    'tables', (select coalesce(jsonb_agg(x order by x), '[]') from (select distinct table_name x from audit_private.log where table_name <> '') b),
    'sections', (select coalesce(jsonb_object_agg(c.id, c.name), '{}') from public.sections c));
end $$;
revoke all on function public.audit_list(text, text, date, date, bigint) from public, anon;
grant execute on function public.audit_list(text, text, date, date, bigint) to authenticated;

-- المشغّل على كل جداول public، وعلى اعتماد الأسر وإظهار الدرجات والروابط. أعمدة المفتاح الأساسي تُمرَّر له.
do $$
declare t regclass; keys text;
begin
  for t in
    select c.oid::regclass from pg_catalog.pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    union all
    select to_regclass(x)::regclass from unnest(array['parents_private.approvals', 'parents_private.publications',
      'parents_private.links', 'homeroom_private.links']) x where to_regclass(x) is not null
  loop
    select string_agg(quote_literal(a.attname), ', ' order by a.attnum) into keys from pg_catalog.pg_index i
    join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
    where i.indrelid = t and i.indisprimary;
    execute format('drop trigger if exists zz_audit on %s', t);
    execute format('create trigger zz_audit after insert or update or delete on %s for each row execute function audit_private.capture(%s)', t, coalesce(keys, ''));
  end loop;
end $$;

commit;
