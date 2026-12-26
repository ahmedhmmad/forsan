// اختبار تجميع الأسر المقترحة في js/guardians.js (بلا متصفح ولا قاعدة): node --test tools/test-guardians.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = { FG: { register() {}, esc: String, plural: (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n <= 10 ? n + ' ' + few : n + ' ' + many) } };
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
    { a: { guardian_id: '111111111' }, b: { guardian_id: '222222222' } });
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
  const fam = (id, extra) => ({ id, approved_at: 't', link_off: false, phone: '01000000001', student_ids: ['a'], ...extra });
  const families = [fam('f1'), fam('f2', { link_off: true }), fam('f3', { approved_at: null }), fam('f4', { phone: '12' }), fam('f5', { student_ids: ['b'] })];
  const targets = (selected) => JSON.parse(JSON.stringify(G.sendTargets(families, byId, selected)));
  assert.deepEqual(targets([]), { ids: ['f1', 'f4'], off: 1, idle: 1, noPhone: 1 });
  assert.deepEqual(targets(['f1', 'f2', 'f3']), { ids: ['f1'], off: 1, idle: 0, noPhone: 0 });
  assert.match(G.sendQuestion(targets([])), /إلى أسرتين.*رابطها ملغى: 1/s);
});

test('idLogin: يلزم ابن نشط له رقم هوية ورقم هوية ولي أمر، كل منهما 9 أرقام', () => {
  const byId = { a: st('a', 'سلمى'), b: st('b', 'آدم', '', 'موقوف') };
  const full = { national_id: '111111111', guardian_id: '222222222' };
  assert.equal(G.idLogin(['a'], byId, { a: full }), true);
  assert.equal(G.idLogin(['b'], byId, { b: full }), false);
  assert.equal(G.idLogin(['a'], byId, { a: { national_id: '111111111' } }), false);
  assert.equal(G.idLogin(['a'], byId, { a: { national_id: '11', guardian_id: '222222222' } }), false);
  assert.equal(G.idLogin(['x'], byId, {}), false);
});
