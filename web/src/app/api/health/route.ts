import { NextResponse } from "next/server";
import { dataBackend } from "@/lib/backend";
import { getPool } from "@/lib/db/pool";

/** Container healthcheck. On the self-hosted backend it also checks the database. No details leak. */
export const dynamic = "force-dynamic";

export async function GET() {
  if (dataBackend() === "postgres") {
    try {
      await getPool().query("select 1");
    } catch {
      return NextResponse.json({ ok: false }, { status: 503 });
    }
  }
  return NextResponse.json({ ok: true });
}
