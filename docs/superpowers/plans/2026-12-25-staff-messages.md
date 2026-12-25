# رسائل العاملين: خطة التنفيذ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** إرسال رسائل واتساب للعاملين من تبويب «الرسائل».

**Architecture:** مسار `staff` داخل نافذة الإرسال وتبويب «رسالة جديدة» في `js/messages.js`، وإجراء جديد `send-staff` في دالة الإرسال يقرأ الأرقام بمفتاح الخدمة. لا تغيير في قاعدة البيانات: `service_role` يقرأ `staff` و`staff_details` من قبل.

**Tech Stack:** JavaScript بلا بناء (ES5 في `js/`)، Supabase Edge Function (Deno/TypeScript)، `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-25-staff-messages-design.md`

## Global Constraints

- **ممنوع تشغيل `00_reset.sql`.**
- النشطون فقط: `status === 'نشط'`.
- الخانات للعاملين: `الاسم`، `الاسم_الأول`، `التاريخ`، `المركز` فقط.
- الرقم: `staff_details.whatsapp`، وإن لم يصلح فـ`staff.phone`.
- الصلاحية: `affairs.messages`. ولأن هذه الصلاحية لا تستلزم `staff.view`، يظهر خيار العاملين لمن له الاثنتان، والدالة تفحصهما.
- رسالة لكل عامل (لا يُجمع من يشتركون في رقم)، و`student_ids` فارغة، و`kind = 'custom'` افتراضيًا.
- لا commit ولا نشر إلا بطلب المستخدم.

## Review Focus

1. قالب فيه `{الشعبة}` لا يظهر في قوالب العاملين، وكتابتها يدويًا تمنع الإرسال (Task 1).
2. رقم واتساب غير صالح مع جوال صالح يستعمل الجوال (Task 1).
3. الدالة المنشورة القديمة ترد «إجراء غير معروف»، فتظهر رسالة «أعد نشر الدالة» (Task 1).
4. عامل أُلغي تحديده ثم تغيّر فلتر الفئة: لا يدخل في الإرسال من ليس ظاهرًا (Task 1).
5. عاملان على رقم واحد تصل كلًّا منهما رسالته باسمه (Task 1).

---

### Task 1: الواجهة

**Files:**
- Modify: `js/messages.js`
- Create: `tools/test-staff-messages.mjs`
- Modify: `index.html:11` (رفع `APP_BUILD` إلى `2026-12-25.1`)

**Interfaces:**
- Produces:
  - `M.staffRecipients(staff, ids, whatsapp) → { list: [{ phone, kids: [person] }], none: [person] }`، و`whatsapp` كائن `{ staffId: رقم }`. مرتبة بالاسم.
  - `M.staffUnknown(text) → ['{…}']`
  - `M.staffIds(staff, category, off) → [id]`: النشطون في الفئة (`''` تعني الكل) عدا من `off[id]` صحيحة.
  - طلب الدالة: `call('send-staff', { batch_id, kind, title, text, staff_ids })`.

- [ ] **Step 1: اختبار فاشل** في `tools/test-staff-messages.mjs`: يحمّل `js/messages.js` بـ`node:vm` مع `FG` وهمي (`{ esc: String, AFF: {}, S: {} }`) ويأخذ `FG.MSG`.

```js
const staff = [
  { id: 'a', name: 'أحمد علي', category: 'معلمون', status: 'نشط', phone: '01012345678' },
  { id: 'b', name: 'بسمة حسن', category: 'الإدارة', status: 'نشط', phone: '01012345678' },
  { id: 'c', name: 'سعيد', category: 'معلمون', status: 'غير نشط', phone: '01099999999' },
  { id: 'd', name: 'منى', category: 'معلمون', status: 'نشط', phone: '' },
];
test('الواتساب أولًا ثم الجوال، ورسالة لكل عامل', () => {
  const r = M.staffRecipients(staff, ['a', 'b', 'c', 'd'], { a: '00970591234567', b: '123' });
  assert.deepEqual(r.list.map(x => [x.kids[0].id, x.phone]), [['a', '970591234567'], ['b', '201012345678']]);
  assert.deepEqual(r.none.map(x => x.id), ['d']);
});
test('خانات العاملين', () => {
  assert.deepEqual(M.staffUnknown('{الاسم} {الاسم الأول} {التاريخ} {المركز} {الشعبة}'), ['{الشعبة}']);
});
test('الاختيار يتبع الفئة والإلغاء', () => {
  assert.deepEqual(M.staffIds(staff, 'معلمون', { d: true }), ['a']);
  assert.deepEqual(M.staffIds(staff, '', {}), ['a', 'b', 'd']);
});
```
(تُقارن المصفوفات القادمة من الـvm بعد `JSON.parse(JSON.stringify(x))`.)

