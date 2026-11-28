-- Knowledge base vectors (n8n PGVector Store node: id / content / metadata / embedding)
create table public.kb_documents (
  id         uuid primary key default gen_random_uuid(),
  content    text not null,
  metadata   jsonb not null default '{}'::jsonb,
  embedding  extensions.vector(1536) not null
);
create index kb_documents_embedding_idx on public.kb_documents
  using hnsw (embedding extensions.vector_cosine_ops);
create index kb_documents_source_idx on public.kb_documents ((metadata ->> 'source'));
comment on table public.kb_documents is 'Support handbook chunks. Dimension 1536 = text-embedding-3-large with dimensions=1536.';

-- Prompt-injection / jailbreak detections
create table public.security_log (
  id                bigint generated always as identity primary key,
  created_at        timestamptz not null default now(),
  source_field      text not null,
  original_text     text not null,
  detection_reason  text not null,
  ticket_number     text references public.tickets (ticket_number) on delete set null
);
create index security_log_created_at_idx on public.security_log (created_at desc);

-- Workflow errors (written by n8n Error Workflow)
create table public.error_log (
  id             bigint generated always as identity primary key,
  created_at     timestamptz not null default now(),
  workflow_name  text not null,
  node_name      text,
  error_message  text not null,
  execution_url  text
);
create index error_log_created_at_idx on public.error_log (created_at desc);

-- Chat memory for the manager assistant (n8n Postgres Chat Memory node)
create table public.n8n_chat_histories (
  id          serial primary key,
  session_id  varchar(255) not null,
  message     jsonb not null
);
create index n8n_chat_histories_session_idx on public.n8n_chat_histories (session_id);
