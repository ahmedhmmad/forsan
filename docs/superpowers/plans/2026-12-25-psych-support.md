# قسم «الدعم النفسي» — خطة التنفيذ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** شاشة «الدعم النفسي» تديرها المشرفة التربوية ويعتمد المدير جلساتها، بدل ملفي الإكسل.

**Architecture:** أربعة جداول جديدة في `supabase/20_psych_support.sql`، وصلاحياتها وسياساتها ودالة الاعتماد في `17_permissions.sql` (على نمط 15 ثم 17). الواجهة ثلاثة ملفات JS تعيد استعمال أدوات `F.AFF` و`F.openEditor` و`js/export.js`.

**Tech Stack:** JavaScript عادي بلا بناء، Supabase (Postgres + RLS)، `node:test`، و`@electric-sql/pglite` (تبعية تطوير) لاختبار SQL محليًا.

**Spec:** `docs/superpowers/specs/2026-12-25-psych-support-design.md`

## Global Constraints

- **ممنوع تفريغ القاعدة أو حذف جداولها، ولا تشغيل أي SQL على قاعدة Supabase الحقيقية.** الاختبار على PGlite في الذاكرة فقط، وببيانات وهمية.
- ملف 20 إضافة فقط ويعاد تشغيله بأمان.
- أدوار الوصول: `psych.view` و`psych.write` للمشرف التربوي، و`psych.view` و`psych.approve` للمدير، والمدير العام له الكل، وغيرهم لا شيء.
- لا يظهر شيء من القسم في ملف الطالب أو التقارير أو الرئيسية.
- النصوص عربية RTL. في المطبوعات: «وحدة الإرشاد النفسي والتوجيه الطلابي»، «المشرفة التربوية»، «مدير المركز».
- كل نص من المستخدم يمر بـ `F.esc` قبل HTML.
- العمل على فرع `psych-support`، التزامات محلية بلا `push`. كل رسالة التزام تنتهي بـ `Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>`.

## Review Focus

1. المدير يعتمد نسخة عدّلتها المشرفة بعد أن فتحها ← يُرفض مع رسالة (المهمة 1).
2. المشرفة تحفظ نموذجًا فُتح قبل الإرسال أو الاعتماد ← لا يتغير السجل وتظهر رسالة، لا «تم الحفظ» (المهمتان 1 و4).
3. من له دوران (مشرف ومعلم) ويعمل بدور المعلم، أو سكرتير عبر الـ API مباشرة ← لا يرى شيئًا (المهمة 1).
4. طالب نُقل أو أُوقف بعد التسجيل ← يبقى سجله ظاهرًا باسم شعبته القديمة (المهمتان 1 و3).
5. إعادة تشغيل 20 بعد أن أزال المدير العام الصلاحية من مجموعة ← لا تعود (المهمة 1).

---

### Task 1: قاعدة البيانات

**Files:**
- Create: `supabase/20_psych_support.sql`, `tools/test-psych-sql.mjs`
- Modify: `supabase/17_permissions.sql` (فحص البداية، `perm_catalog`، المجموعات الأولى، السياسات والدالة)، `package.json`

**Interfaces — Produces:**

جداول `public` (كلها: `id uuid` افتراضي، `day date not null`، `created_by uuid`، `created_by_name text`، `created_at`، `updated_at`؛ والنصوص `not null default ''` وحدّها 4000 حرف):

| الجدول | أعمدته الخاصة |
|---|---|
| `psych_consultations` | `student_id text` → `students`، `section_name`، `kind` في `individual, group, family, urgent, followup`، `problem`، `note`، `source` في `self, teacher, admin, parent, observed` |
| `psych_followups` | `student_id`، `section_name`، `problem` في `psych, social, educational, behavior, health, other`، `note` |
| `psych_sessions` | `student_id`، `section_name`، `domain` في `psych, social, educational, behavior, health`، `goal`، `techniques`، `process`، `recommendations` |
| `psych_groups` | `section_ids text[]` (واحدة على الأقل)، `section_names`، `topic`، `goals`، `tools`، `points`، `recommendations` |

