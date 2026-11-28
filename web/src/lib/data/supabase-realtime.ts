"use client";

import { getBrowserSupabase } from "@/lib/supabase/client";
import type { Ticket } from "@/lib/types";
import type { TicketRealtime } from "./index";

/**
 * Supabase Realtime adapter. Postgres Changes respect RLS, so the socket must carry the
 * staff user's access token *before* joining the channel — otherwise it joins as anon and
 * every row is filtered out.
 */
export const ticketRealtime: TicketRealtime = {
  subscribe(onChange, onStatus) {
    const supabase = getBrowserSupabase();
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let cancelled = false;

    // Keep the socket token current when the session refreshes.
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.access_token) void supabase.realtime.setAuth(session.access_token);
    });

    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session?.access_token) await supabase.realtime.setAuth(data.session.access_token);
      if (cancelled) return;

      channel = supabase
        .channel("tickets-dashboard")
        .on("postgres_changes", { event: "*", schema: "public", table: "tickets" }, (payload) => {
          if (payload.eventType === "DELETE") {
            const id = (payload.old as Partial<Ticket>).id;
            if (typeof id === "number") onChange({ type: "delete", id });
            return;
          }
          onChange({ type: "upsert", ticket: payload.new as Ticket });
        })
        .subscribe((status) => onStatus?.(status === "SUBSCRIBED"));
    })();

    return () => {
      cancelled = true;
      authListener.subscription.unsubscribe();
      if (channel) void supabase.removeChannel(channel);
    };
  },
};
