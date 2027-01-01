"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { organizationUpdateSchema } from "@/lib/organizations/schemas";
import { businessUnitSchema } from "@/lib/business-units/schemas";

export type ModuleActionState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string[]>;
};

function formValues(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

export async function updateOrganizationAction(
  _previousState: ModuleActionState,
  formData: FormData,
): Promise<ModuleActionState> {
  const parsed = organizationUpdateSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const authorized = await requireOrganizationRole(["owner", "admin"]);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("organizations")
    .update({
      name: parsed.data.name,
      slug: parsed.data.slug,
      description: parsed.data.description || null,
      logo_url: parsed.data.logo_url || null,
      website: parsed.data.website || null,
      email: parsed.data.email || null,
      phone: parsed.data.phone || null,
      address: parsed.data.address || null,
      city: parsed.data.city || null,
      state: parsed.data.state || null,
      country: parsed.data.country || null,
      postal_code: parsed.data.postal_code || null,
    })
    .eq("id", authorized.membership.organization_id);

  if (error) return { error: "Organization settings could not be updated." };

  revalidatePath("/settings/organization");
  return { success: "Organization settings updated." };
}

export async function createBusinessUnitAction(
  _previousState: ModuleActionState,
  formData: FormData,
): Promise<ModuleActionState> {
  const parsed = businessUnitSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const authorized = await requireOrganizationRole(["owner", "admin"]);
  const supabase = await createSupabaseServerClient();
  const slug = parsed.data.name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

  if (!slug) return { fieldErrors: { name: ["Enter a usable business-unit name."] } };

  const { data, error } = await supabase
    .from("business_units")
    .insert({
      organization_id: authorized.membership.organization_id,
      name: parsed.data.name,
      slug,
      description: parsed.data.description || null,
      industry: parsed.data.industry || null,
      website: parsed.data.website || null,
      logo_url: parsed.data.logo_url || null,
      email: parsed.data.email || null,
      phone: parsed.data.phone || null,
      location: parsed.data.location || null,
      status: parsed.data.status,
      settings: {},
    })
    .select("id")
    .single();

  if (error) return { error: "Business unit could not be created." };

  const cookieStore = await cookies();
  cookieStore.set("emrald-active-business-unit", data.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });

  revalidatePath("/business-units");
  revalidatePath("/");
  return { success: "Business unit created." };
}

export async function updateBusinessUnitAction(
  businessUnitId: string,
  _previousState: ModuleActionState,
  formData: FormData,
): Promise<ModuleActionState> {
  const parsed = businessUnitSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  if (!/^[0-9a-f-]{36}$/i.test(businessUnitId)) {
    return { error: "Invalid business unit." };
  }

  const authorized = await requireOrganizationRole(["owner", "admin"]);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("business_units")
    .update({
      name: parsed.data.name,
      description: parsed.data.description || null,
      industry: parsed.data.industry || null,
      website: parsed.data.website || null,
      logo_url: parsed.data.logo_url || null,
      email: parsed.data.email || null,
      phone: parsed.data.phone || null,
      location: parsed.data.location || null,
      status: parsed.data.status,
    })
    .eq("id", businessUnitId)
    .eq("organization_id", authorized.membership.organization_id);

  if (error) return { error: "Business unit could not be updated." };

  revalidatePath("/business-units");
  revalidatePath("/");
  return { success: "Business unit updated." };
}

export async function switchBusinessUnitAction(businessUnitId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(businessUnitId)) {
    return { error: "Invalid business unit." };
  }

  const authorized = await requireOrganizationRole(
    ["owner", "admin", "manager", "sales", "researcher", "viewer"],
  );
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("business_units")
    .select("id")
    .eq("id", businessUnitId)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("status", "active")
    .maybeSingle();

  if (error || !data) return { error: "Business unit is not available." };

  const cookieStore = await cookies();
  cookieStore.set("emrald-active-business-unit", businessUnitId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });

  revalidatePath("/");
  revalidatePath("/business-units");
  return { success: "Business unit switched." };
}
