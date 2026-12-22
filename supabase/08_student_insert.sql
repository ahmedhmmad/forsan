-- 08: إضافة طالب جديد من شاشة الطلاب (لمن له students.add في 17_permissions.sql). شغّله بعد 07. يمكن إعادة تشغيله بأمان.
begin;

grant insert on public.students to authenticated;

commit;
