// رسائل واتساب لأولياء الأمور والعاملين عبر خدمة SendWhats، من شاشة «الطلاب». لمن له صلاحية affairs.messages.
// لا يُرسل شيء تلقائيًا: كل إرسال بضغطة من المستخدم بعد مراجعة القائمة. وكل رسالة تُحفظ في الأرشيف (wa_messages).
// المفتاحان السريان SENDWHATS_API_URL و SENDWHATS_API_KEY في أسرار الدالة، ولا يصلان إلى المتصفح.
//
// الطلب: { action, role, ... }. role: الدور الحالي في الموقع، وتتحقق منه my_role() في القاعدة.
//   status   ← { ready }  هل ضُبط المفتاحان؟
//   send     { batch_id, kind, title, text, student_ids, per: 'family' | 'student' }
//   absence  { student_ids? }  غائبو اليوم فقط، بنص القالب «absence»، ولا تتكرر لمن أُبلغ عنه اليوم
//   absence-day  { day, student_ids? }  مثلها ليوم بعينه (اليوم أو يوم سابق)، بتاريخه في النص
//   repeat   { from, to, min, student_ids? }  تكرار الغياب، والعدد يُحسب هنا من سجل الحضور
//   send-staff { batch_id, kind, title, text, staff_ids }  للعاملين النشطين، ويلزمها staff.view أيضًا
//   parents  { batch_id, family_ids, base }  رابط درجات كل أسرة (25_parents.sql)، للمدير العام وحده. base: عنوان الموقع.
//            الرابط يُركَّب هنا ولا يُحفظ ولا يُعاد: الأرشيف يقرؤه من له صلاحية الرسائل
//   refresh  { batch_ids }  تحديث حالات الرسائل في الأرشيف
// الأرقام تُقرأ هنا ولا تُقبل من الصفحة: students.phone (هاتف ولي الأمر)، والإخوة على رقم واحد في رسالة واحدة.
// وللعاملين staff_details.whatsapp ثم staff.phone، ورسالة لكل عامل.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const CENTER = 'مركز فرسان الغد التعليمي';
const MAX_PER_REQUEST = 500; // أقصى ما تقبله SendWhats في الطلب الواحد
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

