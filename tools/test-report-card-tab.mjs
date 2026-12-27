// تبويب «كشف الطالب» في js/grades.js بقاعدة وصفحة وهميتين: node --test tools/test-report-card-tab.mjs
// الكشف المطبوع من القاعدة لا من الذاكرة، ولا يُطبع ما لم يُحفظ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const TERM = 'الفصل الدراسي الأول', SUB = 'الرياضيات';

function app() {
  const db = {
    grade_items: [{ id: 'i1', term: TERM, name: 'اختبار', max_score: 100, sort: 1 }],
    grades: [{ item_id: 'i1', student_id: 'u1', subject: SUB, score: 60 }],
    failSave: false,
  };
  const printed = [], els = {};
  const el = (id) => els[id] ??= { id, innerHTML: '', textContent: '', style: {}, dataset: {}, isConnected: true, addEventListener() {} };
  const from = (table) => {
    let write = null;
    const q = {
      then(ok, no) {
        if (table === 'grades' && !write && db.hold) return new Promise((resolve, reject) => { db.drop = () => reject(new Error('late')); }).then(ok, no);
        let res;
        if (write && db.failSave) res = { error: { message: 'offline' } };
        else {
          if (write) write.forEach((row) => { db.grades = db.grades.filter((g) => !(g.item_id === row.item_id && g.student_id === row.student_id && g.subject === row.subject)).concat([{ ...row }]); });
          res = { data: (db[table] || []).map((r) => ({ ...r })), error: null };
        }
        return Promise.resolve(res).then(ok, no);
      },
      upsert(rows) { write = rows; return q; },
    };
    for (const m of ['select', 'order', 'range', 'in', 'eq', 'gte', 'delete']) q[m] = () => q;
    return q;
  };
  let page;
  const FG = {
    S: { sb: { from }, assign: [], data: { sections: [{ id: 's1', name: 'شعبة' }], secById: { s1: { id: 's1', name: 'شعبة', homeroomStaffId: 't1' } }, staffById: { t1: { name: 'منى علي حسن سالم' } }, students: [{ id: 'u1', name: 'طالب', status: 'نشط', sectionId: 's1' }] } },
    CFG: { SUBJECTS: [SUB], TERMS: [TERM], SCHOOL_YEAR: '2026/2027' },
    esc: String, n: String, el, has: (p) => p !== 'affairs.view', savers: [], register: (name, fn) => { page = fn; },
    printReport: (title, html) => printed.push(html),
    AFF: { principal: () => 'سالم ناصر فهد القحطاني' },
  };
  const tabs = {};
  const context = {
    FG, window: { addEventListener() {} }, setTimeout: () => 0, clearTimeout() {},
    alert() {}, confirm: () => true,
    document: { querySelector: (s) => (s === '.tabs' ? tabs : null), querySelectorAll: () => [] },
  };
  for (const f of ['report-card', 'grades']) vm.runInNewContext(readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'), context);
  const settle = () => new Promise((ok) => setImmediate(ok));
  page(el('app'), {});
  return {
    db, printed, el, settle,
    async open(tab) { tabs.onclick({ target: { closest: () => ({ dataset: { tab } }) } }); await settle(); },
    type(value) {
      el('g-box').oninput({ target: { value, dataset: { item: 'i1', stu: 'u1' }, classList: { contains: () => true, add() {}, remove() {} } } });
    },
    async print() { el('c-print').onclick(); await settle(); },
  };
}

test('درجة صُحّحت بعد فتح الشعبة تُطبع بقيمتها الجديدة', async () => {
  const a = app(); await a.settle();
  await a.open('card');
  a.db.grades[0].score = 90;
  await a.print();
  assert.equal(a.printed.length, 1);
  assert.match(a.printed[0], />90</);
  assert.doesNotMatch(a.printed[0], />60</);
});

test('درجة حُذفت من القاعدة لا تبقى في الكشف', async () => {
  const a = app();
  a.db.grades.push({ item_id: 'i1', student_id: 'u1', subject: 'العلوم', score: 55 });   // قبل أول تحميل للشعبة
  await a.settle();
  await a.open('card');
  a.db.grades.pop();
  await a.print();
  assert.doesNotMatch(a.printed[0], /العلوم/);
});

test('قيمة لم تُحفظ: لا طباعة ولا معاينة بها، ولا تضيع', async () => {
  const a = app(); await a.settle();
  a.db.failSave = true;
  a.type('75');
  await a.open('card');
  assert.match(a.el('g-box').innerHTML, /لم تُحفظ/);
  assert.equal(a.printed.length, 0);
  await a.open('entry');
  assert.match(a.el('g-box').innerHTML, /value="75"/);
  // عاد الاتصال: يُحفظ المعلّق ثم يُطبع
  a.db.failSave = false;
  await a.open('card');
  await a.print();
  assert.equal(a.db.grades[0].score, 75);
  assert.match(a.printed[0], />75</);
});

test('فشل متأخر لتبويب الكشف لا يمحو شاشة الرصد', async () => {
  const a = app(); await a.settle();
  a.db.hold = true;
  await a.open('card');
  await a.open('entry');
  a.db.drop();
  await a.settle();
  assert.match(a.el('g-box').innerHTML, /value="60"/);
  assert.doesNotMatch(a.el('g-box').innerHTML, /تعذّر/);
});

test('خانة التوقيعات فيها اسم المربي والمدير ثلاثيًا قبله «أ.»', async () => {
  const a = app(); await a.settle();
  await a.open('card');
  await a.print();
  assert.match(a.printed[0], /مربي الصف<b>أ\. منى علي حسن<\/b>/);
  assert.match(a.printed[0], /مدير المركز<b>أ\. سالم ناصر فهد<\/b>/);
});
