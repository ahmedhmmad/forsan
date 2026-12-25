# طلبات إجازة المعلمين: خطة التنفيذ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** يقدّم المعلم طلب إجازة أو إذن حصص من الموقع، ويبتّ فيه المدير، ويظهر الموافق عليه في كشف حضور العاملين.

**Architecture:** جدول `leave_requests` في ملف SQL جديد (22)، والكتابة كلها عبر دوال في الملف 17 مع سياسة القراءة والصلاحيتين. الواجهة في `js/leave.js`. الكشف يقرأ الطلبات الموافق عليها وقت العرض ولا ينسخها.

**Tech Stack:** JavaScript بلا بناء (ES5 في `js/`)، Supabase (Postgres RLS)، `node:test`، وPGlite خارج المشروع.

**Spec:** `docs/superpowers/specs/2026-12-25-staff-leave-requests-design.md`

**يُنفَّذ قبلها:** `docs/superpowers/plans/2026-12-25-staff-attendance.md` كاملة (الملف 21، و`js/staff-attendance.js`، و`staff_attendance_save`). تحقق من وجودها قبل البدء.

## Global Constraints

- **ممنوع تفريغ القاعدة أو حذف جداولها، وممنوع تشغيل `00_reset.sql`.** الملف 22 إضافة فقط ويمكن إعادة تشغيله.
- الأنواع: `days` أيام كاملة، `periods` إذن لحصص (1 إلى 9) في يوم واحد. السبب مطلوب (حتى 500 حرف). لا أنواع إجازات ولا رصيد.
- الحالات: `pending`، `approved`، `rejected` (بسبب مكتوب)، `cancelled`. لا تعديل ولا حذف.
- الماضي حتى 30 يومًا (توقيت القاهرة). الخميس والجمعة لا تُحسب، ولا يُقبل طلب ليس فيه يوم دوام.
- `leave.own` «طلب إجازة لنفسه» بلا متطلبات، للمعلم. `leave.approve` «البتّ في طلبات الإجازة» تستلزم `staff.view`، للمدير.
- لا يقرر أحد في طلبه هو إلا المدير العام.
- أوقات الحصص: الحصة `p` من `(7+p):00` إلى `(7+p):45`.
- لا رسائل واتساب ولا تنبيهات خارج الموقع.
- لا commit ولا نشر إلا بطلب المستخدم.
- غيّر `APP_BUILD` في `index.html` مع تعديلات الواجهة.

## Review Focus

1. حساب بلا `staff_id` أو سجله «غير نشط»: رسالة عربية واضحة لا خطأ خام (Task 1 و3).
2. ضغطتان متتاليتان على «إرسال»، أو طلبان من جهازين: لا يُقبل المتعارض (Task 1).
3. 22 لم يُشغَّل، أو لم يُعَد تشغيل 17: يظهر ما يجب تشغيله، ويبقى حفظ دوام العاملين يعمل (Task 1 و5).
4. موافقة على يوم مضى وسُجّل فيه «حاضر»: يبقى حاضرًا (Task 2).
5. إجازة تمتد عبر الخميس والجمعة: لا يُعدّان (Task 2).

---

### Task 1: قاعدة البيانات والصلاحيات

**Files:**
- Create: `supabase/22_leave_requests.sql`
- Modify: `supabase/17_permissions.sql` (القائمة، المجموعتان، السياسة، الدوال، `staff_attendance_save`)
- Modify: `js/permissions.js` (`CATALOG` و`PERM_DEFAULTS`)
- Modify: `supabase/README.md`
- Test: `<scratchpad>/leave-sql/test.mjs` (خارج المشروع، مع `@electric-sql/pglite` والـstubs كما في Task 1 من خطة دوام العاملين)

