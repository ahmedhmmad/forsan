// اختبار سجل التعديلات (26_audit_log.sql) على PGlite وببيانات وهمية:
//   node --test tools/test-audit-sql.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './sql-harness.mjs';

const ROOT = '00000000-0000-0000-0000-000000000001';
const TEACHER = '00000000-0000-0000-0000-000000000002';

// بدائل مختصرة لجدولي 23 و19 اللذين لا تطبّقهما أداة الاختبار
const EXTRA = `
  create table public.psych_sessions (id text primary key, student_id text not null, goal text not null default '');
  create schema homeroom_private;
  revoke all on schema homeroom_private from public, anon, authenticated;
  create table homeroom_private.links (staff_id text primary key, token_hash bytea, last_used timestamptz);
  create table public.user_groups (key text primary key, name text not null, perms text[] not null default '{}');
  create table public.wa_templates (key text primary key, title text not null, body text not null default '');
  create table public.wa_messages (id text primary key, names text not null default '', status text not null default 'queued');`;

async function seeded({ audit = true } = {}) {
  const h = await freshDb();
  for (const [id, email, name] of [[ROOT, 'root@t', 'المدير'], [TEACHER, 't@t', 'معلم']]) {
    await h.db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [id, email, { full_name: name }]);
  }
  await h.db.exec(`
    update public.profiles set role = 'superadmin' where id = '${ROOT}';
    update public.profiles set role = 'teacher' where id = '${TEACHER}';
    insert into public.sections (id, sort, name, stage) values ('s1', 1, 'الأول', 'أساسي');
    insert into public.students (id, name, section_id, status) values ('p1', 'أحمد التجريبي', 's1', 'نشط'), ('p2', 'بسمة التجريبية', 's1', 'نشط');`);
  await h.db.exec(EXTRA);
  if (audit) await h.apply('26_audit_log.sql');
  // بحساب المدير العام؛ و owner بصلاحية مالك القاعدة (بلا حساب)
  h.root = (q, params) => h.as(ROOT, (db) => db.query(q, params)).then((r) => r.rows);
  h.owner = (q, params) => h.db.query(q, params).then((r) => r.rows);
  // ما يكتبه المدير العام عبر دوال الموقع، لا مباشرة: auth.uid() معه وصلاحية الكتابة للمالك
  h.asRootOwner = async (q) => {
    await h.db.query("select set_config('test.uid', $1, false)", [ROOT]);
    try { return await h.owner(q); } finally { await h.db.query("select set_config('test.uid', '', false)"); }
  };
  h.logs = (table) => h.owner('select * from audit_private.log where table_name = $1 order by id', [table]);
  h.count = async () => (await h.owner('select count(*)::int as c from audit_private.log'))[0].c;
  return h;
}

test('التعديل يسجل الفاعل والعمود المتغير وحده', async () => {
  const h = await seeded();
  await h.asRootOwner(`update public.students set phone = '0111' where id = 'p1'`);
  const [r] = await h.logs('students');
  assert.equal(r.action, 'update');
  assert.equal(r.actor, ROOT);
  assert.equal(r.actor_name, 'المدير');
  assert.equal(r.actor_role, 'superadmin');
  assert.equal(r.student_id, 'p1');
  assert.deepEqual(r.row_key, { id: 'p1' });
  assert.deepEqual(r.old_data, { phone: '' });
  assert.deepEqual(r.new_data, { phone: '0111' });
});

test('حفظ بلا تغيير، أو تغيير updated_at وحده: لا سطر', async () => {
  const h = await seeded();
  await h.owner(`insert into public.attendance (student_id, day, section_id, status) values ('p1', '2026-01-10', 's1', 'present')`);
  const before = await h.count();
  await h.asRootOwner(`update public.students set name = name where id = 'p1'`);
  await h.asRootOwner(`update public.attendance set updated_at = now() + interval '1 hour', status = status`);
  assert.equal(await h.count(), before);
});

