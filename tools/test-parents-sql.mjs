// اختبار أسر أولياء الأمور ونشر الدرجات (25_parents.sql) على PGlite وببيانات وهمية:
//   node --test tools/test-parents-sql.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './sql-harness.mjs';

const ROOT = '00000000-0000-0000-0000-000000000001';
const TEACHER = '00000000-0000-0000-0000-000000000002';
const PENDING = '00000000-0000-0000-0000-000000000003';
const T1 = 'الفصل الدراسي الأول';
const T2 = 'الفصل الدراسي الثاني';
const TABLES = ['parent_families', 'parent_family_students'];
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

test('25 يُطبَّق مرتين بلا خطأ ولا يمس ما حُفظ', async () => {
  const h = await seeded();
  const f = await h.save(null, ['p1']);
  const token = await h.val('select public.parents_link($1)', [f]);
  await h.apply('25_parents.sql');
  await h.apply('25_parents.sql');
  assert.equal(await h.val('select public.parents_link($1)', [f]), token);
});

test('25 يتوقف برسالة إن لم تُشغَّل الملفات السابقة', async () => {
  const h = await freshDb();
  await h.db.exec('drop function public.has_perm(text)');
  await assert.rejects(h.apply('25_parents.sql'), /17_permissions/);
});

test('غير المدير العام: كل دالة إدارة ترمي insufficient_privilege', async () => {
  const h = await seeded();
  for (const uid of [TEACHER, PENDING, null]) {
    for (const q of ADMIN) await assert.rejects(h.as(uid, (db) => db.query(q)), { code: '42501' }, `${uid}: ${q}`);
  }
  // الزائر لا يملك حق التنفيذ أصلًا
  await assert.rejects(h.as(null, (db) => db.query('select public.parents_admin()')), /permission denied for function/);
});