**Interfaces:**
- Consumes: `staff_attendance_save(p_day date, p_rows jsonb, p_roll jsonb)` و`my_display_name()`.
- Produces:
  - `public.leave_requests(id uuid pk default gen_random_uuid(), staff_id text → staff, kind text, from_day date, to_day date, periods int[] default '{}', reason text, status text default 'pending', decision_note text default '', created_by text default '', created_at timestamptz default now(), decided_by text default '', decided_at timestamptz)`. القيود: `to_day >= from_day`، و`to_day - from_day <= 366`؛ `periods` ⇒ `from_day = to_day` ومصفوفة غير فارغة ضمن `1..9`؛ `days` ⇒ `periods = '{}'`.
  - `my_staff_id() returns text`: `profiles.staff_id` للحساب الحالي إن كان مفعّلًا وسجله «نشط»، وإلا `null`.
  - `leave_request(p_kind text, p_from date, p_to date, p_periods int[], p_reason text) returns uuid`
  - `leave_decide(p_id uuid, p_approve boolean, p_note text) returns void`
  - `leave_cancel(p_id uuid) returns void`

- [ ] **Step 1: اختبار فاشل.** يشغّل `01`→`19` ثم `21` و`22` ثم `17`، ثم `22` و`17` مرة ثانية. حسابات: مدير عام، مدير، سكرتارية، معلمان `t1` و`t2` مربوطان بعاملين. `d` أول يوم دوام بعد اليوم.

```js
const id = await as('t1', req('days', d, d, [], 'ظرف عائلي'));
await rejects(as('t1', req('days', d, d, [], 'مكرر')), /يتعارض/);
await rejects(as('t1', req('periods', d, d, [3], 'x')), /يتعارض/);
const p = await as('t2', req('periods', d, d, [3, 4], 'موعد'));
await rejects(as('t2', req('periods', d, d, [4], 'x')), /يتعارض/);
await as('t2', req('periods', d, d, [5], 'x'));                       // حصة أخرى تُقبل
await rejects(as('t1', req('days', today_minus(31), today_minus(31), [], 'x')), /30 يومًا/);
await rejects(as('t1', req('days', thursday, friday, [], 'x')), /يوم دوام/);
await rejects(as('t1', req('periods', d2, d2, [10], 'x')), /الحصص/);
await rejects(as('t1', req('days', d2, d2, [], '  ')), /السبب/);
await rejects(as('unlinked_teacher', req('days', d2, d2, [], 'x')), /غير مربوط/);
eq((await as('t2', select())).every(r => r.staff_id === 's2'), true);
eq((await as('registrar', select())).length, 0);                      // المنتظر لا يراه
await rejects(as('t1', decide(p, true, '')), /insufficient_privilege|permission/);
await rejects(as('manager', decide(id, false, ' ')), /سبب الرفض/);
await as('manager', decide(id, true, ''));
eq((await as('registrar', select())).length, 1);                      // الموافق عليه يراه
await rejects(as('manager', decide(id, false, 'x')), /بُتّ/);
await rejects(as('t1', `select leave_cancel('${id}')`), /insufficient_privilege|permission|المدير/);
await as('manager', `select leave_cancel('${id}')`);
await as('t1', req('days', d, d, [], 'بعد الإلغاء'));                 // الملغى لا يتعارض
await rejects(as('t1', `insert into leave_requests(staff_id,kind,from_day,to_day,reason) values ('s1','days','${d}','${d}','x')`), /permission denied/);
```
ثم: مدير له `staff_id` و`leave.own` يقدّم طلبًا ولا يستطيع البتّ فيه (`/طلبك/`)، والمدير العام يستطيع. وموافقة على `days` ليوم `d` ثم `staff_attendance_save(d, [], roll)` ← سجل صاحبها `absent` والبقية `present`. وقاعدة ثانية بـ`01`→`19` و`21` و`17` بلا 22 ← `staff_attendance_save` تعمل. و`backup_dump()` تحوي `leave_requests`. وإزالة `leave.own` من مجموعة المعلم ثم إعادة `22` و`17` ← لا تعود.

- [ ] **Step 2:** `node <scratchpad>/leave-sql/test.mjs` ← يفشل: الملف 22 غير موجود.

- [ ] **Step 3: `22_leave_requests.sql`** على نمط `21`: داخل `begin/commit`، يتوقف برسالة عربية إن لم يوجد `public.staff_attendance`. عند إنشاء الجدول أول مرة فقط: `leave.own` لمجموعة `teacher` و`leave.approve` لمجموعة `manager`. ثم فهرس `(staff_id, from_day, to_day)`، وRLS، و`revoke all from anon, authenticated`، و`grant select to authenticated`. رأس الملف: **ثم أعد تشغيل `17_permissions.sql`.**

