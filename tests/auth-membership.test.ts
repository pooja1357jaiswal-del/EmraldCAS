import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  classifyMembershipError,
  loadMembershipsWithClient,
  OrganizationMembershipError,
} from "../src/lib/auth/membership-core";

test("loadMembershipsWithClient returns single and multiple memberships from get_my_memberships RPC", async () => {
  const mockSupabase = {
    async rpc(fn: string) {
      assert.equal(fn, "get_my_memberships");
      return {
        data: [
          {
            organization_id: "org-1",
            organization_name: "EMRALD Group",
            organization_slug: "emrald-group",
            role: "owner",
            status: "active",
          },
          {
            organization_id: "org-2",
            organization_name: "Solar Partner",
            organization_slug: "solar-partner",
            role: "manager",
            status: "active",
          },
        ],
        error: null,
      };
    },
  } as unknown as SupabaseClient;

  const memberships = await loadMembershipsWithClient(mockSupabase, "user-1");
  assert.equal(memberships.length, 2);
  assert.equal(memberships[0]?.role, "owner");
  assert.equal(memberships[1]?.organization_slug, "solar-partner");
});

test("loadMembershipsWithClient returns empty array for legitimate user with no membership", async () => {
  const mockSupabase = {
    async rpc() {
      return { data: [], error: null };
    },
  } as unknown as SupabaseClient;

  const memberships = await loadMembershipsWithClient(mockSupabase, "user-new");
  assert.deepEqual(memberships, []);
});

test("loadMembershipsWithClient falls back cleanly when RPC is missing and throws schema_missing when tables are missing", async () => {
  const mockSupabase = {
    async rpc() {
      return {
        data: null,
        error: { code: "PGRST202", message: "Could not find the function public.get_my_memberships" },
      };
    },
    from() {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        then(resolve: (v: unknown) => void) {
          resolve({
            data: null,
            error: {
              code: "PGRST205",
              message: "Could not find the table 'public.organization_members' in the schema cache",
            },
          });
        },
      };
    },
  } as unknown as SupabaseClient;

  await assert.rejects(
    () => loadMembershipsWithClient(mockSupabase, "user-1"),
    (err: unknown) => {
      assert.ok(err instanceof OrganizationMembershipError);
      assert.equal(err.diagnostic?.reason, "schema_missing");
      assert.equal(err.diagnostic?.code, "PGRST205");
      return true;
    },
  );
});

test("classifyMembershipError distinguishes permission_denied and network_error", () => {
  assert.equal(
    classifyMembershipError({ code: "42501", message: "permission denied for table organization_members" }).reason,
    "permission_denied",
  );
  assert.equal(
    classifyMembershipError({ message: "TypeError: fetch failed (ENOTFOUND)" }).reason,
    "network_error",
  );
});

test("hardening migration 20261226001900 installs profile insert policy, trigger, backfill, and schema reload", () => {
  const sql = fs.readFileSync(
    path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "20261226001900_auth_membership_hardening.sql",
    ),
    "utf8",
  );
  assert.match(sql, /profiles_insert_self/i);
  assert.match(sql, /on_auth_user_created/i);
  assert.match(sql, /create_organization/i);
  assert.match(sql, /get_my_memberships/i);
  assert.match(sql, /NOTIFY pgrst, 'reload schema'/i);
});
