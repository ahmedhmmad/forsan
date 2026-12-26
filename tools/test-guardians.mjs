// اختبار تجميع الأسر المقترحة في js/guardians.js (بلا متصفح ولا قاعدة): node --test tools/test-guardians.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const norm = (s) => String(s == null ? '' : s).replace(/[ً-ٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim().toLowerCase();
const context = { FG: { register() {}, esc: String, norm, plural: (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n <= 10 ? n + ' ' + few : n + ' ' + many) } };
vm.runInNewContext(readFileSync(new URL('../js/guardians.js', import.meta.url), 'utf8'), context);
const G = context.FG.GUARD;
const suggest = (students, details = {}, taken = []) => JSON.parse(JSON.stringify(G.suggest(students, details, taken)));
const st = (id, name, phone = '', status = 'نشط') => ({ id, name, phone, status });
const ids = (groups) => groups.map((g) => g.student_ids.slice().sort()).sort((a, b) => String(a).localeCompare(String(b)));

test('suggest: التجميع برقم هوية ولي الأمر (9 أرقام) ولو اختلف الهاتف', () => {
  const g = suggest([st('a', 'سلمى علي', '01000000001'), st('b', 'آدم علي', '01000000002')],
    { a: { guardian_id: '123456789', guardian_name: 'علي حسن' }, b: { guardian_id: '١٢٣٤٥٦٧٨٩' } });
  assert.deepEqual(g, [{ label: 'علي حسن', phone: '01000000001', student_ids: ['a', 'b'] }]);
});

test('suggest: رقم ليس 9 أرقام لا يُعد هوية، فيُجمع بالهاتف الموحَّد', () => {
  const g = suggest([st('a', 'سلمى علي', '01000000001'), st('b', 'آدم علي', '+20 100 000 0001'), st('c', 'نور', '٠١٠٠٠٠٠٠٠٠١')],
    { a: { guardian_id: '1234' }, b: { guardian_id: '1234' } });
  assert.deepEqual(g, [{ label: 'أسرة سلمى', phone: '01000000001', student_ids: ['a', 'b', 'c'] }]);
});

test('suggest: طالب بلا هوية ينضم لمجموعة الهوية الوحيدة على هاتفه', () => {
  const g = suggest([st('b', 'آدم', '01000000001'), st('a', 'سلمى', '01000000001')], { a: { guardian_id: '123456789' } });
  assert.deepEqual(ids(g), [['a', 'b']]);
});

test('suggest: لا ينضم إن كان على هاتفه مجموعتا هوية، ويُقترح مع أمثاله', () => {
  const g = suggest([st('a', 'سلمى', '01000000001'), st('b', 'آدم', '01000000001'), st('c', 'نور', '01000000001'), st('d', 'ليلى', '01000000001')],
    { a: { guardian_id: '111111112' }, b: { guardian_id: '222222223' } });
  assert.deepEqual(ids(g), [['a'], ['b'], ['c', 'd']]);
});

test('suggest: بلا هوية ولا هاتف صالح لا يُقترح، وبهوية بلا هاتف يُقترح', () => {
  const g = suggest([st('a', 'سلمى'), st('b', 'آدم', '123'), st('c', 'نور')], { c: { guardian_id: '123456789' } });
  assert.deepEqual(g, [{ label: 'أسرة نور', phone: '', student_ids: ['c'] }]);
});

test('suggest: النشطون فقط، والمأخوذون مستثنون', () => {
  const list = [st('a', 'سلمى', '01000000001'), st('b', 'آدم', '01000000001', 'موقوف'), st('c', 'نور', '01000000001'), st('d', 'ليلى', '01000000001', 'مبدئي')];
  assert.deepEqual(ids(suggest(list, {}, ['c'])), [['a']]);
  assert.deepEqual(ids(suggest(list, {}, new Set(['a', 'c']))), []);
});

