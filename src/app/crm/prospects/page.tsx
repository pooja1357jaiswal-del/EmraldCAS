import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { requireOrganizationMembership } from "@/lib/auth/authorization";
import { getActiveBusinessUnitContext } from "@/lib/business-units/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

type ProspectPageProps = {
  searchParams: Promise<{
    q?: string;
    qualification_status?: string;
    assigned_to?: string;
    source?: string;
    page?: string;
  }>;
};

export default async function ProspectsPage({ searchParams }: ProspectPageProps) {
  let authorized;
  try {
    authorized = await requireOrganizationMembership();
  } catch {
    redirect("/login");
  }
  const filters = await searchParams;
  const context = await getActiveBusinessUnitContext();
  if (!context.activeUnit) redirect("/business-units");

  const supabase = await createSupabaseServerClient();
  const pageSize = 25;
  const page = Math.max(1, Number.parseInt(filters.page ?? "1", 10) || 1);

  let query = supabase
    .from("prospects")
    .select("id, business_name, industry, city, state, country, phone, email, website, qualification_status, lead_score, assigned_to, next_follow_up_at, created_at", { count: "exact" })
    .eq("organization_id", authorized.membership.organization_id)
    .eq("business_unit_id", context.activeUnit.id)
    .is("archived_at", null);

  if (filters.q) {
    const term = filters.q.replace(/[%_,]/g, "").trim();
    if (term) {
      query = query.or(
        `business_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%,website.ilike.%${term}%`,
      );
    }
  }
  if (filters.qualification_status) {
    query = query.eq("qualification_status", filters.qualification_status);
  }
  if (filters.assigned_to === "unassigned") {
    query = query.is("assigned_to", null);
  } else if (filters.assigned_to) {
    query = query.eq("assigned_to", filters.assigned_to);
  }
  if (filters.source) query = query.eq("source", filters.source);

  const from = (page - 1) * pageSize;
  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .range(from, from + pageSize - 1);

  const prospects = data ?? [];
  const pageCount = Math.max(1, Math.ceil((count ?? 0) / pageSize));

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Prospects</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {count ?? 0} active records in {context.activeUnit.name}.
            </p>
          </div>
          <Button asChild>
            <Link href="/crm/prospects/new">Add prospect</Link>
          </Button>
        </div>

        <form className="grid gap-3 rounded-lg border bg-card p-4 md:grid-cols-4" method="get">
          <input
            name="q"
            defaultValue={filters.q ?? ""}
            placeholder="Search prospect"
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          />
          <select name="qualification_status" defaultValue={filters.qualification_status ?? ""} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
            <option value="">All qualification statuses</option>
            <option value="new">New</option>
            <option value="researching">Researching</option>
            <option value="researched">Researched</option>
            <option value="qualified">Qualified</option>
            <option value="disqualified">Disqualified</option>
            <option value="nurture">Nurture</option>
            <option value="contacted">Contacted</option>
            <option value="converted">Converted</option>
          </select>
          <select name="assigned_to" defaultValue={filters.assigned_to ?? ""} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
            <option value="">All assignments</option>
            <option value="unassigned">Unassigned</option>
          </select>
          <input name="source" defaultValue={filters.source ?? ""} placeholder="Source" className="h-9 rounded-md border border-input bg-background px-3 text-sm" />
          <Button type="submit" variant="outline" className="md:col-span-4 md:w-fit">
            Apply filters
          </Button>
        </form>

        {error ? (
          <p role="alert" className="text-sm text-destructive">Prospects could not be loaded.</p>
        ) : prospects.length === 0 ? (
          <div className="flex min-h-56 items-center justify-center rounded-lg border text-sm text-muted-foreground">
            No prospects match the current view.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[940px] text-sm">
              <thead className="border-b bg-muted/40">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Business</th>
                  <th className="px-4 py-3 text-left font-medium">Industry</th>
                  <th className="px-4 py-3 text-left font-medium">Location</th>
                  <th className="px-4 py-3 text-left font-medium">Contact</th>
                  <th className="px-4 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-left font-medium">Score</th>
                  <th className="px-4 py-3 text-left font-medium">Follow-up</th>
                </tr>
              </thead>
              <tbody>
                {prospects.map((prospect) => (
                  <tr key={prospect.id} className="border-b last:border-0">
                    <td className="px-4 py-3">
                      <Link href={`/crm/prospects/${prospect.id}`} className="font-medium hover:underline">
                        {prospect.business_name}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{prospect.industry ?? "-"}</td>
                    <td className="px-4 py-3">{[prospect.city, prospect.state, prospect.country].filter(Boolean).join(", ") || "-"}</td>
                    <td className="px-4 py-3">
                      <span className="block">{prospect.email ?? "-"}</span>
                      <span className="block text-muted-foreground">{prospect.phone ?? "-"}</span>
                    </td>
                    <td className="px-4 py-3">{prospect.qualification_status}</td>
                    <td className="px-4 py-3">{prospect.lead_score}</td>
                    <td className="px-4 py-3">{prospect.next_follow_up_at ? new Date(prospect.next_follow_up_at).toLocaleString() : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between text-sm">
          <span>Page {page} of {pageCount}</span>
          {page < pageCount ? (
            <Link href={`/crm/prospects?${new URLSearchParams({ ...filters, page: String(page + 1) })}`} className="underline">
              Next
            </Link>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}
