// Postgres في الذاكرة (PGlite) لاختبار ملفات supabase/ محليًا: بلا Supabase وبلا بيانات حقيقية.
// الملفات الحقيقية 01 و02 و03 و13 تُطبَّق كما هي، ومن 15 و16 و17 ما يعتمد عليه 23_parents.sql فقط.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

// ما في Supabase وتعتمد عليه الملفات. المنح الافتراضية مثله، فيكون لـ revoke في الملفات أثر يُختبر
const SUPABASE = `
  create role anon; create role authenticated; create role service_role bypassrls;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;`;

// بالأعمدة نفسها في 16_student_affairs.sql، و my_display_name من 15، و has_perm مختصرة بدل 17
const STUBS = `
  create table public.attendance (
    student_id text not null references public.students (id),
    day date not null,
    section_id text not null references public.sections (id),
    status text not null check (status in ('present', 'absent', 'excused')),
    note text not null default '',
    recorded_by text not null default '',
    updated_at timestamptz not null default now(),
    primary key (student_id, day)
  );
  create table public.student_leaves (
    id uuid primary key default gen_random_uuid(),
    student_id text not null references public.students (id),
    kind text not null default 'leave' check (kind in ('leave', 'suspension')),
    from_day date not null,
    to_day date not null,
    reason text not null default '',
    created_by text not null default '',
    created_at timestamptz not null default now()
  );
  create view public.attendance_view with (security_invoker = true) as
    select a.student_id, a.day, a.section_id, a.status as mark,
      case when a.status = 'absent' then coalesce(l.kind, 'absent') else a.status end as status,
      a.note, coalesce(l.reason, '') as leave_reason, a.recorded_by, a.updated_at
    from public.attendance a
    left join lateral (
      select v.kind, v.reason from public.student_leaves v
      where v.student_id = a.student_id and a.day between v.from_day and v.to_day
      order by (v.kind = 'suspension') desc, v.created_at desc limit 1) l on true;
  alter table public.attendance enable row level security;
  alter table public.student_leaves enable row level security;
  revoke all on public.attendance, public.student_leaves, public.attendance_view from anon, authenticated;
  create function public.my_display_name() returns text language sql stable security definer set search_path = '' as $$
    select coalesce(nullif(btrim(p.full_name), ''), p.email, '') from public.profiles p where p.id = auth.uid() $$;
  revoke all on function public.my_display_name() from public, anon, authenticated;
  create function public.has_perm(p text) returns boolean language sql stable security definer set search_path = '' as $$
    select public.my_role() = 'superadmin' $$;
  revoke all on function public.has_perm(text) from public, anon;
  grant execute on function public.has_perm(text) to authenticated;`;

export async function freshDb() {
  const db = new PGlite();
  const apply = (file) => db.exec(readFileSync(new URL('../supabase/' + file, import.meta.url), 'utf8'));
  // يشغّل fn بحساب uid (authenticated)، أو زائرًا إن كان فارغًا (anon)، كما يصل الطلب من الموقع
  async function as(uid, fn) {
    await db.query("select set_config('test.uid', $1, false)", [uid || '']);
    await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
    try { return await fn(db); } finally {
      await db.exec('reset role');
      await db.query("select set_config('test.uid', '', false)");
    }
  }
  await db.exec(SUPABASE);
  for (const f of ['01_foundation.sql', '02_school_data.sql', '03_grades.sql', '13_student_details.sql']) await apply(f);
  await db.exec(STUBS);
  await apply('23_parents.sql');
  return { db, as, apply };
}
