// إرسال روابط الأسر في الدالة send-whatsapp بقاعدة وخدمة وهميتين (بلا Supabase ولا SendWhats): node --test tools/test-parent-messages.mjs
// الرمز يفتح درجات الأسرة، والأرشيف يقرؤه من له صلاحية الرسائل: فلا يصل الرمز إلى الأرشيف ولا إلى الرد.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

const SOURCE = stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/send-whatsapp/index.ts', import.meta.url), 'utf8'))
  .replace(/^import .*'npm:@supabase\/supabase-js@2';$/m, '');

const TOKEN = 'ab12'.repeat(16), BASE = 'https://center.example/app/';
const FAM = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const family = (n, phone = '01012345678', token = TOKEN) => ({ family_id: FAM(n), phone, names: ['سلمى علي', 'آدم علي'], student_ids: ['a' + n, 'b' + n], token });

function app({ role = 'superadmin', families = [family(1)], send, batch, saveError } = {}) {
  const db = [], rpcs = [], posts = [], logs = [];
  const table = (name) => {
    const where = [];
    let op = 'select', value, range;
    const rows = () => (name === 'wa_messages' ? db : []).filter((r) => where.every((f) => f(r)));
    const q = {
      then(ok, no) {
        let res;
        if (op === 'upsert') {
          if (saveError) res = { error: { message: saveError(value) } };
          else { for (const r of value) if (!db.some((x) => x.batch_id === r.batch_id && x.external_id === r.external_id)) db.push({ ...r }); res = { error: null }; }
        } else if (op === 'update') { rows().forEach((r) => Object.assign(r, value)); res = { error: saveError ? { message: saveError(value) } : null }; }
        else res = { data: rows().slice(...(range ?? [0])).map((r) => ({ ...r })), error: null };
        return Promise.resolve(res).then(ok, no);
      },
      upsert(v) { op = 'upsert'; value = v; return q; },
      update(v) { op = 'update'; value = v; return q; },
      eq(k, v) { if (name === 'wa_messages') where.push((r) => r[k] === v); return q; },
      in(k, v) { if (name === 'wa_messages') where.push((r) => v.includes(r[k])); return q; },
      range(a, b) { range = [a, b + 1]; return q; },
      maybeSingle() { return Promise.resolve({ data: { full_name: 'المدير' }, error: null }); },
    };
    for (const m of ['select', 'order', 'limit', 'not', 'gte']) q[m] = () => q;
    return q;
  };
  const client = {
    from: table,
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    rpc: async (fn, args) => {
      if (fn === 'has_perm') return { data: true, error: null };
      if (fn === 'my_role') return { data: role, error: null };
      rpcs.push([fn, args]);
      return { data: families.filter((f) => args.p_ids.includes(f.family_id)), error: null };
    },
  };
  const env = { SUPABASE_URL: 'https://db.invalid', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', SENDWHATS_API_URL: 'https://wa.invalid', SENDWHATS_API_KEY: 'k' };
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
  const log = (...a) => logs.push(a.join(' '));
  let handler;
  vm.runInNewContext(SOURCE, {
    createClient: () => client,
    Deno: { env: { get: (k) => env[k] }, serve: (f) => { handler = f; } },
    fetch: async (url, init) => {
      assert.ok(url.startsWith('https://wa.invalid/'));
      if (!init.body) return reply(batch());
      const messages = JSON.parse(init.body).messages; posts.push(messages);
      if (send) return send(messages, reply);
      return reply({ queued: messages.length, alreadyKnown: 0, rejected: [] });
    },
    console: { log, error: log, warn: log, info: log },
    Response, TextEncoder, URL, Intl, crypto,
  });
  return {
    db, rpcs, posts, logs,
    async call(body) {
      const res = await handler(new Request('https://fn.invalid', { method: 'POST', headers: { Authorization: 'Bearer t' }, body: JSON.stringify(body) }));
      const text = await res.text();
      return { status: res.status, text, body: JSON.parse(text) };
    },
  };
}
const parents = (extra) => ({ action: 'parents', role: 'superadmin', batch_id: 'batch-123456', family_ids: [FAM(1)], base: BASE, ...extra });
// لا أثر للرمز ولا لجزء منه فيما يقرؤه غير المدير العام
const clean = (a, r) => { for (const t of [JSON.stringify(a.db), r.text, a.logs.join()]) assert.ok(!t.includes(TOKEN.slice(0, 12)), t); };

test('الرسالة المرسلة فيها الرابط، والأرشيف مكانه «[رابط الأسرة]»', async () => {
  const a = app(), r = await a.call(parents());
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.queued, r.body.alreadySent, r.body.rejected, r.body.noPhone, r.body.skipped], [1, 0, 0, [], 0]);
  const text = (link) => `السلام عليكم. رابط درجات أبنائكم (سلمى علي وآدم علي) في مركز فرسان الغد التعليمي، وهو خاص بأسرتكم فلا ترسلوه إلى أحد:\n${link}`;
  assert.deepEqual(a.posts, [[{ externalId: FAM(1), phone: '+201012345678', text: text(`${BASE}#/parents?k=${TOKEN}`) }]]);
  assert.equal(a.db.length, 1);
  assert.equal(a.db[0].body, text('[رابط الأسرة]'));
  assert.equal(a.db[0].kind, 'parents');
  assert.equal(a.db[0].external_id, FAM(1));
  assert.equal(a.db[0].batch_id, 'fg-parents-batch-123456');
  assert.deepEqual([...a.db[0].student_ids], ['a1', 'b1']);
  clean(a, r);
});

