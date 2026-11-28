import "server-only";
import { getServerSupabase } from "@/lib/supabase/server";
import type { StaffMember, StaffRole, Ticket } from "@/lib/types";
import type { AuthService, TicketRepository } from "./index";

const TICKET_COLUMNS = "*";

export async function ticketRepository(): Promise<TicketRepository> {
  const supabase = await getServerSupabase();
  return {
    async listRecent(limit = 200) {
      const { data, error } = await supabase
        .from("tickets")
        .select(TICKET_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(`Could not load tickets: ${error.message}`);
      return (data ?? []) as Ticket[];
    },

    async updateStatus(ticketNumber, change, processedBy) {
      const { data, error } = await supabase
        .from("tickets")
        .update({
          status: change.status,
          status_reason: change.status_reason ?? null,
          processed_by: processedBy,
        })
        .eq("ticket_number", ticketNumber)
        .select(TICKET_COLUMNS)
        .single();
      if (error) throw new Error(`Could not update ticket: ${error.message}`);
      return data as Ticket;
    },
  };
}

export async function authService(): Promise<AuthService> {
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
