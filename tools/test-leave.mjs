// اختبار دوال طلبات الإجازة في js/leave.js: node --test tools/test-leave.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const addDays = (d, k) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
const FG = { esc: String, AFF: { addDays, isOff: (d) => [4, 5].includes(new Date(d + 'T00:00:00Z').getUTCDay()) }, S: {}, register: () => {} };
vm.runInNewContext(readFileSync(new URL('../js/leave.js', import.meta.url), 'utf8'), { FG });
const L = FG.LEAVE, plain = (x) => JSON.parse(JSON.stringify(x));

// 23 أربعاء، 24 خميس، 25 جمعة، 26 سبت، 27 أحد
const R = [
  { staff_id: 't', kind: 'days', status: 'approved', from_day: '2026-12-23', to_day: '2026-12-27', periods: [], reason: 'سفر' },
  { staff_id: 'm', kind: 'periods', status: 'approved', from_day: '2026-12-23', to_day: '2026-12-23', periods: [3, 4] },
  { staff_id: 'm', kind: 'periods', status: 'approved', from_day: '2026-12-23', to_day: '2026-12-23', periods: [1] },
  { staff_id: 'p', kind: 'days', status: 'pending', from_day: '2026-12-23', to_day: '2026-12-23', periods: [] },
];
const days = ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'];
const got = (rows) => plain(L.apply(rows, R, days, '2026-12-26').map((x) => [x.staff_id, x.day, x.status]).sort());

test('أوقات الحصص', () => {
  assert.equal(L.periodTime(1), '8:00–8:45');
  assert.equal(L.periodTime(9), '16:00–16:45');
});
test('ملاحظة الإذن', () => {
  assert.equal(L.note([]), '');
  assert.equal(L.note([3]), 'إذن: الحصة 3');
  assert.equal(L.note([3, 4]), 'إذن: الحصتان 3 و4');
  assert.equal(L.note([2, 3, 4]), 'إذن: الحصص 2 و3 و4');
});
test('الموافق عليه فقط، ولا شيء في العطلة، وحصص اليوم تُجمع', () => {
  assert.equal(L.onDay(R, 't', '2026-12-23').full.reason, 'سفر');
  assert.equal(L.onDay(R, 't', '2026-12-24').full, null);
  assert.equal(L.onDay(R, 'p', '2026-12-23').full, null);
  assert.deepEqual(plain(L.onDay(R, 'm', '2026-12-23').periods), [1, 3, 4]);
});
test('يوم لم يُحفظ يُعدّ إجازة حتى اليوم، لا القادم ولا العطلة', () => {
  assert.deepEqual(got([]), [['t', '2026-12-23', 'leave'], ['t', '2026-12-26', 'leave']]);
});
test('الحضور المسجَّل هو المعتمد، والغياب يصير إجازة، والمدخل لا يتغير', () => {
  const rows = [{ staff_id: 't', day: '2026-12-23', status: 'present' }, { staff_id: 't', day: '2026-12-26', status: 'absent' }];
  assert.deepEqual(got(rows), [['t', '2026-12-23', 'present'], ['t', '2026-12-26', 'leave']]);
  assert.equal(rows[1].status, 'absent');
});
test('خطأ قاعدة غير مجهّزة يذكر ما يُشغَّل', () => {
  assert.match(L.message({ code: 'PGRST205', message: "Could not find the table 'public.leave_requests' in the schema cache" }), /22_leave_requests\.sql/);
});
test('نصوص الطلب', () => {
  FG.fmtDate = (d) => d.split('-').reverse().join('/');
  assert.deepEqual(plain(L.row(R[0])), { when: 'من 23/12/2026 إلى 27/12/2026', what: 'أيام كاملة', state: 'موافق عليه' });
  assert.deepEqual(plain(L.row(R[1])), { when: '23/12/2026', what: 'الحصتان 3 و4', state: 'موافق عليه' });
});
test('لا يُضاف يوم إجازة بعد ترك العامل العمل ولا قبل بدئه، والمحفوظ لا يتأثر', () => {
  const q = [{ staff_id: 't', kind: 'days', status: 'approved', from_day: '2026-12-20', to_day: '2026-12-23', periods: [] }];
  const all = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'];
  const run = (person, rows = []) => plain(L.apply(rows, q, all, '2026-12-31', { t: person }).map((x) => x.day).sort());
  assert.deepEqual(run({ status: 'نشط', start: '', end: '' }), all);
  assert.deepEqual(run({ status: 'غير نشط', start: '', end: '2026-12-21' }), ['2026-12-20', '2026-12-21']);
  assert.deepEqual(run({ status: 'غير نشط', start: '', end: '' }), []);
  assert.deepEqual(run({ status: 'نشط', start: '2026-12-22', end: '' }), ['2026-12-22', '2026-12-23']);
  assert.equal(L.apply([{ staff_id: 't', day: '2026-12-23', status: 'absent' }], q, all, '2026-12-31', { t: { status: 'غير نشط', end: '2026-12-21' } }).find((x) => x.day === '2026-12-23').status, 'leave');
});
