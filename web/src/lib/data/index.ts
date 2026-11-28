/**
 * Data access layer. The UI depends only on these interfaces. DATA_BACKEND picks the adapter:
 * Supabase (./supabase-*.ts, Vercel) or `pg` + Better Auth + SSE (./postgres-*.ts, self-hosted).
 */
import type { StaffMember, Ticket, TicketStatusChange } from "@/lib/types";

export interface TicketRepository {
  /** All open tickets plus the latest `limit` tickets of any status, newest first. */
  listForDashboard(limit?: number): Promise<Ticket[]>;
  /**
   * Changes the status only if it is still `expectedStatus` (optimistic check against the
   * workflows changing it meanwhile). Returns null when it was changed by someone else.
   */
  updateStatus(
    ticketNumber: string,
    change: TicketStatusChange,
    processedBy: string,
    expectedStatus: string,
  ): Promise<Ticket | null>;
}

export interface AuthService {
  /** Signed-in user who is in support_staff, or null (not signed in / not approved). */
  currentStaff(): Promise<StaffMember | null>;
  /** True when there is a valid session, even if the user is not in support_staff. */
  isSignedIn(): Promise<boolean>;
  signInWithPassword(email: string, password: string): Promise<{ ok: true } | { ok: false; message: string }>;
  signOut(): Promise<void>;
}

export type TicketChange =
  | { type: "upsert"; ticket: Ticket }
  | { type: "delete"; id: number }
  /** Full dashboard list, sent by the SSE stream after a reconnect so missed changes are not lost. */
  | { type: "snapshot"; tickets: Ticket[] };

export interface TicketRealtime {
  /** Streams ticket inserts/updates the current user may see. Returns an unsubscribe function. */
  subscribe(onChange: (change: TicketChange) => void, onStatus?: (connected: boolean) => void): () => void;
}
