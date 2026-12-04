-- 04: إضافة العاملين من شاشة العاملين (المدير العام فقط). شغّله بعد 03. يمكن إعادة تشغيله بأمان.
-- الاستيراد ما زال بمفتاح service_role؛ هذا الملف يسمح للمدير العام بالإضافة من الواجهة.
begin;

grant insert on public.staff to authenticated;
drop policy if exists staff_insert on public.staff;
create policy staff_insert on public.staff for insert to authenticated
  with check ((select public.my_role()) = 'superadmin' and length(btrim(name)) between 1 and 200);

commit;
