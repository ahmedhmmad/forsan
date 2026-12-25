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
  const rows = [{ id: 1, student_id: 'p1', day: '2026-12-01', kind: 'urgent' }, { id: 2, student_id: 'p2', day: '2026-12-10', problem: 'social' },
    { id: 3, section_ids: ['s2', 's3'], topic: 'التنمر', day: '2026-12-20', status: 'draft' }];
  const ids = (f) => plain(P.filter(rows, f, (id) => who[id]).map((r) => r.id));
  assert.deepEqual(ids({}), [1, 2, 3]);
  assert.deepEqual(ids({ name: 'احمد' }), [1]);
  assert.deepEqual(ids({ name: 'تنمر' }), [3]);
  assert.deepEqual(ids({ section: 's2' }), [2, 3]);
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
