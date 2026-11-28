import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, createNonce } from "@/lib/csp";
import { supabaseEnv } from "@/lib/supabase/env";

/**
 * 1. Sets a nonce-based Content-Security-Policy on every page.
 * 2. On /dashboard and /login: refreshes the Supabase session cookie and does an optimistic redirect.
 *    Real authorisation is RLS (is_staff()) plus the server-side check in the dashboard page.
 */
export async function proxy(request: NextRequest) {
  const { url, key } = supabaseEnv();
  const nonce = createNonce();
  const csp = buildCsp(nonce, url, process.env.NODE_ENV === "development");
  const path = request.nextUrl.pathname;

  const cookiesToSet: { name: string; value: string; options: CookieOptions }[] = [];
  const extraHeaders: Record<string, string> = {};

  if (path.startsWith("/dashboard") || path === "/login") {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookies, headers) => {
          cookies.forEach(({ name, value }) => request.cookies.set(name, value));
          cookiesToSet.push(...cookies);
          Object.assign(extraHeaders, headers ?? {});
        },
      },
    });

    const { data } = await supabase.auth.getClaims();
    const signedIn = Boolean(data?.claims?.sub);
    const target = !signedIn && path.startsWith("/dashboard") ? "/login" : signedIn && path === "/login" ? "/dashboard" : null;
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
