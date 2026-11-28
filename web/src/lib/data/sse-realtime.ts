"use client";

import type { TicketChange, TicketRealtime } from "./index";

/**
 * Self-hosted adapter: EventSource on /api/tickets/stream (same-origin, session cookie).
 * EventSource reconnects by itself; after a reconnect the server sends a snapshot.
 */
export const sseTicketRealtime: TicketRealtime = {
  subscribe(onChange, onStatus) {
    const source = new EventSource("/api/tickets/stream");
    source.addEventListener("ready", () => onStatus?.(true));
    source.onerror = () => onStatus?.(false);
    source.onmessage = (event: MessageEvent<string>) => {
      try {
        onChange(JSON.parse(event.data) as TicketChange);
      } catch {
        // ignore malformed events
      }
    };
    return () => source.close();
  },
};
