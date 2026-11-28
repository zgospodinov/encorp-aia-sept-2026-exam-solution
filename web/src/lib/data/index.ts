/**
 * Data access layer. The UI depends only on these interfaces; today they are backed by
 * Supabase (./supabase-*.ts). The self-hosted bonus swaps in a `pg` + Better Auth + SSE adapter.
 */
import type { StaffMember, Ticket, TicketStatusChange } from "@/lib/types";

export interface TicketRepository {
  listRecent(limit?: number): Promise<Ticket[]>;
  updateStatus(ticketNumber: string, change: TicketStatusChange, processedBy: string): Promise<Ticket>;
}

export interface AuthService {
  /** Signed-in user who is in support_staff, or null (not signed in / not approved). */
  currentStaff(): Promise<StaffMember | null>;
  signInWithPassword(email: string, password: string): Promise<{ ok: true } | { ok: false; message: string }>;
  signOut(): Promise<void>;
}

export type TicketChange = { type: "upsert"; ticket: Ticket } | { type: "delete"; id: number };

export interface TicketRealtime {
  /** Streams ticket inserts/updates the current user may see. Returns an unsubscribe function. */
  subscribe(onChange: (change: TicketChange) => void, onStatus?: (connected: boolean) => void): () => void;
}
