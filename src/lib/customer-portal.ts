import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export function createCustomerAccessToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: createHash("sha256").update(token).digest("hex") };
}

export function hashCustomerAccessToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function getCustomerPortalAccess(token: string) {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from("customer_portal_tokens")
    .select("business_id, customer_id, expires_at, verified_at")
    .eq("token_hash", hashCustomerAccessToken(token))
    .is("revoked_at", null)
    .eq("verified_at", true)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error || !data) return null;
  return data;
}
