import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { dataBackend } from "@/lib/backend";
import { buildCsp, createNonce } from "@/lib/csp";
import { supabaseEnv } from "@/lib/supabase/env";

/**
 * 1. Sets a nonce-based Content-Security-Policy on every page.
 * 2. On /dashboard and /login: optimistic redirect by session presence.
 *    Supabase: also refreshes the session cookie. Self-hosted: only checks that the Better Auth
 *    cookie exists (no database call here). Real authorisation is the server-side staff check in
 *    the dashboard page, server actions and the SSE route (plus RLS on Supabase).
 */
export async function proxy(request: NextRequest) {
  const backend = dataBackend();
  const supabase = backend === "supabase" ? supabaseEnv() : null;
  const nonce = createNonce();
  const csp = buildCsp(nonce, supabase?.url ?? null, process.env.NODE_ENV === "development");
  const path = request.nextUrl.pathname;

  const cookiesToSet: { name: string; value: string; options: CookieOptions }[] = [];
  const extraHeaders: Record<string, string> = {};

  if (path.startsWith("/dashboard") || path === "/login") {
    let signedIn: boolean;
    if (supabase) {
      const client = createServerClient(supabase.url, supabase.key, {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll: (cookies, headers) => {
            cookies.forEach(({ name, value }) => request.cookies.set(name, value));
            cookiesToSet.push(...cookies);
            Object.assign(extraHeaders, headers ?? {});
          },
        },
      });
      const { data } = await client.auth.getClaims();
      signedIn = Boolean(data?.claims?.sub);
    } else {
      signedIn = Boolean(getSessionCookie(request));
    }

    // A stale Better Auth cookie must not bounce /login back to /dashboard, so only
    // the Supabase branch (verified claims) redirects signed-in users away from /login.
    const target =
      !signedIn && path.startsWith("/dashboard")
        ? "/login"
        : signedIn && supabase && path === "/login"
          ? "/dashboard"
          : null;
    if (target) {
      const to = request.nextUrl.clone();
      to.pathname = target;
      to.search = "";
      return NextResponse.redirect(to);
    }
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
  Object.entries(extraHeaders).forEach(([k, v]) => response.headers.set(k, v));
  return response;
}

export const config = {
  matcher: [
    {
      // All pages; not API routes, static files or link prefetches.
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