- [ ] **Step 2:** `node --test tools/test-staff-messages.mjs` ← يفشل: `M.staffRecipients is not a function`.
- [ ] **Step 3:** اكتب الدوال الثلاث وصدّرها، ثم أعد الأمر ← تنجح الثلاثة.
- [ ] **Step 4: تبويب «رسالة جديدة»** (`sendView`): زر `data-mode="staff"` بنص «العاملون» يظهر إذا `F.has('staff.view')`. فيه: قائمة «الفئة» (الكل، الإدارة، معلمون)، وزرا تحديد الكل وإلغاء التحديد، ومربعات `.af-check` بأسماء النشطين في الفئة (محددة افتراضيًا). يُحفظ في `draft.staffCategory` و`draft.staffOff`. في هذا الوضع:
  - يُخفى «الإخوة على رقم واحد» وزر خانة «الشعبة».
  - القوالب: ما ليس في نصه خانة من `M.staffUnknown` من القوالب الحرة. ويُعاد بناء القائمة عند تبديل الوضع.
  - العدّاد: «العاملون: N · الرسائل: M · بلا رقم صالح: K».
  - «مراجعة وإرسال» يستدعي `open({ to: 'staff', ids, text, title, kind: 'custom' })`، والعنوان الافتراضي «رسالة للعاملين».
- [ ] **Step 5: نافذة الإرسال** (`open` و`dialog`) عند `o.to === 'staff'`:
  - بدل `U.fresh`: إن كان `F.has('staff.private')` تُقرأ `staff_details` (`staff_id,whatsapp`) بـ`U.all` مرتبة بـ`staff_id`، وإلا `{}`.
  - المستلمون من `M.staffRecipients`، والفحص بـ`M.staffUnknown` مع فحوص الفراغ والطول.
  - العنوان «رسالة للعاملين»، و«كما تصل إلى <الاسم>»، و«بلا رقم صالح (N)».
  - الإرسال بـ`send-staff`، وإن ردّت «إجراء غير معروف» يظهر: «أعد نشر الدالة send-whatsapp في Supabase بنسختها الجديدة».
  - سجل «فُتحت»: `student_ids: []` و`external_id` = معرّف العامل.
- [ ] **Step 6: الأرشيف:** عنوان العمود «المستلم»، وتلميح البحث «اسم المستلم أو عنوان الرسالة».
- [ ] **Step 7:** `node --check js/messages.js` والاختبار ← بلا أخطاء.

### Task 2: دالة الإرسال والتوثيق

**Files:**
- Modify: `supabase/functions/send-whatsapp/index.ts`
- Modify: `supabase/README.md:34-36`، و`js/permissions.js:21` (النص: «رسائل واتساب لأولياء الأمور والعاملين (إرسال وأرشيف وقوالب)»)

**Interfaces:**
- Consumes: طلب `send-staff` من Task 1.
- Produces: الرد نفسه الذي يعيده `sendBatch`.

- [ ] **Step 1:** أضف `staffMessages(ctx: Ctx, ids: string[], text: string): Promise<{ msgs: Msg[]; noPhone: Msg[] }>`: يقرأ بـ`ctx.admin` من `staff` (`id,name,phone`، `status = 'نشط'`) ومن `staff_details` (`staff_id,whatsapp`) على دفعات 200. الرقم `intl(whatsapp) || intl(phone)`، و`externalId` = معرّف العامل، و`studentIds: []`، والخانات الأربع فقط.
- [ ] **Step 2:** إجراء `send-staff` بعد فحص `affairs.messages`: يفحص `has_perm('staff.view')` بعميل المستخدم (403 إن لم يملكها)، وقيود `send` نفسها على `batch_id` و`text` و`staff_ids` (1 إلى 3000)، ثم `sendBatch(ctx, 'fg-' + batchId, …)`.
- [ ] **Step 3:** حدّث تعليق رأس الملف، وقسم README (يشمل «أعد نشر الدالة»)، ونص الصلاحية.
- [ ] **Step 4:** التحقق: `npx --yes deno check supabase/functions/send-whatsapp/index.ts` ← بلا أخطاء. وإن تعذّر تشغيل deno يُذكر ذلك صراحةً.
- [ ] **Step 5 (بعد النشر، بيد المستخدم):** رسالة لعامل واحد (نفسه) ← تصل، وتظهر في الأرشيف باسمه.
