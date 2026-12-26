-- 25: أولياء الأمور: الأسر المعتمدة وروابطها، ونشر درجات كل فصل. شغّله بعد 17. يمكن إعادة تشغيله بأمان.
-- يضيف جداول ودوال فقط، ولا يغيّر أي بيانات عند تشغيله ولا يحذف.
-- الأسرة قائمة أبناء تعتمدها الإدارة: جدولان في public بلا وصول مباشر (كل شيء بالدوال، للمدير العام وحده) ويدخلان النسخة الاحتياطية.
-- ما يمنح الاطلاع (الاعتماد والنشر والروابط) ومحاولات الدخول في parents_private: لا يدخل النسخة،
-- لأن الاستعادة تدمج السجلات فقد تضم ابن أسرة إلى أخرى أو تعيد ما أُلغي. من زاد ابنًا لم يعتمده المدير فأسرته غير معتمدة.
begin;

do $$ begin
  if to_regclass('public.student_details') is null or to_regclass('public.attendance') is null or to_regprocedure('public.has_perm(text)') is null then
    raise exception 'شغّل 13_student_details.sql ثم 16_student_affairs.sql ثم 17_permissions.sql أولًا، ثم أعد تشغيل هذا الملف';
  end if;
end $$;

-- ---------- الجداول ----------
create table if not exists public.parent_families (
  id uuid primary key default gen_random_uuid(),
  label text not null default '',
  phone text not null default ''
);
create table if not exists public.parent_family_students (
  student_id text primary key references public.students (id) on delete cascade,   -- الطالب في أسرة واحدة
  family_id uuid not null references public.parent_families (id) on delete cascade
);
create index if not exists parent_family_students_family_idx on public.parent_family_students (family_id);
alter table public.parent_families enable row level security;
alter table public.parent_family_students enable row level security;
revoke all on public.parent_families, public.parent_family_students from public, anon, authenticated;

-- خارج public: لا يصل إليه الموقع مباشرة. يُحفظ الرمز نفسه (لا بصمته) ليعاد إرساله كل فصل
create schema if not exists parents_private;
revoke all on schema parents_private from public, anon, authenticated;
create table if not exists parents_private.approvals (
  family_id uuid primary key references public.parent_families (id) on delete cascade,
  student_ids text[] not null,                -- الأبناء وقت الاعتماد
  phone text not null,                        -- الهاتف وقت الاعتماد: إليه يُرسل الرابط
  approved_at timestamptz not null default now(),
  approved_by text not null default '',
  link_off boolean not null default false     -- ألغى المدير الرابط: لا يصدره الإرسال من تلقاء نفسه
);
create table if not exists parents_private.publications (
  year text not null,
  term text not null check (term in ('الفصل الدراسي الأول', 'الفصل الدراسي الثاني')),
  section_id text not null references public.sections (id) on delete cascade,
  published_at timestamptz not null default now(),
  published_by text not null default '',
  primary key (year, term, section_id)
);
create table if not exists parents_private.links (
  family_id uuid primary key references public.parent_families (id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now(),
  last_used timestamptz
);
create table if not exists parents_private.attempts (
  guardian_id text not null,
  at timestamptz not null default now()
);
create index if not exists attempts_guardian_idx on parents_private.attempts (guardian_id, at);
create index if not exists attempts_at_idx on parents_private.attempts (at);
revoke all on parents_private.approvals, parents_private.publications, parents_private.links, parents_private.attempts from public, anon, authenticated;

-- العام الدراسي الحالي بتاريخ القاهرة، ويبدأ 1 أغسطس
create or replace function parents_private.school_year() returns text language sql stable set search_path = '' as $$
  select y || '/' || (y + 1) from (
    select extract(year from d)::int - (extract(month from d) < 8)::int as y
    from (select (now() at time zone 'Africa/Cairo')::date as d) t) x
$$;
revoke all on function parents_private.school_year() from public, anon, authenticated;

-- رمز من 64 خانة hex
create or replace function parents_private.new_token() returns text language sql volatile set search_path = '' as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
$$;
revoke all on function parents_private.new_token() from public, anon, authenticated;

-- معتمدة: اعتمدها المدير، وهاتفها هو المعتمد، وكل أبنائها الحاليين ممن اعتمدهم (الحذف لا يبطل، والإضافة من غير الحفظ تبطل)
create or replace function parents_private.approved(p_family uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from parents_private.approvals a join public.parent_families f on f.id = a.family_id
    where a.family_id = p_family and f.phone is not distinct from a.phone and not exists (
    select 1 from public.parent_family_students m where m.family_id = p_family and m.student_id <> all (a.student_ids)))
$$;
revoke all on function parents_private.approved(uuid) from public, anon, authenticated;

-- ---------- الأسر (المدير العام) ----------
create or replace function public.parents_admin() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  return jsonb_build_object('families', coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'label', f.label, 'phone', f.phone,
      'approved_at', case when parents_private.approved(f.id) then a.approved_at end,
      'student_ids', coalesce((select jsonb_agg(m.student_id order by m.student_id) from public.parent_family_students m where m.family_id = f.id), '[]'),
      'link_at', l.created_at, 'last_used', l.last_used) order by f.label, f.id)
    from public.parent_families f
    left join parents_private.approvals a on a.family_id = f.id
    left join parents_private.links l on l.family_id = f.id), '[]'));
