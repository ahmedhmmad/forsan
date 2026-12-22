# ترتيب تشغيل ملفات SQL

شغّلها بالترتيب في Supabase › SQL Editor. كلها آمنة لإعادة التشغيل.

**ممنوع مطلقًا تفريغ قاعدة البيانات (reset) أو حذف جداولها:** فيها درجات رصدها المعلمون. حُذف ملف التفريغ القديم من المشروع عمدًا. قبل أي تعديل نزّل نسخة من **الإعدادات**.

1. `01_foundation.sql` — الحسابات والأدوار و`my_role()` و`set_user_role()`.
2. `02_school_data.sql` — الشعب والطلاب والعاملون وسياسات القراءة.
3. `03_grades.sql` — بنود الدرجات والدرجات وتكليف المعلمين.
4. `04_staff_write.sql` — السماح للمدير العام بإضافة العاملين وتعديل بياناتهم من الواجهة.
5. `05_staff_details.sql` — رقم الهوية وتاريخ الميلاد والعنوان للعاملين.
6. `06_password_change.sql` — إجبار تغيير كلمة المرور عند أول دخول.
7. `07_editing.sql` — تعديل الطلاب (مدير عام) وجدول بيانات المعلمين التفصيلية `staff_details` (قراءة: مدير عام ومدير).
8. `08_student_insert.sql` — إضافة طالب جديد (مدير عام).
9. `09_username_change.sql` — تغيير اسم المستخدم (مع الدالة update-username).
10. `10_timetable_assignments.sql` — تكليفات المعلمين من الجدول.
11. `11_history_geography.sql` — فصل التاريخ والجغرافيا عن الدراسات الاجتماعية.
12. `12_student_suspend.sql` — حالتا «موقوف» و«مبدئي» للطلاب. على قاعدة قائمة: أعد تشغيل `03_grades.sql` قبله.
13. `13_student_details.sql` — ملف الطالب الكامل. بعده الاستيراد: `node tools/import-student-details.mjs` ثم شغّل `files/student-details-import.sql` (خارج git).

قاعدة: كل دالة SQL معرّفة في ملف واحد فقط، فلا تنسخها إلى ملف آخر.

## Edge Function: create-user
`functions/create-user/index.ts` تنشئ حسابًا جديدًا من شاشة **المستخدمون** (زر «+ مستخدم جديد»). للمدير العام فقط: تتحقق من دور المنادي بـ `my_role()` ثم تنشئ الحساب بمفتاح service_role الذي يبقى داخل الدالة.
نشرها: `supabase functions deploy create-user` (أو عبر لوحة Supabase › Edge Functions). `verify_jwt` مفعّل.
