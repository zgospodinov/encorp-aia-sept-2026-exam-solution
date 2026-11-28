/**
 * Content-Security-Policy with a per-request nonce (docs: Next.js "Content Security Policy" guide).
 * Next.js reads the nonce from the request's CSP header and puts it on its own scripts.
 * connect-src allows Supabase (REST/Auth over https, Realtime over wss).
 * style-src keeps 'unsafe-inline' because React style attributes cannot carry a nonce.
 */
export function buildCsp(nonce: string, supabaseUrl: string, isDev = false): string {
  const supabase = new URL(supabaseUrl);
  const realtime = `wss://${supabase.host}`;
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${supabase.origin}`,
    "font-src 'self'",
    `connect-src 'self' ${supabase.origin} ${realtime}`,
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
