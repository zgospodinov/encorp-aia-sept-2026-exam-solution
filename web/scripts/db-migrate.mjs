#!/usr/bin/env node
/**
 * One-shot database setup for the self-hosted stack (the `db-migrate` service in deploy/docker-compose.yml).
 * Safe to run on every deploy:
 *   1. applies db/NNN_*.sql files that are not in public.schema_migrations yet (each in a transaction);
 *   2. creates/updates the least-privilege login roles and re-applies their grants;
 *   3. creates n8n's own database.
 *
 * Connects as the database owner via the standard PG* variables (PGHOST, PGUSER, PGPASSWORD, PGDATABASE).
 * Role passwords come from SSD_WEB_DB_PASSWORD, SSD_N8N_DB_PASSWORD, N8N_DB_PASSWORD and are passed
 * through format('%L'), never concatenated into SQL.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const here = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = process.env.MIGRATIONS_DIR ?? path.join(here, "..", "db");

const ROLES = [
  { name: "ssd_web", env: "SSD_WEB_DB_PASSWORD" },
  { name: "ssd_n8n", env: "SSD_N8N_DB_PASSWORD" },
  { name: "n8n", env: "N8N_DB_PASSWORD" },
];

/** Grants are idempotent, so they are re-applied on every run (also after new migrations). */
const GRANTS = (db) => `
revoke all on database ${db} from public;
grant connect on database ${db} to ssd_web, ssd_n8n;
revoke create on schema public from public;
grant usage on schema public to ssd_web, ssd_n8n;

-- App: dashboard reads + status changes (same columns as the Supabase column grant), Better Auth tables.
grant select on public.orders, public.support_staff, public.tickets to ssd_web;
grant update (status, status_reason, processed_by) on public.tickets to ssd_web;
grant select, insert, update, delete on "user", "session", "account", "verification" to ssd_web;

-- n8n workflows (WF-0…WF-3): no access to the auth tables.
grant select on public.orders to ssd_n8n;
grant select, insert, update on public.tickets, public.security_log, public.error_log to ssd_n8n;
grant usage on sequence public.ticket_number_seq to ssd_n8n;
grant select, insert, update, delete on public.kb_documents, public.n8n_chat_histories to ssd_n8n;
grant usage on sequence public.n8n_chat_histories_id_seq to ssd_n8n;
-- PGVector Store / Postgres Chat Memory run CREATE TABLE IF NOT EXISTS, which needs CREATE on the schema
-- even when the table exists. The role still cannot read or change other roles' tables.
grant create on schema public to ssd_n8n;
`;

const log = (msg) => process.stdout.write(`[db-migrate] ${msg}\n`);

async function applyMigrations(client) {
  await client.query(
    "create table if not exists public.schema_migrations (version text primary key, applied_at timestamptz not null default now())",
  );
  const { rows } = await client.query("select version from public.schema_migrations");
  const applied = new Set(rows.map((r) => r.version));
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort();

  for (const file of files) {
    const version = file.replace(/\.sql$/, "");
    if (applied.has(version)) continue;
    const sql = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("insert into public.schema_migrations (version) values ($1)", [version]);
      await client.query("commit");
      log(`applied ${version}`);
    } catch (error) {
      await client.query("rollback");
      throw new Error(`${version} failed: ${error.message}`);
    }
  }
}

async function ensureRoles(client) {
  for (const role of ROLES) {
    const password = process.env[role.env];
    if (!password || password.length < 16) throw new Error(`${role.env} is required (min 16 characters)`);
    const { rowCount } = await client.query("select 1 from pg_roles where rolname = $1", [role.name]);
    const verb = rowCount ? "alter" : "create";
    const { rows } = await client.query(`select format('${verb} role %I login password %L', $1::text, $2::text) as sql`, [
      role.name,
      password,
    ]);
    await client.query(rows[0].sql);
    log(`${verb === "create" ? "created" : "updated"} role ${role.name}`);
  }
}

async function ensureN8nDatabase(client) {
  const { rowCount } = await client.query("select 1 from pg_database where datname = 'n8n'");
  if (!rowCount) {
    await client.query("create database n8n owner n8n"); // cannot run inside a transaction
    log("created database n8n");
  }
  await client.query("revoke all on database n8n from public");
}

async function main() {
  const client = new pg.Client({ application_name: "ssd-db-migrate" });
  await client.connect();
  try {
    await applyMigrations(client);
    await ensureRoles(client);
    const { rows } = await client.query("select quote_ident(current_database()) as db");
    await client.query(GRANTS(rows[0].db));
    log("grants applied");
    await ensureN8nDatabase(client);
    log("done");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  process.stderr.write(`[db-migrate] ${error.message}\n`);
  process.exit(1);
});