ولجدولي الجلسات والحصص أيضًا: `status` في `draft, review, approved` (افتراضي `draft`)، `sent_by`، `approver_note`، `approved_by`، `approved_at`.

- `set_psych_status(p_kind text, p_id uuid, p_to text, p_note text, p_seen timestamptz) returns void`، و`p_kind` في `session, group`.

| من | إلى | من يملكها | الأثر |
|---|---|---|---|
| `draft` | `review` | `psych.write` | `sent_by` = اسم المرسل |
| `review` | `approved` | `psych.approve` | `approved_by`، `approved_at`، `approver_note` = `p_note` |
| `review` أو `approved` | `draft` | `psych.approve` | الملاحظة **مطلوبة**، ويُفرَّغ الاعتماد |

غير ذلك يرفع استثناء بنص عربي، وكذلك إن اختلف `updated_at` عن `p_seen`.

**قرارات البنية:**
- `section_name` و`section_names` و`created_by*` تملؤها محفّزات `security definer` عند الإدراج (وعند تغيير الطالب أو الشعب)، لا العميل. ولا `grant` للعميل على هذه الأعمدة ولا على أعمدة الحالة والاعتماد.
- ملف 20: الجداول والمحفّزات والمنح و`enable row level security` فقط، فتبقى مغلقة حتى يُشغَّل 17. يُشغَّل على القاعدة القائمة: **20 ثم 17**.
- ملف 20 يضيف الصلاحيات إلى مجموعتي `supervisor` و`manager` **فقط في التشغيل الذي ينشئ الجداول** وإن كان `user_groups` موجودًا. على قاعدة جديدة تأتي من قيم الإدراج في 17.
- 17: المفاتيح بترتيب 26–28: `psych.view` يحتاج `{students.view}`، و`psych.write` و`psych.approve` يحتاجان `{students.view,psych.view}`. وفحص البداية يشمل `psych_sessions` ويطلب تشغيل 20.
- السياسات: القراءة `psych.view`. الاستشارات والمتابعة: الكتابة والحذف `psych.write`. الجلسات والحصص: الإدراج `psych.write`، والتعديل والحذف `psych.write` **و** `status = 'draft'`.

- [ ] **Step 1: بيئة الاختبار.** `npm install -D @electric-sql/pglite`. في `tools/test-psych-sql.mjs`: بديل مصغّر لـ Supabase (مخطط `auth` بجدول `users` و`auth.uid()` من إعداد جلسة، الأدوار `anon, authenticated, service_role`)، ثم تشغيل ملفات SQL بالترتيب (01–09، 12–16، 20، 17) من القرص، دون ملفي البيانات 10 و11. مساعد `as(userId, actRole, sql)` يضبط `set role authenticated` والمستخدم وترويسة `x-act-role` بالطريقة التي يقرؤها `my_role()`. مستخدمون وهميون: مشرف، مدير، سكرتير، معلم ومشرف معًا، مدير عام.
- [ ] **Step 2: اكتب الاختبارات** (الأسماء والتأكيدات):
  - `السكرتير والمعلم لا يرون شيئًا`: عدد الصفوف `0` من الجداول الأربعة، والإدراج يُرفض. ومن له الدوران: `0` بصفة معلم، و`1` بصفة مشرف.
  - `المدير يقرأ ولا يكتب`: `select` يرجع السجل، `insert` يُرفض، `update` يؤثر في `0` صف.
  - `دورة الاعتماد`: draft → review → approved؛ بعد الإرسال `update` و`delete` من المشرف يؤثران في `0` صف؛ المشرف لا يعتمد؛ الإعادة بلا ملاحظة تُرفض، وبملاحظة ترجع `draft` و`approved_by = ''`.
  - `نسخة قديمة لا تُعتمد`: `p_seen` قديم يرفع استثناء وتبقى الحالة `review`.
  - `العميل لا يكتب الحالة ولا الشعبة`: إدراج بـ `status='approved'` أو `section_name` يُرفض.
  - `الشعبة تُحفظ وقت التسجيل`: بعد نقل الطالب وإيقافه يبقى `section_name` القديم.
  - `إعادة التشغيل`: أزل `psych.view` من `supervisor` ثم شغّل 20 و17 ثانيةً ← لا تعود، ولا خطأ.
  - `قاعدة قائمة`: 17 من `git show main:supabase/17_permissions.sql` ثم 20 ثم 17 الجديد ← المجموعتان فيهما صلاحيات القسم.
  - `النسخ والاستعادة`: `backup_dump` فيه الجداول الأربعة؛ عدّل ثم `backup_restore(..., true)` يعيد سجلًا **معتمدًا** حُذف بحالته واسم شعبته.
