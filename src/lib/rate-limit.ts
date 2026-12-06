/**
 * Shared, atomic rate limiter backed by Supabase. Unlike a process-local Map,
 * the counter is consistent across serverless instances and regions.
 */
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function checkRateLimit(
  key: string,
  maxRequests = 20,
  windowMs = 60_000
): Promise<boolean> {
  try {
    const admin = createAdminSupabaseClient();
    const { data, error } = await admin.rpc("consume_api_rate_limit", {
      p_key: key,
      p_max_requests: maxRequests,
      p_window_ms: windowMs,
    });
    if (error) {
      console.error("[RATE LIMIT] Shared counter failed:", error.message);
      return false;
    }
    return data === true;
  } catch (error) {
    console.error("[RATE LIMIT] Shared counter unavailable:", error);
    return false;
  }
}
