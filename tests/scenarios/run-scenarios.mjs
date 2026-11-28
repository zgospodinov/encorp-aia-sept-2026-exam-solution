// Sends the Appendix C scenarios to the public ticket API (the same route the form uses).
// Usage: node tests/scenarios/run-scenarios.mjs [baseUrl] [ids...]
// Scenarios 11-15 (edge cases) need the test orders from edge-orders.sql.
//   node tests/scenarios/run-scenarios.mjs https://hometech-support-desk.vercel.app 1 2 3
// The API allows 5 requests/minute per IP, so requests are spaced by DELAY_MS (default 13 s).
import { readFile } from "node:fs/promises";

const baseUrl = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const only = process.argv.slice(3).map(Number);
const delayMs = Number(process.env.DELAY_MS ?? 13_000);

const all = JSON.parse(await readFile(new URL("./scenarios.json", import.meta.url), "utf8"));
const scenarios = only.length ? all.filter((s) => only.includes(s.id)) : all;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

for (const [i, s] of scenarios.entries()) {
  if (i > 0) await sleep(delayMs);
  const started = Date.now();
  const res = await fetch(`${baseUrl}/api/tickets`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      customerName: s.customerName,
      customerEmail: s.customerEmail,
      orderNumber: s.orderNumber,
      message: s.message,
    }),
  });
  const body = await res.text();
  console.log(JSON.stringify({ id: s.id, order: s.orderNumber, http: res.status, ms: Date.now() - started, body }));
}
