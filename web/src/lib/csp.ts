/**
 * Content-Security-Policy with a per-request nonce (docs: Next.js "Content Security Policy" guide).
 * Next.js reads the nonce from the request's CSP header and puts it on its own scripts.
 * connect-src allows Supabase (REST/Auth over https, Realtime over wss) when it is the backend;
 * the self-hosted backend is same-origin only (server actions + SSE), so supabaseUrl is null there.
 * style-src keeps 'unsafe-inline' because React style attributes cannot carry a nonce.
 */
export function buildCsp(nonce: string, supabaseUrl: string | null, isDev = false): string {
  const supabase = supabaseUrl ? new URL(supabaseUrl) : null;
  const imgExtra = supabase ? ` ${supabase.origin}` : "";
  const connectExtra = supabase ? ` ${supabase.origin} wss://${supabase.host}` : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data:${imgExtra}`,
    "font-src 'self'",
    `connect-src 'self'${connectExtra}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export function createNonce(): string {
  return btoa(crypto.randomUUID());
}
