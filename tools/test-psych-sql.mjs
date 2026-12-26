// اختبار صلاحيات الدعم النفسي واعتماده على Postgres في الذاكرة (PGlite)، بلا Supabase وبيانات وهمية:
//   node --test tools/test-psych-sql.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';

const sql = (f) => readFileSync(new URL('../supabase/' + f, import.meta.url), 'utf8');
// ما في Supabase وتعتمد عليه الملفات. المنح الافتراضية مثله، فيكون لـ revoke في الملفات أثر يُختبر
const STUB = `
  create role anon; create role authenticated; create role service_role bypassrls;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;`;

const BEFORE = ['01_foundation', '02_school_data', '03_grades', '04_staff_write', '05_staff_details', '06_password_change', '07_editing', '08_student_insert',
  '09_username_change', '12_student_suspend', '13_student_details', '14_backup', '15_supervision', '16_student_affairs', '21_staff_attendance', '22_leave_requests'];
const U = { sup: '00000000-0000-0000-0000-000000000001', boss: '00000000-0000-0000-0000-000000000002', sec: '00000000-0000-0000-0000-000000000003',
  both: '00000000-0000-0000-0000-000000000004', root: '00000000-0000-0000-0000-000000000005' };
const TABLES = ['psych_consultations', 'psych_followups', 'psych_sessions', 'psych_groups'];

async function fresh({ old17 } = {}) {
  const db = new PGlite();
  await db.exec(STUB);
  for (const f of BEFORE) await db.exec(sql(f + '.sql'));
  if (old17) await db.exec(execFileSync('git', ['show', 'main:supabase/17_permissions.sql'], { encoding: 'utf8' }));
  await db.exec(sql('23_psych_support.sql'));
  await db.exec(sql('17_permissions.sql'));
  return db;
}
async function seed(db) {
  for (const [k, id] of Object.entries(U)) await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [id, k + '@t', { full_name: 'اسم ' + k }]);
  await db.exec(`
    update public.profiles set role = 'supervisor' where id = '${U.sup}';
    update public.profiles set role = 'manager' where id = '${U.boss}';
    update public.profiles set role = 'registrar' where id = '${U.sec}';
    update public.profiles set role = 'teacher', extra_roles = '{supervisor}' where id = '${U.both}';
    update public.profiles set role = 'superadmin' where id = '${U.root}';
    insert into public.sections (id, sort, name, stage) values ('s1', 1, 'الأول', 'أساسي'), ('s2', 2, 'الثاني', 'أساسي');
    insert into public.students (id, name, section_id) values ('p1', 'طالب تجريبي', 's1');`);
}
// يشغّل استعلامًا بحساب، كما يصل من الموقع
async function as(db, who, q, params, act) {
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.headers', $2, false)", [U[who], JSON.stringify(act ? { 'x-act-role': act } : {})]);
  await db.exec('set role authenticated');
  try { return await db.query(q, params); } finally { await db.exec('reset role'); }
}
const ADD = {
  psych_consultations: "insert into public.psych_consultations (student_id, day, kind, problem, source) values ('p1', '2026-12-20', 'individual', 'x', 'self') returning *",
  psych_followups: "insert into public.psych_followups (student_id, day, problem, note) values ('p1', '2026-12-20', 'social', 'x') returning *",
  psych_sessions: "insert into public.psych_sessions (student_id, day, domain, goal) values ('p1', '2026-12-20', 'psych', 'هدف') returning *",
  psych_groups: "insert into public.psych_groups (day, section_ids, topic) values ('2026-12-20', '{s2,s1}', 'موضوع') returning *",
};
const count = async (db, who, t, act) => (await as(db, who, 'select count(*)::int c from public.' + t, [], act)).rows[0].c;
const move = async (db, who, kind, id, to, note, seen) => {
  const t = kind === 'session' ? 'psych_sessions' : 'psych_groups';
  const at = seen || (await db.query(`select updated_at::text u from public.${t} where id = $1`, [id])).rows[0].u;
  return as(db, who, 'select public.set_psych_status($1, $2, $3, $4, $5::timestamptz)', [kind, id, to, note || '', at]);
};
const row = async (db, t, id) => (await db.query(`select * from public.${t} where id = $1`, [id])).rows[0];

