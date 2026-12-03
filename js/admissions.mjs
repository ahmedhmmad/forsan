import { supabaseUrl, supabasePublicKey } from '../config.js';

const form = document.querySelector('#admission-form');
const status = document.querySelector('#admission-status');
const submit = form.querySelector('button[type="submit"]');
const stage = form.elements.stage;
const requestedStage = new URLSearchParams(location.search).get('stage');
const receipt = document.querySelector('#admission-receipt');
const reference = document.querySelector('#admission-reference');
const copyReference = document.querySelector('#copy-reference');
const tracking = document.querySelector('#tracking-form');
const trackingReference = tracking.elements.reference;
const trackingButton = tracking.querySelector('button');
const trackingStatus = document.querySelector('#tracking-status');
const configured = Boolean(supabaseUrl && supabasePublicKey);
if (Array.from(stage.options).some((option) => option.value === requestedStage)) {
  stage.value = requestedStage;
}

let attempt;
submit.disabled = !configured;
trackingButton.disabled = !configured;
if (submit.disabled) status.textContent = 'الإرسال غير متاح حاليًا. يمكنك التواصل مع المركز مباشرة.';

function admissionRpc(name, payload) {
  return fetch(new URL('/rest/v1/rpc/' + name, supabaseUrl), {
    method: 'POST',
    headers: { apikey: supabasePublicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
}

copyReference.hidden = !navigator.clipboard;
copyReference.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(reference.value);
    copyReference.textContent = 'تم نسخ الرقم';
  } catch {
    reference.select();
  }
});

trackingReference.addEventListener('input', () => {
  trackingReference.setCustomValidity('');
  trackingStatus.textContent = '';
});

tracking.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (trackingButton.disabled) return;
  const value = trackingReference.value.trim();
  const valid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
  trackingReference.setCustomValidity(valid ? '' : 'أدخل الرقم المرجعي كاملًا كما ظهر بعد التسجيل.');
  if (!tracking.reportValidity()) return;

  trackingButton.disabled = trackingReference.readOnly = true;
  trackingStatus.textContent = 'جارٍ التحقق من الحالة…';
  try {
    const response = await admissionRpc('get_admission_status', { request_reference: value });
    if (!response.ok) throw new Error('Tracking request failed');
    const result = await response.json();
    const labels = { pending: 'طلبك قيد المراجعة.', accepted: 'تم قبول طلبك.', rejected: 'تم رفض طلبك.' };
    trackingStatus.textContent = labels[result] ?? 'لم نجد طلبًا بهذا الرقم المرجعي.';
  } catch {
    trackingStatus.textContent = 'تعذر التحقق من الحالة الآن. حاول مجددًا.';
  } finally {
    trackingButton.disabled = trackingReference.readOnly = false;
  }
});

form.addEventListener('input', (event) => {
  if (event.target instanceof HTMLInputElement) event.target.setCustomValidity('');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submit.disabled) return;

  const fields = form.elements;
  const student = fields.student_name.value.trim();
  const guardian = fields.guardian_name.value.trim();
  const phone = fields.phone.value
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace(/[\s().-]/g, '')
    .replace(/^00/, '+');

  fields.student_name.setCustomValidity(student.length < 2 ? 'أدخل اسم الطالب.' : '');
  fields.guardian_name.setCustomValidity(guardian.length < 2 ? 'أدخل اسم ولي الأمر.' : '');
  fields.phone.setCustomValidity(/^\+?[0-9]{7,15}$/.test(phone) ? '' : 'أدخل رقم هاتف صحيحًا.');
  if (!form.reportValidity()) return;

  const payload = {
    student, guardian, guardian_phone: phone, requested_stage: stage.value,
    request_notes: fields.notes.value.trim(),
  };
  const fingerprint = JSON.stringify(payload);
  if (attempt?.fingerprint !== fingerprint) {
    attempt = { fingerprint, id: crypto.randomUUID() };
  }

  const controls = Array.from(form.elements);
  controls.forEach((control) => { control.disabled = true; });
  status.textContent = 'جارٍ إرسال الطلب…';
  try {
    const response = await admissionRpc('submit_admission_request', { request_id: attempt.id, ...payload });
    if (!response.ok) throw new Error('Admission request failed');
    form.reset();
    form.hidden = true;
    status.className = 'admission-success';
    status.textContent = 'تم حفظ طلبك. سيتواصل معك فريق القبول لمتابعته.';
    reference.value = trackingReference.value = attempt.id;
    receipt.hidden = false;
    status.focus();
  } catch {
    status.textContent = 'تعذر تأكيد وصول الطلب. حاول الإرسال مجددًا أو تواصل مع المركز.';
  } finally {
    controls.forEach((control) => { control.disabled = false; });
  }
});
