import "server-only";

/**
 * Shared, atomic rate limiter backed by Supabase. Unlike a process-local Map,
 * the counter is consistent across serverless instances and regions.
 */
import { isIP } from "node:net";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export type RateLimitResult = "allowed" | "limited" | "unavailable";

export function getTrustedClientIp(request: Request): string | null {
  const candidate = request.headers.get("x-real-ip")?.trim() || "";
  if (candidate && isIP(candidate)) return candidate;
  return process.env.NODE_ENV === "production" ? null : "local-development";
}

export async function checkRateLimit(
  key: string,
  maxRequests = 20,
  windowMs = 60_000
): Promise<RateLimitResult> {
  try {
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin.rpc("consume_api_rate_limit", {
      p_key: key,
      p_max_requests: maxRequests,
      p_window_ms: windowMs,
    });
    if (error) {
      console.error("[RATE LIMIT] Shared counter failed:", error.message);
      return "unavailable";
    }
    if (data === true) return "allowed";
    if (data === false) return "limited";
    return "unavailable";
  } catch (error) {
    console.error("[RATE LIMIT] Shared counter unavailable:", error);
    return "unavailable";
  }
}
