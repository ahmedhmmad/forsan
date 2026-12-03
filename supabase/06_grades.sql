begin;
create table if not exists public.grade_items (
  id uuid primary key default gen_random_uuid(),
  grade text not null,
  section_name text not null,
  school_year text not null check (length(btrim(school_year)) between 1 and 32),
  term text not null check (length(btrim(term)) between 1 and 80),
  subject text not null check (length(btrim(subject)) between 1 and 100),
  name text not null check (length(btrim(name)) between 1 and 100),
  max_score numeric(8,2) not null check (max_score > 0),
  foreign key (grade,section_name) references public.class_sections(grade,name),
  unique (grade,section_name,school_year,term,subject,name)
);
create table if not exists public.grades (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.grade_items(id),
  student_id uuid not null references public.students(id),
  score numeric(8,2) not null check (score >= 0),
  unique (item_id,student_id)
);
alter table public.grade_items enable row level security;
alter table public.grades enable row level security;
revoke all on public.grade_items,public.grades from public,anon,authenticated;
grant select on public.grade_items,public.grades to authenticated;
grant insert (grade,section_name,school_year,term,subject,name,max_score) on public.grade_items to authenticated;
drop policy if exists grade_items_read on public.grade_items;
create policy grade_items_read on public.grade_items for select to authenticated using ((select public.my_role())='superadmin');
drop policy if exists grade_items_create on public.grade_items;
create policy grade_items_create on public.grade_items for insert to authenticated with check ((select public.my_role())='superadmin');
drop policy if exists grades_read on public.grades;
create policy grades_read on public.grades for select to authenticated using ((select public.my_role())='superadmin');
drop trigger if exists forsan_audit_change on public.grade_items;
create trigger forsan_audit_change after insert on public.grade_items for each row execute function public.audit_record_change();
drop trigger if exists forsan_audit_change on public.grades;
create trigger forsan_audit_change after insert or update on public.grades for each row execute function public.audit_record_change();

create or replace function public.save_grade_scores(requested_item uuid, entries jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare item public.grade_items; saved integer;
begin
  if public.my_role() is distinct from 'superadmin' then raise insufficient_privilege; end if;
  if jsonb_typeof(entries) is distinct from 'array' then raise exception 'Invalid scores'; end if;
  if jsonb_array_length(entries) not between 1 and 1000 then raise exception 'Invalid score count'; end if;
  select * into strict item from public.grade_items where id=requested_item for update;
  perform 1 from public.students s
  join jsonb_to_recordset(entries) as e(student_id uuid) on s.id=e.student_id
  order by s.id for share of s;
  if exists (
    select 1 from jsonb_to_recordset(entries) as e(student_id uuid, score numeric, previous_score numeric)
    left join public.students s on s.id=e.student_id
    left join public.grades g on g.student_id=e.student_id and g.item_id=item.id
    where s.id is null or e.score is null or e.score < 0 or e.score > item.max_score
       or e.score <> round(e.score,2) or g.score is distinct from e.previous_score
       or (g.id is null and (not s.active or s.grade<>item.grade or s.class_name<>item.section_name))
  ) then raise exception 'Invalid score or roster changed'; end if;
  insert into public.grades(item_id,student_id,score)
  select item.id,e.student_id,e.score from jsonb_to_recordset(entries) as e(student_id uuid,score numeric)
  on conflict (item_id,student_id) do update set score=excluded.score;
  get diagnostics saved=row_count;
  return saved;
end;
$$;
revoke all on function public.save_grade_scores(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_grade_scores(uuid,jsonb) to authenticated;
commit;
