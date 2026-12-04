-- 00: تفريغ مشروع فرسان القديم (مرة واحدة فقط، قبل 01). مدمّر ولا رجعة فيه!
-- يحذف جداول ودوال النسخة السابقة وكل بياناتها (483 طالبًا، العاملون، سجل التدقيق، الملفات الشخصية).
-- لا يحذف حسابات الدخول في Authentication؛ تبقى ويُعاد إنشاء ملفاتها الشخصية بعد 01 (انظر أسفل الملف).
-- لا تشغّله على مشروع فيه بيانات تريد الاحتفاظ بها.
begin;

drop trigger if exists forsan_auth_profile on auth.users;
drop view if exists public.class_section_totals;
drop table if exists
  public.teacher_account_activation, public.grade_teacher_assignments, public.grades, public.grade_items,
  public.student_attendance, public.staff_attendance, public.students, public.teachers,
  public.class_sections, public.audit_log, public.profiles cascade;
drop function if exists
  public.create_pending_profile(), public.audit_record_change(), public.my_role(), public.can_manage_records(text, boolean),
  public.save_student_attendance(date, text, text, jsonb), public.save_staff_attendance(date, jsonb),
  public.save_grade_scores(uuid, jsonb), public.teacher_can_grade(uuid), public.teacher_grade_roster(uuid),
  public.save_teacher_grade_scores(uuid, jsonb),
  public.save_worker_record(uuid, text, text, text, text, text, boolean, text), public.create_teacher_account(text, text),
  public.worker_session_allowed(), public.worker_access_changed(), public.activate_teacher_account(text, text, text, text),
  public.worker_account_state(), public.save_worker(uuid, text, text, text, text, text, boolean, text),
  public.finish_worker_password_change(text), public.issue_worker_password(uuid);

commit;

-- ============ بعد تشغيل 01_foundation.sql ============
-- حسابات Authentication القديمة ما زالت موجودة بلا ملفات شخصية. أنشئها بدور pending ثم اجعل حسابك مدير عام:
--
--   insert into public.profiles (id, email)
--   select id, coalesce(email, '') from auth.users on conflict (id) do nothing;
--
--   update public.profiles set role = 'superadmin', full_name = 'اسمك'
--   where email = 'thirdpillaracademy2026@gmail.com';   -- أو أي بريد تريده مديرًا عامًا
