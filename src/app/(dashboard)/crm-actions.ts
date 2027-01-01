"use server";

import { revalidatePath } from "next/cache";
import { requireOrganizationRole } from "@/lib/auth/authorization";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { prospectSchema, contactSchema, activitySchema } from "@/lib/crm/schemas";

export type CrmActionState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string[]>;
};

function formValues(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

function normalizeEmail(value?: string) {
  return value?.trim().toLowerCase() || null;
}

function normalizePhone(value?: string) {
  if (!value) return null;
  return value.replace(/[^\d+]/g, "") || null;
}

export async function createProspectAction(
  _previousState: CrmActionState,
  formData: FormData,
): Promise<CrmActionState> {
  const parsed = prospectSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const authorized = await requireOrganizationRole(
    ["owner", "admin", "manager", "sales", "researcher"],
  );
  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Select an active business unit first." };

  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase
    .from("prospects")
    .select("id")
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .or(
      [
        `business_name.ilike.${parsed.data.business_name}`,
        parsed.data.email ? `email.eq.${normalizeEmail(parsed.data.email)}` : null,
        parsed.data.phone ? `phone.eq.${normalizePhone(parsed.data.phone)}` : null,
      ].filter(Boolean).join(","),
    )
    .limit(5);

  if ((existing ?? []).length > 0) {
    return { error: "A potential duplicate prospect already exists. Review it before continuing." };
  }

  const { data: prospect, error } = await supabase
    .from("prospects")
    .insert({
      organization_id: authorized.membership.organization_id,
      business_unit_id: context.activeUnit.id,
      business_name: parsed.data.business_name,
      website: parsed.data.website || null,
      industry: parsed.data.industry || null,
      business_type: parsed.data.business_type || null,
      description: parsed.data.description || null,
      location: parsed.data.location || null,
      city: parsed.data.city || null,
      state: parsed.data.state || null,
      country: parsed.data.country || null,
      postal_code: parsed.data.postal_code || null,
      phone: normalizePhone(parsed.data.phone),
      email: normalizeEmail(parsed.data.email),
      google_maps_url: parsed.data.google_maps_url || null,
      linkedin_url: parsed.data.linkedin_url || null,
      instagram_url: parsed.data.instagram_url || null,
      facebook_url: parsed.data.facebook_url || null,
      source: parsed.data.source || null,
      source_url: parsed.data.source_url || null,
      source_external_id: parsed.data.source_external_id || null,
      qualification_status: parsed.data.qualification_status,
      lead_score: parsed.data.lead_score,
      assigned_to: parsed.data.assigned_to || null,
      notes: parsed.data.notes || null,
      next_follow_up_at: parsed.data.next_follow_up_at || null,
      verification_status: parsed.data.verification_status,
    })
    .select("id")
    .single();

  if (error || !prospect) return { error: "Prospect could not be created." };

  if (parsed.data.contact_name) {
    await supabase.from("contacts").insert({
      organization_id: authorized.membership.organization_id,
      business_unit_id: context.activeUnit.id,
      prospect_id: prospect.id,
      full_name: parsed.data.contact_name,
      designation: parsed.data.designation || null,
      email: normalizeEmail(parsed.data.contact_email),
      phone: normalizePhone(parsed.data.contact_phone),
      linkedin_url: parsed.data.contact_linkedin_url || null,
      is_primary: true,
      contact_source: parsed.data.source || null,
    });
  }

  await supabase.from("activities").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    prospect_id: prospect.id,
    activity_type: "prospect_added",
    title: "Prospect added",
    description: "Prospect created in EMRALD CAS.",
    performed_by: authorized.user.id,
  });

  revalidatePath("/crm");
  revalidatePath("/crm/prospects");
  return { success: "Prospect created." };
}

export async function archiveProspectAction(prospectId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(prospectId)) return { error: "Invalid prospect." };
  const authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Select an active business unit first." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("prospects")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", prospectId)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id);

  if (error) return { error: "Prospect could not be archived." };

  revalidatePath("/crm");
  revalidatePath("/crm/prospects");
  return { success: "Prospect archived." };
}

export async function addContactAction(
  prospectId: string,
  _previousState: CrmActionState,
  formData: FormData,
): Promise<CrmActionState> {
  const parsed = contactSchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const authorized = await requireOrganizationRole(
    ["owner", "admin", "manager", "sales", "researcher"],
  );
  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Select an active business unit first." };

  const supabase = await createSupabaseServerClient();
  if (parsed.data.is_primary === "true") {
    await supabase
      .from("contacts")
      .update({ is_primary: false })
      .eq("prospect_id", prospectId)
      .eq("organization_id", authorized.membership.organization_id)
      .eq("business_unit_id", context.activeUnit.id);
  }

  const { error } = await supabase.from("contacts").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    prospect_id: prospectId,
    full_name: parsed.data.full_name,
    designation: parsed.data.designation || null,
    email: normalizeEmail(parsed.data.email),
    phone: normalizePhone(parsed.data.phone),
    linkedin_url: parsed.data.linkedin_url || null,
    is_primary: parsed.data.is_primary === "true",
  });

  if (error) return { error: "Contact could not be added." };
  revalidatePath(`/crm/prospects/${prospectId}`);
  return { success: "Contact added." };
}

