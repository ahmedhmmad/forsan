-- 12: إيقاف الطالب. أعد تشغيل 03_grades.sql أولًا (فيه can_grade و my_students بعد حصرهما في النشطين)، ثم شغّل هذا الملف. يمكن إعادة تشغيله بأمان.
-- الموقوف تبقى بياناته وشعبته ودرجاته، ولا يصل إلى المعلم ولا يقبل رصده. تغيير الحالة للمدير العام فقط (سياسة students_update في 07).
begin;

update public.students set status = 'موقوف' where status = 'غير نشط';
alter table public.students drop constraint if exists students_status_check;
alter table public.students add constraint students_status_check check (status in ('نشط', 'موقوف', 'مبدئي'));

commit;
