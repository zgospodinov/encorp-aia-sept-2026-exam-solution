import { describe, expect, it } from "vitest";
import type { Ticket } from "@/lib/types";
import { EMPTY_FILTERS, filterTickets, mergeTickets, openStats, sortTickets, upsertTicket } from "./dashboard";

let nextId = 1;
const ticket = (over: Partial<Ticket>): Ticket =>
  ({
    id: nextId++,
    ticket_number: `T-20261128-000${nextId}`,
    created_at: "2026-11-28T10:00:00Z",
    order_number: "HT-10421",
    customer_name: "Мария",
    customer_email: "m@example.com",
    status: "New",
    department: null,
    urgency: null,
    ...over,
  }) as Ticket;

const tickets = [
  ticket({ status: "Waiting for approval", department: "Returns & refunds", urgency: "High", created_at: "2026-11-28T08:00:00Z" }),
  ticket({ status: "Auto-answered", department: "Technical support", urgency: "Low", created_at: "2026-11-28T11:00:00Z" }),
  ticket({ status: "Manual review", department: "Other", urgency: "Medium", created_at: "2026-11-28T09:00:00Z" }),
  ticket({ status: "New", created_at: "2026-11-28T12:00:00Z" }),
];

describe("dashboard helpers", () => {
  it("filters open tickets", () => {
    expect(filterTickets(tickets, { ...EMPTY_FILTERS, status: "open" })).toHaveLength(3);
  });

  it("filters by department, urgency and search", () => {
    expect(filterTickets(tickets, { ...EMPTY_FILTERS, department: "Other" })).toHaveLength(1);
    expect(filterTickets(tickets, { ...EMPTY_FILTERS, urgency: "High" })).toHaveLength(1);
    expect(filterTickets(tickets, { ...EMPTY_FILTERS, search: "ht-10421" })).toHaveLength(4);
  });

  it("puts open High tickets first, then newest", () => {
    const sorted = sortTickets(tickets);
    expect(sorted[0].urgency).toBe("High");
    expect(sorted[1].status).toBe("New");
  });

  it("counts open tickets per department and urgency", () => {
    const stats = openStats(tickets);
    expect(stats.total).toBe(3);
    expect(stats.byDepartment["Returns & refunds"]).toBe(1);
    expect(stats.byDepartment["Technical support"]).toBe(0);
    expect(stats.byDepartment.Unassigned).toBe(1);
    expect(stats.byUrgency.High).toBe(1);
  });

  it("upserts realtime rows", () => {
    const updated = { ...tickets[3], status: "Auto-answered" };
    expect(upsertTicket(tickets, updated)[3].status).toBe("Auto-answered");
    expect(upsertTicket(tickets, ticket({}))).toHaveLength(5);
  });

  it("mergeTickets keeps one copy per id, newest first", () => {
    const merged = mergeTickets([tickets[0], tickets[2]], [tickets[0], tickets[1], tickets[3]]);
    expect(merged.map((t) => t.id)).toEqual([tickets[3].id, tickets[1].id, tickets[2].id, tickets[0].id]);
  });
});