test('sendTargets: المحددة أو كل المعتمدة، وتُتخطى الملغى رابطها ولا تُعد من غير المعتمدة', () => {
  const byId = { a: st('a', 'سلمى'), b: st('b', 'آدم', '', 'موقوف') };
  const fam = (id, extra) => ({ id, label: 'أ', approved_at: 't', link_off: false, phone: '01000000001', student_ids: ['a'], ...extra });
  const families = [fam('f1'), fam('f2', { link_off: true }), fam('f3', { approved_at: null }), fam('f4', { phone: '12' }), fam('f5', { student_ids: ['b'] })];
  const targets = (selected) => JSON.parse(JSON.stringify(G.sendTargets(families, byId, selected)));
  assert.deepEqual(targets([]), { ids: ['f1', 'f4'], off: 1, idle: 1, noPhone: 1, zero: 0, stale: ['أ'] });
  assert.deepEqual(targets(['f1', 'f2', 'f3']), { ids: ['f1'], off: 1, idle: 0, noPhone: 0, zero: 0, stale: ['أ'] });
  assert.match(G.sendQuestion(targets([])), /إلى أسرتين.*رابطها ملغى: 1/s);
});

test('idLogin: يلزم ابن نشط له رقم هوية ورقم هوية ولي أمر، كل منهما 9 أرقام', () => {
  const byId = { a: st('a', 'سلمى'), b: st('b', 'آدم', '', 'موقوف') };
  const full = { national_id: '111111112', guardian_id: '222222223' };
  assert.equal(G.idLogin(['a'], byId, { a: full }), true);
  assert.equal(G.idLogin(['b'], byId, { b: full }), false);
  assert.equal(G.idLogin(['a'], byId, { a: { national_id: '111111112' } }), false);
  assert.equal(G.idLogin(['a'], byId, { a: { national_id: '11', guardian_id: '222222223' } }), false);
  assert.equal(G.idLogin(['x'], byId, {}), false);
});

test('suggest: رقم هوية من رقم مكرر (000000000) كأنه غير مسجّل، فلا يجمع أسرتين', () => {
  const g = suggest([st('a', 'سلمى', '01000000001'), st('b', 'آدم', '01000000002')],
    { a: { guardian_id: '000000000', guardian_name: 'علي' }, b: { guardian_id: '000000000', guardian_name: 'عمر' } });
  assert.deepEqual(ids(g), [['a'], ['b']]);
  assert.deepEqual(ids(suggest([st('a', 'سلمى'), st('b', 'آدم')], { a: { guardian_id: '١١١١١١١١١' }, b: { guardian_id: '111111111' } })), []);
});

test('conflicts: اختلاف اسم ولي الأمر أو رقم هويته أو الهاتف داخل المجموعة', () => {
  const byId = { a: st('a', 'سلمى', '01000000001'), b: st('b', 'آدم', '+20 100 000 0001'), c: st('c', 'نور', '01000000002'), d: st('d', 'ليلى', '1000000001') };
  const c = (list, details) => JSON.parse(JSON.stringify(G.conflicts(list, byId, details)));
  // المجموعة التي يقترحها الموقع بالهاتف المشترك، وأحدها بلا هوية واسم ولي أمره مختلف
  const details = { a: { guardian_id: '123456789', guardian_name: 'علي' }, b: { guardian_name: 'عمر' } };
  assert.deepEqual(ids(suggest([byId.a, byId.b], details)), [['a', 'b']]);
  assert.deepEqual(c(['a', 'b'], details), ['اسم ولي الأمر']);
  assert.deepEqual(c(['a', 'b'], { a: { guardian_name: 'أسامة  علي' }, b: { guardian_name: 'اسامه علي' } }), []);
  assert.deepEqual(c(['a', 'c'], { a: { guardian_id: '123456789' }, c: { guardian_id: '987654321' } }), ['رقم هوية ولي الأمر', 'الهاتف']);
  assert.deepEqual(c(['a', 'd'], { a: { guardian_id: '123456789' }, d: { guardian_id: '000000000' } }), []);
});

