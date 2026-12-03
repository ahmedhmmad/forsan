begin;
create table if not exists public.grade_teacher_assignments (
  item_id uuid not null references public.grade_items(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  primary key (item_id,teacher_id)
);
alter table public.grade_teacher_assignments enable row level security;
revoke all on public.grade_teacher_assignments from public,anon,authenticated;
grant select, insert, delete on public.grade_teacher_assignments to authenticated;
drop policy if exists grade_assignments_admin on public.grade_teacher_assignments;
create policy grade_assignments_admin on public.grade_teacher_assignments to authenticated
using ((select public.my_role())='superadmin')
with check ((select public.my_role())='superadmin' and exists
  (select 1 from public.profiles p where p.id=teacher_id and p.role='teacher'));

create or replace function public.teacher_can_grade(requested_item uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select public.my_role())='teacher',false) and exists (
   select 1 from public.grade_teacher_assignments a
   where a.item_id=requested_item and a.teacher_id=(select auth.uid())
 );
$$;
revoke all on function public.teacher_can_grade(uuid) from public,anon,authenticated;
grant execute on function public.teacher_can_grade(uuid) to authenticated;

drop policy if exists grade_items_teacher on public.grade_items;
create policy grade_items_teacher on public.grade_items for select to authenticated
using (public.teacher_can_grade(id));

create or replace function public.teacher_grade_roster(requested_item uuid)
returns table(student_id uuid, full_name text, score numeric)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.teacher_can_grade(requested_item) then raise insufficient_privilege; end if;
 return query
 select s.id,s.full_name,g.score
 from public.grade_items i
 join public.students s on s.grade=i.grade and s.class_name=i.section_name and s.active
 left join public.grades g on g.item_id=i.id and g.student_id=s.id
 where i.id=requested_item order by s.full_name,s.id;
end;
$$;

create or replace function public.save_teacher_grade_scores(requested_item uuid, entries jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare item public.grade_items; saved integer;
begin
 if not public.teacher_can_grade(requested_item) then raise insufficient_privilege; end if;
 if jsonb_typeof(entries) is distinct from 'array' then raise exception 'Invalid scores'; end if;
 if jsonb_array_length(entries) not between 1 and 1000 then raise exception 'Invalid score count'; end if;
 select * into strict item from public.grade_items where id=requested_item for update;
 perform 1 from public.grade_teacher_assignments a
  where a.item_id=requested_item and a.teacher_id=auth.uid() for share;
 if not found or public.my_role() is distinct from 'teacher' then raise insufficient_privilege; end if;
 perform 1 from public.students s
  join jsonb_to_recordset(entries) as e(student_id uuid) on s.id=e.student_id
  order by s.id for share of s;
 if exists (
   select 1 from jsonb_to_recordset(entries) as e(student_id uuid,score numeric,previous_score numeric)
   left join public.students s on s.id=e.student_id
   left join public.grades g on g.student_id=e.student_id and g.item_id=item.id
   where s.id is null or not s.active or s.grade<>item.grade or s.class_name<>item.section_name
      or e.score is null or e.score<0 or e.score>item.max_score or e.score<>round(e.score,2)
      or g.score is distinct from e.previous_score
 ) then raise exception 'Invalid score or roster changed'; end if;
 insert into public.grades(item_id,student_id,score)
 select item.id,e.student_id,e.score from jsonb_to_recordset(entries) as e(student_id uuid,score numeric)
 on conflict(item_id,student_id) do update set score=excluded.score;
 get diagnostics saved=row_count;
 return saved;
end;
$$;
revoke all on function public.teacher_grade_roster(uuid),public.save_teacher_grade_scores(uuid,jsonb)
 from public,anon,authenticated;
grant execute on function public.teacher_grade_roster(uuid),public.save_teacher_grade_scores(uuid,jsonb) to authenticated;
commit;
