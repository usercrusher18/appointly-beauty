/**
 * Lightweight in-memory sliding-window rate limiter for public booking & availability endpoints.
 * Note: For multi-instance production deployments on Vercel, pair with Upstash Redis or WAF rules.
 */

const buckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests = 20, windowMs = 60_000): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (buckets.get(key) || []).filter((ts) => ts > cutoff);
  if (timestamps.length >= maxRequests) {
    buckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  buckets.set(key, timestamps);
  return true;
}
