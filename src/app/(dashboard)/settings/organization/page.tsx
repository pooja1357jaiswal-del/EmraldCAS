import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { OrganizationSettingsForm } from "./organization-settings-form";

export const dynamic = "force-dynamic";

export default async function OrganizationSettingsPage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const supabase = await createSupabaseServerClient();
  const [orgRes, membersCountRes, unitsRes] = await Promise.all([
    supabase
      .from("organizations")
      .select(
        "id, name, slug, description, logo_url, website, email, phone, address, city, state, country, postal_code, status, created_at",
      )
      .eq("id", authorized.membership.organization_id)
      .single(),
    supabase
      .from("organization_members")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", authorized.membership.organization_id),
    supabase
      .from("business_units")
      .select("id, name, status")
      .eq("organization_id", authorized.membership.organization_id),
  ]);

  if (orgRes.error || !orgRes.data) redirect("/");
  const org = orgRes.data;

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Organization Management
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage your organization profile, workspace status, and contact details.
            </p>
          </div>
          <div className="flex gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href="/team">Members ({membersCountRes.count ?? 0})</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/business-units">
                Business Units ({(unitsRes.data ?? []).length})
              </Link>
            </Button>
          </div>
        </div>

        {/* Organization Summary Card */}
        <div className="rounded-xl border bg-card/80 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-lg bg-blue-500/15 text-sm font-semibold text-blue-400">
                {org.name.slice(0, 2).toUpperCase()}
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold">{org.name}</h2>
                  <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400 capitalize">
                    • {org.status}
                  </Badge>
                </div>
                <p className="font-mono text-xs text-muted-foreground">
                  emraldcas.com/{org.slug}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-6 text-xs">
              <div>
                <p className="text-muted-foreground">Official Email</p>
                <p className="mt-0.5 font-medium">{org.email || "Not set"}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Website</p>
                <p className="mt-0.5 font-medium">{org.website || "Not set"}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Created</p>
                <p className="mt-0.5 font-medium">
                  {new Date(org.created_at).toLocaleDateString()}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-5">
            <OrganizationSettingsForm organization={org} />
          </div>
        </div>
      </div>
    </AppShell>
  );
}