- [ ] **Step 4: `17_permissions.sql`.**
  - `perm_catalog()`: المفتاحان بأول رقمي ترتيب غير مستعملين، وأضفهما لسطري `teacher` و`manager` في `insert into public.user_groups`.
  - `my_staff_id()`: `security definer`.
  - سياسة `leave_requests_read` داخل `do` مشروط بوجود الجدول: `(has_perm('leave.own') and staff_id = my_staff_id()) or has_perm('leave.approve') or (status = 'approved' and has_perm('staff.att_view'))`.
  - `leave_request`: تتطلب `leave.own`؛ `my_staff_id()` وإلا «حسابك غير مربوط بسجل عامل نشط. راجع الإدارة.»؛ `pg_advisory_xact_lock(hashtext(staff_id))` قبل فحص التعارض. الرسائل: «اكتب السبب»، «لا يُقبل طلب لتاريخ أقدم من 30 يومًا»، «لا يوجد يوم دوام في هذه المدة»، «اختر الحصص من 1 إلى 9»، «يتعارض مع طلب آخر لك (منتظر أو موافق عليه)». التعارض: طلب `pending` أو `approved` تتقاطع أيامه، وأحدهما `days` أو `periods && periods`. الحصص تُحفظ مرتبة بلا تكرار، و`from_day` لا يتجاوز اليوم + 366.
  - `leave_decide`: تتطلب `leave.approve`؛ الطلب `pending` (`for update`) وإلا «بُتّ في هذا الطلب أو أُلغي. حدّث الصفحة.»؛ «لا تبتّ في طلبك أنت» لغير المدير العام؛ «اكتب سبب الرفض».
  - `leave_cancel`: صاحب الطلب و`leave.own` للمنتظر؛ `leave.approve` للموافق عليه (وليس طلبه، إلا المدير العام)؛ غير ذلك «إلغاء الطلب الموافق عليه للمدير» أو `insufficient_privilege`.
  - `staff_attendance_save`: قبل إدراج «حاضر» لمن في `p_roll`، وداخل `if to_regclass('public.leave_requests') is not null`: من له طلب `days` موافق عليه يغطي `p_day` (وليس خميسًا أو جمعة) يُدرج `absent` بـ`on conflict do nothing`.
  - `revoke ... from public, anon` و`grant execute ... to authenticated` للدوال الأربع.

- [ ] **Step 5:** `js/permissions.js`: قسم «الإجازات» بالمفتاحين واسميهما، وفي `PERM_DEFAULTS` للمعلم والمدير. `supabase/README.md`: بند 22 «بعد 21، ثم أعد تشغيل 17».

- [ ] **Step 6:** `node <scratchpad>/leave-sql/test.mjs` ← ينجح. أعد اختبار SQL لدوام العاملين ← ينجح.

### Task 2: المنطق

**Files:**
- Create: `js/leave.js`
- Create: `tools/test-leave.mjs`

**Interfaces:**
- Consumes: `FG.AFF.isOff(day)`, `FG.AFF.addDays(day, k)`.
- Produces (في `FG.LEAVE`، بلا DOM عند التحميل؛ `requests` صفوف `leave_requests`):
  - `periodTime(p) → 'H:00–H:45'`
  - `note(periods) → string`
  - `onDay(requests, staffId, day) → { full: request | null, periods: [int] }`: الموافق عليها فقط؛ لا شيء في العطلة.
  - `apply(rows, requests, days, today) → rows`: نسخة من سجلات الدوام فيها أثر `days`، لا تغيّر المدخل.

- [ ] **Step 1: اختبار فاشل** على نمط `tools/test-staff-messages.mjs`:

