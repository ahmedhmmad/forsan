// اختبار أسر أولياء الأمور ونشر الدرجات (23_parents.sql) على PGlite وببيانات وهمية:
//   node --test tools/test-parents-sql.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './sql-harness.mjs';

const ROOT = '00000000-0000-0000-0000-000000000001';
const TEACHER = '00000000-0000-0000-0000-000000000002';
const PENDING = '00000000-0000-0000-0000-000000000003';
const T1 = 'الفصل الدراسي الأول';
const T2 = 'الفصل الدراسي الثاني';
const TABLES = ['parent_families', 'parent_family_students', 'grade_publications'];
const NONE = '00000000-0000-0000-0000-000000000000';
// كل دوال الإدارة بوسائط صالحة الشكل
const ADMIN = [
  'select public.parents_admin()',
  `select public.parents_save(null, 'x', '', '{p1}')`,
  `select public.parents_unapprove('${NONE}')`,
  `select public.parents_link('${NONE}')`,
  `select public.parents_link_new('${NONE}')`,
  `select public.parents_link_off('${NONE}')`,
  `select * from public.parents_send_list(array['${NONE}']::uuid[])`,
  'select * from public.grades_publish_status()',
  `select public.grades_publish('${T1}', '{s1}', true)`,
];

async function seeded() {
  const h = await freshDb();
  for (const [id, email, name] of [[ROOT, 'root@t', 'المدير'], [TEACHER, 't@t', 'معلم'], [PENDING, 'p@t', 'جديد']]) {
    await h.db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [id, email, { full_name: name }]);
  }
  await h.db.exec(`
    update public.profiles set role = 'superadmin' where id = '${ROOT}';
    update public.profiles set role = 'teacher' where id = '${TEACHER}';
    insert into public.sections (id, sort, name, stage) values ('s1', 1, 'الأول', 'أساسي'), ('s2', 2, 'الثاني', 'أساسي');
    insert into public.students (id, name, section_id, status) values
      ('p1', 'أحمد التجريبي', 's1', 'نشط'), ('p2', 'بسمة التجريبية', 's1', 'نشط'),
      ('p3', 'جنى التجريبية', 's2', 'نشط'), ('px', 'موقوف تجريبي', 's1', 'موقوف');`);
  // استعلام واحد بصف واحد، بحساب المدير العام
  h.root = (q, params) => h.as(ROOT, (db) => db.query(q, params)).then((r) => r.rows);
  h.val = async (q, params) => Object.values((await h.root(q, params))[0])[0];
  h.save = (family, students, label = 'أسرة', phone = '0100') => h.val('select public.parents_save($1, $2, $3, $4)', [family, label, phone, students]);
  return h;
}

test('23 يُطبَّق مرتين بلا خطأ ولا يمس ما حُفظ', async () => {
  const h = await seeded();
  const f = await h.save(null, ['p1']);
  const token = await h.val('select public.parents_link($1)', [f]);
  await h.apply('23_parents.sql');
  await h.apply('23_parents.sql');
  assert.equal(await h.val('select public.parents_link($1)', [f]), token);
});

test('23 يتوقف برسالة إن لم تُشغَّل الملفات السابقة', async () => {
  const h = await freshDb();
  await h.db.exec('drop function public.has_perm(text)');
  await assert.rejects(h.apply('23_parents.sql'), /17_permissions/);
});

test('غير المدير العام: كل دالة إدارة ترمي insufficient_privilege', async () => {
  const h = await seeded();
  for (const uid of [TEACHER, PENDING, null]) {
    for (const q of ADMIN) await assert.rejects(h.as(uid, (db) => db.query(q)), { code: '42501' }, `${uid}: ${q}`);
  }
  // الزائر لا يملك حق التنفيذ أصلًا
  await assert.rejects(h.as(null, (db) => db.query('select public.parents_admin()')), /permission denied for function/);
});

test('anon و authenticated لا يقرآن الجداول الثلاثة ولا parents_private', async () => {
  const h = await seeded();
  for (const uid of [ROOT, TEACHER, null]) {
    for (const t of TABLES) {
      await assert.rejects(h.as(uid, (db) => db.query('select * from public.' + t)), /permission denied/, t);
    }
    for (const q of ['select * from parents_private.links', 'select * from parents_private.attempts', 'select parents_private.school_year()']) {
      await assert.rejects(h.as(uid, (db) => db.query(q)), /permission denied/, q);
    }
  }
  const r = await h.db.query(`select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relname = any ($1)`, [TABLES]);
  assert.equal(r.rows.length, 3);
  assert.ok(r.rows.every((x) => x.relrowsecurity));
});

