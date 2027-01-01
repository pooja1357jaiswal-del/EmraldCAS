import "server-only";

import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireOrganizationMembership } from "@/lib/auth/authorization";

export type BusinessUnitRow = {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  description: string | null;
  website: string | null;
  logo_url: string | null;
  industry: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  status: "active" | "inactive" | "archived";
  settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export async function getActiveBusinessUnitContext() {
  const authorized = await requireOrganizationMembership();
  const supabase = await createSupabaseServerClient();
  const cookieStore = await cookies();
  const storedId = cookieStore.get("emrald-active-business-unit")?.value;

  const { data, error } = await supabase
    .from("business_units")
    .select("id, organization_id, name, slug, description, website, logo_url, industry, email, phone, location, status, settings, created_at, updated_at")
    .eq("organization_id", authorized.membership.organization_id)
    .in("status", ["active", "inactive"])
    .order("name", { ascending: true });

  if (error) throw new Error("Unable to load business units.");

  const units = (data ?? []) as unknown as BusinessUnitRow[];
  const selected =
    units.find((unit) => unit.id === storedId && unit.status === "active") ??
    units.find((unit) => unit.status === "active") ??
    units[0] ??
    null;

  return {
    organization: authorized.membership,
    units,
    activeUnit: selected,
  };
}