test('الإضافة والحذف يحفظان الصف كاملًا', async () => {
  const h = await seeded();
  await h.asRootOwner(`insert into public.sections (id, sort, name, stage) values ('s9', 9, 'تاسع', 'أساسي')`);
  await h.asRootOwner(`delete from public.sections where id = 's9'`);
  const [ins, del] = await h.logs('sections');
  assert.equal(ins.action, 'insert');
  assert.equal(ins.old_data, null);
  assert.equal(ins.new_data.name, 'تاسع');
  assert.equal(del.action, 'delete');
  assert.equal(del.new_data, null);
  assert.equal(del.old_data.name, 'تاسع');
});

test('الدعم النفسي: من ومتى وأي طالب بلا قيم', async () => {
  const h = await seeded();
  await h.asRootOwner(`insert into public.psych_sessions values ('x1', 'p1', 'هدف سري')`);
  await h.asRootOwner(`update public.psych_sessions set goal = 'سري آخر'`);
  const rows = await h.logs('psych_sessions');
  assert.equal(rows.length, 2);
  for (const r of rows) {
    assert.equal(r.old_data, null);
    assert.equal(r.new_data, null);
    assert.equal(r.student_id, 'p1');
    assert.equal(r.actor, ROOT);
  }
});

test('رموز الروابط لا تُحفظ، وتغيير last_used وحده لا يُسجَّل', async () => {
  const h = await seeded();
  const [{ id }] = await h.owner('insert into public.parent_families default values returning id');
  await h.owner('insert into parents_private.links (family_id, token) values ($1, $2)', [id, 'SECRET-TOKEN']);
  await h.owner(`insert into homeroom_private.links values ('t1', '\\x0102', null)`);
  await h.owner(`delete from parents_private.links`);
  await h.owner(`update homeroom_private.links set token_hash = '\\x0304'`);
  const parents = await h.logs('parents_private.links');
  const home = await h.logs('homeroom_private.links');
  assert.equal(parents.length, 2);
  assert.ok(home.length >= 1);
  for (const r of [...parents, ...home]) {
    for (const d of [r.old_data, r.new_data]) assert.ok(!d || (!('token' in d) && !('token_hash' in d)));
  }
  const before = await h.count();
  await h.owner('update homeroom_private.links set last_used = now()');
  assert.equal(await h.count(), before);
});

test('تغيير رمز الرابط وحده يظهر سطرًا بلا قيم', async () => {
  const h = await seeded();
  await h.owner(`insert into homeroom_private.links values ('t1', '\\x0102', null)`);
  await h.owner(`update homeroom_private.links set token_hash = '\\x0304'`);
  const rows = await h.logs('homeroom_private.links');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1].new_data, {});
});

test('بلا حساب: طلب الموقع يأخذ الاسم من السجل، وتعديل SQL Editor «خارج الموقع»', async () => {
  const h = await seeded();
  // service_role كطلب من دالة في الخادم أو رابط: بلا auth.uid()
  await h.db.exec('set role service_role');
  await h.db.exec(`insert into public.attendance (student_id, day, section_id, status, recorded_by) values ('p1', '2026-01-10', 's1', 'present', 'مربي (رابط)')`);
  await h.db.exec('reset role');
  // مالك القاعدة: لا يُنسب إلى من سجّل الحضور
  await h.db.exec(`update public.attendance set status = 'absent'`);
  const [ins, upd] = await h.logs('attendance');
  assert.equal(ins.actor, null);
  assert.equal(ins.actor_name, 'مربي (رابط)');
  assert.equal(upd.actor_name, 'خارج الموقع');
});

test('كل جدول في public عليه zz_audit', async () => {
  const h = await seeded();
  const missing = await h.owner(`select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'zz_audit')`);
  assert.deepEqual(missing, []);
});

test('26 يُعاد تشغيله بلا تكرار ولا فقد', async () => {
  const h = await seeded();
  await h.asRootOwner(`update public.students set phone = '0111' where id = 'p1'`);
  const before = await h.count();
  await h.apply('26_audit_log.sql');
  assert.equal(await h.count(), before);
  await h.asRootOwner(`update public.students set phone = '0333' where id = 'p1'`);
  assert.equal(await h.count(), before + 1);
});

