import { DEPARTMENTS, OPEN_STATUSES, URGENCIES, type Ticket, type TicketStatus } from "@/lib/types";

export interface TicketFilters {
  status: string; // "" = all, "open" = all open statuses
  department: string;
  urgency: string;
  search: string;
}

export const EMPTY_FILTERS: TicketFilters = { status: "", department: "", urgency: "", search: "" };

export const isOpen = (t: Pick<Ticket, "status">) => OPEN_STATUSES.includes(t.status as TicketStatus);

export function filterTickets(tickets: Ticket[], f: TicketFilters): Ticket[] {
  const q = f.search.trim().toLowerCase();
  return tickets.filter((t) => {
    if (f.status === "open" ? !isOpen(t) : f.status && t.status !== f.status) return false;
    if (f.department && t.department !== f.department) return false;
    if (f.urgency && t.urgency !== f.urgency) return false;
    if (q) {
      const haystack = `${t.ticket_number} ${t.order_number} ${t.customer_name} ${t.customer_email}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

/** Newest first; open High tickets float to the top so they are not missed. */
export function sortTickets(tickets: Ticket[]): Ticket[] {
  return [...tickets].sort((a, b) => {
    const aHot = isOpen(a) && a.urgency === "High" ? 0 : 1;
    const bHot = isOpen(b) && b.urgency === "High" ? 0 : 1;
    if (aHot !== bHot) return aHot - bHot;
    return b.created_at.localeCompare(a.created_at);
  });
}

export interface OpenStats {
  total: number;
  byDepartment: Record<string, number>;
  byUrgency: Record<string, number>;
}

/** Counts of open tickets per department and urgency ("Unassigned" while AI is still running). */
export function openStats(tickets: Ticket[]): OpenStats {
  const byDepartment: Record<string, number> = Object.fromEntries(DEPARTMENTS.map((d) => [d, 0]));
  const byUrgency: Record<string, number> = Object.fromEntries(URGENCIES.map((u) => [u, 0]));
  let total = 0;
  for (const t of tickets) {
    if (!isOpen(t)) continue;
    total += 1;
    const d = t.department ?? "Unassigned";
    byDepartment[d] = (byDepartment[d] ?? 0) + 1;
    const u = t.urgency ?? "Unassigned";
    byUrgency[u] = (byUrgency[u] ?? 0) + 1;
  }
  return { total, byDepartment, byUrgency };
}

/** Union of ticket lists by id (later lists win), newest first. */
export function mergeTickets(...lists: Ticket[][]): Ticket[] {
  const byId = new Map<number, Ticket>();
  for (const list of lists) for (const t of list) byId.set(t.id, t);
  return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Applies a Realtime change to the list (insert or replace by id). */
export function upsertTicket(tickets: Ticket[], ticket: Ticket): Ticket[] {
  const index = tickets.findIndex((t) => t.id === ticket.id);
  if (index === -1) return [ticket, ...tickets];
  const next = [...tickets];
  next[index] = ticket;
  return next;
}
