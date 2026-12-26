// اختبار صفحة ولي الأمر js/parents.js بعميل وصفحة مصنوعين (بلا متصفح ولا قاعدة): node --test tools/test-parents-page.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL('../js/' + f, import.meta.url), 'utf8');
const tick = () => new Promise((r) => setImmediate(r));

// reply(fn, args) → ما يرجعه rpc: { data, error }
function setup(reply) {
  const calls = [];
  const FG = {
    CFG: { SUBJECTS: ['اللغة العربية', 'الرياضيات'] },
    S: { sb: { rpc: (...args) => { calls.push(args); return Promise.resolve().then(() => reply(...args)); } } },
    esc: (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
  };
  const context = { FG };
  vm.runInNewContext(read('report-card.js'), context);
  vm.runInNewContext(read('parents.js'), context);
  // .pa-page هي الحاوية التي تُرسم فيها الصفحة، فنعيدها هي نفسها
  let html = '', els = {};
  const app = {
    get innerHTML() { return html; },
    set innerHTML(v) { html = v; els = {}; },
    querySelector(sel) { return sel === '.pa-page' ? app : (els[sel] ||= { value: '', hidden: false, textContent: '', disabled: false }); },
  };
  return { P: FG.PARENTS, app, calls, plain: () => JSON.parse(JSON.stringify(calls)) };
}

const view = {
  year: '2026/2027',
  children: [
    {
      name: 'سلمى <b>', section: 'الصف الأول', absent: 3,
      terms: [{
        term: 'الفصل الدراسي الأول',
        items: [{ id: 'b', name: 'نهائي', max: 30, sort: 2 }, { id: 'a', name: 'شهري "1"', max: 10, sort: 1 }],
        subjects: [{ subject: 'الرياضيات', scores: { a: 9, b: 27 } }, { subject: 'اللغة العربية', scores: { a: 0 } }],
      }],
    },
    { name: 'آدم', section: '', absent: 0, terms: [] },
  ],
};

test('digits: يحوّل الأرقام العربية والفارسية ويحذف غيرها', () => {
  const { P } = setup(() => ({}));
  assert.equal(P.digits(' ٣٠٤-۵٦٧ 890 '), '304567890');
  assert.equal(P.digits(null), '');
});

test('بالرابط: استدعاء واحد بلا get، وبطاقة لكل ابن بجدوله', async () => {
  const t = setup(() => ({ data: view, error: null }));
  t.P.open(t.app, 'abc');
  await tick();
  assert.deepEqual(t.plain(), [['parents_view_link', { p_token: 'abc' }]]);
  const h = t.app.innerHTML;
  assert.ok(h.includes('سلمى &lt;b&gt;') && !h.includes('<b>سلمى') && !h.includes('سلمى <b>'));
  assert.ok(h.includes('شهري &quot;1&quot;'));
  assert.ok(h.indexOf('شهري') < h.indexOf('نهائي'));
  assert.ok(h.indexOf('اللغة العربية') < h.indexOf('الرياضيات'));
  assert.ok(h.includes('من <span class="num">30</span>'));
  assert.match(h, /90%/);
  assert.match(h, /ممتاز/);
  assert.match(h, /المعدل العام/);
  // الناقصة «—» ومعها مجموع المادة ونسبتها وتقديرها، والصفر يبقى صفرًا
  assert.match(h, /اللغة العربية<\/td><td><span class="num">0<\/span><\/td><td>—<\/td><td>—<\/td><td>—<\/td><td>—<\/td>/);
  assert.match(h, /أيام الغياب/);
  assert.ok(h.includes('لم تُنشر الدرجات بعد'));
});

test('children فارغة: سطر واضح', async () => {
  const t = setup(() => ({ data: { year: '2026/2027', children: [] }, error: null }));
  t.P.open(t.app, 'abc');
  await tick();
  assert.ok(t.app.innerHTML.includes('لا يوجد أبناء'));
});

test('خطأ الدالة قيمةً، وعدم التجهيز، وتعذّر الاتصال', async () => {
  for (const [reply, text] of [
    [() => ({ data: { error: 'هذا الرابط غير صالح <x>' }, error: null }), 'هذا الرابط غير صالح &lt;x&gt;'],
    [() => ({ data: null, error: { code: 'PGRST202', message: 'secret' } }), 'صفحة ولي الأمر لم تُجهَّز بعد.'],
    [() => ({ data: null, error: { code: '42883', message: 'secret' } }), 'صفحة ولي الأمر لم تُجهَّز بعد.'],
    [() => { throw new Error('secret'); }, 'تعذّر الاتصال بالخادم'],
  ]) {
    const t = setup(reply);
    t.P.open(t.app, 'abc');
    await tick();
    assert.ok(t.app.innerHTML.includes(text), text);
    assert.ok(!t.app.innerHTML.includes('secret'));
  }
});

test('بلا رمز: نموذج لا يحفظه المتصفح، ثم الدخول برقمين بعد تنظيفهما', async () => {
  let n = 0;
  const t = setup(() => ({ data: n++ ? view : { error: 'الرقمان غير مطابقين' }, error: null }));
  t.P.open(t.app, '');
  const h = t.app.innerHTML;
  assert.ok(h.includes('رقم هوية ولي الأمر') && h.includes('رقم هوية أحد الأبناء'));
  assert.ok(h.includes('autocomplete="off"'));
  assert.ok(!/\sname=/.test(h), 'بلا name حتى لا تصل الأرقام إلى الرابط');
  assert.equal(t.calls.length, 0);

  const submit = () => t.app.querySelector('form').onsubmit({ preventDefault() {} });
  t.app.querySelector('#pa-guardian').value = ' ٣٠٤-۵٦٧ 890 ';
  t.app.querySelector('#pa-child').value = '123 456 789';
  submit();
  submit();   // ضغطة ثانية أثناء الانتظار: محاولة واحدة فقط
  await tick();
  assert.deepEqual(t.plain(), [['parents_view_id', { p_guardian: '304567890', p_child: '123456789' }]]);
  assert.equal(t.app.querySelector('.alert').textContent, 'الرقمان غير مطابقين');
  assert.equal(t.app.querySelector('.alert').hidden, false);
  assert.equal(t.app.querySelector('button').disabled, false);

  submit();
  await tick();
  assert.ok(t.app.innerHTML.includes('آدم'));
  assert.ok(!t.app.innerHTML.includes('<form'));
});