test('الحفظ يعتمد الأسرة، و parents_admin يعرضها', async () => {
  const h = await seeded();
  const f = await h.save(null, ['p2', 'p1', 'p1'], ' أسرة أحمد ', ' 0101 ');
  const a = await h.val('select public.parents_admin()');
  assert.equal(a.families.length, 1);
  const x = a.families[0];
  assert.deepEqual([x.id, x.label, x.phone, x.student_ids, x.link_at, x.last_used], [f, 'أسرة أحمد', '0101', ['p1', 'p2'], null, null]);
  assert.ok(x.approved_at);
  assert.equal((await h.db.query('select approved_by from public.parent_families')).rows[0].approved_by, 'المدير');
  // تعديل الأسرة نفسها: حذف ابن وإضافة آخر
  assert.equal(await h.save(f, ['p2', 'p3']), f);
  assert.deepEqual((await h.val('select public.parents_admin()')).families[0].student_ids, ['p2', 'p3']);
});

test('طالب لا يدخل أسرتين', async () => {
  const h = await seeded();
  await h.save(null, ['p1']);
  await assert.rejects(h.save(null, ['p2', 'p1']), /أحمد التجريبي/);
  const g = await h.save(null, ['p2']);
  await assert.rejects(h.save(g, ['p2', 'p1']), /أحمد التجريبي/);
  assert.equal((await h.val('select public.parents_admin()')).families.length, 2);
});

test('الحفظ يرفض القائمة الفارغة والطالب المجهول وغير النشط والأسرة المجهولة', async () => {
  const h = await seeded();
  for (const empty of [[], null]) await assert.rejects(h.save(null, empty), /طالبًا واحدًا/);
  await assert.rejects(h.save(null, ['nope']), /غير موجود/);
  await assert.rejects(h.save(null, ['px']), /موقوف تجريبي/);
  await assert.rejects(h.save(NONE, ['p1']), /الأسرة غير موجودة/);
  assert.equal((await h.val('select public.parents_admin()')).families.length, 0);
  // من أُوقف بعد ضمّه لا يمنع حفظ أسرته
  const f = await h.save(null, ['p1', 'p2']);
  await h.db.exec(`update public.students set status = 'موقوف' where id = 'p2'`);
  await h.save(f, ['p1', 'p2']);
});

test('parents_link ترجع الرمز نفسه، و link_new رمزًا آخر، و link_off يلغيه', async () => {
  const h = await seeded();
  const f = await h.save(null, ['p1']);
  const a = await h.val('select public.parents_link($1)', [f]);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(await h.val('select public.parents_link($1)', [f]), a);
  assert.ok((await h.val('select public.parents_admin()')).families[0].link_at);
  const b = await h.val('select public.parents_link_new($1)', [f]);
  assert.match(b, /^[0-9a-f]{64}$/);
  assert.notEqual(b, a);
  assert.equal(await h.val('select public.parents_link($1)', [f]), b);
  await h.root('select public.parents_link_off($1)', [f]);
  assert.equal((await h.val('select public.parents_admin()')).families[0].link_at, null);
});

test('unapprove يحذف الرابط، ولا رابط لأسرة غير معتمدة', async () => {
  const h = await seeded();
  const f = await h.save(null, ['p1']);
  const a = await h.val('select public.parents_link($1)', [f]);
  await h.root('select public.parents_unapprove($1)', [f]);
  const x = (await h.val('select public.parents_admin()')).families[0];
  assert.deepEqual([x.approved_at, x.link_at], [null, null]);
  assert.equal((await h.db.query('select count(*)::int c from parents_private.links')).rows[0].c, 0);
  for (const fn of ['parents_link', 'parents_link_new']) {
    await assert.rejects(h.val(`select public.${fn}($1)`, [f]), /اعتمد/);
    await assert.rejects(h.val(`select public.${fn}($1)`, [NONE]), /اعتمد/);
  }
  await h.save(f, ['p1']);
  assert.notEqual(await h.val('select public.parents_link($1)', [f]), a);
});

