# حضور وغياب العاملين: خطة التنفيذ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** تبويب «الحضور والغياب» في شاشة «العاملون»: كشف يومي، وكشف شهر، وتقرير، مع PDF وExcel.

**Architecture:** جدول `staff_attendance` في ملف SQL جديد (21)، والكتابة عبر دالتين في الملف 17 مع سياسة القراءة والصلاحيتين. الواجهة في ملف جديد `js/staff-attendance.js` يعيد استعمال أدوات `F.AFF` (الأيام، الطباعة، التعديلات غير المحفوظة) و`F.exportXlsx`.

**Tech Stack:** JavaScript بلا بناء (ES5 في `js/`)، Supabase (Postgres RLS)، `node:test`، وPGlite خارج المشروع.

**Spec:** `docs/superpowers/specs/2026-12-25-staff-attendance-design.md`

## Global Constraints

- **ممنوع تفريغ القاعدة أو حذف جداولها، وممنوع تشغيل `00_reset.sql`.** الملف 21 إضافة فقط ويمكن إعادة تشغيله.
- العلامات: `present` حاضر، `absent` غائب، `excused` مأذون، `leave` إجازة. وقتا الوصول والمغادرة للحاضر فقط.
- الصلاحيتان: `staff.att_view` «الاطلاع على دوام العاملين» (تستلزم `staff.view`)، و`staff.attendance` «تسجيل دوام العاملين» (تستلزم `staff.view staff.att_view`). المدير: الأولى. السكرتارية: الاثنتان.
- إلغاء يوم كامل: المدير العام وحده.
- لا يُسجَّل يوم لم يأتِ (توقيت القاهرة). الخميس والجمعة عطلة (`U.isOff`).
- لا يُصدَّر إلا المحفوظ.
- لا commit ولا نشر إلا بطلب المستخدم.
- التصميم التالي (طلبات الإجازة، رقم 22) خارج هذه الخطة.

## Review Focus

1. الملف 21 شُغّل ولم يُعَد تشغيل 17: يظهر «شغّل 21 ثم 17» لا رسالة إنجليزية (Task 3).
2. شخصان فتحا اليوم نفسه قبل تسجيله: حفظ الثاني لا يعيد من علّمه الأول غائبًا إلى حاضر (Task 1).
3. من كُتب له وقت وصول ثم عُلّم غائبًا: لا يبقى الوقت (Task 1 و2).
4. يوم سابق فيه سجل لمن صار «غير نشط»: يظهر للقراءة ويدخل في الشهر والتقرير (Task 3 و4).
5. تصدير يوم لم يُسجَّل أو فيه تعديلات: لا يخرج كشف يبدو محفوظًا (Task 3).

---

### Task 1: قاعدة البيانات والصلاحيات

**Files:**
- Create: `supabase/21_staff_attendance.sql`
- Modify: `supabase/17_permissions.sql` (القائمة، المجموعتان، السياسة، الدالتان)
- Modify: `js/permissions.js` (`CATALOG` قسم «العاملون»، و`PERM_DEFAULTS`)
- Modify: `supabase/README.md`
- Test: `<scratchpad>/satt-sql/test.mjs` (خارج المشروع، مع `npm i @electric-sql/pglite` في المجلد نفسه)

**Interfaces:**
- Produces:
  - جدول `public.staff_attendance(staff_id text → staff, day date, status text, arrive_time time, leave_time time, note text default '', recorded_by text default '', updated_at timestamptz default now(), primary key (staff_id, day))`، وقيد: غير `present` ⇒ الوقتان `null`.
  - `staff_attendance_save(p_day date, p_rows jsonb, p_roll jsonb default '[]') returns int` (عدد سجلات اليوم). `p_rows`: `[{ id, status, arrive, leave, note }]`، الوقت `"HH:MM"` أو `""`.
  - `staff_attendance_clear(p_day date) returns int`.

- [ ] **Step 1: اختبار فاشل.** يحمّل stubs لـSupabase (أدوار `anon` و`authenticated` و`service_role`، وschema `auth` فيه `users` و`uid()` تقرأ `current_setting('test.uid')`)، ثم الملفات `01`→`19` ثم `21` ثم `17` من جديد، ثم `21` و`17` مرة أخرى. ينشئ حسابًا لكل من المدير العام والمدير والسكرتارية والمعلم، وثلاثة عاملين `a`,`b`,`c`. ينفّذ كل طلب بـ`set role authenticated`. الحالات:

