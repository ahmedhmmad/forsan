-- 04: إضافة العاملين وتعديل بياناتهم من شاشة العاملين (لمن له staff.add و staff.edit في 17). شغّله بعد 03. يمكن إعادة تشغيله بأمان.
-- الاستيراد ما زال بمفتاح service_role؛ هذا الملف يفتح الكتابة من الواجهة، والسياسات في 17_permissions.sql.
begin;

grant insert on public.staff to authenticated;
grant update on public.staff to authenticated;

commit;
