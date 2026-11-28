import "server-only";
import { dataBackend } from "@/lib/backend";
import type { AuthService, TicketRepository } from "./index";
import { postgresAuthService, postgresTicketRepository } from "./postgres-server";
import { supabaseAuthService, supabaseTicketRepository } from "./supabase-server";

/** Server-side entry point: picks the adapter for DATA_BACKEND (default: supabase). */
export function ticketRepository(): Promise<TicketRepository> {
  return dataBackend() === "postgres" ? postgresTicketRepository() : supabaseTicketRepository();
}

export function authService(): Promise<AuthService> {
  return dataBackend() === "postgres" ? postgresAuthService() : supabaseAuthService();
}
