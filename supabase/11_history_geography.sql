-- 11: فصل التاريخ والجغرافيا عن «الدراسات الاجتماعية». شغّله بعد 10. يمكن إعادة تشغيله بأمان.
-- ساهر: الحادي عشر إناث أدبي (s18). مها أبو دية: السابع إناث (s09، جغرافيا فقط)، والتوجيهي الأدبي ذكور وإناث (s19, s20).
begin;

insert into public.teacher_classes (user_id, section_id, subject)
select p.id, v.section_id, v.subject
from (values
  ('89ab3b9d-3659-559a-9edc-ccab787c7787', 's18', 'التاريخ'),
  ('89ab3b9d-3659-559a-9edc-ccab787c7787', 's18', 'الجغرافيا'),
  ('9f5ef6dd-e344-5d5b-b496-51b4b50ab7e2', 's09', 'الجغرافيا'),
  ('9f5ef6dd-e344-5d5b-b496-51b4b50ab7e2', 's19', 'التاريخ'),
  ('9f5ef6dd-e344-5d5b-b496-51b4b50ab7e2', 's19', 'الجغرافيا'),
  ('9f5ef6dd-e344-5d5b-b496-51b4b50ab7e2', 's20', 'التاريخ'),
  ('9f5ef6dd-e344-5d5b-b496-51b4b50ab7e2', 's20', 'الجغرافيا')
) as v(staff_id, section_id, subject)
join public.profiles p on p.staff_id = v.staff_id and p.role = 'teacher'
on conflict (user_id, section_id, subject) do nothing;

delete from public.teacher_classes tc
using public.profiles p
where tc.user_id = p.id and tc.subject = 'الدراسات الاجتماعية'
  and ((p.staff_id = '89ab3b9d-3659-559a-9edc-ccab787c7787' and tc.section_id = 's18')
    or (p.staff_id = '9f5ef6dd-e344-5d5b-b496-51b4b50ab7e2' and tc.section_id in ('s09', 's19', 's20')));

commit;

-- للتأكد: تكليفات المعلمَين بعد التعديل
select p.full_name, s.name as section, tc.subject
from public.teacher_classes tc
join public.profiles p on p.id = tc.user_id
join public.sections s on s.id = tc.section_id
where p.staff_id in ('89ab3b9d-3659-559a-9edc-ccab787c7787', '9f5ef6dd-e344-5d5b-b496-51b4b50ab7e2')
order by p.full_name, s.sort, tc.subject;
