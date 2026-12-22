# شؤون الطلاب — التصميم وخطة التنفيذ

> **تعديل لاحق (2026-12-22):** طلب صاحب المشروع شاشة واحدة، فدُمجت «شؤون الطلاب» في «الطلاب»: المسار `#/students?tab=…` (والرابط القديم `#/affairs` يُحوَّل)، وتبويب «قائمة الطلاب» أولها، والنافذة المنبثقة صارت صفحة الطالب `tab=student`: بياناته ثم سجله.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** الحضور والغياب، والإجازات، والأذونات، والمخالفات، ورسائل أولياء الأمور، في مكان واحد مترابط، بالاستعانة بـ «أكاديمية الركيزة الثالثة» (`ahmedhmmad/evaluation`، النسخة b515ebf).

**Architecture:** جداول جديدة في `16_student_affairs.sql` ولا يتغير جدول قائم. شاشة واحدة `#/affairs?tab=…` بتبويبات، وكل تبويب في ملف. الإرسال من دالة واحدة `send-whatsapp` لأن المفتاح السري لا يصل إلى المتصفح.

**Tech Stack:** HTML/CSS/JS بلا إطار عمل، Supabase (RLS و Edge Function). الاختبار بـ PGlite و playwright-core خارج المشروع.

**Spec:** هذا الملف (طلب صاحب المشروع البدء مباشرة بعد عرض الترابط والصلاحيات).

## قرارات صاحب المشروع
- الغياب يُسجَّل الآن في كشوف ورقية تُنقل لاحقًا إلى الموقع ← يلزم إدخال سريع لأيام سابقة: جدول شهر لكل شعبة.
- الشاشات المترابطة معًا ← بند واحد «شؤون الطلاب» بتبويبات، وسجل موحد لكل طالب.

## قراراتي (تُصحَّح إن لزم)
- العطلة الأسبوعية الخميس والجمعة (`CENTER.days`: من السبت إلى الأربعاء). التسجيل فيهما ممكن مع تنبيه.
- الكتابة للمدير العام والسكرتارية. المدير والمشرف يطّلعان. المعلم لا يرى الشاشة.
- **الإجازة لا تغيّر العلامة المسجَّلة** (خلافًا للركيزة): تُحسب عند القراءة. حذف إجازة أُدخلت خطأً يعيد الأيام كما كانت.
- نموذج إذن الطالب من السجل الإداري: نوع الإذن (تأخير / مغادرة)، وقت الوصول، وقت المغادرة، السبب، ملاحظات. في الركيزة الخروج فقط.
- الرسائل إلى `students.phone` فقط، ورسالة واحدة لكل ولي أمر. إشعار الغياب لليوم الحالي فقط، فنقل كشف قديم لا يرسل شيئًا.
- بلا مفتاح SendWhats يعمل زر «فتح في واتساب» لكل رسالة، وتُحفظ في الأرشيف «فُتحت في واتساب» لأننا لا نعرف هل أُرسلت.

## خارج النطاق
رابط المعلمين وبوت الواتساب لتسجيل الغياب، الرسائل إلى أرقام من ملف، بوابة ولي الأمر، الفصل النهائي (حالة «موقوف» موجودة)، قائمة العطل الرسمية (النسب من الأيام المسجَّلة فقط فلا تتأثر).

## Global Constraints
- لا حذف ولا تفريغ لأي بيانات قائمة، والملف 16 آمن لإعادة التشغيل.
- كل دالة SQL في ملف واحد. الدور الإضافي يصل في الترويسة `x-act-role`؛ دالة الإرسال تمررها إلى `my_role()`.
- جلسة أخرى تعدّل الملفات المشتركة: ملفات جديدة أولًا، ثم أسطر صغيرة في المشترك.
- لا رسالة واتساب حقيقية أثناء التطوير: خادم SendWhats وهمي. لا اسم للركيزة في الموقع.
- لا التزام (commit) إلا بطلب صاحب المشروع.

## Review Focus
- شخصان يسجلان الشعبة نفسها ← الحفظ يغيّر ما عدّله كل منهما فقط، ولا يعيد علامات الآخر إلى «حاضر».
- يوم في الإجازة حضر فيه الطالب ← يُسجَّل «حاضر» ويُحسب حاضرًا.
- طالب نُقل بين الشعب أو أُوقف بعد التسجيل ← سجله القديم يبقى، ولا يظهر في كشف اليوم.
- ضغط الإرسال مرتين، أو تسجيل أخ غائب بعد إرسال الأول ← لا تتكرر رسالة لطالب أُبلغ عنه اليوم.
- مغادرة الشاشة أو تبديل الشهر وفي الجدول تعديلات غير محفوظة ← سؤال قبل فقدها.

