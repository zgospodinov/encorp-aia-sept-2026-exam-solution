-- Explicit deny for server-only tables (documents intent, clears rls_enabled_no_policy)
create policy "server only - no client access" on public.kb_documents
  as restrictive for all to anon, authenticated using (false) with check (false);

create policy "server only - no client access" on public.n8n_chat_histories
  as restrictive for all to anon, authenticated using (false) with check (false);

-- Cover FK used when joining detections to tickets
create index security_log_ticket_number_idx on public.security_log (ticket_number);