```js
const addDays = (d, k) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
const FG = { esc: String, AFF: { addDays, isOff: (d) => [4, 5].includes(new Date(d + 'T00:00:00Z').getUTCDay()) }, S: {} };
const R = [
  { staff_id: 't', kind: 'days', status: 'approved', from_day: '2026-12-23', to_day: '2026-12-27', periods: [], reason: 'سفر' },
  { staff_id: 'm', kind: 'periods', status: 'approved', from_day: '2026-12-23', to_day: '2026-12-23', periods: [3, 4] },
  { staff_id: 'p', kind: 'days', status: 'pending', from_day: '2026-12-23', to_day: '2026-12-23', periods: [] },
];
const days = ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'];
assert.equal(L.periodTime(1), '8:00–8:45');
assert.equal(L.periodTime(9), '16:00–16:45');
assert.equal(L.note([3]), 'إذن: الحصة 3');
assert.equal(L.note([3, 4]), 'إذن: الحصتان 3 و4');
assert.equal(L.note([2, 3, 4]), 'إذن: الحصص 2 و3 و4');
assert.equal(L.onDay(R, 't', '2026-12-24').full, null);
assert.deepEqual(plain(L.onDay(R, 'm', '2026-12-23').periods), [3, 4]);
assert.equal(L.onDay(R, 'p', '2026-12-23').full, null);
const got = (rows) => plain(L.apply(rows, R, days, '2026-12-26').map((x) => [x.staff_id, x.day, x.status]).sort());
assert.deepEqual(got([]), [['t', '2026-12-23', 'leave'], ['t', '2026-12-26', 'leave']]);       // القادم والعطلة لا يُعدّان
assert.deepEqual(got([{ staff_id: 't', day: '2026-12-23', status: 'present' }, { staff_id: 't', day: '2026-12-26', status: 'absent' }]),
  [['t', '2026-12-23', 'present'], ['t', '2026-12-26', 'leave']]);
```

- [ ] **Step 2:** `node --test tools/test-leave.mjs` ← يفشل: الملف غير موجود.
- [ ] **Step 3:** اكتب الدوال الأربع.
- [ ] **Step 4:** أعد الأمر ← ينجح.

### Task 3: شاشة «إجازاتي»

**Files:**
- Modify: `js/leave.js`
- Modify: `js/core.js` (`NAV` بعد `myeval`: `['myleave', 'إجازاتي', …]`؛ `ACCESS.myleave = ['leave.own']`؛ `shown('myleave')` = للحساب `staff_id`)
- Modify: `js/home.js` (`teacherHome`)
- Modify: `index.html` (`'leave'` بعد `'affairs-data'` في قائمة الملفات، و`APP_BUILD`)

**Interfaces:**
- Consumes: دوال Task 1 وTask 2.
- Produces: المسار `#/myleave`؛ و`L.message(e) → string` (خطأ قاعدة غير مجهّزة: «طلبات الإجازة لم تُجهَّز في قاعدة البيانات بعد: شغّل supabase/22_leave_requests.sql ثم أعد تشغيل 17_permissions.sql.»، وغيره `FG.AFF.message`)؛ و`L.row(request) → { when, what, state }` نصوص العرض.

- [ ] **Step 1:** `F.register('myleave', …)`: نموذج بخيارين «أيام كاملة» (من، إلى) و«إذن لحصص» (اليوم، تسعة مربعات بأوقاتها)، وحقل السبب، وزر «إرسال» يتعطل أثناء الإرسال. حد التاريخ الأدنى اليوم − 30. رسالة الخطأ من القاعدة تظهر فوق النموذج ويبقى ما كُتب. وضع محلي: «تحتاج هذه الصفحة الربط بـ Supabase.»
- [ ] **Step 2:** «طلباتي»: طلبات `staff_id` الحالي، الأحدث أولًا: المدة أو اليوم والحصص، والسبب، ووسم الحالة («بانتظار المدير»، «موافق عليه»، «مرفوض» مع سببه، «ملغى»)، و«إلغاء» بتأكيد للمنتظر وحده.
- [ ] **Step 3:** في `teacherHome` زر «طلب إجازة» عند `F.can('myleave') && F.shown('myleave')`.
- [ ] **Step 4:** `node --check js/leave.js js/core.js js/home.js` (كل ملف وحده) واختبار Task 2.

### Task 4: البتّ في الطلبات

**Files:**
- Modify: `js/leave.js`
- Modify: `js/staff.js` (تبويب «طلبات الإجازة» بعد «الحضور والغياب»، لمن `on && F.has('leave.approve')`)
- Modify: `js/home.js` (رئيسية غير المعلم)
- Modify: `index.html` (`APP_BUILD`)

