-- 01: الحسابات والأدوار. شغّل هذا الملف أولًا في محرر SQL في Supabase (يمكن إعادة تشغيله بأمان).
-- الأدوار الأساسية: superadmin (مدير عام) / manager (مدير) / registrar (سكرتارية) / teacher (معلم) / supervisor (مشرف تربوي) / pending (حساب جديد بانتظار التفعيل).
-- بعد 17_permissions.sql يصير الدور مفتاح مجموعة في user_groups، وصلاحياتها ودوال تعديل المستخدمين كلها هناك.
begin;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  role text not null default 'pending',
  staff_id text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- أدوار إضافية للمستخدم الواحد (مثل معلم ومشرف تربوي معًا). «مدير عام» لا يُمنح إلا دورًا أساسيًا.
alter table public.profiles add column if not exists extra_roles text[] not null default '{}';

-- دور المستخدم الحالي. «مالك واحد» لهذه الدالة: لا تعرّفها في ملف آخر.
-- من له أكثر من دور يعمل بدور واحد في كل طلب: يرسل الموقع الدور الإضافي في الترويسة x-act-role، ولا يُقبل إلا إن كان ممنوحًا له فعلًا.
-- وإلا فالدور الأساسي. لذلك تبقى سياسات بقية الملفات كما هي، وكلها تعتمد على هذه الدالة.
create or replace function public.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when p.role <> 'pending' and h.act = any (p.extra_roles) then h.act else p.role end
    from public.profiles p, (select nullif(current_setting('request.headers', true), '')::json ->> 'x-act-role' as act) h
    where p.id = (select auth.uid())), 'pending')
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

-- لا كتابة مباشرة: التعديل عبر set_user_role وما معها. سياسة القراءة والدوال في 17_permissions.sql.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;

commit;

-- أول مدير عام (مرة واحدة، بعد إنشاء حسابك من Authentication > Users):
--   update public.profiles set role = 'superadmin', full_name = 'اسمك' where email = 'بريدك@example.com';