let db, ids;
test('تجهيز', async () => {
  db = await fresh(); await seed(db); ids = {};
  for (const t of TABLES) ids[t] = (await as(db, 'sup', ADD[t])).rows[0].id;
});

test('السكرتير والمعلم لا يرون شيئًا، ومن له الدوران يرى بصفة المشرف وحدها', async () => {
  for (const t of TABLES) {
    assert.equal(await count(db, 'sec', t), 0, t);
    await assert.rejects(as(db, 'sec', ADD[t]), /row-level security/);
    assert.equal(await count(db, 'both', t), 0, t);
    assert.equal(await count(db, 'both', t, 'supervisor'), 1, t);
    assert.equal(await count(db, 'root', t), 1, t);
  }
});

test('المدير يقرأ ولا يكتب', async () => {
  for (const t of TABLES) {
    assert.equal(await count(db, 'boss', t), 1, t);
    await assert.rejects(as(db, 'boss', ADD[t]), /row-level security/);
    assert.equal((await as(db, 'boss', `update public.${t} set day = day where id = $1`, [ids[t]])).affectedRows, 0, t);
    assert.equal((await as(db, 'boss', `delete from public.${t} where id = $1`, [ids[t]])).affectedRows, 0, t);
  }
});

test('الزائر بلا دخول لا يصل إلى الجداول ولا الدالة', async () => {
  await db.exec('set role anon');
  try {
    for (const t of TABLES) await assert.rejects(db.query('select * from public.' + t), /permission denied/);
    await assert.rejects(db.query("select public.set_psych_status('session', gen_random_uuid(), 'review', '', now())"), /permission denied/);
  } finally { await db.exec('reset role'); }
});

test('دورة الاعتماد: ما أُرسل أو اعتُمد لا يُعدَّل ولا يُحذف', async () => {
  for (const [kind, t] of [['session', 'psych_sessions'], ['group', 'psych_groups']]) {
    const id = ids[t];
    await move(db, 'sup', kind, id, 'review');
    assert.equal((await row(db, t, id)).sent_by, 'اسم sup');
    assert.equal((await as(db, 'sup', `update public.${t} set recommendations = 'y' where id = $1`, [id])).affectedRows, 0);
    assert.equal((await as(db, 'sup', `delete from public.${t} where id = $1`, [id])).affectedRows, 0);
    await assert.rejects(move(db, 'sup', kind, id, 'approved'), /permission|صلاح|insufficient/);
    await assert.rejects(move(db, 'sup', kind, id, 'draft', 'أسحبه'), /permission|صلاح|insufficient/);
    await assert.rejects(move(db, 'boss', kind, id, 'draft', '  '), /ملاحظة/);
    await move(db, 'boss', kind, id, 'approved', 'أحسنت');
    let r = await row(db, t, id);
    assert.deepEqual([r.status, r.approved_by, r.approver_note], ['approved', 'اسم boss', 'أحسنت']);
    assert.ok(r.approved_at);
    assert.equal((await as(db, 'sup', `delete from public.${t} where id = $1`, [id])).affectedRows, 0);
    await move(db, 'boss', kind, id, 'draft', 'أكمل التوصيات');
    r = await row(db, t, id);
    assert.deepEqual([r.status, r.approved_by, r.approved_at, r.approver_note], ['draft', '', null, 'أكمل التوصيات']);
    assert.equal((await as(db, 'sup', `update public.${t} set recommendations = 'y' where id = $1`, [id])).affectedRows, 1);
    await assert.rejects(move(db, 'boss', kind, id, 'approved'), /لا يمكن/);
  }
});

test('نسخة قديمة لا تُعتمد', async () => {
  const id = ids.psych_sessions, seen = (await db.query('select updated_at::text u from public.psych_sessions where id = $1', [id])).rows[0].u;
  await as(db, 'sup', "update public.psych_sessions set goal = 'هدف آخر' where id = $1", [id]);
  await move(db, 'sup', 'session', id, 'review');
  await assert.rejects(move(db, 'boss', 'session', id, 'approved', '', seen), /تغيّر السجل/);
  assert.equal((await row(db, 'psych_sessions', id)).status, 'review');
});

