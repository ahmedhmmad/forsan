// اختبار دوال رسائل العاملين في js/messages.js: node --test tools/test-staff-messages.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const FG = { esc: String, AFF: {}, S: {} };
vm.runInNewContext(readFileSync(new URL('../js/messages.js', import.meta.url), 'utf8'), { FG });
const M = FG.MSG, plain = (x) => JSON.parse(JSON.stringify(x));

const staff = [
  { id: 'a', name: 'أحمد علي', category: 'معلمون', status: 'نشط', phone: '01012345678' },
  { id: 'b', name: 'بسمة حسن', category: 'الإدارة', status: 'نشط', phone: '01012345678' },
  { id: 'c', name: 'سعيد', category: 'معلمون', status: 'غير نشط', phone: '01099999999' },
  { id: 'd', name: 'منى', category: 'معلمون', status: 'نشط', phone: '' },
];

test('الواتساب أولًا ثم الجوال، ورسالة لكل عامل', () => {
  const r = plain(M.staffRecipients(staff, ['a', 'b', 'c', 'd'], { a: '00970591234567', b: '123' }));
  assert.deepEqual(r.list.map((x) => [x.kids[0].id, x.phone]), [['a', '970591234567'], ['b', '201012345678']]);
  assert.deepEqual(r.none.map((x) => x.id), ['d']);
});
test('عاملان على رقم واحد لكل منهما رسالته', () => {
  assert.equal(M.staffRecipients(staff, ['a', 'b'], {}).list.length, 2);
});
test('خانات العاملين', () => {
  assert.deepEqual(plain(M.staffUnknown('{الاسم} {الاسم الأول} {التاريخ} {المركز} {الشعبة}')), ['{الشعبة}']);
});
test('الاختيار يتبع الفئة والإلغاء', () => {
  assert.deepEqual(plain(M.staffIds(staff, 'معلمون', { d: true })), ['a']);
  assert.deepEqual(plain(M.staffIds(staff, '', {})), ['a', 'b', 'd']);
});
test('رقم مصري كُتب 0010 أو بلا صفر يصير 20 لا رقمًا أجنبيًا', () => {
  const r = M.staffRecipients(staff, ['a', 'd'], { a: '001012345678', d: '1112345678' });
  assert.deepEqual(plain(r.list.map((x) => x.phone)), ['201012345678', '201112345678']);
});
test('من لا يقرأ أرقام الواتساب يرسل لكل المحددين', () => {
  const r = M.staffRecipients(staff, ['a', 'd'], {});
  assert.equal(M.staffCount(r, ['a', 'd'], true), 2);
  assert.equal(M.staffCount(r, ['a', 'd'], false), 1);
});
