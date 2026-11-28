"use client";

import type { TicketRealtime } from "./index";
import { sseTicketRealtime } from "./sse-realtime";
import { ticketRealtime as supabaseTicketRealtime } from "./supabase-realtime";

export type RealtimeKind = "supabase" | "sse";

export function getTicketRealtime(kind: RealtimeKind): TicketRealtime {
  return kind === "sse" ? sseTicketRealtime : supabaseTicketRealtime;
}
