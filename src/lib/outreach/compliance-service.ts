import type { SupabaseClient } from "@supabase/supabase-js";
import type { OutreachChannel } from "./types";

export interface ComplianceSettings {
  defaultCountryCode: string;
  enforceExplicitConsent: boolean;
  enforceTraiDndIndia: boolean;
  enforceDpdpNotice: boolean;
  dailyOrgLimit: number;
  hourlyOrgLimit: number;
  perProspectCooldownHours: number;
  quietHoursStart: number;
  quietHoursEnd: number;
  timezone: string;
}

export interface EligibilityCheckResult {
  eligible: boolean;
  reasons: string[];
  warnings: string[];
  destination: string | null;
  countryCode: string;
  checkedRules: string[];
}

export async function loadOutreachComplianceSettings(
  supabase: SupabaseClient,
  organizationId: string,
): Promise<ComplianceSettings> {
  const defaults: ComplianceSettings = {
    defaultCountryCode: "IN",
    enforceExplicitConsent: true,
    enforceTraiDndIndia: true,
    enforceDpdpNotice: true,
    dailyOrgLimit: 250,
    hourlyOrgLimit: 50,
    perProspectCooldownHours: 24,
    quietHoursStart: 21,
    quietHoursEnd: 9,
    timezone: "Asia/Kolkata",
  };

  const { data } = await supabase
    .from("outreach_compliance_settings")
    .select(
      "default_country_code, enforce_explicit_consent, enforce_trai_dnd_india, enforce_dpdp_notice, daily_org_limit, hourly_org_limit, per_prospect_cooldown_hours, quiet_hours_start, quiet_hours_end, timezone",
    )
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (!data) return defaults;
  return {
    defaultCountryCode: data.default_country_code ?? defaults.defaultCountryCode,
    enforceExplicitConsent:
      data.enforce_explicit_consent ?? defaults.enforceExplicitConsent,
    enforceTraiDndIndia:
      data.enforce_trai_dnd_india ?? defaults.enforceTraiDndIndia,
    enforceDpdpNotice: data.enforce_dpdp_notice ?? defaults.enforceDpdpNotice,
    dailyOrgLimit: data.daily_org_limit ?? defaults.dailyOrgLimit,
    hourlyOrgLimit: data.hourly_org_limit ?? defaults.hourlyOrgLimit,
    perProspectCooldownHours:
      data.per_prospect_cooldown_hours ?? defaults.perProspectCooldownHours,
    quietHoursStart: data.quiet_hours_start ?? defaults.quietHoursStart,
    quietHoursEnd: data.quiet_hours_end ?? defaults.quietHoursEnd,
    timezone: data.timezone ?? defaults.timezone,
  };
}

function resolveDestination(
  channel: OutreachChannel,
  prospect: {
    email?: string | null;
    phone?: string | null;
    linkedin_url?: string | null;
    instagram_url?: string | null;
  },
  contact?: {
    email?: string | null;
    phone?: string | null;
    linkedin_url?: string | null;
  } | null,
): string | null {
  if (channel === "email") {
    return contact?.email?.trim() || prospect.email?.trim() || null;
  }
  if (channel === "whatsapp" || channel === "voice") {
    return contact?.phone?.trim() || prospect.phone?.trim() || null;
  }
  if (channel === "linkedin") {
    return contact?.linkedin_url?.trim() || prospect.linkedin_url?.trim() || null;
  }
  if (channel === "instagram") {
    return prospect.instagram_url?.trim() || null;
  }
  return null;
}

function resolveCountryCode(
  prospectCountry: string | null | undefined,
  prefCountry: string | null | undefined,
  defaultCountry: string,
): string {
  if (prefCountry && prefCountry.trim()) return prefCountry.trim().toUpperCase();
  const c = (prospectCountry || "").trim().toLowerCase();
  if (c === "india" || c === "in") return "IN";
  if (c === "united states" || c === "usa" || c === "us") return "US";
  if (c === "united kingdom" || c === "uk" || c === "gb") return "GB";
  if (c.length === 2) return c.toUpperCase();
  return defaultCountry.toUpperCase();
}

function isWithinQuietHours(
  now: Date,
  timezone: string,
  quietStart: number,
  quietEnd: number,
): boolean {
  if (quietStart === quietEnd) return false;
  try {
    const hourStr = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      hour12: false,
      timeZone: timezone,
    }).format(now);
    const hour = Number(hourStr) % 24;
    if (quietStart > quietEnd) {
      return hour >= quietStart || hour < quietEnd;
    }
    return hour >= quietStart && hour < quietEnd;
  } catch {
    return false;
  }
}

