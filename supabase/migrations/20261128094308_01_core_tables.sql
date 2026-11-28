-- Smart Support Desk: core domain tables (orders, staff, tickets)
create extension if not exists vector with schema extensions;

-- Orders (manual PoC seed, no shop integration yet)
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
comment on table public.orders is 'Customer orders. Source of truth for dates and amounts used by policy rules R1-R5.';

-- Approved support staff (agents and managers)
create table public.support_staff (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  role        text not null default 'agent' check (role in ('agent', 'manager')),
  full_name   text,
  created_at  timestamptz not null default now()
);
comment on table public.support_staff is 'Allow-list of approved support staff. Only users listed here can read tickets (enforced by RLS).';

-- Tickets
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
comment on column public.tickets.policy_decision is 'Applied rule, e.g. R2, R6 (underlying: R5).';

-- Keep updated_at current
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger tickets_set_updated_at
  before update on public.tickets
  for each row execute function public.set_updated_at();