end $$;
revoke all on function public.parents_admin() from public, anon;
grant execute on function public.parents_admin() to authenticated;

-- الحفظ يعتمد الأسرة. p_family فارغ: أسرة جديدة. p_students قائمة أبنائها كاملة، وحفظ أسرة قائمة بلا أبناء يحذفها.
create or replace function public.parents_save(p_family uuid, p_label text, p_phone text, p_students text[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare ids text[]; f uuid := p_family; bad text;
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  select coalesce(array_agg(distinct x), '{}') into ids from unnest(p_students) x where x is not null;
  if f is not null then
    perform 1 from public.parent_families where id = f for update;
    if not found then raise exception 'الأسرة غير موجودة. حدّث الصفحة.'; end if;
  end if;
  if cardinality(ids) = 0 then
    if f is null then raise exception 'أضف طالبًا واحدًا على الأقل إلى الأسرة'; end if;
    delete from public.parent_families where id = f;
    return f;
  end if;
  if exists (select 1 from unnest(ids) x where not exists (select 1 from public.students s where s.id = x)) then
    raise exception 'طالب غير موجود في القائمة. حدّث الصفحة.';
  end if;
  select string_agg(s.name, '، ' order by s.name) into bad from public.parent_family_students m
  join public.students s on s.id = m.student_id
  where m.student_id = any (ids) and m.family_id is distinct from f;
  if bad is not null then raise exception 'مسجَّل في أسرة أخرى: %. احذفه منها أولًا.', bad; end if;
  -- غير النشط لا يُضاف، ومن أُوقف بعد ضمّه لا يمنع حفظ أسرته
  select string_agg(s.name, '، ' order by s.name) into bad from public.students s
  where s.id = any (ids) and s.status <> 'نشط'
    and not exists (select 1 from public.parent_family_students m where m.student_id = s.id and m.family_id = f);
  if bad is not null then raise exception 'لا يُضاف إلا الطلاب النشطون: %', bad; end if;

  if f is null then
    insert into public.parent_families default values returning id into f;
  end if;
  update public.parent_families set label = btrim(coalesce(p_label, '')), phone = btrim(coalesce(p_phone, '')) where id = f;
  delete from public.parent_family_students where family_id = f and student_id <> all (ids);
  insert into public.parent_family_students (student_id, family_id)
  select x, f from unnest(ids) x
  where not exists (select 1 from public.parent_family_students m where m.student_id = x and m.family_id = f);
  insert into parents_private.approvals (family_id, student_ids, phone, approved_by)
  values (f, ids, btrim(coalesce(p_phone, '')), coalesce(public.my_display_name(), ''))
  on conflict (family_id) do update set student_ids = excluded.student_ids, phone = excluded.phone, approved_at = now(), approved_by = excluded.approved_by;
  return f;
end $$;
revoke all on function public.parents_save(uuid, text, text, text[]) from public, anon;
grant execute on function public.parents_save(uuid, text, text, text[]) to authenticated;

create or replace function public.parents_unapprove(p_family uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  perform 1 from public.parent_families where id = p_family for update;
  delete from parents_private.approvals where family_id = p_family;
  delete from parents_private.links where family_id = p_family;
end $$;
revoke all on function public.parents_unapprove(uuid) from public, anon;
grant execute on function public.parents_unapprove(uuid) to authenticated;

-- ---------- الروابط (المدير العام) ----------
-- الرمز القائم، أو يُصدر إن لم يكن. لا رابط لأسرة غير معتمدة.
create or replace function public.parents_link(p_family uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  perform 1 from public.parent_families where id = p_family for update;
  if not parents_private.approved(p_family) then raise exception 'اعتمد الأسرة أولًا ثم أصدر رابطها'; end if;
  update parents_private.approvals set link_off = false where family_id = p_family;
  insert into parents_private.links (family_id, token) values (p_family, parents_private.new_token()) on conflict (family_id) do nothing;
  select l.token into v from parents_private.links l where l.family_id = p_family;
  return v;
end $$;
revoke all on function public.parents_link(uuid) from public, anon;
grant execute on function public.parents_link(uuid) to authenticated;

-- رابط بديل يبطل السابق
create or replace function public.parents_link_new(p_family uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  perform 1 from public.parent_families where id = p_family for update;
  delete from parents_private.links where family_id = p_family;
  return public.parents_link(p_family);
end $$;
revoke all on function public.parents_link_new(uuid) from public, anon;
grant execute on function public.parents_link_new(uuid) to authenticated;

create or replace function public.parents_link_off(p_family uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  perform 1 from public.parent_families where id = p_family for update;
  update parents_private.approvals set link_off = true where family_id = p_family;
  delete from parents_private.links where family_id = p_family;
end $$;
revoke all on function public.parents_link_off(uuid) from public, anon;
grant execute on function public.parents_link_off(uuid) to authenticated;

-- للإرسال: المعتمدة من p_ids التي لها طلاب نشطون ولم يُلغَ رابطها، ويُصدر رابط لمن لا رابط لها
create or replace function public.parents_send_list(p_ids uuid[])
returns table (family_id uuid, phone text, names text[], student_ids text[], token text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  -- القفل قبل الإصدار: لا يتغير الأبناء ولا الاعتماد أثناءه
  perform 1 from public.parent_families where id = any (p_ids) order by id for update;
  insert into parents_private.links (family_id, token)
  select f.id, parents_private.new_token() from public.parent_families f
  join parents_private.approvals a on a.family_id = f.id and not a.link_off
  where f.id = any (p_ids) and parents_private.approved(f.id) and exists (
    select 1 from public.parent_family_students m join public.students s on s.id = m.student_id
    where m.family_id = f.id and s.status = 'نشط')
  on conflict (family_id) do nothing;
  return query
  select f.id, f.phone, array_agg(s.name order by s.name, s.id), array_agg(s.id order by s.name, s.id), l.token
  from public.parent_families f
  join public.parent_family_students m on m.family_id = f.id
  join public.students s on s.id = m.student_id and s.status = 'نشط'
  join parents_private.links l on l.family_id = f.id
  where f.id = any (p_ids) and parents_private.approved(f.id)
  group by f.id, f.phone, f.label, l.token
  order by f.label, f.id;
end $$;
revoke all on function public.parents_send_list(uuid[]) from public, anon;
grant execute on function public.parents_send_list(uuid[]) to authenticated;

-- ---------- نشر الدرجات (المدير العام) ----------
-- لكل فصل وشعبة في العام الحالي. missing: (النشطون × بنود الفصل × المواد المرصودة في الشعبة) − المرصود.
create or replace function public.grades_publish_status()
returns table (year text, term text, section_id text, published boolean, missing int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  return query
  with g as (
    select s.section_id as sec, i.term as t, x.subject, x.student_id, x.item_id
    from public.grades x
    join public.grade_items i on i.id = x.item_id
    join public.students s on s.id = x.student_id and s.status = 'نشط'
  )
  select parents_private.school_year(), t.name, c.id,
    exists (select 1 from parents_private.publications p where p.year = parents_private.school_year() and p.term = t.name and p.section_id = c.id),
    ((select count(*) from public.students s where s.section_id = c.id and s.status = 'نشط')
      * (select count(*) from public.grade_items i where i.term = t.name)
      * (select count(distinct g.subject) from g where g.sec = c.id and g.t = t.name)
      - (select count(*) from g where g.sec = c.id and g.t = t.name))::int
  from public.sections c
  cross join (values (1, 'الفصل الدراسي الأول'), (2, 'الفصل الدراسي الثاني')) t (n, name)
  order by t.n, c.sort, c.id;
end $$;
revoke all on function public.grades_publish_status() from public, anon;
grant execute on function public.grades_publish_status() to authenticated;

create or replace function public.grades_publish(p_term text, p_sections text[], p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  if p_term is null or p_term not in ('الفصل الدراسي الأول', 'الفصل الدراسي الثاني') then raise exception 'فصل دراسي غير معروف'; end if;
  if p_on then
    insert into parents_private.publications (year, term, section_id, published_by)
    select parents_private.school_year(), p_term, x, coalesce(public.my_display_name(), '') from unnest(p_sections) x
    on conflict (year, term, section_id) do nothing;
  else
    delete from parents_private.publications g
    where g.year = parents_private.school_year() and g.term = p_term and g.section_id = any (p_sections);
  end if;
end $$;
revoke all on function public.grades_publish(text, text[], boolean) from public, anon;
grant execute on function public.grades_publish(text, text[], boolean) to authenticated;

commit;