export async function checkCommunicationEligibility(params: {
  supabase: SupabaseClient;
  organizationId: string;
  businessUnitId: string;
  prospectId: string;
  contactId?: string | null;
  channel: OutreachChannel;
  now?: Date;
  bypassQuietHours?: boolean;
}): Promise<EligibilityCheckResult> {
  const now = params.now ?? new Date();
  const reasons: string[] = [];
  const warnings: string[] = [];
  const checkedRules: string[] = [];

  const settings = await loadOutreachComplianceSettings(
    params.supabase,
    params.organizationId,
  );

  const [prospectRes, contactRes, crmPrefRes, commPrefsRes] = await Promise.all([
    params.supabase
      .from("prospects")
      .select(
        "id, business_name, email, phone, linkedin_url, instagram_url, country, verification_status, archived_at",
      )
      .eq("id", params.prospectId)
      .eq("organization_id", params.organizationId)
      .eq("business_unit_id", params.businessUnitId)
      .maybeSingle(),
    params.contactId
      ? params.supabase
          .from("contacts")
          .select("id, full_name, email, phone, linkedin_url")
          .eq("id", params.contactId)
          .eq("prospect_id", params.prospectId)
          .eq("organization_id", params.organizationId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    params.supabase
      .from("prospect_preferences")
      .select(
        "contact_permission_status, channel_preferences, opted_out, opted_out_at, suppressed, suppression_reason",
      )
      .eq("prospect_id", params.prospectId)
      .eq("organization_id", params.organizationId)
      .maybeSingle(),
    params.supabase
      .from("communication_preferences")
      .select(
        "id, contact_id, channel, consent_status, lawful_basis, consent_source, consent_timestamp, opted_out, suppressed, suppression_reason, country_code, trai_dnd_checked, trai_template_id, dpdp_notice_provided",
      )
      .eq("prospect_id", params.prospectId)
      .eq("organization_id", params.organizationId),
  ]);

  const prospect = prospectRes.data;
  if (!prospect || prospect.archived_at) {
    return {
      eligible: false,
      reasons: ["Prospect does not exist or has been archived."],
      warnings: [],
      destination: null,
      countryCode: settings.defaultCountryCode,
      checkedRules: ["prospect_exists"],
    };
  }

  const destination = resolveDestination(
    params.channel,
    prospect,
    contactRes.data,
  );
  checkedRules.push("destination_presence");
  if (!destination) {
    reasons.push(
      `No ${params.channel} destination (email/phone/profile URL) is available for this prospect/contact.`,
    );
  }

  // Merge communication_preferences (channel/contact specific > channel/prospect > all/prospect)
  const prefsList = (commPrefsRes.data ?? []) as Array<{
    contact_id: string | null;
    channel: string;
    consent_status: string;
    lawful_basis: string;
    consent_source: string | null;
    consent_timestamp: string | null;
    opted_out: boolean;
    suppressed: boolean;
    suppression_reason: string | null;
    country_code: string | null;
    trai_dnd_checked: boolean;
    trai_template_id: string | null;
    dpdp_notice_provided: boolean;
  }>;

  const matchingPref =
    prefsList.find(
      (p) =>
        p.contact_id === (params.contactId ?? null) &&
        p.channel === params.channel,
    ) ??
    prefsList.find((p) => !p.contact_id && p.channel === params.channel) ??
    prefsList.find((p) => !p.contact_id && p.channel === "all") ??
    null;

  const crmPref = crmPrefRes.data as {
    contact_permission_status?: string;
    opted_out?: boolean;
    suppressed?: boolean;
    suppression_reason?: string | null;
  } | null;

  const countryCode = resolveCountryCode(
    prospect.country,
    matchingPref?.country_code,
    settings.defaultCountryCode,
  );

  // 1. Opt-out & suppression checks (hard block across both tables)
  checkedRules.push("opt_out_and_suppression");
  if (
    crmPref?.opted_out ||
    matchingPref?.opted_out ||
    prefsList.some((p) => p.opted_out && (p.channel === "all" || p.channel === params.channel))
  ) {
    reasons.push("Contact/prospect has opted out of communications.");
  }

  if (
    crmPref?.suppressed ||
    matchingPref?.suppressed ||
    prefsList.some((p) => p.suppressed && (p.channel === "all" || p.channel === params.channel))
  ) {
    const reasonText =
      matchingPref?.suppression_reason ||
      crmPref?.suppression_reason ||
      "Suppressed";
    reasons.push(`Contact/prospect is on the suppression list (${reasonText}).`);
  }

  // 2. Consent / lawful basis check (publicly listed numbers do NOT grant permission)
  checkedRules.push("consent_and_lawful_basis");
  const effectiveConsentStatus =
    matchingPref?.consent_status ??
    crmPref?.contact_permission_status ??
    "unknown";

  if (
    effectiveConsentStatus === "denied" ||
    effectiveConsentStatus === "withdrawn"
  ) {
    reasons.push(`Communication consent is ${effectiveConsentStatus}.`);
  } else if (settings.enforceExplicitConsent) {
    const hasConsent = effectiveConsentStatus === "granted";
    const hasLawfulBasis =
      matchingPref &&
      matchingPref.lawful_basis &&
      matchingPref.lawful_basis !== "none" &&
      Boolean(matchingPref.consent_source);
    if (!hasConsent && !hasLawfulBasis) {
      reasons.push(
        "Eligible consent or documented lawful basis is required before sending. A publicly listed phone/email alone does not grant marketing permission.",
      );
    }
  }

  // 3. India-first TRAI & DPDP rules + WhatsApp/Email policies
  checkedRules.push("country_and_channel_compliance");
  if (countryCode === "IN") {
    if (
      settings.enforceTraiDndIndia &&
      (params.channel === "whatsapp" || params.channel === "voice") &&
      !matchingPref?.trai_dnd_checked
    ) {
      reasons.push(
        "India TRAI commercial communication check (trai_dnd_checked) has not been verified for this phone recipient.",
      );
    }
    if (
      settings.enforceDpdpNotice &&
      matchingPref &&
      !matchingPref.dpdp_notice_provided &&
      effectiveConsentStatus !== "granted"
    ) {
      warnings.push(
        "India DPDP notice indicator is unchecked on communication preferences.",
      );
    }
    if (
      !params.bypassQuietHours &&
      (params.channel === "whatsapp" || params.channel === "voice") &&
      isWithinQuietHours(
        now,
        settings.timezone,
        settings.quietHoursStart,
        settings.quietHoursEnd,
      )
    ) {
      reasons.push(
        `Current time is within configured commercial quiet hours (${settings.quietHoursStart}:00–${settings.quietHoursEnd}:00 ${settings.timezone}).`,
      );
    }
  }

  if (params.channel === "whatsapp" && effectiveConsentStatus !== "granted") {
    warnings.push(
      "WhatsApp Business Policy requires explicit opt-in and an approved template for business-initiated messages.",
    );
  }

  // 4. Organization rate limits & per-prospect cooldown
  checkedRules.push("organization_rate_limits");
  const oneHourAgo = new Date(now.getTime() - 3600_000).toISOString();
  const oneDayAgo = new Date(now.getTime() - 86_400_000).toISOString();

  const [hourlyCountRes, dailyCountRes, recentProspectRes] = await Promise.all([
    params.supabase
      .from("outreach_messages")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", params.organizationId)
      .in("status", ["sending", "sent", "delivered"])
      .gte("sent_at", oneHourAgo),
    params.supabase
      .from("outreach_messages")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", params.organizationId)
      .in("status", ["sending", "sent", "delivered"])
      .gte("sent_at", oneDayAgo),
    settings.perProspectCooldownHours > 0
      ? params.supabase
          .from("outreach_messages")
          .select("id, sent_at")
          .eq("organization_id", params.organizationId)
          .eq("prospect_id", params.prospectId)
          .in("status", ["sending", "sent", "delivered"])
          .gte(
            "sent_at",
            new Date(
              now.getTime() - settings.perProspectCooldownHours * 3600_000,
            ).toISOString(),
          )
          .limit(1)
      : Promise.resolve({ data: [] }),
  ]);

  if ((hourlyCountRes.count ?? 0) >= settings.hourlyOrgLimit) {
    reasons.push(
      `Organization hourly sending limit (${settings.hourlyOrgLimit}/hr) reached.`,
    );
  }
  if ((dailyCountRes.count ?? 0) >= settings.dailyOrgLimit) {
    reasons.push(
      `Organization daily sending limit (${settings.dailyOrgLimit}/day) reached.`,
    );
  }
  if ((recentProspectRes.data ?? []).length > 0) {
    reasons.push(
      `Per-prospect cooldown active (${settings.perProspectCooldownHours}h between outbound sends).`,
    );
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    warnings,
    destination,
    countryCode,
    checkedRules,
  };
}