test('حساب الموقع لا يقرأ السجل ولا يمسه', async () => {
  const h = await seeded();
  for (const uid of [ROOT, null]) {
    for (const q of ['select * from audit_private.log', 'delete from audit_private.log', `select audit_private.note('restore', '{}')`]) {
      await assert.rejects(h.as(uid, (db) => db.query(q)), /permission denied/);
    }
  }
});

// audit_list بحساب المدير العام
const list = async (h, a = {}) => (await h.root('select public.audit_list($1, $2, $3, $4, $5) as r',
  [a.actor ?? null, a.table ?? null, a.from ?? null, a.to ?? null, a.before ?? null]))[0].r;

test('audit_list للمدير العام وحده', async () => {
  const h = await seeded();
  for (const uid of [TEACHER, null]) await assert.rejects(h.as(uid, (db) => db.query('select public.audit_list()')), /permission denied|insufficient/);
});

test('100 سطر ثم الباقي بـ p_before، الأحدث أولًا', async () => {
  const h = await seeded();
  await h.owner('delete from audit_private.log');
  await h.asRootOwner(`insert into public.sections (id, sort, name, stage) select 'x' || g, g, 'ش' || g, 'أساسي' from generate_series(1, 105) g`);
  const first = await list(h);
  assert.equal(first.rows.length, 100);
  assert.equal(first.more, true);
  assert.ok(first.rows[0].id > first.rows[99].id);
  const rest = await list(h, { before: first.rows[99].id });
  assert.equal(rest.rows.length, 5);
  assert.equal(rest.more, false);
});

test('التصفية بالمستخدم والقسم، وقوائمهما', async () => {
  const h = await seeded();
  await h.owner('delete from audit_private.log');
  await h.asRootOwner(`update public.students set phone = '1' where id = 'p1'`);
  await h.owner(`update public.sections set name = 'أولى' where id = 's1'`);
  assert.deepEqual((await list(h, { actor: 'المدير' })).rows.map((r) => r.table_name), ['students']);
  assert.deepEqual((await list(h, { table: 'sections' })).rows.map((r) => r.actor_name), ['خارج الموقع']);
  const all = await list(h, { actor: '', table: '' });
  assert.equal(all.rows.length, 2);
  assert.deepEqual(all.actors.slice().sort(), ['المدير', 'خارج الموقع'].sort());
  assert.deepEqual(all.tables, ['sections', 'students']);
  assert.equal(all.sections.s1, 'أولى');
});

test('التاريخ بتوقيت القاهرة', async () => {
  const h = await seeded();
  await h.owner('delete from audit_private.log');
  await h.owner(`insert into audit_private.log (at, action, table_name) values ('2026-01-10T23:30:00Z', 'update', 'students')`);
  assert.equal((await list(h, { from: '2026-01-11', to: '2026-01-11' })).rows.length, 1);
  assert.equal((await list(h, { from: '2026-01-10', to: '2026-01-10' })).rows.length, 0);
});

test('who: اسم الطالب والبند، ويبقى الاسم بعد الحذف', async () => {
  const h = await seeded();
  const [{ id }] = await h.owner(`insert into public.grade_items (term, name, max_score) values ('الفصل الدراسي الأول', 'اختبار 1', 20) returning id`);
  await h.asRootOwner(`insert into public.grades (item_id, student_id, subject, score) values ('${id}', 'p2', 'الرياضيات', 14)`);
  let [g] = (await list(h, { table: 'grades' })).rows;
  assert.equal(g.who, 'بسمة التجريبية');
  assert.equal(g.who_kind, 'student');
  assert.equal(g.item, 'اختبار 1');
  await h.asRootOwner(`delete from public.students where id = 'p2'`);
  const rows = (await list(h, { table: 'grades' })).rows;
  assert.ok(rows.length >= 2);
  for (const r of rows) assert.equal(r.who, 'بسمة التجريبية');
});

