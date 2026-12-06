import "server-only";

import { createClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase admin client.
 * NEVER import this module in any client component.
 * Used strictly on the server for public availability slot computation
 * (reading only non-PII appointment time ranges) and safe public booking RPCs.
 */
export function createAdminSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error("Missing server Supabase environment variables");
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
