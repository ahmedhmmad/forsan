-- 01: الحسابات والأدوار. شغّل هذا الملف أولًا في محرر SQL في Supabase (يمكن إعادة تشغيله بأمان).
-- الأدوار: superadmin (مدير عام) / manager (مدير ونائب: اطلاع) / registrar (سكرتارية) / teacher (معلم) / pending (حساب جديد بانتظار التفعيل).
begin;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  role text not null default 'pending' check (role in ('pending', 'superadmin', 'manager', 'registrar', 'teacher')),
  staff_id text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- دور المستخدم الحالي. «مالك واحد» لهذه الدالة: لا تعرّفها في ملف آخر.
create or replace function public.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role from public.profiles p where p.id = (select auth.uid())), 'pending')
$$;
revoke all on function public.my_role() from public, anon;
grant execute on function public.my_role() to authenticated;

-- كل حساب جديد في Supabase Auth يحصل على ملف شخصي بدور pending؛ لا يرى شيئًا حتى تفعّله الإدارة.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- القراءة: المستخدم يقرأ ملفه، والمدير العام والمدير يقرآن الكل. لا كتابة مباشرة: التعديل عبر set_user_role فقط.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.my_role()) in ('superadmin', 'manager'));

create or replace function public.set_user_role(target uuid, new_role text, new_name text, new_staff text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  if new_role not in ('pending', 'superadmin', 'manager', 'registrar', 'teacher') then raise exception 'دور غير صالح'; end if;
  if target = auth.uid() and new_role <> 'superadmin' then raise exception 'لا يمكنك إزالة صلاحية المدير العام عن نفسك'; end if;
  update public.profiles set role = new_role, full_name = btrim(coalesce(new_name, '')), staff_id = nullif(btrim(coalesce(new_staff, '')), '')
  where id = target;
end $$;
revoke all on function public.set_user_role(uuid, text, text, text) from public, anon;
grant execute on function public.set_user_role(uuid, text, text, text) to authenticated;

commit;

-- أول مدير عام (مرة واحدة، بعد إنشاء حسابك من Authentication > Users):
--   update public.profiles set role = 'superadmin', full_name = 'اسمك' where email = 'بريدك@example.com';
