-- Smart Support Desk — self-hosted schema (bonus), migration 001.
-- Applied once by scripts/db-migrate.mjs (the db-migrate service), as the database owner, in one transaction.
-- Same tables and columns as supabase/migrations, so the n8n workflows only need another Postgres credential.
-- Differences from Supabase:
--   * no RLS / auth.uid(): the database is reachable only from the Docker network, and every client has
--     its own least-privilege role (scripts/db-migrate.mjs). Staff authorisation is checked in the app
--     (Better Auth session + support_staff row) before every query.
--   * Better Auth tables ("user", session, account, verification) replace auth.users.
--   * Live dashboard: NOTIFY on ticket changes (LISTEN in the app → SSE) instead of Supabase Realtime.
--   * processed_by is set by the app from the server-side session (the browser never talks to the database).

create extension if not exists vector;

-- ---------------------------------------------------------------- Better Auth
-- Generated with better-auth 1.7.25 getMigrations() (email + password, no plugins).
create table "user" (
  "id" text not null primary key,
  "name" text not null,
  "email" text not null unique,
  "emailVerified" boolean not null,
  "image" text,
  "createdAt" timestamptz default current_timestamp not null,
  "updatedAt" timestamptz default current_timestamp not null
);
create table "session" (
  "id" text not null primary key,
  "expiresAt" timestamptz not null,
  "token" text not null unique,
  "createdAt" timestamptz default current_timestamp not null,
  "updatedAt" timestamptz not null,
  "ipAddress" text,
  "userAgent" text,
  "userId" text not null references "user" ("id") on delete cascade
);
create table "account" (
  "id" text not null primary key,
  "accountId" text not null,
  "providerId" text not null,
  "userId" text not null references "user" ("id") on delete cascade,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope" text,
  "password" text,
  "createdAt" timestamptz default current_timestamp not null,
  "updatedAt" timestamptz not null
);
create table "verification" (
  "id" text not null primary key,
  "identifier" text not null,
  "value" text not null,
  "expiresAt" timestamptz not null,
  "createdAt" timestamptz default current_timestamp not null,
  "updatedAt" timestamptz default current_timestamp not null
);
create index "session_userId_idx" on "session" ("userId");
create index "account_userId_idx" on "account" ("userId");
create index "verification_identifier_idx" on "verification" ("identifier");

-- ---------------------------------------------------------------- Domain
create table public.orders (
  order_number     text primary key check (order_number ~ '^HT-[0-9]{5}$'),
  customer_name    text not null,
  customer_email   text not null,
  product          text not null,
  purchase_date    date not null,
  amount_eur       numeric(10,2) not null check (amount_eur >= 0),
  delivery_status  text not null,
  created_at       timestamptz not null default now()
);
create index orders_customer_email_idx on public.orders (lower(customer_email));

-- Allow-list of approved staff (a Better Auth user without a row here sees nothing).
create table public.support_staff (
  user_id     text primary key references "user" ("id") on delete cascade,
  role        text not null default 'agent' check (role in ('agent', 'manager')),
  full_name   text,
  created_at  timestamptz not null default now()
);

create sequence public.ticket_number_seq;

create table public.tickets (
  id                    bigint generated always as identity primary key,
  ticket_number         text not null unique default (
                          'T-' || to_char(now() at time zone 'Europe/Sofia', 'YYYYMMDD')
                          || '-' || lpad(nextval('public.ticket_number_seq')::text, 4, '0')),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  order_number          text not null references public.orders (order_number),
  customer_name         text not null,
  customer_email        text not null,
  message               text not null,
  image_path            text,
  image_description     text,
  language              text,
  department            text check (department in ('Technical support', 'Returns & refunds',
                          'Shipping & delivery', 'Billing & invoices', 'Other')),
  sentiment             text check (sentiment in ('positive', 'neutral', 'negative')),
  sentiment_strength    numeric(4,3) check (sentiment_strength between 0 and 1),
  sentiment_confidence  numeric(4,3) check (sentiment_confidence between 0 and 1),
  urgency               text check (urgency in ('Low', 'Medium', 'High')),
  ai_summary            text,
  ai_draft_reply        text,
  final_reply           text,
  answer_found_in_kb    boolean,
  refund_requested      boolean not null default false,
  refund_amount         numeric(10,2),
  defect_reported       boolean,
  policy_decision       text,
  status                text not null default 'New' check (status in ('New', 'Auto-answered',
                          'Waiting for approval', 'Approved & sent', 'Rejected', 'Manual review', 'Closed')),
  status_reason         text,
  processed_by          text
);
create index tickets_status_idx on public.tickets (status);
create index tickets_created_at_idx on public.tickets (created_at desc);
create index tickets_order_number_idx on public.tickets (order_number);

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger tickets_set_updated_at
  before update on public.tickets
  for each row execute function public.set_updated_at();

