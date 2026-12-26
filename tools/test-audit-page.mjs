// اختبار تبويب سجل التعديلات js/audit.js بعميل وصفحة مصنوعين (بلا متصفح ولا قاعدة): node --test tools/test-audit-page.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = () => readFileSync(new URL('../js/audit.js', import.meta.url), 'utf8');
const tick = () => new Promise((r) => setImmediate(r));
const plain = (v) => JSON.parse(JSON.stringify(v));

// reply(args, n) → ما يرجعه rpc رقم n: { data, error } أو وعد به
function setup(reply = () => ({ data: page([]), error: null })) {
  const calls = [];
  const FG = {
    sb: { rpc: (fn, args) => { calls.push([fn, plain(args)]); return Promise.resolve(reply(args, calls.length)); } },
    ROLES: { superadmin: 'مدير عام', teacher: 'معلم' },
    TABLE_LABELS: { grades: 'الدرجات', students: 'الطلاب', psych_sessions: 'جلسات الإرشاد الفردي' },
    esc: (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
  };
  vm.runInNewContext(code(), { FG });
  const els = {};
  const box = { innerHTML: '', querySelector: (s) => (els[s] ||= { value: '', innerHTML: '', hidden: false, disabled: false }) };
  return { A: FG.AUDIT, box, calls, el: (s) => box.querySelector(s) };
}

const page = (rows, more = false) => ({ rows, more, actors: ['المدير'], tables: ['students'], sections: { s1: 'الأول', s2: 'الثاني' } });
const row = (o) => ({ id: 1, at: '2026-12-26T08:42:00Z', actor_name: 'المدير', actor_role: 'superadmin', action: 'update', table_name: 'students',
  row_key: { id: 'p1' }, old_data: { phone: '1' }, new_data: { phone: '2' }, who: 'أحمد', who_kind: 'student', item: null, ...o });

test('changes: تعديل درجة', () => {
  const { A } = setup();
  assert.deepEqual(plain(A.changes({ action: 'update', table_name: 'grades', row_key: { subject: 'الرياضيات' }, item: 'اختبار 1',
    old_data: { score: 14 }, new_data: { score: 18 } }, {})), [{ label: 'الرياضيات / اختبار 1', from: '14', to: '18' }]);
});

test('changes: الفارغ والمنطقي والشعبة والرموز، والحقول المخفية', () => {
  const { A } = setup();
  const got = plain(A.changes({ action: 'update', table_name: 'students', row_key: { id: 'p1' },
    old_data: { phone: '', section_inferred: false, section_id: 's1', status: 'present', updated_at: 'x' },
    new_data: { phone: '010', section_inferred: true, section_id: 's2', status: 'absent', updated_at: 'y' } }, { s1: 'الأول', s2: 'الثاني' }));
  assert.deepEqual(got.map((c) => [c.from, c.to]), [['—', '010'], ['لا', 'نعم'], ['الأول', 'الثاني'], ['حاضر', 'غائب']]);
  assert.equal(got[0].label, 'الهاتف');
});

test('changes: الإضافة تعرض القيم غير الفارغة وحدها', () => {
  const { A } = setup();
  const got = plain(A.changes({ action: 'insert', table_name: 'students', row_key: { id: 'p1' }, old_data: null,
    new_data: { id: 'p1', name: 'أحمد', phone: '', created_at: 'x' } }, {}));
  assert.deepEqual(got, [{ label: 'الاسم', from: '', to: 'أحمد' }]);
});

test('open: يعرض السطر بالعربية والقيم مهرَّبة', async () => {
  const t = setup(() => ({ data: page([row({ who: '<b>x', new_data: { phone: '<i>' } })]), error: null }));
  t.A.open(t.box);
  await tick();
  assert.deepEqual(t.calls, [['audit_list', { p_actor: null, p_table: null, p_from: null, p_to: null, p_before: null }]]);
  const h = t.el('[data-list]').innerHTML;
  assert.ok(h.includes('&lt;b&gt;x') && h.includes('&lt;i&gt;') && !h.includes('<i>'));
  assert.ok(h.includes('تعديل') && h.includes('الطلاب') && h.includes('مدير عام'));
  assert.ok(t.el('[data-actor]').innerHTML.includes('المدير'));
  assert.equal(t.el('[data-more]').hidden, true);
});

test('open: الدعم النفسي بلا محتوى، ولا عمليات', async () => {
  const t = setup(() => ({ data: page([row({ table_name: 'psych_sessions', old_data: null, new_data: null })]), error: null }));
  t.A.open(t.box);
  await tick();
  assert.ok(t.el('[data-list]').innerHTML.includes('المحتوى سري ولا يُسجَّل'));
  const none = setup();
  none.A.open(none.box);
  await tick();
  assert.ok(none.el('[data-list]').innerHTML.includes('لا توجد عمليات'));
});

test('open: الدالة غير موجودة تعرض رسالة الملف 26', async () => {
  const t = setup(() => ({ data: null, error: { message: 'Could not find the function public.audit_list in the schema cache' } }));
  t.A.open(t.box);
  await tick();
  assert.ok(t.el('[data-list]').innerHTML.includes('26_audit_log.sql'));
});

test('open: المزيد يرسل p_before ويضيف الأسطر', async () => {
  const t = setup((a, n) => ({ data: n === 1 ? page([row({ id: 9, who: 'أول' })], true) : page([row({ id: 3, who: 'ثان' })]), error: null }));
  t.A.open(t.box);
  await tick();
  assert.equal(t.el('[data-more]').hidden, false);
  t.el('[data-more]').onclick();
  await tick();
  assert.equal(t.calls[1][1].p_before, 9);
  const h = t.el('[data-list]').innerHTML;
  assert.ok(h.includes('أول') && h.includes('ثان'));
  assert.equal(t.el('[data-more]').hidden, true);
});

test('open: رد قديم متأخر لا يستبدل الأحدث', async () => {
  const waiting = [];
  const t = setup(() => new Promise((r) => waiting.push(r)));
  t.A.open(t.box);
  t.el('[data-actor]').value = 'المدير';
  t.el('[data-actor]').onchange();
  await tick();
  assert.equal(t.calls[1][1].p_actor, 'المدير');
  waiting[1]({ data: page([row({ who: 'الأحدث' })]), error: null });
  await tick();
  waiting[0]({ data: page([row({ who: 'القديم' })]), error: null });
  await tick();
  const h = t.el('[data-list]').innerHTML;
  assert.ok(h.includes('الأحدث') && !h.includes('القديم'));
});

test('changes: ربط الحساب بعامل يظهر', () => {
  const { A } = setup();
  assert.deepEqual(plain(A.changes({ action: 'update', table_name: 'profiles', row_key: { id: 'u' }, old_data: { staff_id: null }, new_data: { staff_id: 'w1' } }, {})),
    [{ label: 'سجل العامل', from: '—', to: 'w1' }]);
});
