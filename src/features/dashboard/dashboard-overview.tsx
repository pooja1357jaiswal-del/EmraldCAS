import Link from "next/link";
import {
  Activity,
  Building2,
  CheckCircle2,
  Plus,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { OrganizationMembership } from "@/lib/auth/authorization";
import { GlassCard } from "@/components/ui/glass-card";

export function DashboardOverview({
  userEmail,
  memberships,
  members,
  businessUnits,
  activities,
}: {
  userEmail?: string;
  memberships: OrganizationMembership[];
  members: Array<{ id: string; role: string; status: string; organization_id: string }>;
  businessUnits: Array<{ id: string; name: string; status: string }>;
  activities: Array<{ id: string; title: string; activity_type: string; occurred_at: string }>;
}) {
  const activeMembers = members.filter((m) => m.status === "active").length;
  const invitedMembers = members.filter((m) => m.status === "invited").length;
  const ownersCount = members.filter((m) => m.role === "owner").length;
  const adminsCount = members.filter((m) => m.role === "admin").length;
  const managersCount = members.filter((m) => m.role === "manager").length;
  const otherMembersCount = Math.max(0, members.length - ownersCount - adminsCount - managersCount);
  const activePct = members.length > 0 ? Math.round((activeMembers / members.length) * 100) : 0;

  const displayName = userEmail ? userEmail.split("@")[0] : "there";

  return (
    <div className="space-y-6">
      {/* Greeting & primary CTA */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Welcome back, {displayName}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Live overview of your EMRALD CAS organization, members, and business units.
          </p>
        </div>
        <Button asChild size="sm" className="bg-blue-600 text-white hover:bg-blue-500">
          <Link href="/business-units">
            <Plus className="mr-1.5 size-4" />
            Manage Business Units
          </Link>
        </Button>
      </div>

      {/* 4 Real-Data KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <GlassCard level="subtle" className="rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Organizations</span>
            <Building2 className="size-4 text-blue-400" />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-2xl font-semibold">{memberships.length}</span>
            <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-[11px]">
              Active
            </Badge>
          </div>
        </GlassCard>

        <div className="rounded-xl border bg-card/80 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Members</span>
            <Users className="size-4 text-blue-400" />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-2xl font-semibold">{members.length}</span>
            <Badge variant="outline" className="text-[11px]">
              {businessUnits.length} unit(s)
            </Badge>
          </div>
        </div>

        <div className="rounded-xl border bg-card/80 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Active Members</span>
            <CheckCircle2 className="size-4 text-emerald-400" />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-2xl font-semibold">{activeMembers}</span>
            <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-[11px]">
              {activePct}% active
            </Badge>
          </div>
        </div>

        <div className="rounded-xl border bg-card/80 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Pending Invitations</span>
            <UserPlus className="size-4 text-amber-400" />
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="text-2xl font-semibold">{invitedMembers}</span>
            <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-400 text-[11px]">
              Awaiting acceptance
            </Badge>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold">Quick Actions</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              title: "Business Units",
              desc: "Configure your organization’s business profiles",
              href: "/business-units",
              icon: Building2,
              tone: "bg-blue-500/15 text-blue-400",
            },
            {
              title: "Member Management",
              desc: "Inspect roles and active memberships",
              href: "/team",
              icon: UserPlus,
              tone: "bg-emerald-500/15 text-emerald-400",
            },
            {
              title: "Organization Settings",
              desc: "Update profile, contact & workspace details",
              href: "/settings/organization",
              icon: ShieldCheck,
              tone: "bg-slate-500/15 text-slate-300",
            },
            {
              title: "CRM & Activities",
              desc: "Review prospects, deals & operational logs",
              href: "/crm",
              icon: Activity,
              tone: "bg-indigo-500/15 text-indigo-400",
            },
          ].map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.title}
                href={action.href}
                className="flex items-center gap-3 rounded-xl border bg-card/70 p-4 transition-colors hover:border-blue-500/40 hover:bg-card"
              >
                <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${action.tone}`}>
                  <Icon className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-medium">{action.title}</p>
                  <p className="text-xs text-muted-foreground">{action.desc}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          {/* Organization Overview Table */}
          <div className="rounded-xl border bg-card/80 p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">Organization Overview</h2>
                <p className="text-xs text-muted-foreground">
                  Active workspaces and your assigned role
                </p>
              </div>
              <Link href="/settings/organization" className="text-xs font-medium text-blue-400 hover:underline">
                Manage
              </Link>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b text-muted-foreground">
                  <tr>
                    <th className="pb-2.5 font-medium">Organization</th>
                    <th className="pb-2.5 font-medium">Role</th>
                    <th className="pb-2.5 font-medium">Status</th>
                    <th className="pb-2.5 text-right font-medium">Members</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {memberships.map((org) => (
                    <tr key={org.organization_id}>
                      <td className="py-3">
                        <p className="font-medium text-sm">{org.organization_name}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">{org.organization_slug}</p>
                      </td>
                      <td className="py-3 capitalize">{org.role}</td>
                      <td className="py-3">
                        <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                          • Active
                        </Badge>
                      </td>
                      <td className="py-3 text-right font-medium">
                        {members.filter((m) => m.organization_id === org.organization_id).length}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recent Activities */}
          <div className="rounded-xl border bg-card/80 p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">Recent Activities</h2>
                <p className="text-xs text-muted-foreground">Latest CRM & workspace events</p>
              </div>
              <Link href="/crm" className="text-xs font-medium text-blue-400 hover:underline">
                All activities
              </Link>
            </div>
            <div className="mt-4 space-y-2.5">
              {activities.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No activities recorded yet. Import or create prospects in CRM to see activity logs.
                </p>
              ) : (
                activities.map((act) => (
                  <div key={act.id} className="flex items-center justify-between rounded-lg border bg-background/40 px-3.5 py-2.5 text-xs">
                    <div>
                      <p className="font-medium">{act.title}</p>
                      <p className="text-[11px] capitalize text-muted-foreground">
                        {act.activity_type.replaceAll("_", " ")}
                      </p>
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {new Date(act.occurred_at).toLocaleDateString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right column */}
        <div className="space-y-5">
          {/* Member Overview */}
          <div className="rounded-xl border bg-card/80 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Member Overview</h2>
              <Link href="/team" className="text-xs font-medium text-blue-400 hover:underline">
                Manage
              </Link>
            </div>
            <div className="mt-4 flex h-2 w-full overflow-hidden rounded-full bg-muted">
              {members.length > 0 ? (
                <>
                  <div style={{ width: `${(ownersCount / members.length) * 100}%` }} className="bg-blue-500" />
                  <div style={{ width: `${(adminsCount / members.length) * 100}%` }} className="bg-sky-400" />
                  <div style={{ width: `${(managersCount / members.length) * 100}%` }} className="bg-emerald-400" />
                  <div style={{ width: `${(otherMembersCount / members.length) * 100}%` }} className="bg-slate-400" />
                </>
              ) : null}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">• Owners</span>
                <span className="font-medium">{ownersCount}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">• Admins</span>
                <span className="font-medium">{adminsCount}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">• Managers</span>
                <span className="font-medium">{managersCount}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">• Team</span>
                <span className="font-medium">{otherMembersCount}</span>
              </div>
            </div>
          </div>

          {/* Security & Workspace Readiness */}
          <div className="rounded-xl border bg-card/80 p-5 space-y-3">
            <div>
              <h2 className="text-sm font-semibold">Security & Readiness</h2>
              <p className="text-xs text-muted-foreground">Tenant isolation status</p>
            </div>
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3.5 text-xs">
              <p className="flex items-center gap-1.5 font-medium text-emerald-400">
                <ShieldCheck className="size-4" /> MongoDB Session Active
              </p>
              <p className="mt-1 text-muted-foreground">
                Organization and business-profile operations require verified server-side membership and role checks.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
