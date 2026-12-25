// اختبار دوال الدعم النفسي في js/psych*.js: node --test tools/test-psych.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));
const norm = (s) => String(s == null ? '' : s).replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim().toLowerCase();
const FG = { esc: String, norm, AFF: {}, S: {} };
vm.runInNewContext(read('js/psych-data.js'), { FG });
const P = FG.PSY;

test('مفاتيح الصلاحيات وما تحتاجه تطابق القاعدة', () => {
  const F = { esc: String, register: () => {} };
  vm.runInNewContext(read('js/permissions.js'), { FG: F });
  const ui = F.PERMS.keys.filter((k) => k.startsWith('psych.')).map((k) => [k, plain(F.PERMS.needs[k])]);
  const db = [...read('supabase/17_permissions.sql').matchAll(/\(\d+, '(psych\.[a-z]+)', '\{([^}]*)\}'/g)].map((m) => [m[1], m[2].split(',')]);
  assert.equal(db.length, 3);
  assert.deepEqual(plain(ui), db);
  assert.deepEqual(plain(F.PERM_DEFAULTS.supervisor.filter((k) => k.startsWith('psych.'))), ['psych.view', 'psych.write']);
  assert.deepEqual(plain(F.PERM_DEFAULTS.manager.filter((k) => k.startsWith('psych.'))), ['psych.view', 'psych.approve']);
});

test('القوائم بتسميات النماذج وترتيبها', () => {
  assert.deepEqual(Object.values(P.KINDS), ['فردية', 'جماعية', 'أسرية (ولي أمر)', 'طارئة', 'متابعة']);
  assert.deepEqual(Object.values(P.SOURCES), ['ذاتي (الطالب)', 'معلم / رائد فصل', 'إدارة المدرسة', 'ولي أمر', 'رصد سلوكي']);
  assert.deepEqual(Object.values(P.DOMAINS), ['نفسي', 'اجتماعي', 'تربوي', 'سلوكي', 'صحي']);
  assert.deepEqual(Object.values(P.PROBLEMS), ['نفسية', 'اجتماعية', 'تربوية', 'سلوكية', 'صحية', 'أخرى']);
  assert.deepEqual(Object.values(P.STATUS), ['مسودة', 'بانتظار الاعتماد', 'معتمد']);
});

test('الإحصاءات تعدّ كل ما في الفترة وتُظهر المعتمد', () => {
  const r = plain(P.stats({
    consultations: [{ day: '2026-12-01', kind: 'urgent', source: 'parent' }, { day: '2026-12-31', kind: 'urgent', source: 'self' }, { day: '2027-01-01', kind: 'group', source: 'self' }],
    followups: [{ day: '2026-12-02' }],
    sessions: [{ day: '2026-12-05', status: 'approved' }, { day: '2026-12-06', status: 'draft' }, { day: '2026-11-30', status: 'approved' }],
    groups: [{ day: '2026-12-07', status: 'review' }],
  }, { from: '2026-12-01', to: '2026-12-31' }));
  assert.deepEqual(r, { consultations: 2, byKind: { individual: 0, group: 0, family: 0, urgent: 2, followup: 0 }, bySource: { self: 1, teacher: 0, admin: 0, parent: 1, observed: 0 },
    followups: 1, sessions: 2, sessionsApproved: 1, groups: 1, groupsApproved: 0 });
});

test('البحث بالاسم والفترة والشعبة والنوع', () => {
  const who = { p1: { name: 'أحمد علي', sectionId: 's1' }, p2: { name: 'منى', sectionId: 's2' } };
  const rows = [{ id: 1, student_id: 'p1', day: '2026-12-01', kind: 'urgent', section_name: 'الأول' }, { id: 2, student_id: 'p2', day: '2026-12-10', problem: 'social', section_name: 'الثاني' },
    { id: 3, section_ids: ['s2', 's3'], topic: 'التنمر', day: '2026-12-20', status: 'draft' }];
  const ids = (f) => plain(P.filter(rows, f, (id) => who[id]).map((r) => r.id));
  assert.deepEqual(ids({}), [1, 2, 3]);
  assert.deepEqual(ids({ name: 'احمد' }), [1]);
  assert.deepEqual(ids({ name: 'تنمر' }), [3]);
  assert.deepEqual(ids({ section: 's2' }), [3]);
  // سجل الطالب يُفلتر بالشعبة المحفوظة المعروضة في السطر، لا بشعبته الحالية
  assert.deepEqual(ids({ section: 'الأول' }), [1]);
  assert.deepEqual(ids({ section: 'الثاني' }), [2]);
  assert.deepEqual(ids({ kind: 'social' }), [2]);
  assert.deepEqual(ids({ kind: 'draft' }), [3]);
  assert.deepEqual(ids({ from: '2026-12-10', to: '2026-12-20' }), [2, 3]);
});

FG.register = () => {};
FG.AFF.message = (e) => 'عام: ' + e.message;
vm.runInNewContext(read('js/psych.js'), { FG });

test('خطأ قاعدة غير مجهّزة يذكر ما يُشغَّل، وغيره يمر كما هو', () => {
  for (const e of [{ code: 'PGRST205', message: "Could not find the table 'public.psych_sessions' in the schema cache" }, { code: '42P01', message: 'relation does not exist' }, { code: 'PGRST202', message: 'Could not find the function' }]) {
    assert.match(P.message(e), /23_psych_support\.sql.*17_permissions\.sql/);
  }
  assert.equal(P.message({ message: 'تغيّر السجل' }), 'عام: تغيّر السجل');
});

FG.fmtDate = (d) => (d ? d.split('-').reverse().join('/') : '');
FG.esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
Object.assign(FG.AFF, {
  dayName: (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('ar-EG', { weekday: 'long', timeZone: 'UTC' }),
  dayOf: (iso) => iso.slice(0, 10), principal: () => 'مدير المركز الحالي',
  signs: (list) => list.map((p) => '[' + p[0] + ':' + (p[1] || '') + ']').join(''),
});
let perms = [];
FG.has = (p) => perms.includes(p);
vm.runInNewContext(read('js/psych-docs.js'), { FG });

test('أزرار كل حالة حسب الصلاحية', () => {
  const acts = (p, status) => { perms = p; return plain(P.actions({ status })); };
  const writer = ['psych.view', 'psych.write'], boss = ['psych.view', 'psych.approve'];
  assert.deepEqual(acts(writer, 'draft'), ['edit', 'send', 'delete', 'print']);
  assert.deepEqual(acts(writer, 'review'), ['view', 'print']);
  assert.deepEqual(acts(writer, 'approved'), ['view', 'print']);
  assert.deepEqual(acts(boss, 'draft'), ['view', 'print']);
  assert.deepEqual(acts(boss, 'review'), ['view', 'approve', 'return', 'print']);
  assert.deepEqual(acts(boss, 'approved'), ['view', 'return', 'print']);
  assert.deepEqual(acts(['psych.view'], 'review'), ['view', 'print']);
});

const SESSION = { day: '2026-12-20', section_name: 'الأول (أ)', domain: 'psych', goal: '<script>x</script>', techniques: 'حوار', process: 'سطر\nثان', recommendations: 'متابعة', status: 'draft', sent_by: '', created_by_name: 'مشرفة', approved_by: '', approved_at: null };

test('مطبوعة الجلسة: عناوين النموذج، واليوم من التاريخ، والنص مهرَّب', () => {
  const h = P.docHtml('session', SESSION, { name: 'أحمد' });
  for (const t of ['وحدة الإرشاد النفسي والتوجيه الطلابي', 'أولاً: البيانات الأساسية', 'ثانياً: الهدف من الجلسة', 'ثالثاً: الفنيات المستخدمة', 'رابعاً: سير الجلسة', 'خامساً: التوصيات', 'أحمد', 'الأول (أ)', 'الأحد', '20/12/2026', 'نفسي', 'سطر\nثان']) assert.ok(h.includes(t), t);
  assert.ok(!h.includes('<script>'));
  assert.ok(h.includes('[المشرفة التربوية:مشرفة][اعتماد مدير المركز:مدير المركز الحالي]'));
  assert.ok(!h.includes('تاريخ الاعتماد'));
});

test('المعتمدة فيها اسم المعتمِد وتاريخه، ومطبوعة الحصة بعناوينها', () => {
  const h = P.docHtml('group', { day: '2026-12-20', section_names: 'الأول، الثاني', topic: 'التنمر', goals: 'g', tools: 't', points: 'p', recommendations: 'r', status: 'approved', sent_by: 'المرسلة', created_by_name: 'غيرها', approved_by: 'المدير', approved_at: '2026-12-21T10:00:00+00:00' });
  for (const t of ['ثانياً: الأهداف', 'ثالثاً: الأدوات المستخدمة', 'رابعاً: النقاط التي تم مناقشتها', 'خامساً: التوصيات', 'الأول، الثاني', 'التنمر', '[المشرفة التربوية:المرسلة][اعتماد مدير المركز:المدير]', 'تاريخ الاعتماد: 21/12/2026']) assert.ok(h.includes(t), t);
});

test('تعديل سجل يشترط النسخة التي فُتحت، فلا يمحو نموذج قديم ما كُتب بعدها', () => {
  const calls = [];
  const b = { insert: (v) => (calls.push(['insert', v]), b), update: (v) => (calls.push(['update', v]), b), eq: (c, v) => (calls.push(['eq', c, v]), b), select: () => b };
  FG.S.sb = { from: (t) => (calls.push(['from', t]), b) };
  P.write('psych_sessions', { id: 'r1', updated_at: '2026-12-20T10:00:00.123456+00:00' }, { goal: 'g' });
  assert.deepEqual(plain(calls), [['from', 'psych_sessions'], ['update', { goal: 'g' }], ['eq', 'id', 'r1'], ['eq', 'updated_at', '2026-12-20T10:00:00.123456+00:00']]);
  calls.length = 0;
  P.write('psych_followups', null, { note: 'n' });
  assert.deepEqual(plain(calls), [['from', 'psych_followups'], ['insert', { note: 'n' }]]);
});
