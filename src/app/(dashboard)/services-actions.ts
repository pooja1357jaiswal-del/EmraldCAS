"use server";

import { revalidatePath } from "next/cache";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { serviceSchema, offerSchema } from "@/lib/services/schemas";
import type { ModuleActionState } from "./organization-actions";

function formValues(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function createServiceAction(
  businessUnitId: string,
  _previousState: ModuleActionState,
  formData: FormData,
): Promise<ModuleActionState> {
  const parsed = serviceSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  const supabase = await createSupabaseServerClient();
  const { data: unit } = await supabase
    .from("business_units")
    .select("id")
    .eq("id", businessUnitId)
    .eq("organization_id", authorized.membership.organization_id)
    .maybeSingle();

  if (!unit) return { error: "Invalid business unit." };

  const { error } = await supabase.from("services").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: businessUnitId,
    name: parsed.data.name,
    description: parsed.data.description || null,
    category: parsed.data.category || null,
    target_customer: parsed.data.target_customer || null,
    pricing_model: parsed.data.pricing_model || null,
    starting_price: parsed.data.starting_price ?? null,
    currency: parsed.data.currency,
    status: parsed.data.status,
  });

  if (error) return { error: "Service could not be created." };

  revalidatePath("/services");
  return { success: "Service created." };
}

export async function createOfferAction(
  businessUnitId: string,
  _previousState: ModuleActionState,
  formData: FormData,
): Promise<ModuleActionState> {
  const parsed = offerSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  const supabase = await createSupabaseServerClient();
  const { data: service } = await supabase
    .from("services")
    .select("id")
    .eq("id", parsed.data.service_id)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", businessUnitId)
    .maybeSingle();

  if (!service) return { error: "Invalid service for this business unit." };

  let deliverables: string[] = [];
  if (parsed.data.deliverables) {
    deliverables = parsed.data.deliverables
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  const { error } = await supabase.from("offers").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: businessUnitId,
    service_id: parsed.data.service_id,
    name: parsed.data.name,
    description: parsed.data.description || null,
    deliverables,
    price: parsed.data.price ?? null,
    currency: parsed.data.currency,
    validity_days: parsed.data.validity_days ?? null,
    status: parsed.data.status,
  });

  if (error) return { error: "Offer could not be created." };

  revalidatePath("/services");
  return { success: "Offer created." };
}
