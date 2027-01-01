import type { SupabaseClient } from "@supabase/supabase-js";

export function createSupabaseBrowserClient(): SupabaseClient {
  throw new Error(
    "The Supabase browser database is intentionally unconfigured.",
  );
}
