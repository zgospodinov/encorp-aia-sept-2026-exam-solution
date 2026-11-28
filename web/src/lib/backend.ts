/**
 * Which data backend this deployment uses. Read at runtime on the server, so the same image
 * works on Vercel (Supabase) and on the self-hosted stack (Postgres + Better Auth + SSE).
 */
export type DataBackend = "supabase" | "postgres";

export function dataBackend(env: Record<string, string | undefined> = process.env): DataBackend {
  return env.DATA_BACKEND === "postgres" ? "postgres" : "supabase";
}