```js
await as('registrar', save(today, [{ id: 'a', status: 'absent', arrive: '09:00', leave: '', note: 'مرض' }], ['a','b','c']));   // → 3
eq(row('a'), { status: 'absent', arrive_time: null, note: 'مرض' });
eq(row('b').status, 'present');
await as('registrar', save(today, [{ id: 'b', status: 'present', arrive: '08:20', leave: '', note: '' }], ['a','b','c']));
eq(row('a').status, 'absent');                       // الحفظ الثاني لا يمس a
eq(row('b').arrive_time, '08:20:00');
await rejects(as('manager', save(today, [], [])), /insufficient_privilege|permission/);
eq((await as('manager', select())).length, 3);
eq((await as('teacher', select())).length, 0);
await rejects(as('registrar', `insert into staff_attendance(staff_id, day, status) values ('a', '2020-01-01', 'present')`), /permission denied/);
await rejects(as('registrar', save(tomorrow, [], ['a'])), /لم يأتِ/);
await rejects(as('registrar', save(today, [{ id: 'zz', status: 'present' }], [])), /تغيّرت قائمة العاملين/);
await rejects(as('registrar', `select staff_attendance_clear('${today}')`), /insufficient_privilege|permission/);
eq(await as('superadmin', `select staff_attendance_clear('${today}')`), 3);
```
ثم: إزالة `staff.att_view` من مجموعة المدير، وإعادة تشغيل `21` و`17` ← لا تعود. وعلى قاعدة ثانية: `01`→`17` ثم `21` ثم `17` ← السكرتارية تحفظ (منح المجموعتين يعمل على قاعدة قائمة). و`backup_dump()` تحوي `staff_attendance`.

- [ ] **Step 2:** `node <scratchpad>/satt-sql/test.mjs` ← يفشل: الملف 21 غير موجود.

- [ ] **Step 3: `21_staff_attendance.sql`.** داخل `begin/commit`: يتوقف برسالة عربية إن لم يوجد `public.staff`. إن لم يكن الجدول موجودًا: ينشئه، ثم إن وُجد `user_groups` يضيف `staff.att_view` إلى `manager`، و`staff.att_view` و`staff.attendance` إلى `registrar` بلا تكرار (بهذا يقع المنح مرة واحدة). بعدها دائمًا: فهرس على `day`، وRLS، و`revoke all from anon, authenticated`، و`grant select to authenticated`. رأس الملف يقول: **شغّله ثم أعد تشغيل `17_permissions.sql`.**

- [ ] **Step 4: `17_permissions.sql`.**
  - `perm_catalog()`: المفتاحان بأول رقمي ترتيب غير مستعملين (26 و27 ما لم يأخذهما تصميم آخر).
  - سطرا `manager` و`registrar` في `insert into public.user_groups`: أضف المفاتيح (للقاعدة الجديدة).
  - سياسة `staff_attendance_read` للقراءة بـ`has_perm('staff.att_view')`، داخل `do` مشروط بـ`to_regclass('public.staff_attendance') is not null`.
  - `staff_attendance_save` (`security definer`، على نمط `attendance_save`): صلاحية `staff.attendance`؛ اليوم ليس `null` ولا بعد اليوم («لا يُسجَّل الحضور ليوم لم يأتِ بعد»)؛ كل `id` في `p_rows` عامل `status = 'نشط'` و`start_date` فارغ أو `<= p_day` («تغيّرت قائمة العاملين بعد أن فتحتها. حدّث الصفحة ثم أعد المحاولة.»). كل سطر يُدرج أو يُستبدل كاملًا، والوقتان يصيران `null` لغير الحاضر، و`recorded_by = my_display_name()`. وإن لم يكن لليوم أي سجل قبل الحفظ: من في `p_roll` من النشطين المستحقين ولا سطر له يُسجَّل حاضرًا (`on conflict do nothing`).
  - `staff_attendance_clear`: `my_role() = 'superadmin'` وإلا `insufficient_privilege`.
  - `revoke ... from public, anon` و`grant execute ... to authenticated` للدالتين.

- [ ] **Step 5: `js/permissions.js`** المفتاحان بالاسمين و`needs` كما في Global Constraints، وفي `PERM_DEFAULTS` للمدير والسكرتارية. **`supabase/README.md`:** بند 21 «بعد 17، ثم أعد تشغيل 17».

- [ ] **Step 6:** `node <scratchpad>/satt-sql/test.mjs` ← كل الحالات تنجح. `node --check js/permissions.js`.

### Task 2: منطق الكشف

**Files:**
- Create: `js/staff-attendance.js`
- Create: `tools/test-staff-attendance.mjs`

