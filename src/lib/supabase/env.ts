export type PublicSupabaseEnvironment = {
  NEXT_PUBLIC_SUPABASE_URL: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: string;
};

export function getPublicSupabaseEnvironment(): PublicSupabaseEnvironment {
  throw new Error(
    "The Supabase database is intentionally unconfigured for this project phase.",
  );
}