test('غير المدير العام 403 بلا رموز ولا إرسال', async () => {
  const a = app({ role: 'secretary' }), r = await a.call(parents({ role: 'secretary' }));
  assert.equal(r.status, 403);
  assert.deepEqual([a.rpcs.length, a.posts.length, a.db.length], [0, 0, 0]);
});

test('أسرة بلا رقم صالح تُسجَّل nophone، ومن تخطتها القاعدة تُعد', async () => {
  const a = app({ families: [family(1, '123')] }), r = await a.call(parents({ family_ids: [FAM(1), FAM(2)] }));
  assert.equal(r.status, 200);
  assert.equal(a.posts.length, 0);
  assert.deepEqual([a.db[0].status, a.db[0].external_id, a.db[0].error], ['nophone', FAM(1), 'رقم غير صالح']);
  assert.ok(a.db[0].body.endsWith('\n[رابط الأسرة]'));
  assert.equal(r.body.noPhone.length, 1);
  assert.equal(r.body.skipped, 1);
  clean(a, r);
});

test('base غير صالح يُرفض قبل طلب الرموز', async () => {
  for (const base of ['http://center.example/', 'https://center.example/#/x', 'https://center.example/?a=1', 'https://user@center.example/', 'https://center.example/ x', 'https://center.example/\nhttps://evil.example/', 'https://', 'javascript:alert(1)', '', null, ['https://center.example/'], 'https://center.example/' + 'a'.repeat(300)]) {
    const a = app(), r = await a.call(parents({ base }));
    assert.equal(r.status, 400, String(base));
    assert.equal(a.rpcs.length, 0);
  }
});

test('معرّفات أو دفعة غير صالحة', async () => {
  for (const extra of [{ family_ids: [] }, { family_ids: ['x'] }, { batch_id: 'a b' }, { family_ids: 'all' }]) {
    const a = app(), r = await a.call(parents(extra));
    assert.equal(r.status, 400);
    assert.equal(a.rpcs.length, 0);
  }
});

test('الأسر الكثيرة تُطلب على دفعات، فلا يقصها حد الصفوف', async () => {
  const families = Array.from({ length: 1201 }, (_, i) => family(i)), a = app({ families });
  const r = await a.call(parents({ family_ids: families.map((f) => f.family_id) }));
  assert.deepEqual(a.rpcs.map(([, args]) => args.p_ids.length), [500, 500, 201]);
  assert.equal(r.body.queued, 1201);
});

const echo = (messages) => 'bad message: ' + messages[0].text;

test('سبب الرفض من الخدمة قد يعيد النص، فلا يُحفظ', async () => {
  const a = app({ send: (m, reply) => reply({ queued: 0, rejected: [{ externalId: m[0].externalId, reason: echo(m) }] }) });
  const r = await a.call(parents());
  assert.equal(a.db[0].status, 'rejected');
  assert.equal(r.body.rejected, 1);
  clean(a, r);
});

