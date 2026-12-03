begin;

create or replace function public.get_admission_status(request_reference uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select status from public.admission_requests where id = request_reference;
$$;

revoke all on function public.get_admission_status(uuid) from public, anon, authenticated;
grant execute on function public.get_admission_status(uuid) to anon, authenticated;
notify pgrst, 'reload schema';

commit;