**Interfaces:**
- Produces: `L.adminTab(box) → Promise`؛ `L.pending() → Promise<number>`؛ المسار `#/staff?tab=leave`.

- [ ] **Step 1:** التبويب: المنتظرة أولًا (الاسم من `F.S.data.staffById`، المدة أو الحصص، السبب، تاريخ التقديم) بزرّي «موافقة» و«رفض»؛ الرفض يطلب السبب، والإلغاء عنه لا يفعل شيئًا. ثم السابقة، مع «إلغاء» بتأكيد للموافق عليها. طلب المستخدم نفسه بلا أزرار (إلا المدير العام). بعد كل إجراء يُعاد التحميل، وعند الخطأ تظهر رسالته.
- [ ] **Step 2:** العدد المنتظر على عنوان التبويب، وفي الرئيسية بطاقة «طلب إجازة بانتظارك» تفتح التبويب لمن له `leave.approve`، وتختفي عند الصفر أو الخطأ.
- [ ] **Step 3:** `node --check js/leave.js js/staff.js js/home.js` (كل ملف وحده).

### Task 5: الأثر في كشف حضور العاملين

**Files:**
- Modify: `js/staff-attendance.js`
- Modify: `index.html` (`APP_BUILD`)

**Interfaces:**
- Consumes: `L.onDay`, `L.apply`, `L.note`؛ و`FG.SATT.start`, `tally`.
- Produces: تحميل الطلبات الموافق عليها المتقاطعة مع المدة (`status = 'approved'`, `from_day <= to`, `to_day >= from`). إن فشل لغياب الجدول تُعدّ القائمة فارغة.

- [ ] **Step 1: الكشف اليومي.** صاحب إجازة يوم كامل: وسم «إجازة موافق عليها» وسببها؛ خيار `absent` يُعرض باسم «إجازة»، ويُخفى خيار `leave` اليدوي ما لم يكن هو المحفوظ؛ وفي يوم غير مسجَّل تكون بدايته `absent` (كي لا يُرسل ضمن التغييرات فيسجّله الخادم). وفي يوم مسجَّل لا سجل له فيه يبقى بلا علامة كغيره. صاحب إذن الحصص: سطر `L.note(...)` تحت اسمه. العدّاد يحسب `absent` صاحب الإجازة «إجازة».
- [ ] **Step 2: الشهر والتقرير.** مرّر السجلات عبر `L.apply(rows, requests, days, U.today())` قبل الرسم و`tally`. كشف الشهر يضيف أيام الدوام القادمة من الشهر التي فيها إجازة، ويعرض فيها «إ» دون إدخالها في المجاميع. التصدير يستعمل السجلات نفسها. زرا التصدير يعملان إن وُجدت سجلات أو إجازات.
- [ ] **Step 3:** يوم فيه إذن حصص: `L.note` في تلميح خانة الشهر وفي عمود الملاحظة بتصدير اليوم. لا أعمدة ولا مجاميع للأذونات.
- [ ] **Step 4:** `node --check js/staff-attendance.js`، و`node --test tools/test-leave.mjs tools/test-staff-attendance.mjs` ← ينجح.
- [ ] **Step 5: فحص في متصفح** بـ`playwright-core` وخادم Supabase وهمي متصل بـPGlite (خارج المشروع): المعلم يطلب يومين وإذن حصتين ← المدير يوافق ← يظهران في الكشف اليومي والشهر والتقرير ← المدير يلغي فيزول الأثر؛ المعلم لا يرى تبويب الطلبات؛ السكرتارية لا ترى المنتظر؛ عرض 390px لشاشة «إجازاتي». ما تعذّر تشغيله يُذكر صراحةً.

## بعد التنفيذ (بيد المستخدم)

في Supabase › SQL Editor، بعد تنزيل نسخة من «الإعدادات»: `21_staff_attendance.sql`، ثم `22_leave_requests.sql`، ثم أعد تشغيل `17_permissions.sql`. ومن ليس له حساب من المعلمين يُنشأ له من شاشة «العاملون».
