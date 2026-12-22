# استيراد الطلاب من Excel — خطة التنفيذ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** زر في شاشة الطلاب يقرأ كشف Excel ويعرض معاينة، ثم يضيف الجدد إلى شعبهم ويحدّث المسجّلين برقم الهوية.

**Architecture:** القراءة والمطابقة منطق خالص بلا واجهة (`F.IMP`) يُختبر في Node. الواجهة نافذة معاينة فوقه. الحفظ بدالة واحدة `students_import` في معاملة واحدة وبصلاحيات المستخدم نفسه (security invoker)، فتبقى سياسات RLS هي الحماية.

**Tech Stack:** JS بلا إطار عمل، ExcelJS (المستعملة في التصدير)، Supabase. الاختبار خارج المشروع: node:test و PGlite و playwright-core.

**Spec:** `docs/superpowers/specs/2026-12-22-student-import-design.md`

## Global Constraints
- لا حذف ولا تفريغ لأي بيانات. الاختبار على قاعدة تجريبية فقط، ولا اتصال بقاعدة المركز.
- للمدير العام فقط: `my_role() = 'superadmin'`، فيعمل قبل `17_permissions.sql` وبعده.
- جلسة أخرى تعدّل `core.js` و`students.js` و`01–17`: ملفات جديدة أولًا، ثم أسطر صغيرة في المشترك.
- لا بيانات طلاب في git. لا التزام (commit) إلا بطلب صاحب المشروع.

## Review Focus
- الكشف نفسه يُستورد مرتين ← في الثانية كل الصفوف «بلا تغيير» ولا يتكرر أحد.
- اسم مكتوب بهمزة أو مسافة مختلفة (`محمدصابر` / `محمد صابر`) ← نفس الطالب، ولا يُعدّ تغييرًا في الاسم.
- خانة فارغة أو `0` أو `-` في الكشف ← لا تمسح ما في الموقع.
- أدخل أحدهم تعديلًا بين المعاينة والحفظ ← يُرفض الحفظ كله برسالة واضحة.
- «ثاني ثانوي» و«الحادي عشر» بلا مسار ← لا تخمين، يختار المستخدم الشعبة.

---

### Task 1: دالة القاعدة
**Files:** Create `supabase/18_student_import.sql`

**Produces:** `students_import(p_rows jsonb) → {added int, changed int}`. كل صف: `{id: معرّف الطالب أو null للجديد, national_id, name, student: {name, gender, phone, section_id}, details: {حقول student_details}, was: {القيم الحالية لكل ما سيتغير، ومعها دائمًا الاسم والجنس والشعبة والهوية}}`. في الموجود تحمل `student` و`details` ما تغيّر فقط.

- [x] اختبار PGlite يفشل أولًا: إضافة وتحديث، غير المدير العام يُرفض، هوية مكررة في الطلب أو القاعدة تُلغي الكل، `was` مختلفة تُلغي الكل، حقل غير معروف يُرفض، صف فاشل في الآخر لا يترك أثرًا، الدرجات والحالة والحقول الأخرى لا تتغير، التشغيل مرتين آمن، ويعمل بعد 01→16 وبعد 17.
- [x] كتابة الملف حتى ينجح.

### Task 2: القراءة والمطابقة
**Files:** Create `js/student-import-data.js`

**Produces:**
- `F.IMP.parse(rows) → {records, unknown: [عناوين لم تُستورد], error}` حيث `rows = [{row, cells: [قيم ExcelJS]}]`، والسجل `{row, name, national_id, grade, values: {حقل: قيمة}, warnings}`
- `F.IMP.section(text, gender, sections) → {id, gender, ok}`
- `F.IMP.plan(records, site, choices) → صفوف`: `site = {students, details, sections}`، `choices[row] = {include, gender, sectionId}`، والصف `{row, name, national_id, kind: new|update|same|fix|stop, include, student, gender, guessed, sectionId, changes: [{label, from, to}], notes, reasons, send}`
- `F.IMP.payload(planRows) → p_rows` للمشمول الجاهز فقط (new و update)

- [x] اختبارات node:test تفشل أولًا: الكشف الحقيقي (10 جدد، 4 بلا جنس)، الكشف القديم بعناوينه الطويلة، وكل أسطر المطابقة في التصميم وأسطر Review Focus.
- [x] كتابة الملف حتى تنجح.

### Task 3: الواجهة والربط
**Files:** Create `js/student-import.js`؛ Modify `js/export.js` (إتاحة `F.loadExcelJS`)، `js/students.js` (زر `stu-import`)، `index.html` (الملفان ورقم النسخة)، `style.css`، `supabase/README.md`

**Produces:** `F.importStudents()`: اختيار الملف، ثم جلب أحدث بيانات الطلاب، ثم المعاينة، ثم الحفظ، ثم النتيجة وتحديث الصفحة.

- [x] اختبار playwright بخادم Supabase وهمي متصل بـ PGlite: الكشف الحقيقي حتى الحفظ، ثم إعادة استيراده، وملف غير صالح، ومعلم لا يرى الزر، وعرض الهاتف.
- [x] الكتابة حتى ينجح، ثم مراجعة نهائية للفرق كله.
