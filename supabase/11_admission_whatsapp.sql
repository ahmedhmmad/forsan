begin;

create table if not exists public.admission_whatsapp_outbox (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.admission_requests(id),
  event text not null check (event in ('received', 'accepted', 'rejected')),
  phone text not null,
  enqueued_at timestamptz not null default now(),
  next_attempt_at timestamptz not null default now(),
  attempts integer not null default 0,
  provider_queued_at timestamptz,
  failed_at timestamptz,
  unique (request_id, event)
);

alter table public.admission_whatsapp_outbox enable row level security;
revoke all on public.admission_whatsapp_outbox from public, anon, authenticated;
grant select, update on public.admission_whatsapp_outbox to service_role;

create or replace function public.enqueue_admission_whatsapp()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.admission_whatsapp_outbox(request_id, event, phone)
      values (new.id, 'received', new.phone) on conflict (request_id, event) do nothing;
  elsif old.status = 'pending' and new.status in ('accepted', 'rejected') then
    insert into public.admission_whatsapp_outbox(request_id, event, phone)
      values (new.id, new.status, new.phone) on conflict (request_id, event) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.enqueue_admission_whatsapp() from public, anon, authenticated;
create or replace trigger admission_whatsapp_events
  after insert or update of status on public.admission_requests
  for each row execute function public.enqueue_admission_whatsapp();

notify pgrst, 'reload schema';
commit;
