-- 05: تفاصيل العاملين: رقم الهوية (يُستعمل اسم مستخدم للدخول) وتاريخ الميلاد والعنوان. شغّله بعد 04. يمكن إعادة تشغيله بأمان.
-- القراءة تتبع سياسة staff_read (المدير العام والمدير والسكرتارية). التعبئة تمت بالاستيراد من ملفات إكسل لا من الواجهة.
begin;

alter table public.staff add column if not exists national_id text not null default '';
alter table public.staff add column if not exists birth_date date;
alter table public.staff add column if not exists address text not null default '';
create unique index if not exists staff_national_id_uq on public.staff (national_id) where national_id <> '';

commit;
