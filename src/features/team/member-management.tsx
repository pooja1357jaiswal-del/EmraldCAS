"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

type MemberRow = {
  id: string;
  user_id: string;
  role: string;
  status: string;
  joined_at: string | null;
  created_at: string;
  full_name: string | null;
};

export function MemberManagementView({
  organizationName,
  members,
}: {
  organizationName: string;
  members: MemberRow[];
}) {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter !== "all" && m.role !== roleFilter) return false;
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (q) {
        const name = (m.full_name ?? "").toLowerCase();
        if (!name.includes(q) && !m.user_id.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [members, search, roleFilter, statusFilter]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Member Management</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Control organization membership, role permissions, and status for {organizationName}.
        </p>
      </div>

      <div className="rounded-xl border bg-card/80 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search member name or user ID..."
              className="h-9 pl-9 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-9 rounded-md border bg-background px-3 text-xs"
            >
              <option value="all">All roles</option>
              <option value="owner">Owner</option>
              <option value="admin">Admin</option>
              <option value="manager">Manager</option>
              <option value="sales">Sales</option>
              <option value="researcher">Researcher</option>
              <option value="viewer">Viewer</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-md border bg-background px-3 text-xs"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="invited">Invited</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-muted/30 text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Member</th>
                <th className="px-4 py-3 font-medium">Organization</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Membership Status</th>
                <th className="px-4 py-3 font-medium">Joined Date</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                    No matching members found.
                  </td>
                </tr>
              ) : (
                filtered.map((member) => {
                  const label = member.full_name || `User ${member.user_id.slice(0, 8)}`;
                  const initials = label
                    .split(" ")
                    .map((p) => p[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase();
                  return (
                    <tr key={member.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="flex size-8 items-center justify-center rounded-full bg-blue-500/15 text-[11px] font-semibold text-blue-400">
                            {initials}
                          </span>
                          <div>
                            <p className="font-medium text-sm">{label}</p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {member.user_id.slice(0, 14)}…
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">{organizationName}</td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="capitalize border-blue-500/30 bg-blue-500/10 text-blue-400">
                          {member.role}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant="outline"
                          className={
                            member.status === "active"
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400 capitalize"
                              : "border-amber-500/30 bg-amber-500/10 text-amber-400 capitalize"
                          }
                        >
                          • {member.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {member.joined_at
                          ? new Date(member.joined_at).toLocaleDateString()
                          : new Date(member.created_at).toLocaleDateString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="border-t px-4 py-3 text-xs text-muted-foreground">
          Showing {filtered.length} of {members.length} member(s)
        </div>
      </div>
    </div>
  );
}