test('الاستعادة المنفَّذة سطر واحد بأعدادها، والمعاينة لا تُسجَّل', async () => {
  const h = await seeded();
  await h.apply('14_backup.sql');
  const [{ d }] = await h.root('select public.backup_dump() as d');
  await h.asRootOwner(`update public.students set phone = '999' where id = 'p1'`);
  const before = await h.count();
  await h.root('select public.backup_restore($1, false)', [d]);
  assert.equal(await h.count(), before);
  await h.root('select public.backup_restore($1, true)', [d]);
  assert.equal(await h.count(), before + 1);
  const [r] = (await list(h)).rows;
  assert.equal(r.action, 'restore');
  assert.equal(r.actor_name, 'المدير');
  assert.equal(r.new_data.find((t) => t.table === 'students').changed, 1);
});

test('14 يعمل بلا 26', async () => {
  const h = await seeded({ audit: false });
  await h.apply('14_backup.sql');
  const [{ d }] = await h.root('select public.backup_dump() as d');
  const [{ r }] = await h.root('select public.backup_restore($1, true) as r', [d]);
  assert.equal(r.applied, true);
});

test('who: المعلم في التكليفات، والأسرة في اعتمادها', async () => {
  const h = await seeded();
  await h.asRootOwner(`insert into public.teacher_classes (user_id, section_id, subject) values ('${TEACHER}', 's1', 'الرياضيات')`);
  assert.equal((await list(h, { table: 'teacher_classes' })).rows[0].who, 'معلم');
  await h.root('select public.parents_save(null, $1, $2, $3)', ['أسرة التجربة', '0100', ['p1']]);
  assert.equal((await list(h, { table: 'parents_private.approvals' })).rows[0].who, 'أسرة التجربة');
  for (const r of (await list(h, { table: 'parent_families' })).rows) assert.equal(r.who, 'أسرة التجربة');
});

test('who: ما ليس طالبًا ولا عاملًا يُعرف من مفتاحه', async () => {
  const h = await seeded();
  await h.owner(`insert into public.user_groups (key, name) values ('g1', 'المشرفون')`);
  await h.owner(`insert into public.wa_templates (key, title) values ('absence', 'إبلاغ غياب')`);
  await h.owner(`insert into public.wa_messages (id, names) values ('m1', 'ولي أمر أحمد')`);
  const [{ id }] = await h.owner(`insert into public.grade_items (term, name, max_score) values ('الفصل الدراسي الأول', 'اختبار 1', 20) returning id`);
  await h.asRootOwner(`update public.profiles set role = 'supervisor' where id = '${TEACHER}'`);
  await h.asRootOwner(`update public.user_groups set perms = '{a}'`);
  await h.asRootOwner(`update public.wa_templates set body = 'x'`);
  await h.asRootOwner(`update public.wa_messages set status = 'sent'`);
  await h.asRootOwner(`update public.sections set sort = 5`);
  await h.asRootOwner(`update public.grade_items set max_score = 30`);
  const who = async (table) => (await list(h, { table })).rows[0].who;
  assert.equal(await who('profiles'), 'معلم');
  assert.equal(await who('user_groups'), 'المشرفون');
  assert.equal(await who('wa_templates'), 'إبلاغ غياب');
  assert.equal(await who('wa_messages'), 'ولي أمر أحمد');
  assert.equal(await who('sections'), 'الأول');
  assert.equal(await who('grade_items'), 'اختبار 1');
  // بعد الحذف يبقى الاسم من سطر الحذف، واسم البند في سطور درجاته
  await h.asRootOwner(`insert into public.grades (item_id, student_id, subject, score) values ('${id}', 'p1', 'الرياضيات', 14)`);
  await h.asRootOwner(`delete from public.grade_items where id = '${id}'`);
  await h.asRootOwner(`delete from public.user_groups`);
  for (const r of (await list(h, { table: 'grade_items' })).rows) assert.equal(r.who, 'اختبار 1');
  for (const r of (await list(h, { table: 'user_groups' })).rows) assert.equal(r.who, 'المشرفون');
  for (const r of (await list(h, { table: 'grades' })).rows) assert.equal(r.item, 'اختبار 1');
});
