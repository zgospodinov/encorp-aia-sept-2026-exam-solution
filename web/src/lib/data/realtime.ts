"use client";

import { getBrowserSupabase } from "@/lib/supabase/client";
import type { Ticket } from "@/lib/types";
import type { TicketRealtime } from "./index";

/** Supabase Realtime adapter. Postgres Changes respect RLS, so only staff receive rows. */
export const ticketRealtime: TicketRealtime = {
  subscribe(onChange, onStatus) {
    const supabase = getBrowserSupabase();
    const channel = supabase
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

    return () => {
      void supabase.removeChannel(channel);
    };
  },
};
