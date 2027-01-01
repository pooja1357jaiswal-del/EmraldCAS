import { redirect } from "next/navigation";
import { MembershipErrorState } from "@/components/auth/membership-error-state";
import {
  getAuthenticatedUser,
  getOrganizationMemberships,
  OrganizationMembershipError,
} from "@/lib/auth/authorization";
import { OnboardingForm } from "./onboarding-form";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const authenticated = await getAuthenticatedUser();
  if (!authenticated) redirect("/login");

  try {
    const memberships = await getOrganizationMemberships();
    if (memberships.length > 0) {
      redirect("/");
    }
  } catch (error) {
    if (error instanceof OrganizationMembershipError) {
      return (
        <MembershipErrorState
          reason={error.diagnostic?.reason}
          code={error.diagnostic?.code}
        />
      );
    }
    throw error;
  }

  return <OnboardingForm userEmail={authenticated.user.email} />;
}
