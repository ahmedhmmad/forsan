-- 06: إجبار تغيير كلمة المرور عند أول دخول. شغّله بعد 05. يمكن إعادة تشغيله بأمان.
-- هذا إجراء واجهة (يُظهر شاشة تغيير كلمة المرور قبل أي شيء)، وليس حاجزًا في RLS: المستخدم يملك حسابه وحده.
begin;

alter table public.profiles add column if not exists must_change_password boolean not null default false;

-- المستخدم يسجّل أنه غيّر كلمته (تُستدعى بعد auth.updateUser).
create or replace function public.password_changed() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set must_change_password = false where id = (select auth.uid())
$$;
revoke all on function public.password_changed() from public, anon;
grant execute on function public.password_changed() to authenticated;

-- المدير العام يفرض التغيير على حساب (تستعملها الدالة create-user للحسابات الجديدة).
create or replace function public.require_password_change(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  update public.profiles set must_change_password = true where id = target;
end $$;
revoke all on function public.require_password_change(uuid) from public, anon;
grant execute on function public.require_password_change(uuid) to authenticated;

commit;
