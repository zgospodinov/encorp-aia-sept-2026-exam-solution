"use server";

import { z } from "zod";
import { authService, ticketRepository } from "@/lib/data/server";
import { TICKET_STATUSES, type Ticket } from "@/lib/types";

const statusChange = z.object({
  ticketNumber: z.string().regex(/^T-\d{8}-\d{4,}$/),
  status: z.enum(TICKET_STATUSES),
  statusReason: z.string().trim().max(500).optional(),
});

export type UpdateStatusResult = { ok: true; ticket: Ticket } | { ok: false; message: string };

export async function updateTicketStatus(input: z.input<typeof statusChange>): Promise<UpdateStatusResult> {
  const parsed = statusChange.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Невалидни данни за смяна на статус." };

  const staff = await (await authService()).currentStaff();
  if (!staff) return { ok: false, message: "Нямате права за тази операция." };

  try {
    const repo = await ticketRepository();
    const ticket = await repo.updateStatus(
      parsed.data.ticketNumber,
      { status: parsed.data.status, status_reason: parsed.data.statusReason || null },
      staff.email || staff.userId,
    );
    return { ok: true, ticket };
  } catch (error) {
    console.error("[dashboard] status update failed", error);
    return { ok: false, message: "Статусът не беше записан. Опитайте отново." };
  }
}
