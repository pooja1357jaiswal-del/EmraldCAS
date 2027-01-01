import { AppShell } from "@/components/layout/app-shell";
import { redirect } from "next/navigation";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ServicesPage() {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }
  const context = await getActiveBusinessUnitContext();
  const supabase = await createSupabaseServerClient();

  if (!context.activeUnit) {
    return (
      <AppShell>
        <h1 className="text-2xl font-semibold">Services</h1>
        <div className="mt-6 flex min-h-56 items-center justify-center rounded-lg border text-sm text-muted-foreground">
          Select or create an active business unit before managing services.
        </div>
      </AppShell>
    );
  }

  const { data, error } = await supabase
    .from("services")
    .select("id, name, description, category, target_customer, pricing_model, starting_price, currency, status")
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .order("name", { ascending: true });

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-semibold">Services</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Service catalogue for {context.activeUnit.name}.
          </p>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">Services could not be loaded.</p>
        ) : (data ?? []).length === 0 ? (
          <div className="flex min-h-56 items-center justify-center rounded-lg border text-sm text-muted-foreground">
            No services have been configured.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(data ?? []).map((service) => (
              <article key={service.id} className="rounded-lg border bg-card p-5">
                <h2 className="font-medium">{service.name}</h2>
                {service.category ? (
                  <p className="mt-1 text-sm text-muted-foreground">{service.category}</p>
                ) : null}
                {service.description ? (
                  <p className="mt-3 text-sm text-muted-foreground">{service.description}</p>
                ) : null}
                <p className="mt-4 text-sm">
                  {service.starting_price == null
                    ? "Price not set"
                    : `${service.currency} ${Number(service.starting_price).toLocaleString()}`}
                </p>
              </article>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