test('العميل لا يكتب الحالة ولا الاعتماد ولا الشعبة', async () => {
  for (const [col, val] of [['status', 'approved'], ['section_name', 'x'], ['approved_by', 'x'], ['created_by_name', 'x']]) {
    await assert.rejects(as(db, 'sup', `insert into public.psych_sessions (student_id, day, domain, ${col}) values ('p1', '2026-12-20', 'psych', '${val}')`), /permission denied/, col);
    await assert.rejects(as(db, 'sup', `update public.psych_sessions set ${col} = '${val}'`), /permission denied/, col);
  }
});

test('الشعبة والاسم يُحفظان وقت التسجيل، فلا يتغيران بنقل الطالب أو إيقافه', async () => {
  assert.equal((await row(db, 'psych_groups', ids.psych_groups)).section_names, 'الأول، الثاني');
  await db.exec("update public.students set section_id = 's2', status = 'موقوف' where id = 'p1'");
  await as(db, 'sup', "update public.psych_followups set note = 'z' where id = $1", [ids.psych_followups]);
  for (const t of ['psych_consultations', 'psych_followups', 'psych_sessions']) {
    const r = await row(db, t, ids[t]);
    assert.deepEqual([r.section_name, r.created_by_name], ['الأول', 'اسم sup'], t);
  }
  await assert.rejects(as(db, 'sup', "insert into public.psych_groups (day, section_ids, topic) values ('2026-12-20', '{zz}', 'x')"), /الشعبة/);
  await assert.rejects(as(db, 'sup', "insert into public.psych_groups (day, section_ids, topic) values ('2026-12-20', '{}', 'x')"), /check|الشعبة/);
});

test('النسخة الاحتياطية تشمل القسم، وتستعيد سجلًا معتمدًا حُذف', async () => {
  const id = ids.psych_sessions;
  await move(db, 'boss', 'session', id, 'approved');
  const dump = (await as(db, 'root', 'select public.backup_dump() d')).rows[0].d;
  for (const t of TABLES) assert.equal(dump.tables[t].length, 1, t);
  await db.query('delete from public.psych_sessions where id = $1', [id]);
  await as(db, 'root', 'select public.backup_restore($1, true, 0)', [JSON.stringify(dump)]);
  const r = await row(db, 'psych_sessions', id);
  assert.deepEqual([r.status, r.section_name, r.approved_by], ['approved', 'الأول', 'اسم boss']);
});

test('إعادة التشغيل لا تعيد صلاحية أزالها المدير العام', async () => {
  await db.exec("update public.user_groups set perms = array_remove(perms, 'psych.view') where key = 'supervisor'");
  await db.exec(sql('23_psych_support.sql'));
  await db.exec(sql('17_permissions.sql'));
  const p = (await db.query("select perms from public.user_groups where key = 'supervisor'")).rows[0].perms;
  assert.ok(!p.includes('psych.view'));
  assert.equal(await count(db, 'sup', 'psych_sessions'), 0);
});

test('قاعدة قائمة: 23 ثم 17 يمنحان المجموعتين، وقبل إعادة 17 لا يقرأ أحد', async () => {
  const d = new PGlite();
  await d.exec(STUB);
  for (const f of BEFORE) await d.exec(sql(f + '.sql'));
  await d.exec(execFileSync('git', ['show', 'main:supabase/17_permissions.sql'], { encoding: 'utf8' }));
  await seed(d);
  await d.exec(sql('23_psych_support.sql'));
  assert.equal(await count(d, 'sup', 'psych_sessions'), 0);
  await d.exec(sql('17_permissions.sql'));
  const g = Object.fromEntries((await d.query('select key, perms from public.user_groups')).rows.map((x) => [x.key, x.perms.filter((p) => p.startsWith('psych.')).sort()]));
  assert.deepEqual(g.supervisor, ['psych.view', 'psych.write']);
  assert.deepEqual(g.manager, ['psych.approve', 'psych.view']);
  assert.deepEqual([g.registrar, g.teacher], [[], []]);
  await d.exec(ADD.psych_sessions.replace(' returning *', ''));
});

test('17 وحده بلا الملف 23 يعمل', async () => {
  const d = new PGlite();
  await d.exec(STUB);
  for (const f of BEFORE) await d.exec(sql(f + '.sql'));
  await d.exec(sql('17_permissions.sql'));
});
