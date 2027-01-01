import type { SupabaseClient } from "@supabase/supabase-js";

export type OrganizationMembership = {
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  role:
    | "owner"
    | "admin"
    | "manager"
    | "sales"
    | "researcher"
    | "viewer";
  status: "active";
};

export type MembershipErrorReason =
  | "schema_missing"
  | "permission_denied"
  | "network_error"
  | "query_error";

export type MembershipDiagnostic = {
  reason: MembershipErrorReason;
  code?: string;
  details?: string | null;
  hint?: string | null;
  message: string;
};

export class OrganizationMembershipError extends Error {
  readonly diagnostic?: MembershipDiagnostic;

  constructor(message: string, diagnostic?: MembershipDiagnostic) {
    super(message);
    this.name = "OrganizationMembershipError";
    this.diagnostic = diagnostic;
  }
}

export function classifyMembershipError(error: {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}): MembershipDiagnostic {
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();

  let reason: MembershipErrorReason = "query_error";
  if (
    code === "PGRST205" ||
    code === "PGRST202" ||
    code === "42P01" ||
    code === "42883" ||
    msg.includes("schema cache") ||
    msg.includes("does not exist")
  ) {
    reason = "schema_missing";
  } else if (
    code === "42501" ||
    msg.includes("permission denied") ||
    msg.includes("row-level security")
  ) {
    reason = "permission_denied";
  } else if (
    msg.includes("fetch failed") ||
    msg.includes("enotfound") ||
    msg.includes("timeout") ||
    msg.includes("network")
  ) {
    reason = "network_error";
  }

  return {
    reason,
    code: error.code,
    details: error.details,
    hint: error.hint,
    message: error.message ?? "Unknown membership error",
  };
}

export async function loadMembershipsWithClient(
  supabase: SupabaseClient,
  userId: string,
): Promise<OrganizationMembership[]> {
  // Primary path: non-recursive SECURITY DEFINER RPC (defined in 000500 / 000800 / 001900)
  const { data: rpcRows, error: rpcError } = await supabase.rpc(
    "get_my_memberships",
  );

  if (!rpcError && Array.isArray(rpcRows)) {
    return (
      rpcRows as Array<{
        organization_id: string;
        organization_name: string;
        organization_slug: string;
        role: OrganizationMembership["role"];
        status: "active";
      }>
    ).map((row) => ({
      organization_id: row.organization_id,
      organization_name: row.organization_name,
      organization_slug: row.organization_slug,
      role: row.role,
      status: row.status,
    }));
  }

  const rpcMissing =
    rpcError &&
    (rpcError.code === "PGRST202" || rpcError.code === "42883");

  if (rpcError && !rpcMissing) {
    const diagnostic = classifyMembershipError(rpcError);
    console.error("[auth] get_my_memberships RPC failed", {
      ...diagnostic,
      userId,
    });
    throw new OrganizationMembershipError(
      "Unable to load organization memberships.",
      diagnostic,
    );
  }

  const { data: membershipRows, error: membershipError } = await supabase
    .from("organization_members")
    .select("organization_id, role, status")
    .eq("user_id", userId)
    .eq("status", "active");

  if (membershipError) {
    const diagnostic = classifyMembershipError(membershipError);
    console.error("[auth] Unable to load organization memberships", {
      ...diagnostic,
      userId,
    });
    throw new OrganizationMembershipError(
      "Unable to load organization memberships.",
      diagnostic,
    );
  }

  const memberships = (membershipRows ?? []) as Array<{
    organization_id: string;
    role: OrganizationMembership["role"];
    status: "active";
  }>;

  if (memberships.length === 0) return [];

  const organizationIds = [
    ...new Set(memberships.map((row) => row.organization_id)),
  ];
  const { data: organizations, error: organizationError } = await supabase
    .from("organizations")
    .select("id, name, slug")
    .in("id", organizationIds);

  if (organizationError) {
    const diagnostic = classifyMembershipError(organizationError);
    console.error("[auth] Unable to load organizations for memberships", {
      ...diagnostic,
      userId,
    });
    throw new OrganizationMembershipError(
      "Unable to load organization memberships.",
      diagnostic,
    );
  }

  const organizationById = new Map(
    (organizations ?? []).map((organization) => [
      organization.id,
      organization,
    ]),
  );

  return memberships.flatMap((membership) => {
    const organization = organizationById.get(membership.organization_id);
    if (!organization) return [];
    return [
      {
        organization_id: membership.organization_id,
        organization_name: organization.name,
        organization_slug: organization.slug,
        role: membership.role,
        status: membership.status,
      },
    ];
  });
}
