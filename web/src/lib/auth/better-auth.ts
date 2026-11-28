import "server-only";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { getAuthPool } from "@/lib/db/pool";

/**
 * Better Auth for the self-hosted backend. Email + password only, no self sign-up:
 * staff accounts are created by an administrator (deploy/create-staff.mjs).
 * The HTTP handler is not mounted — the app calls auth.api.* from server actions only,
 * so there is no public /api/auth surface. nextCookies() writes the session cookie there.
 */
function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  const baseURL = process.env.BETTER_AUTH_URL;
  if (!secret || secret.length < 32) throw new Error("BETTER_AUTH_SECRET must be at least 32 characters");
  if (!baseURL) throw new Error("Missing BETTER_AUTH_URL");

  return betterAuth({
    database: getAuthPool(),
    secret,
    baseURL,
    trustedOrigins: [baseURL],
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
    session: { expiresIn: 60 * 60 * 12, updateAge: 60 * 60 },
    advanced: {
      useSecureCookies: baseURL.startsWith("https://"),
      // NGINX Proxy Manager sets X-Real-IP from the TCP peer; clients cannot forge it.
      ipAddress: { ipAddressHeaders: ["x-real-ip"] },
    },
    telemetry: { enabled: false },
    plugins: [nextCookies()],
  });
}

type Auth = ReturnType<typeof createAuth>;
const globalForAuth = globalThis as unknown as { ssdAuth?: Auth };

export function getAuth(): Auth {
  globalForAuth.ssdAuth ??= createAuth();
  return globalForAuth.ssdAuth;
}