test('رقم من عشرة أرقام يبدأ بـ1 (سقط صفره) لا يصلح لإرسال رابط الأسرة', () => {
  assert.equal(G.linkPhone('1012345678'), '');
  assert.equal(G.linkPhone('01012345678'), '201012345678');
  assert.equal(G.linkPhone('+1 212 555 0100'), '12125550100');
  const byId = { a: st('a', 'سلمى') };
  const families = [{ id: 'f1', approved_at: 't', link_off: false, phone: '1012345678', student_ids: ['a'] }];
  const t = JSON.parse(JSON.stringify(G.sendTargets(families, byId, [])));
  assert.deepEqual(t, { ids: [], off: 0, idle: 0, noPhone: 0, zero: 1, stale: [] });
});

test('idLogin: رقم الحشو أو تطابق الرقمين لا يُعد دخولًا بالهوية، كما ترفضه parents_view_id', () => {
  const byId = { a: st('a', 'سلمى') };
  for (const [national_id, guardian_id] of [['000000000', '222222223'], ['111111112', '999999999'], ['123456789', '123456789']]) {
    assert.equal(G.idLogin(['a'], byId, { a: { national_id, guardian_id } }), false, national_id + ' ' + guardian_id);
  }
});

test('stalePhone: أسرة معتمدة هاتفها ليس هاتف أي ابن نشط في ملف الطلاب', () => {
  const byId = { a: st('a', 'سلمى', '+20 100 000 0001'), b: st('b', 'آدم', '01000000002', 'موقوف'), c: st('c', 'نور', '1000000003') };
  const fam = (phone, student_ids, approved_at = 't') => ({ approved_at, phone, student_ids });
  assert.equal(G.stalePhone(fam('01000000001', ['a']), byId), false);
  assert.equal(G.stalePhone(fam('01000000003', ['a', 'c']), byId), false);   // الصفر الساقط في ملف الطالب
  assert.equal(G.stalePhone(fam('01000000002', ['a', 'b']), byId), true);    // هاتف الموقوف لا يكفي
  assert.equal(G.stalePhone(fam('01000000009', ['a']), byId), true);
  assert.equal(G.stalePhone(fam('01000000009', ['a'], null), byId), false);
  assert.equal(G.stalePhone(fam('', ['a']), byId), false);                   // له وسم «بلا رقم»
  assert.equal(G.stalePhone(fam('01000000009', ['b']), byId), false);        // لا نشط يُقارن به
});

test('sendQuestion: تُعدّ الأسر المختلف هاتفها وتُسمّى، ولا تُتخطى', () => {
  const byId = { a: st('a', 'سلمى', '01000000001') };
  const families = [{ id: 'f1', label: 'أسرة علي', approved_at: 't', link_off: false, phone: '01000000009', student_ids: ['a'] }];
  const t = G.sendTargets(families, byId, []);
  assert.equal(t.ids.length, 1);
  assert.match(G.sendQuestion(t), /لا يطابق.*: 1 \(أسرة علي\)/s);
  t.stale = Array.from({ length: 23 }, (_, i) => 'س' + (i + 1));
  assert.match(G.sendQuestion(t), /: 23 \(.*س20، و3 غيرها/s);
  assert.ok(!G.sendQuestion(t).includes('س21'));
});

test('publishQuestion: الشعبة التي لم يبدأ رصدها تُذكر في تأكيد النشر و«نشر الكل»', () => {
  const name = (id) => ({ s1: 'الأول', s2: 'الثاني' })[id];
  const rows = [{ section_id: 's1', missing: 3, subjects: 1 }, { section_id: 's2', missing: 0, subjects: 0 }];
  const one = G.publishQuestion('ف', [rows[1]], name);
  assert.match(one, /«الثاني»/);
  assert.match(one, /لم يبدأ الرصد/);
  assert.doesNotMatch(one, /الناقصة/);
  assert.match(G.publishQuestion('ف', [rows[0]], name), /الناقصة: 3/);
  const all = G.publishQuestion('ف', rows, name, true);
  assert.match(all, /\(2\)/);
  assert.match(all, /الناقصة: 3/);
  assert.match(all, /لم يبدأ الرصد.*: 1 \(الثاني\)/s);
});