**Interfaces:**
- Produces (في `FG.SATT`، بلا DOM عند التحميل):
  - `roll(staff, day) → [person]`: النشطون و`!p.start || p.start <= day`، «الإدارة» ثم «معلمون»، ثم بالاسم.
  - `entry(row) → { status, arrive, leave, note }` من سجل القاعدة، الوقت `HH:MM`.
  - `start(row, recorded) → entry | null`: من السجل إن وُجد؛ وإلا `null` في يوم مسجَّل، و`{ status: 'present', arrive: '', leave: '', note: '' }` في غيره.
  - `changes(roll, saved, cur, recorded) → [{ id, status, arrive, leave, note }]`: ما اختلف عن `start`. `saved` و`cur` كائنان بمعرّف العامل. غير الحاضر: `arrive` و`leave` فارغان.
  - `tally(rows) → { staffId: { present, absent, excused, leave, late, early, days: ['YYYY-MM-DD'] } }`: `late` من له `arrive_time`، و`early` من له `leave_time`، و`days` أيام الغياب مرتبة.

- [ ] **Step 1: اختبار فاشل**، على نمط `tools/test-staff-messages.mjs` مع `FG = { esc: String, AFF: {}, S: {} }`:

```js
const staff = [
  { id: 't', name: 'سعيد', category: 'معلمون', status: 'نشط', start: '' },
  { id: 'm', name: 'منى', category: 'الإدارة', status: 'نشط', start: '' },
  { id: 'n', name: 'نور', category: 'معلمون', status: 'نشط', start: '2026-12-20' },
  { id: 'x', name: 'خالد', category: 'معلمون', status: 'غير نشط', start: '' },
];
assert.deepEqual(plain(S.roll(staff, '2026-12-19').map((p) => p.id)), ['m', 't']);
assert.deepEqual(plain(S.roll(staff, '2026-12-20').map((p) => p.id)), ['m', 't', 'n']);
assert.equal(S.start(undefined, true), null);
assert.equal(S.start(undefined, false).status, 'present');
assert.deepEqual(plain(S.changes([staff[0]], {}, { t: { status: 'present', arrive: '', leave: '', note: '' } }, false)), []);
assert.deepEqual(plain(S.changes([staff[0]], {}, { t: { status: 'absent', arrive: '09:00', leave: '', note: ' مرض ' } }, false)),
  [{ id: 't', status: 'absent', arrive: '', leave: '', note: 'مرض' }]);
assert.deepEqual(plain(S.changes([staff[0]], {}, { t: null }, true)), []);
const T = plain(S.tally([
  { staff_id: 't', day: '2026-12-06', status: 'absent' }, { staff_id: 't', day: '2026-12-05', status: 'absent' },
  { staff_id: 't', day: '2026-12-07', status: 'present', arrive_time: '08:20:00', leave_time: '14:00:00' },
  { staff_id: 't', day: '2026-12-08', status: 'leave' }]));
assert.deepEqual(T.t, { present: 1, absent: 2, excused: 0, leave: 1, late: 1, early: 1, days: ['2026-12-05', '2026-12-06'] });
```

- [ ] **Step 2:** `node --test tools/test-staff-attendance.mjs` ← يفشل: الملف غير موجود.
- [ ] **Step 3:** اكتب الدوال الخمس.
- [ ] **Step 4:** أعد الأمر ← ينجح.

### Task 3: التبويب والكشف اليومي

**Files:**
- Modify: `js/staff.js:16-24` (التبويبات)
- Modify: `js/staff-attendance.js`
- Modify: `index.html` (`'staff-attendance'` بعد `'affairs-data'`، و`APP_BUILD`)
- Modify: `style.css` (بعد أنماط `.af-marks`)

**Interfaces:**
- Consumes: دوال Task 2، و`staff_attendance_save/clear` من Task 1، و`U = FG.AFF` (`all`, `ok`, `say`, `after`, `dirty`, `leave`, `next`, `printTable`, `today`, `isDay`, `isOff`, `addDays`, `dayName`, `fullDay`, `message`, `fail`, `stats`, `table`, `opt`, `time`)، و`F.exportXlsx`.
- Produces: `FG.SATT.tab(box, q)`؛ المسار `#/staff?tab=attendance&view=day|month|report` (`day` الافتراضي).

