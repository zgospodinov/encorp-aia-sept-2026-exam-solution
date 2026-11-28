import { describe, expect, it } from "vitest";
import { buildCsp, createNonce } from "./csp";

describe("buildCsp", () => {
  const url = "https://abc.supabase.co";

  it("allows only nonce scripts and Supabase connections in production", () => {
    const csp = buildCsp("n0nce", url);
    expect(csp).toContain("script-src 'self' 'nonce-n0nce' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("connect-src 'self' https://abc.supabase.co wss://abc.supabase.co");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });

  it("adds unsafe-eval only in development", () => {
    expect(buildCsp("n", url, true)).toContain("'unsafe-eval'");
  });

  it("is same-origin only for the self-hosted backend", () => {
    const csp = buildCsp("n", null);
    expect(csp).toContain("connect-src 'self';");
    expect(csp).toContain("img-src 'self' blob: data:;");
    expect(csp).not.toContain("supabase");
  });

  it("creates a fresh nonce each time", () => {
    expect(createNonce()).not.toBe(createNonce());
  });
});
