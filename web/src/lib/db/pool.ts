import "server-only";
import { Pool, types, type PoolConfig } from "pg";

/**
 * Shared connection pool for the self-hosted backend (role ssd_web, least privilege).
 * Type parsers keep rows identical to what Supabase returns, so the UI types do not change:
 * bigint/numeric → number, timestamps/dates → ISO-like strings as sent by Postgres.
 */
const asNumber = (v: string) => Number(v);
const asString = (v: string) => v;
const overrides = new Map<number, (v: string) => unknown>([
  [types.builtins.INT8, asNumber],
  [types.builtins.NUMERIC, asNumber],
  [types.builtins.TIMESTAMPTZ, asString],
  [types.builtins.TIMESTAMP, asString],
  [types.builtins.DATE, asString],
]);
const parsers = {
  getTypeParser: ((oid: number, format?: "text" | "binary") =>
    overrides.get(oid) ?? types.getTypeParser(oid, format as "text")) as typeof types.getTypeParser,
};

export function databaseUrl(): string {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing DATABASE_URL (required when DATA_BACKEND=postgres)");
  return connectionString;
}

function createPool(config: PoolConfig): Pool {
  const pool = new Pool({ connectionString: databaseUrl(), idleTimeoutMillis: 30_000, ...config });
  pool.on("error", (error) => console.error("[db] idle client error", error.message));
  return pool;
}

const globalForPool = globalThis as unknown as { ssdPool?: Pool; ssdAuthPool?: Pool };

/** App queries (tickets, staff): Supabase-compatible row shapes. */
export function getPool(): Pool {
  globalForPool.ssdPool ??= createPool({ max: 10, types: parsers, application_name: "ssd-web" });
  return globalForPool.ssdPool;
}

/** Better Auth: default pg parsers (it expects Date objects for its own timestamps). */
export function getAuthPool(): Pool {
  globalForPool.ssdAuthPool ??= createPool({ max: 5, application_name: "ssd-web-auth" });
  return globalForPool.ssdAuthPool;
}