- [ ] **Step 3:** `node --test tools/test-psych-sql.mjs` ← يفشل لغياب ملف 20. إن فشل تحميل ملف قائم بسبب ما ينقص البديل، أكمل البديل ولا تعدّل الملف.
- [ ] **Step 4:** اكتب `20_psych_support.sql` وعدّل 17 حسب ما سبق. اتبع أسلوب 15 و17 (`begin/commit`، `set search_path = ''`، `revoke` ثم `grant`).
- [ ] **Step 5:** الأمر نفسه ← كل الاختبارات تنجح.
- [ ] **Step 6: Commit** `Add psychological support tables, permissions and approval`

### Task 2: الصلاحيات والثوابت في الواجهة

**Files:**
- Create: `js/psych-data.js`, `tools/test-psych.mjs`
- Modify: `js/permissions.js` (قسم «الدعم النفسي» و`PERM_DEFAULTS`)، `js/core.js` (NAV وACCESS)

**Interfaces — Consumes:** مفاتيح وقيم المهمة 1. **Produces** (`FG.PSY`):
- `KINDS`, `SOURCES`, `DOMAINS`, `PROBLEMS`, `STATUS`: كائنات `{مفتاح: تسمية}` بترتيب النماذج.
- `filter(rows, f, studentOf)`: `f = {from, to, name, section, kind}`. `kind` يطابق `r.kind || r.domain || r.problem || r.status`. `section` يطابق شعبة الطالب الحالية أو `r.section_ids`. `name` يُبحث بـ `FG.norm` في اسم الطالب، وللحصص في `topic`.
- `stats({consultations, followups, sessions, groups}, {from, to}) → {consultations, byKind, bySource, followups, sessions, sessionsApproved, groups, groupsApproved}`.

التسميات: الأنواع «فردية، جماعية، أسرية (ولي أمر)، طارئة، متابعة»؛ المصادر «ذاتي (الطالب)، معلم / رائد فصل، إدارة المدرسة، ولي أمر، رصد سلوكي»؛ المجالات «نفسي، اجتماعي، تربوي، سلوكي، صحي»؛ المشكلات «نفسية، اجتماعية، تربوية، سلوكية، صحية، أخرى»؛ الحالات «مسودة، بانتظار الاعتماد، معتمد».

العنصر `['psych', 'الدعم النفسي', <أيقونة>]` بعد `supervision` في `NAV` (لا يغيّر فهارس `ICONS`)، و`ACCESS.psych = ['psych.view']`.

- [ ] **Step 1: الاختبارات** في `tools/test-psych.mjs` (تحميل الملفات بـ `vm` كما في `tools/test-staff-messages.mjs`):
  - `مفاتيح الصلاحيات تطابق القاعدة`: مفاتيح `psych.*` و`needs` في `permissions.js` تساوي ما في `perm_catalog` بملف 17 (قراءة نصية).
  - `الإحصاءات تعدّ كل شيء في الفترة وتُظهر المعتمد`: جلستان إحداهما `approved` وأخرى خارج الفترة ← `sessions = 2`، `sessionsApproved = 1`؛ و`byKind` فيه كل المفاتيح الخمسة ولو صفرًا.
  - `البحث`: «احمد» يجد «أحمد»؛ شعبة الحصة تطابق من `section_ids`؛ `from`/`to` شاملان للطرفين.
