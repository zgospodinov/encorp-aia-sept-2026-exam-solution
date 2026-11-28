import type { NextRequest } from "next/server";
import { dataBackend } from "@/lib/backend";
import { postgresTicketRepository, sessionUser, staffForUser } from "@/lib/data/postgres-server";
import { subscribeTicketChanges } from "@/lib/data/ticket-events";
import type { TicketChange } from "@/lib/data";
import { formatSseEvent, SSE_HEADERS, SSE_HEARTBEAT } from "@/lib/sse";

/**
 * Live dashboard stream for the self-hosted backend (replaces Supabase Realtime).
 * Only approved staff get a stream; the session is checked again every minute, so a revoked
 * or expired session stops receiving data.
 */
export const dynamic = "force-dynamic";

const HEARTBEAT_MS = 25_000;
const RECHECK_MS = 60_000;
const MAX_STREAMS = 200;
let openStreams = 0;

async function isStaff(headers: Headers): Promise<boolean> {
  const user = await sessionUser(headers);
  return Boolean(user && (await staffForUser(user.id, user.email)));
}

export async function GET(request: NextRequest) {
  if (dataBackend() !== "postgres") return new Response("Not found", { status: 404 });

  const headers = new Headers(request.headers);
  if (!(await isStaff(headers))) return new Response("Unauthorized", { status: 401 });
  if (openStreams >= MAX_STREAMS) return new Response("Too many streams", { status: 503 });

  const encoder = new TextEncoder();
  // EventSource resends the last id after a reconnect: send a snapshot then, so missed changes show up.
  const reconnect = request.headers.has("last-event-id");
  let eventId = Number(request.headers.get("last-event-id")) || 0;
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      openStreams += 1;
      let closed = false;
      const send = (chunk: string) => {
        if (!closed) controller.enqueue(encoder.encode(chunk));
      };
      const sendChange = (change: TicketChange) => send(formatSseEvent({ id: ++eventId, data: change }));
      const close = () => {
        if (closed) return;
        closed = true;
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed by the client
        }
      };

      let unsubscribe = () => {};
      const heartbeat = setInterval(() => send(SSE_HEARTBEAT), HEARTBEAT_MS);
      const recheck = setInterval(() => {
        isStaff(headers)
          .then((ok) => (ok ? undefined : close()))
          .catch(() => close());
      }, RECHECK_MS);
      cleanup = () => {
        clearInterval(heartbeat);
        clearInterval(recheck);
        unsubscribe();
        openStreams -= 1;
        cleanup = () => {};
      };
      request.signal.addEventListener("abort", close);

      try {
        unsubscribe = await subscribeTicketChanges({ onChange: sendChange, onReset: close });
        send(formatSseEvent({ id: ++eventId, event: "ready", data: {}, retryMs: 5_000 }));
        if (reconnect) {
          const tickets = await (await postgresTicketRepository()).listForDashboard();
          sendChange({ type: "snapshot", tickets });
        }
      } catch (error) {
        console.error("[api/tickets/stream] could not start", error);
        close();
      }
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
