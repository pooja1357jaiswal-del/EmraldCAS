import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { MemberManagementView } from "@/features/team/member-management";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const supabase = await createSupabaseServerClient();
  const [membersRes, profilesRes] = await Promise.all([
    supabase
      .from("organization_members")
      .select("id, role, status, joined_at, created_at, user_id")
      .eq("organization_id", authorized.membership.organization_id)
      .order("created_at", { ascending: true }),
    supabase.from("profiles").select("id, full_name"),
  ]);

  const profileMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.id, p.full_name as string | null]),
  );

  const members = (membersRes.data ?? []).map((m) => ({
    ...m,
    full_name: profileMap.get(m.user_id) ?? null,
  }));

  return (
    <AppShell>
      <MemberManagementView
        organizationName={authorized.membership.organization_name}
        members={members}
      />
    </AppShell>
  );
}
