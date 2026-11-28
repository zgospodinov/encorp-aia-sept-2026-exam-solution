import { describe, expect, it } from "vitest";
import { mapN8nTicketResult } from "./submit";

describe("mapN8nTicketResult", () => {
  it("success → 201 with ticket number", () => {
    expect(mapN8nTicketResult({ ok: true, data: { ticket_number: "T-20261128-0001" } })).toEqual({
      status: 201,
      body: { ok: true, ticketNumber: "T-20261128-0001" },
    });
  });

  it("success without ticket number → 502", () => {
    expect(mapN8nTicketResult({ ok: true, data: {} as never }).status).toBe(502);
  });

  it("R1 order not found and email mismatch give the same message", () => {
    const a = mapN8nTicketResult({ ok: false, kind: "rejected", status: 422, body: { error: { code: "ORDER_NOT_FOUND" } } });
    const b = mapN8nTicketResult({ ok: false, kind: "rejected", status: 422, body: { error: { code: "EMAIL_MISMATCH" } } });
    expect(a.status).toBe(422);
    expect(a.body).toEqual(b.body);
    expect(a.body.ok === false && a.body.message).toMatch(/поръчка/);
  });

  it("n8n down, not configured or wrong secret → 503 without technical details", () => {
    for (const result of [
      { ok: false as const, kind: "unavailable" as const },
      { ok: false as const, kind: "not_configured" as const },
      { ok: false as const, kind: "rejected" as const, status: 403, body: null },
    ]) {
      const mapped = mapN8nTicketResult(result);
      expect(mapped.status).toBe(503);
      expect(JSON.stringify(mapped.body)).not.toMatch(/n8n|webhook/i);
    }
  });

  it("timeout → 504", () => {
    expect(mapN8nTicketResult({ ok: false, kind: "timeout" }).status).toBe(504);
  });

  it("n8n validation error maps to the form field", () => {
    const mapped = mapN8nTicketResult({
      ok: false,
      kind: "rejected",
      status: 422,
      body: { error: { code: "VALIDATION", field: "message" } },
    });
    expect(mapped.body.ok === false && mapped.body.fieldErrors?.message).toBeTruthy();
  });
});
