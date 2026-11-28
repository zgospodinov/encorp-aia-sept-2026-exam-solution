import "server-only";
import { headers } from "next/headers";
import { getAuth } from "@/lib/auth/better-auth";
import { getPool } from "@/lib/db/pool";
import { mergeTickets } from "@/lib/tickets/dashboard";
import { OPEN_STATUSES, type StaffMember, type StaffRole, type Ticket } from "@/lib/types";
import type { AuthService, TicketRepository } from "./index";

/**
 * Self-hosted adapter: `pg` (role ssd_web) + Better Auth.
 * There is no RLS here, so every caller checks currentStaff() first (dashboard page, server
 * actions, SSE route) — the same rule RLS enforced on Supabase. Queries are parameterised.
 */

/** Same columns the dashboard reads on Supabase (final_reply is not granted for writes there either). */
const TICKET_COLUMNS = `id, ticket_number, created_at, updated_at, order_number, customer_name, customer_email,
  message, image_path, image_description, language, department, sentiment, sentiment_strength,
  sentiment_confidence, urgency, ai_summary, ai_draft_reply, final_reply, answer_found_in_kb,
  refund_requested, refund_amount, defect_reported, policy_decision, status, status_reason, processed_by`;

export async function postgresTicketRepository(): Promise<TicketRepository> {
  const pool = getPool();
  return {
    async listForDashboard(limit = 200) {
      const [open, recent] = await Promise.all([
        pool.query<Ticket>(`select ${TICKET_COLUMNS} from public.tickets where status = any($1::text[])`, [
          [...OPEN_STATUSES],
        ]),
        pool.query<Ticket>(`select ${TICKET_COLUMNS} from public.tickets order by created_at desc limit $1`, [limit]),
      ]);
      return mergeTickets(open.rows, recent.rows);
    },

    async updateStatus(ticketNumber, change, processedBy, expectedStatus) {
      const { rows } = await pool.query<Ticket>(
        `update public.tickets
            set status = $1, status_reason = $2, processed_by = $3
          where ticket_number = $4 and status = $5
          returning ${TICKET_COLUMNS}`,
        [change.status, change.status_reason ?? null, processedBy, ticketNumber, expectedStatus],
      );
      return rows[0] ?? null;
    },
  };
}

/** One ticket by id, for the live stream. */
export async function findTicketById(id: number): Promise<Ticket | null> {
  const { rows } = await getPool().query<Ticket>(`select ${TICKET_COLUMNS} from public.tickets where id = $1`, [id]);
  return rows[0] ?? null;
}

export async function staffForUser(userId: string, email: string): Promise<StaffMember | null> {
  const { rows } = await getPool().query<{ user_id: string; role: StaffRole; full_name: string | null }>(
    "select user_id, role, full_name from public.support_staff where user_id = $1",
    [userId],
  );
  const row = rows[0];
  return row ? { userId: row.user_id, email, role: row.role, fullName: row.full_name } : null;
}

/** Session from the request cookies (validated against the session table by Better Auth). */
export async function sessionUser(requestHeaders?: Headers): Promise<{ id: string; email: string } | null> {
  const session = await getAuth().api.getSession({ headers: requestHeaders ?? (await headers()) });
  return session?.user ? { id: session.user.id, email: session.user.email } : null;
}

export async function postgresAuthService(): Promise<AuthService> {
  const auth = getAuth();
  return {
    async currentStaff() {
      const user = await sessionUser();
      return user ? staffForUser(user.id, user.email) : null;
    },

    async isSignedIn() {
      return (await sessionUser()) !== null;
    },

    async signInWithPassword(email, password) {
      try {
        await auth.api.signInEmail({ body: { email, password }, headers: await headers() });
        return { ok: true };
      } catch {
        // Same message for unknown e-mail and wrong password (no account enumeration).
        return { ok: false, message: "Грешен имейл или парола." };
      }
    },

    async signOut() {
      try {
        await auth.api.signOut({ headers: await headers() });
      } catch {
        // No session — nothing to sign out of.
      }
    },
  };
}
