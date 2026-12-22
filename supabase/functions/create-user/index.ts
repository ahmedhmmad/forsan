// إنشاء حساب جديد من شاشة «المستخدمون». للمدير العام فقط.
// المفتاح السري (service_role) يبقى داخل الدالة ولا يصل إلى المتصفح.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const ROLES = ['pending', 'superadmin', 'manager', 'registrar', 'teacher', 'supervisor'];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const auth = req.headers.get('Authorization') ?? '';
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // 1) من المنادي؟ لا بد أن يكون مديرًا عامًا (نتحقق من الدور في قاعدة البيانات، لا من ادعاء العميل).
  const caller = createClient(url, anon, { global: { headers: { Authorization: auth } } });
  const { data: me, error: meErr } = await caller.auth.getUser();
  if (meErr || !me.user) return json({ error: 'غير مسجّل الدخول' }, 401);
  const { data: role, error: roleErr } = await caller.rpc('my_role');
  if (roleErr || role !== 'superadmin') return json({ error: 'للمدير العام فقط' }, 403);

  // 2) تحقق من المدخلات
  let b: Record<string, string>;
  try { b = await req.json(); } catch { return json({ error: 'طلب غير صالح' }, 400); }
  const email = String(b.email ?? '').trim().toLowerCase();
  const password = String(b.password ?? '');
  const fullName = String(b.full_name ?? '').trim();
  const newRole = String(b.role ?? 'superadmin');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'بريد إلكتروني غير صالح' }, 400);
  if (password.length < 8) return json({ error: 'كلمة المرور 8 أحرف على الأقل' }, 400);
  if (!ROLES.includes(newRole)) return json({ error: 'دور غير صالح' }, 400);
  // ربط الحساب بسجل عامل (اختياري): من شاشة العاملين
  const staffId = String(b.staff_id ?? '').trim();
  if (staffId) {
    const { data: st } = await caller.from('staff').select('id').eq('id', staffId).maybeSingle();
    if (!st) return json({ error: 'سجل العامل غير موجود' }, 400);
  }

  // 3) إنشاء الحساب (مفعّل مباشرة) ثم تحديد الدور بنفس دالة الواجهة، بصلاحية المنادي
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: created, error: cErr } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: fullName },
  });
  if (cErr || !created.user) return json({ error: cErr?.message ?? 'تعذّر إنشاء الحساب' }, 400);

  const { error: rErr } = await caller.rpc('set_user_role', {
    target: created.user.id, new_role: newRole, new_name: fullName, new_staff: staffId,
  });
  if (rErr) return json({ error: 'أُنشئ الحساب لكن تعذّر تحديد الدور: ' + rErr.message, id: created.user.id }, 500);

  // كلمة المرور وضعها المدير: يُلزَم المستخدم بتغييرها عند أول دخول
  const { error: pErr } = await caller.rpc('require_password_change', { target: created.user.id });
  if (pErr) return json({ error: 'أُنشئ الحساب لكن تعذّر إلزامه بتغيير كلمة المرور: ' + pErr.message, id: created.user.id }, 500);

  return json({ id: created.user.id, email, role: newRole });
});
