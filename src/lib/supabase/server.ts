import type { SupabaseClient } from "@supabase/supabase-js";

export async function createSupabaseServerClient(): Promise<SupabaseClient> {
  throw new Error(
    "The Supabase server database is intentionally unconfigured.",
  );
}

export type SupabaseConnectionVerification =
  | {
      reachable: true;
      status: number;
      message: "Supabase endpoint is reachable.";
    }
  | {
      reachable: false;
      status: number | null;
      message: string;
    };

export async function verifySupabaseConnection(
  timeoutMilliseconds = 10_000,
): Promise<SupabaseConnectionVerification> {
  void timeoutMilliseconds;
  return {
    reachable: false,
    status: null,
    message:
      "Supabase is intentionally unconfigured for this project phase.",
  };
}
