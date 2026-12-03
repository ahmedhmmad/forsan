begin;

alter table public.admission_requests
  add column if not exists status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected')),
  add column if not exists student_id uuid references public.students(id),
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid,
  add column if not exists review_note text not null default ''
    check (char_length(review_note) <= 500);

create or replace function public.review_admission_request(
  request_id uuid, decision text, student_grade text, decision_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  application public.admission_requests%rowtype;
  matched_students uuid[];
  target_student uuid;
  normalized_name text;
  normalized_phone text;
begin
  if coalesce(public.my_role(), '') not in ('superadmin', 'manager', 'registrar') then
    raise exception using errcode = '42501', message = 'Admission review denied';
  end if;
  if decision is null or decision not in ('accepted', 'rejected') then
    raise exception using errcode = '22023', message = 'Invalid admission decision';
  end if;

  select * into strict application from public.admission_requests
    where id = request_id for update;
  if application.status = decision then
    return application.student_id;
  end if;
  if application.status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'admission_already_reviewed';
  end if;

  if decision = 'accepted' then
    if coalesce(char_length(btrim(student_grade)), 0) not between 1 and 80 then
      raise exception using errcode = '22023', message = 'Student grade is required';
    end if;

    -- Serialize matching and insertion, including concurrent writes from the student directory.
    lock table public.students in share row exclusive mode;
    normalized_name := lower(btrim(regexp_replace(application.student_name, '[[:space:]]+', ' ', 'g')));
    normalized_phone := regexp_replace(ltrim(application.phone, '+'), '^20(1[0-9]{9})$', '0\1');
    select array_agg(id) into matched_students
      from public.students
      where lower(btrim(regexp_replace(full_name, '[[:space:]]+', ' ', 'g'))) = normalized_name
        and regexp_replace(
          regexp_replace(regexp_replace(translate(phone, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[^0-9]', '', 'g'), '^00', ''),
          '^20(1[0-9]{9})$', '0\1'
        ) = normalized_phone;

    if cardinality(matched_students) > 1 then
      raise exception using errcode = 'P0001', message = 'admission_multiple_students';
    end if;
    target_student := matched_students[1];
    if target_student is null then
      insert into public.students(full_name, grade, phone)
        values (application.student_name, btrim(student_grade), application.phone)
        returning id into target_student;
    end if;
  end if;

  update public.admission_requests
    set status = decision, student_id = target_student, reviewed_at = now(),
        reviewed_by = auth.uid(), review_note = btrim(coalesce(decision_note, ''))
    where id = request_id;
  return target_student;
end;
$$;

revoke all on function public.review_admission_request(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.review_admission_request(uuid, text, text, text) to authenticated;
notify pgrst, 'reload schema';

commit;
