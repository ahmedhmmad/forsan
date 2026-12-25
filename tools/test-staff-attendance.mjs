// اختبار منطق دوام العاملين في js/staff-attendance.js: node --test tools/test-staff-attendance.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const FG = { esc: String, AFF: {}, S: {} };
vm.runInNewContext(readFileSync(new URL('../js/staff-attendance.js', import.meta.url), 'utf8'), { FG });
const S = FG.SATT, plain = (x) => JSON.parse(JSON.stringify(x));

const staff = [
  { id: 't', name: 'سعيد', category: 'معلمون', status: 'نشط', start: '' },
  { id: 'm', name: 'منى', category: 'الإدارة', status: 'نشط', start: '' },
  { id: 'n', name: 'نور', category: 'معلمون', status: 'نشط', start: '2026-12-20' },
  { id: 'x', name: 'خالد', category: 'معلمون', status: 'غير نشط', start: '' },
];
const blank = { status: 'present', arrive: '', leave: '', note: '' };

test('الكشف: النشطون ممن بدأ عمله، الإدارة أولًا', () => {
  assert.deepEqual(plain(S.roll(staff, '2026-12-19').map((p) => p.id)), ['m', 't']);
  assert.deepEqual(plain(S.roll(staff, '2026-12-20').map((p) => p.id)), ['m', 't', 'n']);
});
test('سجل القاعدة يصير مدخلًا بوقت HH:MM', () => {
  assert.deepEqual(plain(S.entry({ status: 'present', arrive_time: '08:20:00', leave_time: null, note: '' })), { status: 'present', arrive: '08:20', leave: '', note: '' });
});
test('البداية: حاضر في يوم غير مسجَّل، ولا علامة لمن لا سجل له في يوم مسجَّل', () => {
  assert.equal(S.start(undefined, true), null);
  assert.deepEqual(plain(S.start(undefined, false)), blank);
  assert.equal(S.start({ status: 'leave', note: 'x' }, true).status, 'leave');
});
test('التغييرات: ما اختلف فقط، ولا وقت لغير الحاضر', () => {
  const one = [staff[0]];
  assert.deepEqual(plain(S.changes(one, {}, { t: { ...blank } }, false)), []);
  assert.deepEqual(plain(S.changes(one, {}, { t: { status: 'absent', arrive: '09:00', leave: '', note: ' مرض ' } }, false)),
    [{ id: 't', status: 'absent', arrive: '', leave: '', note: 'مرض', was: null }]);
  assert.deepEqual(plain(S.changes(one, {}, { t: null }, true)), []);
  const saved = { t: { staff_id: 't', status: 'present', arrive_time: '08:20:00', leave_time: null, note: '' } };
  assert.deepEqual(plain(S.changes(one, saved, { t: { ...blank, arrive: '08:20' } }, true)), []);
  assert.deepEqual(plain(S.changes(one, saved, { t: { ...blank } }, true)), [{ id: 't', ...blank, was: { ...blank, arrive: '08:20' } }]);
});
test('المجاميع', () => {
  const T = plain(S.tally([
    { staff_id: 't', day: '2026-12-06', status: 'absent' }, { staff_id: 't', day: '2026-12-05', status: 'absent' },
    { staff_id: 't', day: '2026-12-07', status: 'present', arrive_time: '08:20:00', leave_time: '14:00:00' },
    { staff_id: 't', day: '2026-12-08', status: 'leave' }]));
  assert.deepEqual(T.t, { present: 1, absent: 2, excused: 0, leave: 1, late: 1, early: 1, days: ['2026-12-05', '2026-12-06'] });
});
test('قاعدة لم تُجهَّز: يُطلب تشغيل 21 ثم 17، وغير ذلك رسالة F.AFF', () => {
  FG.AFF.message = () => 'عامة';
  const miss = { code: 'PGRST202', message: 'Could not find the function public.staff_attendance_save(p_day, p_roll, p_rows) in the schema cache' };
  assert.match(S.message(miss), /21_staff_attendance\.sql.*17_permissions\.sql/);
  assert.match(S.message({ code: 'PGRST205', message: "Could not find the table 'public.staff_attendance' in the schema cache" }), /21_staff/);
  assert.equal(S.message({ message: 'permission denied for table staff_attendance' }), 'عامة');
});
test('خانة كشف الشهر: غ م إ، وللحاضر ح أو ت أو خ', () => {
  const m = (r) => S.mark(r);
  assert.deepEqual([m({ status: 'absent' }), m({ status: 'excused' }), m({ status: 'leave' }), m({ status: 'present' }), m(undefined)], ['غ', 'م', 'إ', 'ح', '']);
  assert.equal(m({ status: 'present', arrive_time: '08:20:00', leave_time: '14:00:00' }), 'ت');
  assert.equal(m({ status: 'present', leave_time: '14:00:00' }), 'خ');
});
test('أسماء كشف الشهر: النشطون ومن له سجل وإن صار غير نشط', () => {
  assert.deepEqual(plain(S.people(staff, '2026-12-19', [{ staff_id: 'x' }, { staff_id: 'm' }]).map((p) => p.id)), ['m', 'x', 't']);
});
test('صاحب الإجازة في يوم غير مسجَّل يبدأ «غائب» ولا يُرسل ما لم يُغيَّر', () => {
  const t = { id: 't' }, leave = (id) => id === 't', c = (status) => ({ t: { status, arrive: '', leave: '', note: '' } });
  assert.equal(S.start(undefined, false, true).status, 'absent');
  assert.equal(S.start(undefined, true, true), null);
  assert.deepEqual(plain(S.changes([t], {}, c('absent'), false, leave)), []);
  assert.equal(S.changes([t], {}, c('present'), false, leave)[0].status, 'present');
});
