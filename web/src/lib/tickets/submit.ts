import type { N8nResult } from "@/lib/n8n";
import type { FieldErrors } from "@/lib/validation/ticket";

/** What WF-2 returns on success (docs/api-contract.md). */
export interface N8nTicketCreated {
  ticket_number: string;
}

/** What WF-2 returns when it refuses a request (R1 or its own validation). */
interface N8nTicketError {
  error?: { code?: string; message?: string; field?: string };
}

/** Response of POST /api/tickets to the browser. */
export type SubmitTicketResponse =
  | { ok: true; ticketNumber: string }
  | { ok: false; message: string; fieldErrors?: FieldErrors };

export interface MappedResponse {
  status: number;
  body: SubmitTicketResponse;
}

const R1_MESSAGE =
  "Не намираме поръчка с този номер и имейл. Проверете номера (HT-12345) и използвайте имейла, с който сте поръчали.";
const UNAVAILABLE_MESSAGE =
  "В момента не можем да приемем запитването. Моля, опитайте отново след няколко минути.";
const TIMEOUT_MESSAGE =
  "Обработката отне твърде дълго. Запитването може вече да е прието — моля, изчакайте отговор на имейла от поръчката, преди да го изпратите отново.";

const FIELD_BY_N8N_NAME: Record<string, keyof FieldErrors> = {
  customer_name: "customerName",
  customer_email: "customerEmail",
  order_number: "orderNumber",
  message: "message",
};

/** Translates the n8n webhook outcome into a clear, safe message for the customer. */
export function mapN8nTicketResult(result: N8nResult<N8nTicketCreated>): MappedResponse {
  if (result.ok) {
    const ticketNumber = result.data?.ticket_number;
    if (typeof ticketNumber === "string" && ticketNumber.length > 0) {
      return { status: 201, body: { ok: true, ticketNumber } };
    }
    return { status: 502, body: { ok: false, message: UNAVAILABLE_MESSAGE } };
  }

  switch (result.kind) {
    case "timeout":
      return { status: 504, body: { ok: false, message: TIMEOUT_MESSAGE } };
    case "not_configured":
    case "unavailable":
      return { status: 503, body: { ok: false, message: UNAVAILABLE_MESSAGE } };
    case "rejected": {
      const error = (result.body as N8nTicketError | null)?.error;
      const code = error?.code;
      if (code === "ORDER_NOT_FOUND" || code === "EMAIL_MISMATCH" || code === "R1") {
        // Same message for both cases: do not reveal which orders exist.
        return {
          status: 422,
          body: { ok: false, message: R1_MESSAGE, fieldErrors: { orderNumber: " ", customerEmail: " " } },
        };
      }
      if (code === "VALIDATION") {
        const field = error?.field ? FIELD_BY_N8N_NAME[error.field] : undefined;
        const message = "Някои полета не са попълнени правилно.";
        return {
          status: 422,
          body: { ok: false, message, fieldErrors: field ? { [field]: "Проверете това поле." } : undefined },
        };
      }
      if (result.status === 401 || result.status === 403) {
        // Wrong shared secret: our misconfiguration, not the customer's fault.
        return { status: 503, body: { ok: false, message: UNAVAILABLE_MESSAGE } };
      }
      return { status: 422, body: { ok: false, message: "Запитването не беше прието. Проверете данните и опитайте отново." } };
    }
  }
}
