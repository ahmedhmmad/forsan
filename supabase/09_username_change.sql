-- 09: تغيير اسم المستخدم (يُخزَّن داخليًا كبريد). شغّله بعد 08. يمكن إعادة تشغيله بأمان.
-- التغيير الفعلي لبريد الدخول في Auth تنفّذه الدالة update-username؛ هذه الدالة تحدّث نسخة البريد في profiles.
begin;

create or replace function public.set_user_email(target uuid, new_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  update public.profiles set email = btrim(lower(new_email)) where id = target;
end $$;
revoke all on function public.set_user_email(uuid, text) from public, anon;
grant execute on function public.set_user_email(uuid, text) to authenticated;

commit;
