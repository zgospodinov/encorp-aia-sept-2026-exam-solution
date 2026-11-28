import "server-only";

/**
 * Best-effort, in-memory fixed-window rate limit per key (e.g. client IP).
 * On serverless it is per instance only — a first line against form spam, not a guarantee.
 * Self-hosted, the app is one container, so it covers all requests; several replicas would need a shared store.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) {
      for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    }
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}

/**
 * Client IP from headers set by the trusted edge, not by the client:
 * Vercel sets x-vercel-forwarded-for / x-real-ip; NGINX Proxy Manager sets x-real-ip ($remote_addr).
 * The first X-Forwarded-For entry is client-controlled behind proxies that append to it,
 * so it is only the last resort (local dev).
 */
export function clientIp(headers: Headers): string {
  const first = (value: string | null) => value?.split(",")[0]?.trim() || undefined;
  return (
    first(headers.get("x-vercel-forwarded-for")) ??
    first(headers.get("x-real-ip")) ??
    first(headers.get("x-forwarded-for")) ??
    "unknown"
  );
}
