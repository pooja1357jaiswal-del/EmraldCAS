import "server-only";

import { ObjectId, type Document, type Filter } from "mongodb";
import { getMongoDatabase } from "@/lib/mongodb/connection";
import { getSessionFromCookie, type MongoUser } from "./session";

export type OrganizationMembershipRole =
  | "owner"
  | "admin"
  | "manager"
  | "sales"
  | "researcher"
  | "viewer";

export type OrganizationMembership = {
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  role: OrganizationMembershipRole;
  status: "active";
};

export type MembershipErrorReason =
  | "authentication_required"
  | "organization_required"
  | "database_error";

export type MembershipDiagnostic = {
  reason: MembershipErrorReason;
  code?: string;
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

export async function getAuthenticatedUser(): Promise<{
  user: { id: string; email: string; name: string };
} | null> {
  const session = await getSessionFromCookie();
  if (!session) return null;

  const db = await getMongoDatabase();
  const user = await db.collection<MongoUser>("users").findOne({
    _id: new ObjectId(session.userId),
    status: "active",
  });
  if (!user) return null;

  return {
    user: {
      id: user._id.toHexString(),
      email: user.email,
      name: user.name,
    },
  };
}

export async function getOrganizationMemberships(): Promise<
  OrganizationMembership[]
> {
  const authenticated = await getAuthenticatedUser();
  if (!authenticated) return [];

  const db = await getMongoDatabase();
  const memberships = await db
    .collection("organization_members")
    .find({
      userId: authenticated.user.id,
      status: "active",
    })
    .toArray();

  if (memberships.length === 0) return [];

  const organizationIds = memberships.map((membership) =>
    new ObjectId(String(membership.organizationId)),
  );
  const organizations = await db
    .collection("organizations")
    .find({ _id: { $in: organizationIds } } as Filter<Document>)
    .toArray();

  const organizationById = new Map(
    organizations.map((organization) => [
      organization._id.toHexString(),
      organization,
    ]),
  );

  return memberships.flatMap((membership) => {
    const organizationId = String(membership.organizationId);
    const organization = organizationById.get(organizationId);
    if (!organization) return [];
    return [
      {
        organization_id: organizationId,
        organization_name: String(organization.name),
        organization_slug: String(organization.slug),
        role: membership.role as OrganizationMembershipRole,
        status: "active" as const,
      },
    ];
  });
}

export async function requireOrganizationMembership(organizationId?: string) {
  const authenticated = await getAuthenticatedUser();
  if (!authenticated) throw new Error("Authentication required.");

  const memberships = await getOrganizationMemberships();
  const membership = organizationId
    ? memberships.find(
        (candidate) => candidate.organization_id === organizationId,
      )
    : memberships[0];

  if (!membership) throw new Error("Organization membership required.");
  return { ...authenticated, membership };
}

export async function requireOrganizationRole(
  allowedRoles: OrganizationMembership["role"][],
  organizationId?: string,
) {
  const result = await requireOrganizationMembership(organizationId);
  if (!allowedRoles.includes(result.membership.role)) {
    throw new Error("You do not have permission for this operation.");
  }
  return result;
}
