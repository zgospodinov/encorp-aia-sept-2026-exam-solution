import "server-only";
import { Client } from "pg";
import { databaseUrl } from "@/lib/db/pool";
import type { TicketChange } from "./index";
import { findTicketById } from "./postgres-server";

/**
 * One LISTEN connection per app process, fanned out to every open SSE stream.
 * The trigger sends only { op, id }; the row is read once here (role ssd_web) and shared.
 * If the LISTEN connection drops, every stream is closed: the browsers reconnect (EventSource)
 * and get a fresh snapshot, so no change is lost silently.
 */
type Listener = { onChange: (change: TicketChange) => void; onReset: () => void };

const CHANNEL = "ticket_changes";
const listeners = new Set<Listener>();
let client: Client | null = null;
let connecting: Promise<void> | null = null;

export function parseNotification(payload: string | undefined): { op: string; id: number } | null {
  if (!payload) return null;
  try {
    const data = JSON.parse(payload) as { op?: unknown; id?: unknown };
    const id = typeof data.id === "number" ? data.id : Number(data.id);
    if (typeof data.op !== "string" || !Number.isSafeInteger(id)) return null;
    return { op: data.op, id };
  } catch {
    return null;
  }
}

async function toChange(op: string, id: number): Promise<TicketChange | null> {
  if (op === "DELETE") return { type: "delete", id };
  const ticket = await findTicketById(id);
  return ticket ? { type: "upsert", ticket } : null;
}

function reset(reason: string) {
  console.warn("[ticket-events] LISTEN connection lost:", reason);
  const old = client;
  client = null;
  connecting = null;
  old?.removeAllListeners();
  old?.end().catch(() => {});
  for (const l of [...listeners]) l.onReset();
  listeners.clear();
}

async function ensureListening(): Promise<void> {
  if (client) return;
  connecting ??= (async () => {
    const c = new Client({ connectionString: databaseUrl(), application_name: "ssd-web-listen" });
    c.on("error", (error) => reset(error.message));
    c.on("end", () => reset("connection ended"));
    c.on("notification", (msg) => {
      if (msg.channel !== CHANNEL) return;
      const parsed = parseNotification(msg.payload);
      if (!parsed) return;
      toChange(parsed.op, parsed.id)
        .then((change) => {
          if (change) for (const l of listeners) l.onChange(change);
        })
        .catch((error) => console.error("[ticket-events] could not load ticket", parsed.id, error));
    });
    await c.connect();
    await c.query(`LISTEN ${CHANNEL}`);
    client = c;
  })().catch((error) => {
    connecting = null;
    throw error;
  });
  return connecting;
}

/** Starts listening if needed. Resolves once LISTEN is active; rejects if the database is unreachable. */
export async function subscribeTicketChanges(listener: Listener): Promise<() => void> {
  await ensureListening();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
