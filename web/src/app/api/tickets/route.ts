import { NextResponse, type NextRequest } from "next/server";
import { callN8nWebhook } from "@/lib/n8n";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { mapN8nTicketResult, type N8nTicketCreated, type SubmitTicketResponse } from "@/lib/tickets/submit";
import { ticketFormSchema, toFieldErrors } from "@/lib/validation/ticket";

// The AI pipeline runs after n8n responds, but R1 + insert can still take a few seconds.
export const maxDuration = 60;

const json = (status: number, body: SubmitTicketResponse) => NextResponse.json(body, { status });

export async function POST(request: NextRequest) {
  if (!rateLimit(`tickets:${clientIp(request.headers)}`, 5, 60_000)) {
    return json(429, { ok: false, message: "Твърде много опити. Моля, изчакайте минута и опитайте отново." });
  }

  const raw: unknown = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object") {
    return json(400, { ok: false, message: "Невалидна заявка." });
  }

  // Honeypot: real users never fill the hidden "website" field.
  if ((raw as Record<string, unknown>).website) {
    return json(400, { ok: false, message: "Невалидна заявка." });
  }

  const parsed = ticketFormSchema.safeParse(raw);
  if (!parsed.success) {
    return json(422, {
      ok: false,
      message: "Някои полета не са попълнени правилно.",
      fieldErrors: toFieldErrors(parsed.error),
    });
  }

  const form = parsed.data;
  const result = await callN8nWebhook<N8nTicketCreated>(process.env.N8N_TICKET_WEBHOOK_URL, {
    customer_name: form.customerName,
    customer_email: form.customerEmail,
    order_number: form.orderNumber,
    message: form.message,
    submitted_at: new Date().toISOString(),
  });

  if (!result.ok) {
    console.error("[api/tickets] n8n call failed", { kind: result.kind, status: result.status });
  }

  const mapped = mapN8nTicketResult(result);
  return json(mapped.status, mapped.body);
}
