-- P6 review hardening

-- 1) Staff must not write final_reply directly: WF-3 skips tickets that already have one,
--    so a direct write would silently stop the customer reply. Only n8n (postgres role) writes it.
revoke update (final_reply) on public.tickets from authenticated;

-- 2) processed_by is set by the database for dashboard (authenticated) updates, so it cannot be forged.
--    n8n connects without a JWT (auth.uid() is null) and keeps its own value.
create or replace function private.set_processed_by_from_jwt()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    new.processed_by := coalesce((select auth.jwt() ->> 'email'), (select auth.uid())::text);
  end if;
  return new;
end;
$$;

revoke all on function private.set_processed_by_from_jwt() from public, anon, authenticated;

create trigger tickets_set_processed_by
  before update on public.tickets
  for each row execute function private.set_processed_by_from_jwt();

-- 3) No direct anonymous uploads: photos (P5) go through signed upload URLs issued by the API route.
drop policy if exists "anon upload ticket images" on storage.objects;
