// اسم التوقيع في كشف الطالب: node --test tools/test-sign-name.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const FG = {};
vm.runInNewContext(readFileSync(new URL('../js/report-card.js', import.meta.url), 'utf8'), { FG });
const { signName } = FG.RC;

test('أول ثلاثة أجزاء من الاسم قبلها «أ.»', () => {
  assert.equal(signName('سالم ناصر فهد القحطاني'), 'أ. سالم ناصر فهد');
  assert.equal(signName('  منى   علي حسن '), 'أ. منى علي حسن');
});

test('الاسم المركّب جزء واحد', () => {
  assert.equal(signName('عبد الله محمد أبو زيد سالم'), 'أ. عبد الله محمد أبو زيد');
  assert.equal(signName('نور الدين عبد الرحمن علي حسن'), 'أ. نور الدين عبد الرحمن علي');
});

test('لا يتكرر اللقب', () => {
  for (const s of ['أ. سالم ناصر فهد', 'أ.سالم ناصر فهد', 'أ/ سالم ناصر فهد', 'الأستاذ سالم ناصر فهد', 'الأستاذة سالم ناصر فهد']) assert.equal(signName(s), 'أ. سالم ناصر فهد', s);
  assert.equal(signName('أحمد ناصر فهد'), 'أ. أحمد ناصر فهد');
});

test('الاسم الأقصر يبقى كما هو، والفارغ فارغ', () => {
  assert.equal(signName('منى علي'), 'أ. منى علي');
  for (const s of ['', '   ', null, undefined]) assert.equal(signName(s), '');
});
