// اختبار حساب كشف الدرجات في js/report-card.js: node --test tools/test-report-card.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const FG = {};
vm.runInNewContext(readFileSync(new URL('../js/report-card.js', import.meta.url), 'utf8'), { FG });
const RC = FG.RC, plain = (x) => JSON.parse(JSON.stringify(x));

const items = [{ id: 'b', max: 30, sort: 2 }, { id: 'a', max: 10, sort: 1 }];
const order = ['اللغة العربية', 'الرياضيات', 'العلوم العامة'];
const sub = (subject, a, b) => ({ subject, scores: { ...(a != null && { a }), ...(b != null && { b }) } });
const run = (...subs) => plain(RC.compute(items, subs, order));

test('مادة مكتملة: المجموع والنسبة والتقدير، والدرجات بترتيب البنود', () => {
  const r = run(sub('الرياضيات', 9, 27));
  assert.deepEqual(r.rows, [{ subject: 'الرياضيات', scores: [9, 27], total: 36, max: 40, pct: 90, label: ['ممتاز', 'green'] }]);
  assert.equal(r.avg, 90);
  assert.deepEqual(r.avgLabel, ['ممتاز', 'green']);
  assert.equal(r.missing, 0);
});

test('مادة ينقصها بند: لا مجموع ولا نسبة ولا تدخل في المعدل', () => {
  const r = run(sub('الرياضيات', 9, 27), sub('اللغة العربية', 5));
  assert.deepEqual(r.rows[0], { subject: 'اللغة العربية', scores: [5, null], total: null, max: 40, pct: null, label: null });
  assert.equal(r.avg, 90);
  assert.equal(r.missing, 1);
});

test('missing يعدّ الدرجات الناقصة لا المواد', () => {
  assert.equal(run(sub('الرياضيات'), sub('اللغة العربية', 5)).missing, 3);
});

test('صفر درجة محسوبة لا ناقصة', () => {
  const r = run(sub('الرياضيات', 0, 0));
  assert.deepEqual(r.rows[0].scores, [0, 0]);
  assert.equal(r.rows[0].total, 0);
  assert.equal(r.rows[0].pct, 0);
  assert.deepEqual(r.rows[0].label, ['راسب', 'red']);
  assert.equal(r.avg, 0);
  assert.equal(r.missing, 0);
});

test('المعدل متوسط نسب المواد المكتملة', () => {
  const r = run(sub('الرياضيات', 10, 30), sub('اللغة العربية', 5, 15));
  assert.equal(r.avg, 75);
  assert.deepEqual(r.avgLabel, ['جيد', '']);
});

test('لا مواد مكتملة أو لا بنود: المعدل null', () => {
  for (const r of [run(sub('الرياضيات', 9)), run(), plain(RC.compute([], [sub('الرياضيات')], order))]) {
    assert.equal(r.avg, null);
    assert.equal(r.avgLabel, null);
  }
  assert.equal(plain(RC.compute([], [sub('الرياضيات')], order)).rows[0].total, null);
});

test('حدود التقديرات', () => {
  const t = (p) => plain(RC.label(p));
  assert.deepEqual(t(90), ['ممتاز', 'green']);
  assert.deepEqual(t(89.99), ['جيد جدًا', 'green']);
  assert.deepEqual(t(80), ['جيد جدًا', 'green']);
  assert.deepEqual(t(79.99), ['جيد', '']);
  assert.deepEqual(t(65), ['جيد', '']);
  assert.deepEqual(t(64.99), ['مقبول', 'amber']);
  assert.deepEqual(t(50), ['مقبول', 'amber']);
  assert.deepEqual(t(49.99), ['راسب', 'red']);
});

test('أخطاء الفاصلة العائمة لا تُنزل التقدير عند الحد', () => {
  // 0.7 + 0.1 = 0.7999999999999999
  const r = plain(RC.compute([{ id: 'a', max: 0.8, sort: 1 }, { id: 'b', max: 0.2, sort: 2 }], [{ subject: 'الرياضيات', scores: { a: 0.7, b: 0.1 } }], order));
  assert.equal(r.rows[0].total, 0.8);
  assert.equal(r.rows[0].pct, 80);
  assert.deepEqual(r.rows[0].label, ['جيد جدًا', 'green']);
});

test('الترتيب حسب order، وما ليس فيه في الآخر', () => {
  const r = run(sub('مادة أخرى', 1, 1), sub('العلوم العامة', 1, 1), sub('اللغة العربية', 1, 1), sub('الرياضيات', 1, 1));
  assert.deepEqual(r.rows.map((x) => x.subject), ['اللغة العربية', 'الرياضيات', 'العلوم العامة', 'مادة أخرى']);
});
