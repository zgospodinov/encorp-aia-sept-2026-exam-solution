-- Role helpers live in a non-exposed schema (not reachable via the Data API)
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.support_staff s where s.user_id = (select auth.uid()));
$$;

create or replace function private.is_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.support_staff s
                 where s.user_id = (select auth.uid()) and s.role = 'manager');
$$;

revoke all on function private.is_staff() from public, anon;
revoke all on function private.is_manager() from public, anon;
grant execute on function private.is_staff() to authenticated;
grant execute on function private.is_manager() to authenticated;

-- RLS on every table
alter table public.orders              enable row level security;
alter table public.support_staff       enable row level security;
alter table public.tickets             enable row level security;
alter table public.kb_documents        enable row level security;
alter table public.security_log        enable row level security;
alter table public.error_log           enable row level security;
alter table public.n8n_chat_histories  enable row level security;

-- Anonymous visitors never touch tables directly (public form goes through the server API route -> n8n)
revoke all on public.orders, public.support_staff, public.tickets, public.kb_documents,
              public.security_log, public.error_log, public.n8n_chat_histories from anon;
revoke all on sequence public.ticket_number_seq from anon, authenticated;

-- Authenticated users: least privilege, then RLS narrows rows to approved staff
revoke all on public.orders, public.support_staff, public.tickets, public.kb_documents,
              public.security_log, public.error_log, public.n8n_chat_histories from authenticated;
grant select on public.orders, public.support_staff, public.tickets,
                public.security_log, public.error_log to authenticated;
-- Staff may only change workflow fields of a ticket
grant update (status, status_reason, final_reply, processed_by) on public.tickets to authenticated;

create policy "staff read orders" on public.orders
  for select to authenticated using ((select private.is_staff()));

create policy "staff read tickets" on public.tickets
  for select to authenticated using ((select private.is_staff()));

create policy "staff update tickets" on public.tickets
  for update to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

create policy "read own staff row or manager reads all" on public.support_staff
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_manager()));

create policy "manager reads security log" on public.security_log
  for select to authenticated using ((select private.is_manager()));

create policy "manager reads error log" on public.error_log
  for select to authenticated using ((select private.is_manager()));

-- kb_documents and n8n_chat_histories: no client policies (server / n8n only)

-- Live dashboard: stream ticket changes (Realtime respects RLS)
alter publication supabase_realtime add table public.tickets;