- [ ] **Step 1: `js/staff.js`.** التبويبات: «قائمة العاملين»، ثم «الحضور والغياب» لمن `on && F.has('staff.att_view')`، ثم «مربو الصفوف» لمن `acc`. يظهر الشريط إن زاد على واحد. `q.tab === 'attendance'` يُعالَج قبل سطر `st = ...` ويستدعي `F.SATT.tab`.
- [ ] **Step 2: `F.SATT.tab`.** رقائق: «الكشف اليومي»، «كشف الشهر»، «التقرير». عنصر `#af-say`، وحاوية `.af` ترسم العرض المطلوب وتضبط `U.dirty` وتعرض `U.next`، على نمط `js/affairs.js` (مع تجاهل نتيجة رسم تركه المستخدم). خطأ يطابق `staff_attendance` مع `does not exist|schema cache|PGRST20[25]|42P01|permission denied` لمدير عام: «دوام العاملين لم يُجهَّز في قاعدة البيانات بعد: شغّل supabase/21_staff_attendance.sql ثم أعد تشغيل 17_permissions.sql، ثم حدّث الصفحة.»
- [ ] **Step 3: الكشف اليومي**، على نمط `rollView` في `js/affairs-attendance.js`:
  - شريط اليوم (السابق، التاريخ بحد أقصى اليوم، التالي) يتخطى العطلة، وتنبيه إن كان اليوم عطلة. فلتر الفئة يُخفي السطور فقط؛ الحفظ يشمل الجميع.
  - لكل عامل: أربع علامات، ووقتا «وصول» و«مغادرة» (`type=time`) يظهران للحاضر، وملاحظة (300 حرف) تظهر دائمًا.
  - العنوان: «سجّلها: …» أو وسم «لم يُسجَّل». العدّاد: حاضر، غائب، مأذون، إجازة، تأخير، مغادرة.
  - الزر: «تسجيل دوام اليوم» أو «حفظ التعديلات»، ويرسل `changes(...)` و`p_roll`، ثم `U.after`.
  - «إلغاء تسجيل هذا اليوم» للمدير العام وحده، مع `confirm` يذكر عدد السجلات.
  - بلا `staff.attendance`: قراءة فقط، وإن لم يُسجَّل اليوم فلا سطور.
  - من له سجل في اليوم وليس في `roll`: سطر تحت الكشف باسمه وعلامته.
- [ ] **Step 4: التصدير:** زرا «PDF» و«Excel». الأعمدة: الاسم، الوظيفة، الحالة، الوصول، المغادرة، ملاحظة، لكل من له سجل (و«م» في PDF). مع فلتر الفئة يُصدَّر الظاهر وتُذكر الفئة تحت العنوان. اليوم غير المسجَّل: الزران معطَّلان. مع تعديلات: «احفظ التعديلات أولًا ثم صدّر.»
- [ ] **Step 5: `style.css`:** `.af-marks input:checked + .st-leave` بلون `var(--sky)`، وصنف `.sa-row` يتسع لوقتين، وعلى الجوال تحت الاسم.
- [ ] **Step 6:** `node --check js/staff.js js/staff-attendance.js` (كل ملف وحده) واختبار Task 2 ← بلا أخطاء.

### Task 4: كشف الشهر والتقرير

**Files:**
- Modify: `js/staff-attendance.js`، و`index.html` (`APP_BUILD`)

**Interfaces:**
- Consumes: `tally`, `roll` من Task 2، وإطار التبويب من Task 3.

- [ ] **Step 1: كشف الشهر** (`view=month&month=YYYY-MM`، القائمة من `U.months()`): جدول `.af-month` للقراءة. الصفوف: `roll` في آخر يوم من الشهر (أو اليوم)، ومعهم كل من له سجل فيه. الأيام حتى اليوم، والعطلة تظهر إن فيها سجل. الخانة: غ، م، إ، وللحاضر ح، أو ت (تأخير)، أو خ (خروج مبكر)، وت إن اجتمعا؛ فارغة بلا سجل. أعمدة المجموع: غ م إ ت خ. رأس اليوم رابط إلى كشفه، ومفتاح للرموز فوق الجدول.
- [ ] **Step 2: التقرير** (`view=report&from=&to=`، الافتراضي من أول الشهر إلى اليوم، ويُعكس إن انقلب): الاسم، الوظيفة، حضور، غياب، إذن، إجازة، تأخير، مغادرة، تواريخ الغياب (`dd/mm`). لكل من له سجل في الفترة.
- [ ] **Step 3: التصدير** لكليهما «PDF» و«Excel»: الشهر بالعرض (`{ land: true, cls: 'af-monthprint' }`) مع سطر مفتاح الرموز، واسم الملف «دوام العاملين YYYY-MM»؛ والتقرير «تقرير دوام العاملين من إلى». بلا سجلات: الزران معطَّلان.
- [ ] **Step 4:** `node --check js/staff-attendance.js` واختبار Task 2.
- [ ] **Step 5: فحص في متصفح** بـ`playwright-core` وخادم Supabase وهمي متصل بـPGlite من Task 1 (خارج المشروع): السكرتارية تسجّل يومًا فيه غائب ومتأخر ← يظهران في الشهر والتقرير؛ المدير يرى ولا يجد زر حفظ؛ المعلم لا يرى التبويب؛ طباعة كشف الشهر؛ عرض 390px؛ و«مربو الصفوف» و«قائمة العاملين» كما كانتا. ما تعذّر تشغيله يُذكر صراحةً.

## بعد التنفيذ (بيد المستخدم)

في Supabase › SQL Editor، بعد تنزيل نسخة من «الإعدادات»: شغّل `21_staff_attendance.sql`، ثم أعد تشغيل `17_permissions.sql`.
