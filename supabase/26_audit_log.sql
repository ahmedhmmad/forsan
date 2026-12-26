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