-- Live dashboard: the payload carries only the id (NOTIFY is limited to 8000 bytes);
-- the app reads the row with its own role and streams it to signed-in staff over SSE.
create or replace function public.notify_ticket_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform pg_notify('ticket_changes', json_build_object(
    'op', tg_op,
    'id', case when tg_op = 'DELETE' then old.id else new.id end
  )::text);
  return null;
end;
$$;
create trigger tickets_notify_change
  after insert or update or delete on public.tickets
  for each row execute function public.notify_ticket_change();

-- Knowledge base vectors (n8n PGVector Store node: id / content / metadata / embedding).
create table public.kb_documents (
  id         uuid primary key default gen_random_uuid(),
  content    text not null,
  metadata   jsonb not null default '{}'::jsonb,
  embedding  vector(1536) not null
);
create index kb_documents_embedding_idx on public.kb_documents using hnsw (embedding vector_cosine_ops);
create index kb_documents_source_idx on public.kb_documents ((metadata ->> 'source'));

create table public.security_log (
  id                bigint generated always as identity primary key,
  created_at        timestamptz not null default now(),
  source_field      text not null,
  original_text     text not null,
  detection_reason  text not null,
  ticket_number     text references public.tickets (ticket_number) on delete set null
);
create index security_log_created_at_idx on public.security_log (created_at desc);
create index security_log_ticket_number_idx on public.security_log (ticket_number);

create table public.error_log (
  id             bigint generated always as identity primary key,
  created_at     timestamptz not null default now(),
  workflow_name  text not null,
  node_name      text,
  error_message  text not null,
  execution_url  text
);
create index error_log_created_at_idx on public.error_log (created_at desc);

-- Chat memory for the manager assistant (n8n Postgres Chat Memory node).
create table public.n8n_chat_histories (
  id          serial primary key,
  session_id  varchar(255) not null,
  message     jsonb not null
);
create index n8n_chat_histories_session_idx on public.n8n_chat_histories (session_id);

-- ---------------------------------------------------------------- Seed (Appendix B)
-- Dates are relative to the load day so the 30-day and 24-month rules can be tested.
insert into public.orders (order_number, customer_name, customer_email, product, purchase_date, amount_eur, delivery_status) values
  ('HT-10421', 'Мария Петрова',      'maria.petrova@example.com', 'HT Plug Mini (2 бр.)', current_date - 5,                         39.80, 'Доставена'),
  ('HT-10422', 'Георги Иванов',      'georgi.ivanov@example.com', 'HT Cam Outdoor',       current_date - 12,                       149.00, 'Доставена'),
  ('HT-10423', 'Елена Димитрова',    'elena.d@example.com',       'HT Thermo 2',          current_date - 45,                       129.00, 'Доставена'),
  ('HT-10424', 'Николай Стоянов',    'n.stoyanov@example.com',    'HT Hub + 3 сензора',   (current_date - interval '30 months')::date, 199.00, 'Доставена'),
  ('HT-10425', 'Anna Schmidt',       'anna.schmidt@example.de',   'HT Cam Indoor',        current_date - 3,                         59.00, 'В движение'),
  ('HT-10426', 'Иван Колев',         'ivan.kolev@example.com',    'HT Plug Mini',         current_date - 20,                        19.90, 'Доставена'),
  ('HT-10427', 'Десислава Маринова', 'desi.marinova@example.com', 'HT Thermo 2',          current_date - 8,                        129.00, 'Доставена'),
  ('HT-10428', 'Петър Георгиев',     'p.georgiev@example.com',    'HT Hub',               current_date - 2,                         89.00, 'Неизпратена')
on conflict (order_number) do nothing;