test('anon و authenticated لا يقرآن جدولي الأسر ولا parents_private', async () => {
  const h = await seeded();
  for (const uid of [ROOT, TEACHER, null]) {
    for (const t of TABLES) {
      await assert.rejects(h.as(uid, (db) => db.query('select * from public.' + t)), /permission denied/, t);
    }
    for (const q of ['links', 'attempts', 'approvals', 'publications'].map((t) => 'select * from parents_private.' + t)
      .concat('select parents_private.school_year()', `select parents_private.approved('${NONE}')`)) {
      await assert.rejects(h.as(uid, (db) => db.query(q)), /permission denied/, q);
    }
  }
  const r = await h.db.query(`select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relname = any ($1)`, [TABLES]);
  assert.equal(r.rows.length, 2);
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
  assert.equal((await h.db.query('select approved_by from parents_private.approvals')).rows[0].approved_by, 'المدير');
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

test('الحفظ يرفض القائمة الفارغة لأسرة جديدة والطالب المجهول وغير النشط والأسرة المجهولة', async () => {
  const h = await seeded();
  for (const empty of [[], null, [null]]) await assert.rejects(h.save(null, empty), /طالبًا واحدًا/);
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
  assert.deepEqual(at(T1, 's1'), { year, term: T1, section_id: 's1', published: false, missing: 3, subjects: 1 });
  assert.equal(at(T1, 's2').missing, 0);
  // صفر الناقص وصفر المواد: لم يبدأ الرصد
  assert.deepEqual([at(T1, 's2').subjects, at(T2, 's1').subjects], [0, 0]);
  assert.equal(at(T2, 's1').missing, 0);

  await h.root('select public.grades_publish($1, $2, true)', [T1, ['s1', 's2']]);
  await h.root('select public.grades_publish($1, $2, true)', [T1, ['s1']]);
  const pub = (await h.db.query('select year, term, section_id, published_by from parents_private.publications order by section_id')).rows;
  assert.deepEqual(pub, ['s1', 's2'].map((s) => ({ year, term: T1, section_id: s, published_by: 'المدير' })));
  // نشر عام سابق لا يُحسب
  await h.db.exec(`insert into parents_private.publications (year, term, section_id) values ('2000/2001', '${T2}', 's1')`);
  rows = await status();
  assert.deepEqual(rows.filter((r) => r.published).map((r) => [r.term, r.section_id]), [[T1, 's1'], [T1, 's2']]);

  await h.root('select public.grades_publish($1, $2, false)', [T1, ['s1']]);
  rows = await status();
  assert.deepEqual([at(T1, 's1').published, at(T1, 's2').published], [false, true]);
  await assert.rejects(h.root('select public.grades_publish($1, $2, true)', ['فصل', ['s1']]), /فصل دراسي/);
});

test('link_off لا تعيده قائمة الإرسال، و link أو link_new يعيدانه', async () => {
  const h = await seeded();
  const a = await h.save(null, ['p1'], 'أ');
  const b = await h.save(null, ['p3'], 'ب');
  const sent = async () => (await h.root('select family_id from public.parents_send_list($1)', [[a, b]])).map((r) => r.family_id);
  for (const again of ['parents_link', 'parents_link_new']) {
    await h.root('select public.parents_link_off($1)', [a]);
    assert.deepEqual(await sent(), [b]);
    // حفظ الأسرة لا يعيد رابطًا أُلغي
    await h.save(a, ['p1'], 'أ');
    assert.deepEqual(await sent(), [b]);
    await h.root(`select public.${again}($1)`, [a]);
    assert.deepEqual(await sent(), [a, b]);
  }
});

test('قائمة الإرسال تقفل صفوف الأسر قبل إصدار الروابط', async () => {
  const h = await seeded();
  const f = await h.save(null, ['p1']);
  await h.root('select public.parents_link($1)', [f]);
  // نسخة جديدة من الصف بلا قفل، ثم يظهر القفل في xmax
  await h.db.exec('update public.parent_families set label = label');
  const locked = async () => (await h.db.query("select xmax::text <> '0' as l from public.parent_families")).rows[0].l;
  assert.equal(await locked(), false);
  await h.root('select * from public.parents_send_list($1)', [[f]]);
  assert.equal(await locked(), true);
});

test('حفظ أسرة قائمة بلا طلاب يحذفها', async () => {
  const h = await seeded();
  const count = async (t) => (await h.db.query('select count(*)::int c from ' + t)).rows[0].c;
  for (const empty of [[], null]) {
    const f = await h.save(null, ['p1']);
    await h.root('select public.parents_link($1)', [f]);
    assert.equal(await h.save(f, empty), f);
    for (const t of ['public.parent_families', 'public.parent_family_students', 'parents_private.approvals', 'parents_private.links']) assert.equal(await count(t), 0, t);
    await assert.rejects(h.save(f, empty), /الأسرة غير موجودة/);
  }
  // الطالب صار حرًا
  await h.save(null, ['p1']);
});

test('النسخة الاحتياطية تشمل الأسر بلا الاعتماد والنشر والروابط', async () => {
  const h = await seeded();
  await h.apply('14_backup.sql');
  const f = await h.save(null, ['p1']);
  await h.root('select public.parents_link($1)', [f]);
  await h.root('select public.grades_publish($1, $2, true)', [T1, ['s1']]);
  const dump = await h.val('select public.backup_dump()');
  for (const t of TABLES) assert.equal(dump.tables[t].length, 1, t);
  for (const t of ['links', 'attempts', 'approvals', 'publications', 'grade_publications']) assert.ok(!(t in dump.tables), t);
  await h.db.exec('delete from public.parent_families');
  const r = await h.val('select public.backup_restore($1, true, 0)', [JSON.stringify(dump)]);
  assert.equal(r.skipped, 0);
  assert.equal((await h.db.query('select count(*)::int c from public.parent_family_students')).rows[0].c, 1);
  // الأسرة المستعادة بعد حذفها تنتظر اعتمادًا جديدًا
  assert.equal((await h.val('select public.parents_admin()')).families[0].approved_at, null);
  await assert.rejects(h.val('select public.parents_link($1)', [f]), /اعتمد/);
});

test('الاستعادة لا تُدخل ابن أسرة أخرى في أسرة معتمدة، ولا تعيد نشرًا أُلغي', async () => {
  const h = await seeded();
  await h.apply('14_backup.sql');
  const a = await h.save(null, ['p1'], 'أ');
  await h.root('select public.grades_publish($1, $2, true)', [T1, ['s1']]);
  const dump = await h.val('select public.backup_dump()');
  // تصحيح: p1 ليس من أبناء أ
  await h.save(a, ['p2'], 'أ');
  const b = await h.save(null, ['p1'], 'ب');
  await h.root('select public.parents_link($1)', [a]);
  await h.root('select public.grades_publish($1, $2, false)', [T1, ['s1']]);
  await h.val('select public.backup_restore($1, true, 0)', [JSON.stringify(dump)]);

  const fam = (await h.val('select public.parents_admin()')).families;
  const x = fam.find((f) => f.id === a);
  assert.deepEqual([x.student_ids, x.approved_at], [['p1', 'p2'], null]);
  assert.ok(fam.find((f) => f.id === b).approved_at); // النقص لا يُبطل الاعتماد
  for (const fn of ['parents_link', 'parents_link_new']) await assert.rejects(h.val(`select public.${fn}($1)`, [a]), /اعتمد/);
  assert.deepEqual(await h.root('select * from public.parents_send_list($1)', [[a]]), []);
  assert.ok((await h.root('select * from public.grades_publish_status()')).every((r) => !r.published));
  // اعتماد المدير من جديد يعيدها
  await h.save(a, ['p1', 'p2'], 'أ');
  assert.equal((await h.root('select * from public.parents_send_list($1)', [[a]])).length, 1);
});

test('الاستعادة بعد إلغاء الاعتماد تُبقي الأسرة غير معتمدة', async () => {
  const h = await seeded();
  await h.apply('14_backup.sql');
  const f = await h.save(null, ['p1']);
  await h.root('select public.parents_link($1)', [f]);
  const dump = await h.val('select public.backup_dump()');
  await h.root('select public.parents_unapprove($1)', [f]);
  await h.val('select public.backup_restore($1, true, 0)', [JSON.stringify(dump)]);
  assert.equal((await h.val('select public.parents_admin()')).families[0].approved_at, null);
  await assert.rejects(h.val('select public.parents_link($1)', [f]), /اعتمد/);
  assert.deepEqual(await h.root('select * from public.parents_send_list($1)', [[f]]), []);
});

test('استعادة هاتف قديم تُبطل الاعتماد حتى يعتمده المدير', async () => {
  const h = await seeded();
  await h.apply('14_backup.sql');
  const f = await h.save(null, ['p1'], 'أ', '0100');
  const dump = await h.val('select public.backup_dump()');
  // تصحيح رقم خاطئ
  await h.save(f, ['p1'], 'أ', ' 0111 ');
  await h.root('select public.parents_link($1)', [f]);
  assert.equal((await h.root('select * from public.parents_send_list($1)', [[f]])).length, 1);
  await h.val('select public.backup_restore($1, true, 0)', [JSON.stringify(dump)]);
  const x = (await h.val('select public.parents_admin()')).families[0];
  assert.deepEqual([x.phone, x.approved_at], ['0100', null]);
  assert.deepEqual(await h.root('select * from public.parents_send_list($1)', [[f]]), []);
  await assert.rejects(h.val('select public.parents_link($1)', [f]), /اعتمد/);
});

// ---------- دوال ولي الأمر ----------
const BAD_LINK = { error: 'هذا الرابط غير صالح أو أُلغي. اطلب رابطًا جديدًا من إدارة المركز.' };
const BAD_ID = { error: 'الرقمان غير مطابقين، أو لم تُعتمد أسرتكم بعد. راجعوا إدارة المركز.' };
const LOCKED = { error: 'محاولات كثيرة. حاولوا بعد ساعة.' };
const [I1, I2, I3] = ['1', '2', '3'].map((n) => '10000000-0000-0000-0000-00000000000' + n);
const G = '900000001'; // رقم ولي أمر p1 و p2 و p3
const [C1, C2, C3] = ['800000001', '800000002', '800000003'];

// أسرة أ (p1 و p2) وأسرة ب (p3) برقم ولي أمر واحد، وبنود ودرجات وغياب
async function guarded() {
  const h = await seeded();
  await h.db.exec(`
    insert into public.student_details (student_id, national_id, guardian_id) values
      ('p1', '${C1}', '${G}'), ('p2', '${C2}', '${G}'), ('p3', '${C3}', '${G}'), ('px', '800000009', '${G}');
    insert into public.grade_items (id, term, name, max_score, sort) values
      ('${I2}', '${T1}', 'نصف الفصل', 30, 2), ('${I1}', '${T1}', 'أكتوبر', 10, 1), ('${I3}', '${T2}', 'مارس', 10, 1);
    insert into public.grades (item_id, student_id, subject, score) values
      ('${I1}', 'p1', 'الرياضيات', 9), ('${I1}', 'p2', 'العلوم العامة', 7), ('${I1}', 'p3', 'التاريخ', 5), ('${I3}', 'p1', 'الرياضيات', 8);
    with d as (select parents_private.school_year() as y), s as (select make_date(split_part(y, '/', 1)::int, 8, 1) as start from d)
    insert into public.attendance (student_id, day, section_id, status)
    select 'p1', s.start + x.n, 's1', x.status from s, (values (-1, 'absent'), (0, 'absent'), (1, 'absent'), (2, 'present'), (3, 'excused'), (4, 'absent')) x (n, status);
    insert into public.student_leaves (student_id, from_day, to_day)
    select 'p1', day, day from public.attendance order by day desc limit 1;`);
  h.a = await h.save(null, ['p1', 'p2'], 'أ', '0101234567');
  h.b = await h.save(null, ['p3'], 'ب', '0107654321');
  h.token = await h.val('select public.parents_link($1)', [h.a]);
  const anon = (q, params) => h.as(null, (db) => db.query(q, params)).then((r) => r.rows[0].v);
  h.link = (t) => anon('select public.parents_view_link($1) as v', [t]);
  h.login = (g, c) => anon('select public.parents_view_id($1, $2) as v', [g, c]);
  h.publish = (term, sections, on = true) => h.root('select public.grades_publish($1, $2, $3)', [term, sections, on]);
  h.year = (await h.db.query('select parents_private.school_year() as y')).rows[0].y;
  h.attempts = async () => (await h.db.query('select count(*)::int c from parents_private.attempts')).rows[0].c;
  return h;
}
const names = (v) => v.children.map((c) => c.name);

test('رابط صحيح يعيد أبناء الأسرة فقط، ولا يخرج هاتف ولا رقم هوية', async () => {
  const h = await guarded();
  await h.publish(T1, ['s1', 's2']);
  const v = await h.link(h.token);
  const items = [{ id: I1, name: 'أكتوبر', max: 10, sort: 1 }, { id: I2, name: 'نصف الفصل', max: 30, sort: 2 }];
  assert.deepEqual(v, {
    year: h.year,
    children: [
      // الغياب منذ 1 أغسطس: يومان، لا ما قبله ولا المستأذن ولا يوم الإجازة
      { name: 'أحمد التجريبي', section: 'الأول', absent: 2, terms: [{ term: T1, items, subjects: [
        { subject: 'الرياضيات', scores: { [I1]: 9 } }, { subject: 'العلوم العامة', scores: {} }] }] },
      { name: 'بسمة التجريبية', section: 'الأول', absent: 0, terms: [{ term: T1, items, subjects: [
        { subject: 'الرياضيات', scores: {} }, { subject: 'العلوم العامة', scores: { [I1]: 7 } }] }] },
    ],
  });
  for (const secret of ['0101234567', G, C1, C2, '"p1"', '"p2"']) assert.ok(!JSON.stringify(v).includes(secret), secret);
  assert.deepEqual(await h.login(G, C1), v);
  assert.ok((await h.val('select public.parents_admin()')).families.find((f) => f.id === h.a).last_used);
});

test('رمز خاطئ أو ملغى أو أسرة فقدت اعتمادها ← error', async () => {
  const h = await guarded();
  for (const t of [null, '', 'x', '0'.repeat(64)]) assert.deepEqual(await h.link(t), BAD_LINK, String(t));
  const next = await h.val('select public.parents_link_new($1)', [h.a]);
  assert.deepEqual(await h.link(h.token), BAD_LINK);
  assert.deepEqual(names(await h.link(next)), ['أحمد التجريبي', 'بسمة التجريبية']);
  // صف الرابط باقٍ بعد بطلان الاعتماد (كما بعد استعادة نسخة)
  await h.db.exec(`update public.parent_families set phone = '0999'`);
  assert.equal((await h.db.query('select count(*)::int c from parents_private.links')).rows[0].c, 1);
  assert.deepEqual(await h.link(next), BAD_LINK);
  await h.save(h.a, ['p1', 'p2'], 'أ');
  await h.root('select public.parents_link_off($1)', [h.a]);
  assert.deepEqual(await h.link(next), BAD_LINK);
  // إلغاء الرابط لا يلغي الدخول بالهوية
  assert.deepEqual(names(await h.login(G, C1)), ['أحمد التجريبي', 'بسمة التجريبية']);
});

test('فصل غير منشور لا يظهر، وإلغاء النشر يخفيه، ونشر عام سابق لا يظهر', async () => {
  const h = await guarded();
  const terms = async () => (await h.link(h.token)).children[0].terms.map((t) => t.term);
  assert.deepEqual(await terms(), []);
  await h.db.exec(`insert into parents_private.publications (year, term, section_id) values ('2000/2001', '${T1}', 's1')`);
  assert.deepEqual(await terms(), []);
  await h.publish(T1, ['s2']);
  assert.deepEqual(await terms(), []);
  await h.publish(T2, ['s1']);
  assert.deepEqual(await terms(), [T2]);
  await h.publish(T1, ['s1']);
  assert.deepEqual(await terms(), [T1, T2]);
  await h.publish(T1, ['s1'], false);
  assert.deepEqual(await terms(), [T2]);
});

test('طالب منقول تظهر مادته', async () => {
  const h = await guarded();
  await h.publish(T1, ['s2']);
  await h.db.exec(`update public.students set section_id = 's2' where id = 'p1'`);
  const [c] = (await h.link(h.token)).children;
  assert.equal(c.section, 'الثاني');
  assert.deepEqual(c.terms[0].subjects, [{ subject: 'التاريخ', scores: {} }, { subject: 'الرياضيات', scores: { [I1]: 9 } }]);
});

test('رقم ولي أمر مشترك بين أسرتين: يرى أبناء أسرة الابن المُدخَل فقط', async () => {
  const h = await guarded();
  assert.deepEqual(names(await h.login(G, C2)), ['أحمد التجريبي', 'بسمة التجريبية']);
  assert.deepEqual(names(await h.login(G, C3)), ['جنى التجريبية']);
});

test('ابن حُذف من الأسرة أو أسرة غير معتمدة أو طالب موقوف ← error', async () => {
  const h = await guarded();
  assert.deepEqual(await h.login(G, '800000009'), BAD_ID); // موقوف وليس في أسرة
  assert.deepEqual(await h.login('900000002', C1), BAD_ID);
  await h.save(h.a, ['p1'], 'أ', '0101234567');
  assert.deepEqual(await h.login(G, C2), BAD_ID);
  await h.db.exec(`update public.students set status = 'موقوف' where id = 'p1'`);
  assert.deepEqual(await h.login(G, C1), BAD_ID);
  assert.deepEqual((await h.link(h.token)).children, []);
  await h.root('select public.parents_unapprove($1)', [h.b]);
  assert.deepEqual(await h.login(G, C3), BAD_ID);
});

test('الأرقام الفارغة أو المشوهة ← error بلا استثناء ولا تُحسب محاولة', async () => {
  const h = await guarded();
  // رقم فارغ مخزَّن لا يطابق رقمًا فارغًا مُدخَلًا
  await h.db.exec(`update public.student_details set national_id = '', guardian_id = '' where student_id = 'p1'`);
  for (const [g, c] of [[null, null], [G, null], [null, C2], ['', ''], [G, '123'], ['90000000x', C2], [G + ' ', C2], ['9'.repeat(5000), C2]]) {
    assert.deepEqual(await h.login(g, c), BAD_ID);
  }
  assert.equal(await h.attempts(), 0);
});

test('المحاولة السادسة تُقفل ولو صحيحة، وتفتح بعد ساعة', async () => {
  const h = await guarded();
  for (let i = 0; i < 4; i++) assert.deepEqual(await h.login(G, '700000000'), BAD_ID);
  assert.ok((await h.login(G, C1)).children); // النجاح لا يُحسب
  assert.deepEqual(await h.login(G, '700000000'), BAD_ID);
  assert.equal(await h.attempts(), 5);
  assert.deepEqual(await h.login(G, C1), LOCKED);
  assert.deepEqual(await h.login(G, '700000000'), LOCKED);
  assert.equal(await h.attempts(), 5); // المقفل لا يمدد القفل
  assert.deepEqual(await h.login('900000002', C1), BAD_ID); // رقم آخر غير مقفل
  assert.ok((await h.link(h.token)).children); // والرابط لا يتأثر
  await h.db.exec(`update parents_private.attempts set at = at - interval '61 minutes'`);
  assert.ok((await h.login(G, C1)).children);
  // المحاولات القديمة تُحذف عند أول فشل بعدها
  await h.login(G, '700000000');
  assert.equal(await h.attempts(), 1);
});

test('200 محاولة فاشلة في الساعة تقفل الدخول بالهوية للجميع', async () => {
  const h = await guarded();
  await h.db.exec(`insert into parents_private.attempts (guardian_id) select (100000000 + n)::text from generate_series(1, 199) n`);
  assert.ok((await h.login(G, C1)).children);
  assert.deepEqual(await h.login('900000002', C1), BAD_ID);
  assert.deepEqual(await h.login(G, C1), LOCKED);
  assert.ok((await h.link(h.token)).children);
  await h.db.exec(`update parents_private.attempts set at = at - interval '61 minutes'`);
  assert.ok((await h.login(G, C1)).children);
});

test('الدخول بالهوية يأخذ قفلًا على رقم ولي الأمر قبل العدّ', async () => {
  const h = await guarded();
  const locks = async () => (await h.db.query("select count(*)::int c from pg_locks where locktype = 'advisory'")).rows[0].c;
  await h.db.exec('begin');
  assert.equal(await locks(), 0);
  await h.db.query('select public.parents_view_id($1, $2)', [G, C1]);
  assert.equal(await locks(), 1);
  await h.db.query('select public.parents_view_id($1, $2)', [G, C1]);
  assert.equal(await locks(), 1);
  await h.db.query('select public.parents_view_id($1, $2)', ['900000002', C1]);
  assert.equal(await locks(), 2);
  await h.db.exec('rollback');
});

test('دالتا ولي الأمر لـ anon و authenticated، والباني مغلق', async () => {
  const h = await guarded();
  for (const uid of [TEACHER, PENDING, ROOT]) {
    const r = await h.as(uid, (db) => db.query('select public.parents_view_link($1) as v', [h.token]));
    assert.equal(r.rows[0].v.children.length, 2);
  }
  for (const uid of [ROOT, null]) await assert.rejects(h.as(uid, (db) => db.query(`select parents_private.view('${h.a}')`)), /permission denied/);
});

test('parents_admin يعرض link_off', async () => {
  const h = await seeded();
  const f = await h.save(null, ['p1']);
  const off = async () => (await h.val('select public.parents_admin()')).families[0].link_off;
  assert.equal(await off(), false);
  await h.root('select public.parents_link_off($1)', [f]);
  assert.equal(await off(), true);
  await h.root('select public.parents_link($1)', [f]);
  assert.equal(await off(), false);
  await h.root('select public.parents_unapprove($1)', [f]);
  assert.equal(await off(), false);
});

test('رقم الحشو (رقم مكرر) أو رقم ولي أمر يساوي رقم الابن لا يصلح للدخول ولا يُحسب محاولة', async () => {
  const h = await guarded();
  for (const [g, c] of [['000000000', C1], [G, '111111111'], ['999999999', '999999999'], [G, G]]) {
    // ولو كان مخزَّنًا هكذا في ملف الطالب
    await h.db.query("update public.student_details set guardian_id = $1, national_id = $2 where student_id = 'p1'", [g, c]);
    assert.deepEqual(await h.login(g, c), BAD_ID, g + ' ' + c);
  }
  assert.equal(await h.attempts(), 0);
});

test('تغيير هاتف الأسرة في الحفظ يبطل رابطها، وغيره يبقيه، وحالة «الرابط ملغى» لا تتغير', async () => {
  const h = await guarded();
  const links = async () => (await h.db.query('select count(*)::int c from parents_private.links where family_id = $1', [h.a])).rows[0].c;
  await h.save(h.a, ['p1'], 'اسم آخر', ' 0101234567 ');
  assert.equal(await links(), 1);
  await h.save(h.a, ['p1'], 'أ', '0111111111');
  assert.equal(await links(), 0);
  assert.deepEqual(await h.link(h.token), BAD_LINK);
  const next = await h.val('select public.parents_link($1)', [h.a]);
  assert.notEqual(next, h.token);
  await h.root('select public.parents_link_off($1)', [h.a]);
  await h.save(h.a, ['p1'], 'أ', '0122222222');
  assert.equal((await h.val('select public.parents_admin()')).families.find((f) => f.id === h.a).link_off, true);
});
