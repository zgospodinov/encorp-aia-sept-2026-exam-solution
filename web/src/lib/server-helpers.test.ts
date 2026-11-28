import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { callN8nWebhook, hasContractError } = await import("./n8n");
const { clientIp } = await import("./rate-limit");

describe("callN8nWebhook", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const respond = (status: number, body: unknown) => {
    vi.stubEnv("N8N_WEBHOOK_SECRET", "test-secret");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
    return callN8nWebhook("https://n8n.test/webhook/x", {});
  };

  it("404 from an unregistered webhook (n8n's own JSON) → unavailable", async () => {
    const result = await respond(404, { code: 404, message: 'The requested webhook "POST x" is not registered.' });
    expect(result).toMatchObject({ ok: false, kind: "unavailable" });
  });

  it("422 with a workflow error code → rejected", async () => {
    const result = await respond(422, { error: { code: "ORDER_NOT_FOUND" } });
    expect(result).toMatchObject({ ok: false, kind: "rejected", status: 422 });
  });

  it("detects only the contract error shape", () => {
    expect(hasContractError({ error: { code: "R1" } })).toBe(true);
    expect(hasContractError({ code: 404, message: "not registered" })).toBe(false);
    expect(hasContractError(null)).toBe(false);
  });
});

describe("clientIp", () => {
  it("prefers headers set by the platform over a client-supplied X-Forwarded-For", () => {
    const headers = new Headers({ "x-forwarded-for": "1.1.1.1, 9.9.9.9", "x-real-ip": "9.9.9.9" });
    expect(clientIp(headers)).toBe("9.9.9.9");
    headers.set("x-vercel-forwarded-for", "8.8.8.8");
    expect(clientIp(headers)).toBe("8.8.8.8");
  });

  it("falls back to X-Forwarded-For, then 'unknown'", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "1.1.1.1, 2.2.2.2" }))).toBe("1.1.1.1");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
