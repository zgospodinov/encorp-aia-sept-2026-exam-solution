/** Server-Sent Events wire format (one event; data is JSON on a single line). */
export function formatSseEvent(event: { id?: number; event?: string; data: unknown; retryMs?: number }): string {
  let out = "";
  if (event.retryMs !== undefined) out += `retry: ${event.retryMs}\n`;
  if (event.id !== undefined) out += `id: ${event.id}\n`;
  if (event.event) out += `event: ${event.event}\n`;
  out += `data: ${JSON.stringify(event.data)}\n\n`;
  return out;
}

export const SSE_HEARTBEAT = ": ping\n\n";

export const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  // no-transform: Next.js / proxies must not gzip-buffer the stream.
  "Cache-Control": "no-cache, no-store, no-transform",
  Connection: "keep-alive",
  // NGINX (Proxy Manager) buffers responses by default.
  "X-Accel-Buffering": "no",
} as const;