type Student = { id: string; name: string; phone: string; section: string };
// archive: ما يُحفظ بدل النص حين يحوي سرًا
type Msg = { externalId: string; phone: string; text: string; studentIds: string[]; names: string; archive?: string };
type Family = { family_id: string; phone: string; names: string[]; student_ids: string[]; token: string };
// دفعات روابط الأسر بهذه البادئة: لا يُحفظ ولا يُعاد من نص الخدمة ولا من تفاصيل الأخطاء شيء، فقد تحوي نص الرسالة وفيه الرمز
const PARENTS = 'fg-parents-';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// حالات الخدمة المعروفة، ووقتها
const STATUSES = ['queued', 'sending', 'sent', 'delivered', 'read', 'failed', 'cancelled'];
const iso = (v: unknown) => (typeof v === 'string' && !isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
type Ctx = { user: SupabaseClient; admin: SupabaseClient; who: string; api: string; key: string };

const cairoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const dmy = (iso: string) => iso.split('-').reverse().join('/');
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
// نص غياب يوم سابق: «اليوم {التاريخ}» تصير «يوم الثلاثاء 22/12/2026». والتحويل نفسه في js/messages.js
const pastText = (text: string, day: string) => fill(text.replace(/(^|[^\p{L}])اليوم(?=\s*\{\s*التاريخ\s*\})/gu, (_, a) => a + 'يوم ' + new Date(day + 'T00:00:00Z').toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', timeZone: 'UTC' })), { 'التاريخ': dmy(day) });
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : []);
const joinNames = (a: string[]) => [...new Set(a.filter(Boolean))].join(' و');
// المتغير غير المعروف يبقى كما كُتب، ليظهر الخطأ في الأرشيف بدل أن يختفي
const fill = (text: string, vars: Record<string, string | number>) => text.replace(/\{([^{}]+)\}/g, (all, raw) => { const k = raw.trim().replace(/\s+/g, '_'); return k in vars ? String(vars[k]) : all; });
// صيغة دولية بعلامة + (الرقم بلا + تعدّه SendWhats محليًا وتضيف إليه كود مصر). '' إن كان غير صالح
function intl(p: string): string {
  const t = String(p || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/\D/g, '');
  const d = /^01\d{9}$/.test(t) ? '2' + t : t.replace(/^00/, '');
  return /^[1-9]\d{9,14}$/.test(d) ? '+' + d : '';
}
// لم تصل: يُعاد إرسالها. والقائمة نفسها في js/messages.js
const NOT_SENT = ['rejected', 'nophone', 'failed', 'cancelled'];
const must = <T>(r: { data: T | null; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data as T; };

/** الطلاب النشطون بالمعرّفات، بصلاحيات المستخدم نفسه */
async function students(ctx: Ctx, ids: string[]): Promise<Student[]> {
  const secs = new Map((must(await ctx.user.from('sections').select('id,name')) as { id: string; name: string }[]).map((s) => [s.id, s.name]));
  const out: Student[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const rows = must(await ctx.user.from('students').select('id,name,phone,section_id').eq('status', 'نشط').in('id', ids.slice(i, i + 200)));
    for (const r of rows as { id: string; name: string; phone: string; section_id: string }[]) out.push({ id: r.id, name: r.name, phone: r.phone, section: secs.get(r.section_id) ?? '' });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}
const vars = (kids: Student[]) => ({
  'الاسم': joinNames(kids.map((s) => s.name)), 'الاسم_الأول': joinNames(kids.map((s) => s.name.split(/\s+/)[0])),
  'الشعبة': joinNames(kids.map((s) => s.section)), 'التاريخ': dmy(cairoToday()), 'المركز': CENTER,
});
async function groupId(ids: string[]) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode([...ids].sort().join('|')));
  return 'f' + [...new Uint8Array(h)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** رسالة لكل رقم (family) أو لكل طالب (student)، ومعها من لا رقم صالح له */
async function build(list: Student[], text: string, per: string): Promise<{ msgs: Msg[]; noPhone: Msg[] }> {
  const groups = new Map<string, Student[]>(), noPhone: Msg[] = [], msgs: Msg[] = [];
  for (const s of list) {
    const ph = intl(s.phone);
    if (!ph) { noPhone.push({ externalId: s.id, phone: s.phone, text: fill(text, vars([s])), studentIds: [s.id], names: s.name }); continue; }
    const k = per === 'student' ? s.id : ph;
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  for (const kids of groups.values()) {
    const ids = kids.map((s) => s.id);
    msgs.push({ externalId: ids.length === 1 ? ids[0] : await groupId(ids), phone: intl(kids[0].phone), text: fill(text, vars(kids)), studentIds: ids, names: kids.map((s) => s.name).join('، ') });
  }
  return { msgs, noPhone };
}

// بعض العاملين كتب رقمه المصري 0010… (بلا 20). والقاعدة نفسها في js/messages.js
const staffPhone = (p: string) => intl(p).replace(/^\+(1[0125]\d{8})$/, '+20$1');

/** رسالة لكل عامل نشط. بمفتاح الخدمة: من يرسل قد لا يملك staff.private الذي يقرأ رقم الواتساب */
async function staffMessages(ctx: Ctx, ids: string[], text: string): Promise<{ msgs: Msg[]; noPhone: Msg[] }> {
  const staff: { id: string; name: string; phone: string | null }[] = [], wa = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    staff.push(...must(await ctx.admin.from('staff').select('id,name,phone').eq('status', 'نشط').in('id', part)) as typeof staff);
    for (const r of must(await ctx.admin.from('staff_details').select('staff_id,whatsapp').in('staff_id', part)) as { staff_id: string; whatsapp: string | null }[]) wa.set(r.staff_id, r.whatsapp ?? '');
  }
  const msgs: Msg[] = [], noPhone: Msg[] = [];
  for (const p of staff.sort((a, b) => a.name.localeCompare(b.name, 'ar'))) {
    const phone = staffPhone(wa.get(p.id) ?? '') || staffPhone(p.phone ?? '');
    const body = fill(text, { 'الاسم': p.name, 'الاسم_الأول': p.name.trim().split(/\s+/)[0], 'التاريخ': dmy(cairoToday()), 'المركز': CENTER });
    (phone ? msgs : noPhone).push({ externalId: p.id, phone: phone || (p.phone ?? ''), text: body, studentIds: [], names: p.name });
  }
  return { msgs, noPhone };
}

/** يضيف الرسائل إلى قائمة SendWhats ويحفظها في الأرشيف. إعادة الطلب نفسه آمنة: لا تتكرر رسالة داخل الدفعة */
async function sendBatch(ctx: Ctx, batchId: string, kind: string, title: string, msgs: Msg[], noPhone: Msg[]) {
  let queued = 0, alreadySent = 0, error = '', done = 0;
  const secret = batchId.startsWith(PARENTS), why = (e: { message: string }) => (secret ? '' : ': ' + e.message);
  const rejected = new Map<string, string>();
  // الخدمة لا تعيد معرّفًا قبلته من قبل: ما فشل بعد قبوله يأخذ معرّفًا جديدًا، وما رُفض أو كان بلا رقم يُحدَّث سجله
  const old = new Map((must(await ctx.admin.from('wa_messages').select('external_id,status').eq('batch_id', batchId).in('status', NOT_SENT).limit(1000)) as { external_id: string; status: string }[]).map((r) => [r.external_id, r.status]));
  for (const m of msgs) { const id = m.externalId; for (let k = 2; ['failed', 'cancelled'].includes(old.get(m.externalId) ?? ''); k++) m.externalId = `${id}-r${k}`; }
  for (; done < msgs.length; done += MAX_PER_REQUEST) {
    const part = msgs.slice(done, done + MAX_PER_REQUEST);
    const res = await fetch(`${ctx.api}/api/v1/external/messages`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Api-Key': ctx.key },
      body: JSON.stringify({ batchId, messages: part.map(({ externalId, phone, text }) => ({ externalId, phone, text })) }),
    }).catch((e) => new Response(JSON.stringify({ error: { message: 'تعذّر الاتصال بخدمة SendWhats: ' + e.message } }), { status: 502 }));
    const out = await res.json().catch(() => null);
    if (!res.ok) {
      // كل أرقام الطلب غير صالحة: تُحفظ مرفوضة ونكمل
      if (res.status === 400 && /valid phone/i.test(out?.error?.message ?? '')) { part.forEach((m) => rejected.set(m.externalId, 'رقم غير صالح')); continue; }
      error = secret ? `لم تقبل خدمة SendWhats الطلب أو تعذّر الاتصال بها (الرمز ${res.status})` : out?.error?.message ?? `ردّت SendWhats بالرمز ${res.status}`; break;
    }
    queued += Number(out?.queued) || 0; alreadySent += Number(out?.alreadyKnown) || 0;
    for (const r of out?.rejected ?? []) rejected.set(r.externalId, secret ? 'رفضتها خدمة الإرسال' : r.reason ?? 'مرفوض');
  }
  const row = (m: Msg, status: string, err: string | null) => ({ batch_id: batchId, external_id: m.externalId, kind, title, student_ids: m.studentIds, names: m.names, phone: m.phone, body: m.archive ?? m.text, status, error: err, created_by: ctx.who });
  const rows = msgs.slice(0, done).map((m) => (rejected.has(m.externalId) ? row(m, 'rejected', rejected.get(m.externalId)!) : row(m, 'queued', null)))
    .concat(error ? [] : noPhone.map((m) => row(m, 'nophone', m.phone ? 'رقم غير صالح' : m.studentIds.length ? 'لا رقم لولي الأمر' : 'لا رقم للعامل')));
  for (const r of rows.filter((r) => r.status === 'queued' && old.has(r.external_id))) {
    const { error: e } = await ctx.admin.from('wa_messages').update({ ...r, created_at: new Date().toISOString() }).eq('batch_id', batchId).eq('external_id', r.external_id);
    if (e && !error) error = 'أُرسلت الرسائل لكن تعذّر حفظها في الأرشيف، فلا تُعد الإرسال' + why(e);
  }
  for (let i = 0; i < rows.length; i += 500) {
    const { error: e } = await ctx.admin.from('wa_messages').upsert(rows.slice(i, i + 500), { onConflict: 'batch_id,external_id', ignoreDuplicates: true });
    if (e && !error) error = 'أُرسلت الرسائل لكن تعذّر حفظها في الأرشيف، فلا تُعد الإرسال' + why(e);
  }
  return { ...(error ? { error } : {}), batchId, queued, alreadySent, rejected: rejected.size, noPhone: noPhone.map((m) => m.names) };
}

async function template(ctx: Ctx, key: string): Promise<{ title: string; body: string }> {
  const t = must(await ctx.user.from('wa_templates').select('title,body').eq('key', key).maybeSingle()) as { title: string; body: string } | null;
  if (!t) throw new Error('قالب الرسالة غير موجود. شغّل supabase/16_student_affairs.sql');
  return t;
}
const pick = <T extends { id: string }>(list: T[], ids: string[]) => (ids.length ? list.filter((x) => ids.includes(x.id)) : list);

async function absence(ctx: Ctx, day: string, only: string[]) {
  const past = day !== cairoToday(), batchId = `fg-absence-${day}`;
  const rows = must(await ctx.user.from('attendance_view').select('student_id').eq('day', day).eq('status', 'absent').limit(1000)) as { student_id: string }[];
  // من أُبلغ عن غيابه في هذا اليوم (ولو وحده قبل تسجيل غياب أخيه) لا يُعاد. ومن فُتحت رسالته في واتساب يُعاد فقط إن طُلب بعينه
  const sent = must(await ctx.user.from('wa_messages').select('student_ids,status').in('batch_id', [batchId, `open-absence-${day}`]).not('status', 'in', `(${NOT_SENT.join(',')})`).limit(1000)) as { student_ids: string[]; status: string }[];
  const told = new Set(sent.flatMap((m) => (m.status === 'opened' ? m.student_ids.filter((id) => !only.includes(id)) : m.student_ids)));
  const ids = rows.map((r) => r.student_id), wanted = only.length ? ids.filter((id) => only.includes(id)) : ids;
  const fresh = (await students(ctx, ids)).filter((s) => !told.has(s.id));
  // طُلب طالب واحد: يُذكر معه إخوته الغائبون على الرقم نفسه
  const phones = new Set(pick(fresh, wanted).map((s) => intl(s.phone)).filter(Boolean));
  const list = only.length ? fresh.filter((s) => wanted.includes(s.id) || phones.has(intl(s.phone))) : fresh;
  const t = await template(ctx, 'absence'), { msgs, noPhone } = await build(list, past ? pastText(t.body, day) : t.body, 'family');
  const r = await sendBatch(ctx, batchId, 'absence', past ? `غياب ${dmy(day)}` : `${t.title} ${dmy(day)}`, msgs, noPhone);
  return { ...r, alreadySent: r.alreadySent + wanted.filter((id) => told.has(id)).length };
}

async function repeat(ctx: Ctx, from: string, to: string, min: number, only: string[]) {
  if (!isDay(from) || !isDay(to) || from > to || !(min >= 2)) return { error: 'فترة أو عدد غير صالح' };
  const rows = must(await ctx.user.rpc('attendance_summary', { p_from: from, p_to: to })) as { student_id: string; absent: number }[];
  const count = new Map(rows.filter((r) => r.absent >= min).map((r) => [r.student_id, r.absent]));
  const list = pick(await students(ctx, [...count.keys()]), only), t = await template(ctx, 'repeat');
  const msgs: Msg[] = [], noPhone: Msg[] = [];
  for (const s of list) {   // العدد يخص كل طالب، فلا يُجمع الإخوة
    const one = await build([s], fill(t.body, { 'العدد': count.get(s.id)!, 'من': dmy(from), 'إلى': dmy(to) }), 'student');
    msgs.push(...one.msgs); noPhone.push(...one.noPhone);
  }
  return sendBatch(ctx, `fg-repeat-${from}-${to}`, 'repeat', `${t.title} ${dmy(from)} – ${dmy(to)}`, msgs, noPhone);
}

/** رابط لكل أسرة معتمدة لم يُلغَ رابطها. القاعدة تتخطى غيرها وتُصدر الرابط لمن لا رابط له */
async function parents(ctx: Ctx, batchId: string, ids: string[], base: string) {
  const list: Family[] = [];
  // على دفعات: ردّ القاعدة يُقص عند ألف صف
  for (let i = 0; i < ids.length; i += 500) list.push(...must(await ctx.user.rpc('parents_send_list', { p_ids: ids.slice(i, i + 500) })) as Family[]);
  const msgs: Msg[] = [], noPhone: Msg[] = [];
  for (const f of list) {
    const text = (link: string) => `السلام عليكم. رابط درجات أبنائكم (${joinNames(f.names)}) في ${CENTER}، وهو خاص بأسرتكم فلا ترسلوه إلى أحد:\n${link}`;
    const phone = intl(f.phone);
    (phone ? msgs : noPhone).push({ externalId: f.family_id, phone: phone || f.phone, text: text(`${base}#/parents?k=${f.token}`), archive: text('[رابط الأسرة]'), studentIds: f.student_ids, names: f.names.join('، ') });
  }
  const r = await sendBatch(ctx, PARENTS + batchId, 'parents', 'رابط درجات الأبناء', msgs, noPhone);
  return { ...r, skipped: ids.length - list.length };
}

async function refresh(ctx: Ctx, batchIds: string[]) {
  let updated = 0; const failed: string[] = [];
  for (const b of batchIds.slice(0, 60)) {
    const res = await fetch(`${ctx.api}/api/v1/external/batches/${encodeURIComponent(b)}`, { headers: { 'X-Api-Key': ctx.key } }).catch(() => null);
    if (!res?.ok) { failed.push(`${b}: ${res?.status ?? 'لا اتصال'}`); continue; }
    const out = await res.json().catch(() => null);
    const was = new Map<string, string>();
    for (let i = 0; ; i += 1000) {
      const page = must(await ctx.admin.from('wa_messages').select('external_id,status').eq('batch_id', b).order('external_id').range(i, i + 999)) as { external_id: string; status: string }[];
      page.forEach((r) => was.set(r.external_id, r.status)); if (page.length < 1000) break;
    }
    // ما تغيّرت حالته فقط، على دفعات متوازية
    const secret = b.startsWith(PARENTS);
    const list = ((out?.messages ?? []) as Record<string, string>[]).filter((m) => was.has(m.externalId) && was.get(m.externalId) !== m.status && !['rejected', 'nophone', 'opened'].includes(was.get(m.externalId)!) && (!secret || STATUSES.includes(m.status)));
    for (let i = 0; i < list.length; i += 20) {
      const res = await Promise.all(list.slice(i, i + 20).map((m) => ctx.admin.from('wa_messages')
        .update(secret ? { status: m.status, sent_at: iso(m.sentAt), delivered_at: iso(m.deliveredAt), error: m.error ? 'تعذّر الإرسال' : null }
          : { status: m.status, sent_at: m.sentAt ?? null, delivered_at: m.deliveredAt ?? null, error: m.error ?? null }).eq('batch_id', b).eq('external_id', m.externalId)));
      for (const { error } of res) if (error) failed.push(`${b}: ${secret ? 'تعذّر حفظ الحالة' : error.message}`); else updated++;
    }
  }
  return { updated, failed };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: 'طلب غير صالح' }, 400); }

  // من المنادي؟ الدور وصلاحيته من القاعدة (17_permissions.sql) لا من ادعاء الصفحة: الترويسة x-act-role لا تُقبل إلا لدور ممنوح
  const url = Deno.env.get('SUPABASE_URL')!, act = typeof b.role === 'string' ? b.role : '';
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '', ...(/^[a-z0-9]+$/.test(act) ? { 'x-act-role': act } : {}) } },
  });
  const { data: me } = await user.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, ''));
  if (!me?.user) return json({ error: 'غير مسجّل الدخول' }, 401);
  const { data: may, error: mayErr } = await user.rpc('has_perm', { p: 'affairs.messages' });
  if (mayErr || may !== true) return json({ error: 'لا تملك صلاحية إرسال الرسائل' }, 403);

  const api = (Deno.env.get('SENDWHATS_API_URL') ?? '').replace(/\/+$/, ''), key = Deno.env.get('SENDWHATS_API_KEY') ?? '';
  if (b.action === 'status') return json({ ready: !!(api && key) });
  if (!api || !key) return json({ error: 'خدمة الإرسال لم تُضبط بعد: أضف SENDWHATS_API_URL و SENDWHATS_API_KEY إلى أسرار الدالة send-whatsapp' }, 503);

  try {
    const { data: p } = await user.from('profiles').select('full_name,email').eq('id', me.user.id).maybeSingle();
    const ctx: Ctx = { user, admin: createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } }), who: p?.full_name || p?.email || '', api, key };
    const only = strings(b.student_ids);
    let r: Record<string, unknown>;
    if (b.action === 'refresh') r = await refresh(ctx, strings(b.batch_ids));
    else if (b.action === 'absence') r = await absence(ctx, cairoToday(), only);
    else if (b.action === 'absence-day') {
      const day = String(b.day ?? '');
      if (!isDay(day) || day > cairoToday()) return json({ error: 'يوم غير صالح' }, 400);
      r = await absence(ctx, day, only);
    }
    else if (b.action === 'repeat') r = await repeat(ctx, String(b.from ?? ''), String(b.to ?? ''), Number(b.min), only);
    else if (b.action === 'send') {
      const batchId = String(b.batch_id ?? ''), text = String(b.text ?? '').trim();
      if (!/^[\w-]{6,100}$/.test(batchId) || !text || text.length > 3500 || !only.length || only.length > 3000) return json({ error: 'طلب غير صالح' }, 400);
      const { msgs, noPhone } = await build(await students(ctx, only), text, b.per === 'student' ? 'student' : 'family');
      r = await sendBatch(ctx, 'fg-' + batchId, String(b.kind ?? 'custom').slice(0, 40), String(b.title ?? '').slice(0, 120), msgs, noPhone);
    } else if (b.action === 'send-staff') {
      const { data: sees, error: seesErr } = await user.rpc('has_perm', { p: 'staff.view' });
      if (seesErr || sees !== true) return json({ error: 'لا تملك صلاحية الاطلاع على العاملين' }, 403);
      const batchId = String(b.batch_id ?? ''), text = String(b.text ?? '').trim(), ids = strings(b.staff_ids);
      if (!/^[\w-]{6,100}$/.test(batchId) || !text || text.length > 3500 || !ids.length || ids.length > 3000) return json({ error: 'طلب غير صالح' }, 400);
      const { msgs, noPhone } = await staffMessages(ctx, ids, text);
      r = await sendBatch(ctx, 'fg-' + batchId, String(b.kind ?? 'custom').slice(0, 40), String(b.title ?? '').slice(0, 120), msgs, noPhone);
    } else if (b.action === 'parents') {
      const { data: rank, error: rankErr } = await user.rpc('my_role');
      if (rankErr || rank !== 'superadmin') return json({ error: 'إرسال روابط الأسر للمدير العام وحده' }, 403);
      const batchId = String(b.batch_id ?? ''), ids = [...new Set(strings(b.family_ids))], base = typeof b.base === 'string' ? b.base : '';
      if (!/^[\w-]{6,100}$/.test(batchId) || !ids.length || ids.length > 3000 || !ids.every((id) => UUID.test(id))) return json({ error: 'طلب غير صالح' }, 400);
      // عنوان الموقع من متصفح المدير: https بلا # ولا ? ولا @ ولا مسافات، فالرمز يُلحق بعده
      if (base.length > 300 || !/^https:\/\/(?:(?![#?@\\])[!-~])+$/.test(base) || !URL.canParse(base)) return json({ error: 'عنوان الموقع غير صالح: الإرسال من الموقع المنشور (https) فقط' }, 400);
      r = await parents(ctx, batchId, ids, base);
    } else return json({ error: 'إجراء غير معروف' }, 400);
    return json(r, r.error ? 502 : 200);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
