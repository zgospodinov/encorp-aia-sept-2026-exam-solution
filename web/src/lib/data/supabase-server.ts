import "server-only";
import { getServerSupabase } from "@/lib/supabase/server";
import { mergeTickets } from "@/lib/tickets/dashboard";
import { OPEN_STATUSES, type StaffMember, type StaffRole, type Ticket } from "@/lib/types";
import type { AuthService, TicketRepository } from "./index";

const TICKET_COLUMNS = "*";

export async function supabaseTicketRepository(): Promise<TicketRepository> {
  const supabase = await getServerSupabase();
  return {
    async listForDashboard(limit = 200) {
      // Open tickets are always loaded, so old ones never drop out of the list or the stats.
      const [open, recent] = await Promise.all([
        supabase.from("tickets").select(TICKET_COLUMNS).in("status", [...OPEN_STATUSES]),
        supabase.from("tickets").select(TICKET_COLUMNS).order("created_at", { ascending: false }).limit(limit),
      ]);
      const error = open.error ?? recent.error;
      if (error) throw new Error(`Could not load tickets: ${error.message}`);
      return mergeTickets((open.data ?? []) as Ticket[], (recent.data ?? []) as Ticket[]);
    },

    async updateStatus(ticketNumber, change, processedBy, expectedStatus) {
      const { data, error } = await supabase
        .from("tickets")
        .update({
          status: change.status,
          status_reason: change.status_reason ?? null,
          processed_by: processedBy,
        })
        .eq("ticket_number", ticketNumber)
        .eq("status", expectedStatus)
        .select(TICKET_COLUMNS)
        .maybeSingle();
      if (error) throw new Error(`Could not update ticket: ${error.message}`);
      return (data as Ticket | null) ?? null;
    },
  };
}

export async function supabaseAuthService(): Promise<AuthService> {
  const supabase = await getServerSupabase();
  return {
    async currentStaff(): Promise<StaffMember | null> {
      const { data: claimsData } = await supabase.auth.getClaims();
      const claims = claimsData?.claims;
      if (!claims?.sub) return null;
      // RLS returns the row only for the user themself (or for a manager).
      const { data } = await supabase
        .from("support_staff")
        .select("user_id, role, full_name")
        .eq("user_id", claims.sub)
        .maybeSingle();
      if (!data) return null;
      return {
        userId: data.user_id as string,
        email: (claims.email as string | undefined) ?? "",
        role: data.role as StaffRole,
        fullName: (data.full_name as string | null) ?? null,
      };
    },

    async isSignedIn() {
      const { data } = await supabase.auth.getClaims();
      return Boolean(data?.claims?.sub);
    },

    async signInWithPassword(email, password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { ok: false, message: "Грешен имейл или парола." };
      return { ok: true };
    },

    async signOut() {
      await supabase.auth.signOut();
    },
  };
}