export async function addActivityAction(
  prospectId: string,
  _previousState: CrmActionState,
  formData: FormData,
): Promise<CrmActionState> {
  const parsed = activitySchema.safeParse(formValues(formData));
  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const authorized = await requireOrganizationRole(
    ["owner", "admin", "manager", "sales", "researcher"],
  );
  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Select an active business unit first." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("activities").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    prospect_id: prospectId,
    contact_id: parsed.data.contact_id || null,
    activity_type: parsed.data.activity_type,
    title: parsed.data.title,
    description: parsed.data.description || null,
    outcome: parsed.data.outcome || null,
    performed_by: authorized.user.id,
    occurred_at: parsed.data.occurred_at || new Date().toISOString(),
  });

  if (error) return { error: "Activity could not be recorded." };
  revalidatePath(`/crm/prospects/${prospectId}`);
  return { success: "Activity recorded." };
}

export async function updateFollowUpAction(
  prospectId: string,
  nextFollowUp: string,
  complete: boolean,
) {
  const authorized = await requireOrganizationRole(
    ["owner", "admin", "manager", "sales", "researcher"],
  );
  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Select an active business unit first." };

  let date: string | null = null;
  if (nextFollowUp) {
    const parsed = new Date(nextFollowUp);
    if (Number.isNaN(parsed.getTime())) return { error: "Invalid follow-up date." };
    date = parsed.toISOString();
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("prospects")
    .update({ next_follow_up_at: date })
    .eq("id", prospectId)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id);

  if (error) return { error: "Follow-up could not be updated." };

  if (complete) {
    await supabase.from("activities").insert({
      organization_id: authorized.membership.organization_id,
      business_unit_id: context.activeUnit.id,
      prospect_id: prospectId,
      activity_type: "follow_up",
      title: "Follow-up completed",
      description: date ? "Follow-up completed and next follow-up scheduled." : "Follow-up completed.",
      performed_by: authorized.user.id,
    });
  }

  revalidatePath(`/crm/prospects/${prospectId}`);
  revalidatePath("/crm/prospects");
  revalidatePath("/crm");
  return { success: "Follow-up updated." };
}

export async function assignProspectAction(prospectId: string, assigneeId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(prospectId)) return { error: "Invalid prospect." };
  if (assigneeId && !/^[0-9a-f-]{36}$/i.test(assigneeId)) {
    return { error: "Invalid assignee." };
  }

  const authorized = await requireOrganizationRole(["owner", "admin", "manager"]);
  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Select an active business unit first." };

  const supabase = await createSupabaseServerClient();
  if (assigneeId) {
    const { data: member } = await supabase
      .from("organization_members")
      .select("user_id")
      .eq("organization_id", authorized.membership.organization_id)
      .eq("user_id", assigneeId)
      .eq("status", "active")
      .maybeSingle();
    if (!member) return { error: "Assignee is not an active organization member." };
  }

  const { error } = await supabase
    .from("prospects")
    .update({ assigned_to: assigneeId || null })
    .eq("id", prospectId)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id);

  if (error) return { error: "Prospect assignment could not be updated." };

  await supabase.from("activities").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    prospect_id: prospectId,
    activity_type: "stage_changed",
    title: assigneeId ? "Prospect reassigned" : "Prospect unassigned",
    performed_by: authorized.user.id,
  });

  revalidatePath(`/crm/prospects/${prospectId}`);
  revalidatePath("/crm/prospects");
  return { success: "Prospect assignment updated." };
}

export async function updateProspectStatusAction(
  prospectId: string,
  qualificationStatus: string,
) {
  const allowedStatuses = [
    "new", "researching", "researched", "qualified", "disqualified",
    "nurture", "contacted", "converted",
  ];
  if (!allowedStatuses.includes(qualificationStatus)) {
    return { error: "Invalid prospect status." };
  }

  const authorized = await requireOrganizationRole(
    ["owner", "admin", "manager", "sales", "researcher"],
  );
  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) return { error: "Select an active business unit first." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("prospects")
    .update({ qualification_status: qualificationStatus })
    .eq("id", prospectId)
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id);

  if (error) return { error: "Prospect status could not be updated." };

  await supabase.from("activities").insert({
    organization_id: authorized.membership.organization_id,
    business_unit_id: context.activeUnit.id,
    prospect_id: prospectId,
    activity_type: "stage_changed",
    title: "Prospect status changed",
    description: `Qualification status updated to ${qualificationStatus}.`,
    performed_by: authorized.user.id,
  });

  revalidatePath(`/crm/prospects/${prospectId}`);
  revalidatePath("/crm/prospects");
  revalidatePath("/crm");
  return { success: "Prospect status updated." };
}
