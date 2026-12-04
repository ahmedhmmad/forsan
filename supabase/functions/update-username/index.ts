// تغيير اسم المستخدم (بريد الدخول) لحساب من شاشة «المستخدمون». للمدير العام فقط.
// المفتاح السري (service_role) يبقى داخل الدالة ولا يصل إلى المتصفح.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const auth = req.headers.get('Authorization') ?? '';
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: me, error: meErr } = await caller.auth.getUser();
  if (meErr || !me.user) return json({ error: 'غير مسجّل الدخول' }, 401);
  const { data: role, error: roleErr } = await caller.rpc('my_role');
  if (roleErr || role !== 'superadmin') return json({ error: 'للمدير العام فقط' }, 403);

  let b: Record<string, string>;
  try { b = await req.json(); } catch { return json({ error: 'طلب غير صالح' }, 400); }
  const userId = String(b.user_id ?? '');
  const email = String(b.email ?? '').trim().toLowerCase();
  if (!UUID.test(userId)) return json({ error: 'حساب غير صالح' }, 400);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'اسم مستخدم غير صالح' }, 400);

  // اسم مستخدم مأخوذ؟ (الدور superadmin يقرأ كل الملفات الشخصية)
  const { data: taken } = await caller.from('profiles').select('id').eq('email', email).neq('id', userId).limit(1);
  if (taken && taken.length) return json({ error: 'اسم المستخدم مستخدم لحساب آخر' }, 400);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { error: uErr } = await admin.auth.admin.updateUserById(userId, { email, email_confirm: true });
  if (uErr) return json({ error: /already|registered|exists/i.test(uErr.message) ? 'اسم المستخدم مستخدم لحساب آخر' : uErr.message }, 400);

  const { error: pErr } = await caller.rpc('set_user_email', { target: userId, new_email: email });
  if (pErr) return json({ error: 'تغيّر اسم الدخول لكن تعذّر تحديث الملف الشخصي: ' + pErr.message }, 500);
  return json({ id: userId, email });
});