- [ ] **Step 2:** `node --test tools/test-psych.mjs` ← يفشل.
- [ ] **Step 3:** نفّذ.
- [ ] **Step 4:** الأمر نفسه ← ينجح، و`node --test tools/test-staff-messages.mjs` يبقى ناجحًا.
- [ ] **Step 5: Commit** `Add psychological support permissions and shared constants`

### Task 3: الشاشة، وسجلا الاستشارات والمتابعة، والإحصائيات

**Files:**
- Create: `js/psych.js`
- Modify: `index.html` (إضافة `psych-data`, `psych` بعد `messages`)، `style.css` (عند الحاجة فقط)

**Interfaces — Consumes:** `FG.PSY` من المهمة 2؛ و`F.AFF`: `picker`, `student`, `table`, `stats`, `all`, `ok`, `after`, `say`, `printTable`, `sectionOpts`, `yearStart`, `today`, `fullDay`. **Produces:**
- `F.register('psych', …)` بمسار `#/psych?tab=consultations|sessions|groups|followups|stats&student=<id>`.
- `PSY.list(box, q, D)` قائمة بفلاتر وطباعة وExcel على نمط `list` في `js/affairs-records.js`، و`D: {tab, table, kinds, head, cells, form, blank, check, acts(row) → html, on(action, row), print, sheet}`.
- `PSY.form(D, record|null, studentId?)`: `F.openEditor` مع `U.picker` لطالب **واحد**.
- `PSY.tabs[name](box, q)`، و`PSY.message(error)`.

السلوك:
- الحاوية بصنف `af` وفيها `#af-say`. في الوضع المحلي (`F.S.local`): بطاقة «القسم يحتاج الربط بـ Supabase».
- غياب الجداول ← «شغّل supabase/20_psych_support.sql ثم 17_permissions.sql».
- أزرار الإضافة والتعديل والحذف لمن `F.has('psych.write')` فقط. الحذف بتأكيد.
- في سطر الاستشارة «فتح جلسة» و«إضافة للمتابعة» ← `?tab=sessions|followups&student=<id>` فيُفتح النموذج مملوءًا بالطالب.
- عمود الصف من `section_name` المحفوظ، واسم الطالب يظهر ولو أُوقف.
- لا رابط إلى ملف الطالب من القسم ولا منه إليه.
- الإحصائيات: فلتر «من/إلى» (الافتراضي من `U.yearStart()`)، بطاقات `U.stats` وجدولا النوع والمصدر، وطباعة وExcel.

- [ ] **Step 1:** نفّذ.
- [ ] **Step 2: تحقّق في المتصفح** بصفحة مؤقتة في مجلد scratchpad (لا تُلتزم) تحمّل الملفات الحقيقية مع بديل في الذاكرة لـ `F.S.sb` وبيانات وهمية. تأكد: إضافة استشارة، ثم «إضافة للمتابعة» منها، ثم ظهور العدّين في الإحصائيات؛ طالب «موقوف» يبقى سطره؛ بصلاحية `psych.view` وحدها لا أزرار تعديل؛ نص فيه `<b>` يظهر حرفيًا؛ ولا أخطاء في الـ console. إن تعذّر المتصفح فاذكر ذلك صراحة في التقرير.
- [ ] **Step 3:** `node --test tools/test-psych.mjs` ← ينجح.
- [ ] **Step 4: Commit** `Add psychological support screen with consultation and follow-up logs`

### Task 4: الجلسات الفردية وحصص التوجيه: الإدخال والاعتماد والطباعة

**Files:**
- Create: `js/psych-docs.js`
- Modify: `index.html` (إضافة `psych-docs` بعد `psych`)، `tools/test-psych.mjs`، `style.css`

**Interfaces — Consumes:** `PSY.list`, `PSY.form`, `PSY.tabs`، و`set_psych_status`؛ و`U.signs`, `U.principal`, `F.printReport`. **Produces:**
- `PSY.tabs.sessions`, `PSY.tabs.groups`.
- `PSY.actions(row) → ['edit','send','delete','approve','return','print']` حسب `row.status` و`F.has`.
- `PSY.docHtml(kind, row, student) → string` متن المطبوعة.