test('خطأ الخدمة أو الاتصال لا يعيد الرمز إلى الصفحة', async () => {
  for (const send of [(m, reply) => reply({ error: { message: echo(m) } }, 500), (m) => Promise.reject(new Error(echo(m)))]) {
    const a = app({ send }), r = await a.call(parents());
    assert.equal(r.status, 502);
    assert.ok(r.body.error);
    clean(a, r);
  }
});

test('تعذّر الحفظ في الأرشيف لا يعيد تفاصيله', async () => {
  const a = app({ saveError: () => 'failing row contains ' + TOKEN }), r = await a.call(parents());
  assert.ok(r.body.error);
  clean(a, r);
});

test('تحديث الحالات لا يحفظ نص الخدمة لرسائل الأسر', async () => {
  const messages = () => ({ messages: [{ externalId: FAM(1), status: 'failed', error: 'k=' + TOKEN, sentAt: TOKEN, deliveredAt: '2026-12-26T10:00:00Z' }] });
  for (const saveError of [undefined, () => 'invalid input ' + TOKEN]) {
    const a = app({ batch: messages, saveError });
    a.db.push({ batch_id: 'fg-parents-batch-123456', external_id: FAM(1), status: 'queued', error: null });
    const r = await a.call({ action: 'refresh', role: 'secretary', batch_ids: ['fg-parents-batch-123456'] });
    assert.equal(a.db[0].status, 'failed');
    assert.equal(a.db[0].error, 'تعذّر الإرسال');
    assert.equal(a.db[0].sent_at, null);
    assert.equal(a.db[0].delivered_at, '2026-12-26T10:00:00.000Z');
    clean(a, r);
  }
  const a = app({ batch: () => ({ messages: [{ externalId: FAM(1), status: TOKEN }] }) });
  a.db.push({ batch_id: 'fg-parents-batch-123456', external_id: FAM(1), status: 'queued' });
  const r = await a.call({ action: 'refresh', batch_ids: ['fg-parents-batch-123456'] });
  assert.equal(a.db[0].status, 'queued');
  clean(a, r);
});

test('رسائل غير الأسر تبقى بسبب الخدمة كما هو', async () => {
  const a = app({ batch: () => ({ messages: [{ externalId: 'x1', status: 'failed', error: 'رقم مغلق' }] }) });
  a.db.push({ batch_id: 'fg-other-123456', external_id: 'x1', status: 'queued' });
  await a.call({ action: 'refresh', batch_ids: ['fg-other-123456'] });
  assert.equal(a.db[0].error, 'رقم مغلق');
});

test('أسرتان: كل رقم لا يصله إلا رمز أسرته وأسماء أبنائها، وكذلك عند إعادة الدفعة بعد فشل', async () => {
  const families = [
    { family_id: FAM(1), phone: '01012345678', names: ['سلمى علي'], student_ids: ['a1'], token: 'aa11'.repeat(16) },
    { family_id: FAM(2), phone: '01098765432', names: ['نور حسن'], student_ids: ['a2'], token: 'bb22'.repeat(16) },
  ];
  const a = app({ families }), send = () => a.call(parents({ family_ids: [FAM(1), FAM(2)] }));
  const own = (messages) => {
    assert.equal(messages.length, 2);
    for (const [i, f] of families.entries()) {
      const mine = messages.filter((m) => m.phone === '+2' + f.phone), other = families[1 - i];
      assert.equal(mine.length, 1);
      assert.ok(mine[0].text.includes(`?k=${f.token}`) && mine[0].text.includes(f.names[0]));
      assert.ok(!mine[0].text.includes(other.token) && !mine[0].text.includes(other.names[0]));
    }
  };
  await send();
  own(a.posts[0]);
  a.db.find((r) => r.external_id === FAM(2)).status = 'failed';
  await send();
  own(a.posts[1]);
  assert.deepEqual(a.posts[1].map((m) => m.externalId), [FAM(1), `${FAM(2)}-r2`]);
  assert.equal(a.db.find((r) => r.external_id === `${FAM(2)}-r2`).phone, '+201098765432');
  for (const f of families) assert.ok(!JSON.stringify(a.db).includes(f.token));
});
