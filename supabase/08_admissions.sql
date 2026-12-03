begin;

create table if not exists public.admission_requests (
  id uuid primary key,
  student_name text not null check (char_length(btrim(student_name)) between 2 and 160),
  guardian_name text not null check (char_length(btrim(guardian_name)) between 2 and 160),
  phone text not null check (phone ~ '^[+]?[0-9]{7,15}$'),
  stage text not null check (stage in ('تمهيدي', 'ابتدائي', 'إعدادي', 'ثانوي')),
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default now()
);

alter table public.admission_requests enable row level security;
revoke all on public.admission_requests from public, anon, authenticated;
grant select on public.admission_requests to authenticated;
drop policy if exists admission_requests_read on public.admission_requests;
create policy admission_requests_read on public.admission_requests
  for select to authenticated
  using ((select public.my_role()) in ('superadmin', 'manager', 'registrar'));

create or replace function public.submit_admission_request(
  request_id uuid, student text, guardian text, guardian_phone text, requested_stage text, request_notes text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.admission_requests (id, student_name, guardian_name, phone, stage, notes)
  values (request_id, btrim(student), btrim(guardian), guardian_phone, requested_stage, btrim(coalesce(request_notes, '')))
  on conflict (id) do nothing;
$$;

revoke all on function public.submit_admission_request(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_admission_request(uuid, text, text, text, text, text) to anon, authenticated;
notify pgrst, 'reload schema';

commit;