السلوك:
- فلتر «النوع»: المجال للجلسات، والحالة للحصص. وعمود الحالة في القائمتين.
- الحصة تختار شعبة أو أكثر بمربعات اختيار من `U.sections()`.
- حفظ أعاد `0` صف ← «أُرسل هذا السجل للاعتماد أو حُذف. حدّث الصفحة.» ويبقى النموذج مفتوحًا بنصه.
- «إرسال للاعتماد» بتأكيد. «إعادة للتحرير» تطلب ملاحظة، وتظهر للمشرفة على السطر. يمرَّر `row.updated_at` في `p_seen`.
- زر «عرض» لمن يقرأ فقط (`F.openEditor` بـ `readonly`)، ومنه يرى المدير النص كاملًا قبل الاعتماد.
- المطبوعة: العنوان «نموذج جلسة إرشاد فردي» أو «نموذج حصة توجيه جمعي»، وتحته «وحدة الإرشاد النفسي والتوجيه الطلابي»، ثم «أولًا: البيانات الأساسية» إلى «خامساً: التوصيات» بعناوين النموذج الأصلي، مع `white-space: pre-line`، ثم «المشرفة التربوية» (`sent_by || created_by_name`) و«اعتماد مدير المركز» (`approved_by` وتاريخ الاعتماد إن اعتُمد، وإلا `U.principal()`).

- [ ] **Step 1: الاختبارات:**
  - `أزرار كل حالة`: كاتب ومسودة ← `edit, send, delete, print`؛ كاتب و`review` ← `print`؛ معتمِد و`review` ← `approve, return, print`؛ معتمِد و`approved` ← `return, print`.
  - `المطبوعة`: فيها العناوين الخمسة واليوم المستنتج من التاريخ؛ `<script>` في الهدف يخرج مهرّبًا؛ المعتمدة فيها اسم المعتمِد وتاريخه، وغير المعتمدة بلا تاريخ اعتماد.
- [ ] **Step 2:** `node --test tools/test-psych.mjs` ← يفشل.
- [ ] **Step 3:** نفّذ.
- [ ] **Step 4:** الأمر نفسه ← ينجح.
- [ ] **Step 5: تحقّق في المتصفح** بالصفحة المؤقتة: دورة كاملة (حفظ، إرسال، إعادة بملاحظة، تعديل، إرسال، اعتماد)، وحفظ على سجل أرسله «غيرك» يُظهر الرسالة، ومعاينة طباعة جلسة بنص طويل متعدد الأسطر.
- [ ] **Step 6: Commit** `Add individual sessions and group lessons with director approval`

### Task 5: الإعدادات والتوثيق ورقم النسخة

**Files:**
- Modify: `js/settings.js` (`LABELS`)، `supabase/README.md`، `README.md`، `index.html` (`APP_BUILD`)

- [ ] **Step 1:** `LABELS`: `psych_consultations` «استشارات الدعم النفسي»، `psych_followups` «متابعة الدعم النفسي»، `psych_sessions` «جلسات الإرشاد الفردي»، `psych_groups` «حصص التوجيه الجمعي».
- [ ] **Step 2:** `supabase/README.md`: بند 20 (يلزمه 17 المحدَّث بعده؛ على قاعدة قائمة: نزّل نسخة احتياطية، ثم 20، ثم 17)، وتحديث بند 17. `README.md`: ذكر القسم.
- [ ] **Step 3:** `APP_BUILD = '2026-12-25.1'`.
- [ ] **Step 4:** `node --test tools/test-psych-sql.mjs tools/test-psych.mjs tools/test-staff-messages.mjs` ← كلها تنجح.
- [ ] **Step 5: Commit** `Document psychological support section`

## بعد التنفيذ (يقوم به المستخدم)
1. تنزيل نسخة احتياطية من «الإعدادات».
2. تشغيل `20_psych_support.sql` ثم `17_permissions.sql` في Supabase › SQL Editor.
3. دمج الفرع ونشر الموقع، ثم التأكد من إسناد دور «مشرف تربوي» لصاحبة القسم وحدها.
