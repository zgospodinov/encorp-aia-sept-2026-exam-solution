import "server-only";

/**
 * Server-only client for n8n webhooks. The URL and the secret never reach the browser.
 * Contract: docs/api-contract.md.
 */

export type N8nResult<T> =
  | { ok: true; data: T }
  | { ok: false; kind: "not_configured" | "timeout" | "unavailable" | "rejected"; status?: number; body?: unknown };

export async function callN8nWebhook<T>(
  url: string | undefined,
  payload: unknown,
  timeoutMs = 55_000,
): Promise<N8nResult<T>> {
  const secret = process.env.N8N_WEBHOOK_SECRET;
  const headerName = process.env.N8N_WEBHOOK_HEADER_NAME || "X-Webhook-Key";
  if (!url || !secret) return { ok: false, kind: "not_configured" };

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", [headerName]: secret },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    const kind = error instanceof DOMException && error.name === "TimeoutError" ? "timeout" : "unavailable";
    return { ok: false, kind };
  }

  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return { ok: true, data: body as T };
  if (response.status >= 500 || (response.status === 404 && !hasContractError(body))) {
    // 404 without our { error: { code } } shape = webhook not registered (workflow inactive).
    // n8n answers that case with its own JSON ({ code: 404, message: "...not registered" }).
    return { ok: false, kind: "unavailable", status: response.status, body };
  }
  return { ok: false, kind: "rejected", status: response.status, body };
}

/** True when the body is a workflow-made error ({ error: { code } }, docs/api-contract.md). */
export function hasContractError(body: unknown): boolean {
  const error = (body as { error?: { code?: unknown } } | null)?.error;
  return typeof error?.code === "string" && error.code.length > 0;
}
