import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { convertDealToClientAction } from "@/app/(dashboard)/finance-actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }

  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) redirect("/business-units");

  const orgId = authorized.membership.organization_id;
  const buId = context.activeUnit.id;
  const supabase = await createSupabaseServerClient();

  const [clientsRes, wonDealsRes] = await Promise.all([
    supabase
      .from("clients")
      .select("id, company_name, billing_email, billing_phone, onboarding_status, status, converted_at, deal_id")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .order("converted_at", { ascending: false }),
    supabase
      .from("deals")
      .select("id, title, prospect_id")
      .eq("organization_id", orgId)
      .eq("business_unit_id", buId)
      .eq("status", "won"),
  ]);

  const convertedDealIds = new Set((clientsRes.data ?? []).map((c) => c.deal_id).filter(Boolean));
  const pendingWonDeals = (wonDealsRes.data ?? []).filter((d) => !convertedDealIds.has(d.id));

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Clients</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Active clients for {context.activeUnit.name} linked to Closed Won deals, invoices, and onboarding.
            </p>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href="/onboarding-projects">View Onboarding Projects</Link>
          </Button>
        </div>

        {pendingWonDeals.length > 0 ? (
          <div className="rounded-xl border bg-card/70 p-4 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Closed Won Deals Ready for Client Conversion
            </p>
            {pendingWonDeals.map((deal) => (
              <div key={deal.id} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
                <span className="font-medium">{deal.title}</span>
                <form
                  action={async () => {
                    "use server";
                    await convertDealToClientAction(deal.id);
                  }}
                >
                  <Button type="submit" size="sm" className="h-7 text-xs">
                    Convert to Client + Start Onboarding
                  </Button>
                </form>
              </div>
            ))}
          </div>
        ) : null}

        {(clientsRes.data ?? []).length === 0 ? (
          <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
            No active clients converted yet. Mark a deal Closed Won on /deals to convert it here.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(clientsRes.data ?? []).map((client) => (
              <div key={client.id} className="space-y-2 rounded-xl border bg-card/80 p-5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-sm font-semibold">{client.company_name}</h2>
                  <Badge variant="outline" className="capitalize">
                    {client.onboarding_status.replaceAll("_", " ")}
                  </Badge>
                </div>
                <p className="text-muted-foreground">
                  {[client.billing_email, client.billing_phone].filter(Boolean).join(" · ") || "No billing contact"}
                </p>
                <div className="flex gap-2 pt-2">
                  <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                    <Link href="/finance">Invoices & Payments</Link>
                  </Button>
                  <Button asChild size="sm" variant="outline" className="h-7 text-xs">
                    <Link href="/onboarding-projects">Onboarding</Link>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
