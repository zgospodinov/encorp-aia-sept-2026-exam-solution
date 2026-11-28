import { verifyPassword } from "better-auth/crypto";
import { describe, expect, it, vi } from "vitest";
import { buildStaffSql, hashPassword, validateInput } from "../../scripts/create-staff.mjs";
import { dataBackend } from "./backend";
import { formatSseEvent } from "./sse";

vi.mock("server-only", () => ({}));
const { parseNotification } = await import("./data/ticket-events");

describe("dataBackend", () => {
  it("defaults to supabase and switches only on an exact 'postgres'", () => {
    expect(dataBackend({})).toBe("supabase");
    expect(dataBackend({ DATA_BACKEND: "postgres" })).toBe("postgres");
    expect(dataBackend({ DATA_BACKEND: "Postgres" })).toBe("supabase");
  });
});

describe("formatSseEvent", () => {
  it("writes id, event, retry and single-line JSON data", () => {
    expect(formatSseEvent({ id: 3, event: "ready", data: { a: "x\ny" }, retryMs: 5000 })).toBe(
      'retry: 5000\nid: 3\nevent: ready\ndata: {"a":"x\\ny"}\n\n',
    );
    expect(formatSseEvent({ data: { type: "delete", id: 1 } })).toBe('data: {"type":"delete","id":1}\n\n');
  });
});

describe("parseNotification", () => {
  it("accepts the trigger payload and rejects anything else", () => {
    expect(parseNotification('{"op":"UPDATE","id":42}')).toEqual({ op: "UPDATE", id: 42 });
    expect(parseNotification('{"op":"INSERT","id":"7"}')).toEqual({ op: "INSERT", id: 7 });
    expect(parseNotification("not json")).toBeNull();
    expect(parseNotification('{"op":"UPDATE","id":"1; drop"}')).toBeNull();
    expect(parseNotification(undefined)).toBeNull();
  });
});

describe("create-staff script", () => {
  it("produces hashes that Better Auth verifies", async () => {
    const hash = await hashPassword("correct horse battery");
    expect(await verifyPassword({ hash, password: "correct horse battery" })).toBe(true);
    expect(await verifyPassword({ hash, password: "wrong password!!" })).toBe(false);
  });

  it("validates input and escapes SQL literals", () => {
    expect(validateInput({ email: "a@b.co", name: "A", role: "agent", password: "x".repeat(12) })).toEqual([]);
    expect(validateInput({ email: "bad", name: "", role: "admin", password: "short" })).toHaveLength(4);

    const sql = buildStaffSql({
      userId: "u1",
      accountId: "a1",
      email: " O'Neil@Example.com ",
      name: "Д'Арк",
      role: "manager",
      passwordHash: "s:h",
    });
    expect(sql).toContain("'o''neil@example.com'");
    expect(sql).toContain("'Д''Арк'");
    expect(sql).toContain("'credential'");
    expect(sql.startsWith("begin;")).toBe(true);
    expect(sql.trimEnd().endsWith("commit;")).toBe(true);
  });
});
