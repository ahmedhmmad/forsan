begin;
alter table public.teachers
  add column if not exists is_teacher boolean not null default true,
  add column if not exists job_title text not null default '';
commit;