test('قائمة الإرسال: المعتمدة ذات الطلاب النشطين فقط، برمز لكل منها', async () => {
  const h = await seeded();
  const a = await h.save(null, ['p2', 'p1'], 'أ', '0101');
  const b = await h.save(null, ['p3'], 'ب', '0102');
  const token = await h.val('select public.parents_link($1)', [a]);
  await h.db.exec(`update public.students set status = 'موقوف' where id = 'p2'`);
  await h.root('select public.parents_unapprove($1)', [b]);
  const list = await h.root('select * from public.parents_send_list($1)', [[a, b]]);
  assert.deepEqual(list, [{ family_id: a, phone: '0101', names: ['أحمد التجريبي'], student_ids: ['p1'], token }]);
  // أسرة معتمدة بلا رابط يُنشأ لها
  await h.save(b, ['p3'], 'ب', '0102');
  const [r] = await h.root('select * from public.parents_send_list($1)', [[b]]);
  assert.match(r.token, /^[0-9a-f]{64}$/);
  assert.equal(await h.val('select public.parents_link($1)', [b]), r.token);
  await h.db.exec(`update public.students set status = 'مبدئي' where id = 'p3'`);
  assert.deepEqual(await h.root('select * from public.parents_send_list($1)', [[b]]), []);
});

test('النشر يسجَّل للعام الحالي، و missing = 3 لشعبة بطالبين وبندين ومادة واحدة ودرجة واحدة', async () => {
  const h = await seeded();
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' }).format(new Date());
  const [y, m] = d.split('-').map(Number);
  const year = m >= 8 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
  await h.db.exec(`
    insert into public.grade_items (id, term, name, max_score) values
      ('10000000-0000-0000-0000-000000000001', '${T1}', 'أكتوبر', 10),
      ('10000000-0000-0000-0000-000000000002', '${T1}', 'نصف الفصل', 30);
    insert into public.grades (item_id, student_id, subject, score) values
      ('10000000-0000-0000-0000-000000000001', 'p1', 'الرياضيات', 9),
      ('10000000-0000-0000-0000-000000000001', 'px', 'العلوم العامة', 5);`);
  const status = () => h.root('select * from public.grades_publish_status()');
  let rows = await status();
  assert.equal(rows.length, 4);
  const at = (term, s) => rows.find((r) => r.term === term && r.section_id === s);
  assert.deepEqual(at(T1, 's1'), { year, term: T1, section_id: 's1', published: false, missing: 3 });
  assert.equal(at(T1, 's2').missing, 0);
  assert.equal(at(T2, 's1').missing, 0);

  await h.root('select public.grades_publish($1, $2, true)', [T1, ['s1', 's2']]);
  await h.root('select public.grades_publish($1, $2, true)', [T1, ['s1']]);
  const pub = (await h.db.query('select year, term, section_id, published_by from public.grade_publications order by section_id')).rows;
  assert.deepEqual(pub, ['s1', 's2'].map((s) => ({ year, term: T1, section_id: s, published_by: 'المدير' })));
  // نشر عام سابق لا يُحسب
  await h.db.exec(`insert into public.grade_publications (year, term, section_id) values ('2000/2001', '${T2}', 's1')`);
  rows = await status();
  assert.deepEqual(rows.filter((r) => r.published).map((r) => [r.term, r.section_id]), [[T1, 's1'], [T1, 's2']]);

  await h.root('select public.grades_publish($1, $2, false)', [T1, ['s1']]);
  rows = await status();
  assert.deepEqual([at(T1, 's1').published, at(T1, 's2').published], [false, true]);
  await assert.rejects(h.root('select public.grades_publish($1, $2, true)', ['فصل', ['s1']]), /فصل دراسي/);
});

test('النسخة الاحتياطية تشمل الجداول الثلاثة بلا الروابط، وتُستعاد', async () => {
  const h = await seeded();
  await h.apply('14_backup.sql');
  const f = await h.save(null, ['p1']);
  await h.root('select public.parents_link($1)', [f]);
  await h.root('select public.grades_publish($1, $2, true)', [T1, ['s1']]);
  const dump = await h.val('select public.backup_dump()');
  for (const t of TABLES) assert.equal(dump.tables[t].length, 1, t);
  assert.ok(!('links' in dump.tables) && !('attempts' in dump.tables));
  await h.db.exec('delete from public.parent_families; delete from public.grade_publications;');
  const r = await h.val('select public.backup_restore($1, true, 0)', [JSON.stringify(dump)]);
  assert.equal(r.skipped, 0);
  assert.equal((await h.db.query('select count(*)::int c from public.parent_family_students')).rows[0].c, 1);
  assert.equal((await h.db.query('select count(*)::int c from parents_private.links')).rows[0].c, 0);
});