---

### Task 1: قاعدة البيانات
**Files:** Create `supabase/16_student_affairs.sql`

**Produces:**
- `attendance(student_id, day, section_id, status present|absent|excused, note, recorded_by, updated_at)`: قراءة فقط، والكتابة بالدوال
- `student_leaves(id, student_id, kind leave|suspension, from_day, to_day, reason)`، `student_permits(id, student_id, day, kind late|exit, arrive_time, leave_time, reason, notes)`، `discipline_records(id, student_id, day, kind violation|warning, violation, action)`، ولكل منها `created_by, created_at`
- `attendance_view`: `status` الفعلية `present|absent|excused|leave|suspension`، و`mark` المسجَّلة، و`leave_reason`
- `attendance_save(p_section text, p_days jsonb) → int`، حيث `p_days = [{day, marks:[{id, status, note}]}]`. غير المذكور من طلاب الشعبة النشطين يُسجَّل حاضرًا (وغائبًا إن كان في إجازة) إن لم يكن له سجل
- `attendance_clear(p_section text, p_day date) → int` للمدير العام
- `attendance_summary(p_from date, p_to date) → (student_id, present, absent, excused, leave, suspension, absent_days date[], longest int)`
- `wa_templates(key, title, body, sort, fixed)`، `wa_messages(id, batch_id, external_id, kind, title, student_ids, names, phone, body, status, error, …)`

- [x] اختبار PGlite: 01→16 مرتين، ثم صلاحيات كل دور، والحفظ المتزامن، والإجازة وحذفها، واليوم المستقبلي، وطالب من شعبة أخرى، والنسخة الاحتياطية ثم استعادتها.
- [x] كتابة الملف حتى ينجح الاختبار.

### Task 2: دالة الإرسال
**Files:** Create `supabase/functions/send-whatsapp/index.ts`

**Produces:** `POST {action, role, …}`:
- `send`: `{batch_id, kind, title, text, student_ids, per: family|student}`
- `absence`: `{student_ids?}` لغائبي اليوم؛ و`repeat`: `{from, to, min, student_ids?}`؛ و`refresh`: `{batch_ids}`؛ و`status` ← `{ready}`
- الرد `{queued, alreadySent, rejected, noPhone: []}` أو `{error}`

- [x] اختبار بخادم SendWhats وهمي: الإخوة في رسالة، وعدم التكرار، والمجاز لا يُرسل عنه، والمعلم مرفوض، والدور الإضافي مقبول.

### Task 3: الشاشة والحضور
**Files:** Create `js/affairs-data.js` (`F.AFF`: التحميل والصلاحيات والأيام والحالة)، `js/affairs.js` (التبويبات وسجل الطالب)، `js/affairs-attendance.js` (اليوم، كشف الشهر، التقارير)
- [x] «اليوم»: حالة كل شعبة، والغائبون، والأذونات، وزر الإبلاغ. «كشف الشهر»: طلاب × أيام، نقرة تبدّل ح/غ/م، وحفظ واحد. «التقارير»: نسب الفترة وتكرار الغياب، وطباعة وExcel.

### Task 4: الإجازات والأذونات والمخالفات
**Files:** Create `js/affairs-records.js`
- [x] إضافة لطالب أو أكثر، وتعديل، وحذف، وفلاتر، وطباعة «كشف أذونات الطلاب» و«سجل الضبط» (3 مخالفات في الصف) وكتاب الإنذار، ومن كل سجل رسالة لولي الأمر.

### Task 5: الرسائل
**Files:** Create `js/messages.js` — `F.MSG.compose({ids, kind, title, vars})`، وتبويب الرسائل (إرسال، أرشيف، قوالب)

### Task 6: الربط
**Files:** Modify `js/core.js` (NAV, ACCESS)، `js/home.js`، `js/students.js` (زر السجل)، `js/settings.js` (LABELS)، `index.html`، `style.css`، `README.md`، `docs/SETUP.md`، `supabase/README.md`

### Task 7: التحقق
- [x] متصفح فعلي على خادم وهمي يمرر الطلبات إلى PGlite بأدوار حقيقية: مسار كامل لكل دور، والطباعة، وعرض الجوال، وبقية الشاشات كما كانت.
