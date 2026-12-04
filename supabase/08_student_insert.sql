-- 08: إضافة طالب جديد من شاشة الطلاب (المدير العام فقط). شغّله بعد 07. يمكن إعادة تشغيله بأمان.
begin;

grant insert on public.students to authenticated;
drop policy if exists students_insert on public.students;
create policy students_insert on public.students for insert to authenticated
  with check ((select public.my_role()) = 'superadmin' and length(btrim(name)) between 1 and 200);

commit;
