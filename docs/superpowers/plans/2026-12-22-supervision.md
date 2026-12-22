# نظام الإشراف — خطة التنفيذ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** نقل الزيارات الإشرافية وتقييم المعلمين من الركيزة إلى فرسان، والاعتماد من المدير.

**Architecture:** جداول جديدة في `15_supervision.sql` مربوطة بـ `staff`، والاعتماد عبر دوال `security definer` فقط. الواجهة وحدات منفصلة على `window.FG`، بمسار `#/supervision?tab=…`.

**Tech Stack:** HTML/CSS/JS بلا إطار عمل، Supabase (Postgres RLS). الاختبار بـ PGlite و playwright-core خارج المشروع.

**Spec:** `docs/superpowers/specs/2026-12-22-supervision-design.md`

## Global Constraints
- لا حذف ولا تفريغ لأي بيانات قائمة، والملف 15 آمن لإعادة التشغيل.
- لا يُعاد تشغيل `02_school_data.sql` على قاعدة قائمة: يسحب صلاحيات 04 و07 و08. سياسات المشرف تُضاف في 15.
- كل دالة SQL في ملف واحد: `set_user_role` في 01.
- النصوص والعبارات والبنود (22 بندًا × 5، سبعة مجالات) كما في الركيزة حرفيًا.
- لا التزام (commit) إلا بطلب صاحب المشروع.

## Review Focus
- المدير يعتمد تقريرًا عُدّل بعد أن فتحه ← ترفض القاعدة الاعتماد وتطلب التحديث.
- حفظ تلقائي لا يصيب أي سجل (تغيّرت الحالة أو حُذف) ← تظهر رسالة، لا «تم الحفظ».
- الانتقال من الشاشة قبل انقضاء مهلة الحفظ ← يُحفظ التعديل الأخير.
- عبارات فيها `<` أو `"` ← تُعرض نصًا.
- تقرير طويل ← يبقى في صفحة A4 واحدة ما أمكن.

---

### Task 1: قاعدة البيانات
**Files:** Create `supabase/15_supervision.sql`؛ Modify `supabase/01_foundation.sql` (الدور في القيد و`set_user_role`)، `supabase/functions/create-user/index.ts` (`ROLES`)، `supabase/README.md`، `docs/SETUP.md`

**Produces:**
- `visits`, `visit_statements`, `teacher_evals(staff_id pk, status edit|review|approved|published, ratings, notes, approver_notes, supervisor_name, approved_by, …)`, `supervision_settings(id=1, show_totals, show_items, show_notes, show_approver_notes)`
- `supervisor_staff()`: العاملون بلا رقم الهوية والميلاد والعنوان
- `teacher_loads() → (staff_id, section_id, subject)`
- `set_visit_approval(p_id uuid, p_approve boolean, p_seen timestamptz)`
- `set_eval_status(p_staff text, p_to text, p_note text, p_seen timestamptz)`، `set_eval_visible(p_staff text, p_visible boolean)`
- `eval_results() → jsonb {settings, results}`: المعلم يصله تقييمه فقط

- [ ] اختبار بـ PGlite يشغّل 01→15 مرتين، ثم يتحقق لكل دور: المشرف يكتب ولا يعتمد (لا بالدالة ولا بتعديل العمود)، والمدير يعتمد ولا يكتب، والمعلم والسكرتارية لا يقرآن الجداول، وتعديل المعتمد يلغي اعتماده، و`p_seen` القديم يُرفض، والتقييم الناقص لا يُرسل.
- [ ] كتابة الملف حتى ينجح الاختبار.

### Task 2: الدور في الواجهة
**Files:** Modify `js/core.js` (NAV, ROLES, ACCESS, loadData)، `js/users.js`، `js/staff.js` (ACC_ROLES)، `js/settings.js` (LABELS)، `js/home.js`، `index.html`
- [ ] `supervision: superadmin, manager, supervisor` و`myeval: teacher`؛ والمشرف يحمّل العاملين من `supervisor_staff()`.

### Task 3: الزيارات
**Files:** Create `js/supervision-data.js` (`F.SUP`: CRITERIA, SCALE, MAX, DOMAINS, BANK, PERIODS, STATUS)، `js/supervision.js` (الشاشة، الزيارات، `F.SUP.autosave(run)`)؛ Modify `style.css`
- [ ] القائمة والإحصاءات والفلاتر والتقرير والعبارات والاعتماد.

### Task 4: التقييم والنتائج و«تقييمي»
**Files:** Create `js/supervision-eval.js` — `F.SUP.evalsTab(box, q)`, `F.SUP.resultsTab(box, q)`، وصفحة `myeval`.

### Task 5: الطباعة
**Files:** Create `js/supervision-print.js` — `F.SUP.printVisit(v, teacher)`, `F.SUP.printEval(o)`؛ يصغّر الخط من 10.5 إلى 6.5pt حتى تتسع الورقة.

### Task 6: التحقق
- [ ] متصفح فعلي على خادم وهمي يمرّر الطلبات إلى PGlite بأدوار حقيقية: مسار كامل لكل دور، والطباعة PDF صفحة واحدة، وبقية الشاشات تعمل كما كانت.
