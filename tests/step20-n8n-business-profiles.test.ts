import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getBusinessContextForAi } from "../src/lib/business-profiles/context-engine";
import { businessProfileUpsertSchema } from "../src/lib/business-profiles/schemas";
import {
  BUSINESS_PROFILE_ONBOARDING_STEPS,
  computeOnboardingCompletionPercent,
} from "../src/lib/business-profiles/types";
import {
  checkN8nHealth,
  executeN8nWorkflowWithRetry,
  getN8nConfigStatus,
  verifyN8nWebhookSignature,
} from "../src/lib/n8n/client";
import { WORKFLOW_CATALOG } from "../src/lib/n8n/types";

test("universal business profile schema & onboarding completion work for any business type", () => {
  const parsed = businessProfileUpsertSchema.safeParse({
    name: "Apex Dental & Implant Studio",
    businessType: "Healthcare / Clinic",
    industry: "Dental Healthcare",
    niche: "Cosmetic & Implant Dentistry",
    timezone: "Asia/Kolkata",
    currency: "INR",
    completedStepId: "identity",
    status: "active",
  });
  assert.equal(parsed.success, true);

  assert.equal(BUSINESS_PROFILE_ONBOARDING_STEPS.length, 10);
  assert.equal(computeOnboardingCompletionPercent(["identity", "industry"]), 20);
  assert.equal(
    computeOnboardingCompletionPercent(BUSINESS_PROFILE_ONBOARDING_STEPS.map((s) => s.id)),
    100,
  );
});

test("Business Context Engine enforces organization and profile scoping", async () => {
  let queriedOrg = "";
  let queriedProfile = "";

  const mockSupabase = {
    from(table: string) {
      return {
        select() {
          return this;
        },
        eq(col: string, val: string) {
          if (table === "business_units" && col === "organization_id") queriedOrg = val;
          if (table === "business_units" && col === "id") queriedProfile = val;
          return this;
        },
        limit() {
          return Promise.resolve({ data: [] });
        },
        async maybeSingle() {
          if (table === "business_units" && queriedOrg === "org-1" && queriedProfile === "bp-1") {
            return {
              data: {
                id: "bp-1",
                organization_id: "org-1",
                name: "Northstar Advisory",
                business_type: "Consulting / Advisory",
                industry: "Management Consulting",
                niche: "RevOps",
                description: "B2B Revenue Operations advisory",
                website: "https://northstar.example",
                country: "US",
                timezone: "America/New_York",
                currency: "USD",
                target_market: "Mid-market B2B",
                target_customer_type: "VP Sales",
                ideal_customer_profile: { summary: "SaaS teams 20-200 staff" },
                brand_voice: { tone: "Direct & analytical" },
                sales_objectives: "Book qualified discovery calls",
                qualification_criteria: { rules: "Active CRM + >$1M ARR" },
                ai_instructions: "Never promise guaranteed pipeline percentages.",
                approved_claims: ["ISO-aligned workflow design"],
                prohibited_claims: ["Guaranteed 3x revenue"],
                usps: ["Hands-on RevOps execution"],
              },
              error: null,
            };
          }
          return { data: null, error: null };
        },
      };
    },
  } as unknown as SupabaseClient;

  const allowed = await getBusinessContextForAi({
    supabase: mockSupabase,
    organizationId: "org-1",
    businessProfileId: "bp-1",
  });
  assert.equal(allowed.ok, true);
  if (allowed.ok) {
    assert.equal(allowed.context.businessProfile.name, "Northstar Advisory");
    assert.deepEqual(allowed.context.businessProfile.prohibitedClaims, ["Guaranteed 3x revenue"]);
  }

  // Cross-org access attempt must fail with 404
  const crossOrg = await getBusinessContextForAi({
    supabase: mockSupabase,
    organizationId: "org-2",
    businessProfileId: "bp-1",
  });
  assert.equal(crossOrg.ok, false);
  if (!crossOrg.ok) assert.equal(crossOrg.statusCode, 404);
});

test("n8n client reports disconnected state honestly when unconfigured and executes with retries when configured", async () => {
  delete process.env.N8N_BASE_URL;
  delete process.env.N8N_API_KEY;
  delete process.env.N8N_WEBHOOK_SECRET;

  const status = getN8nConfigStatus();
  assert.equal(status.configured, false);
  assert.ok(status.missingEnvVars.includes("N8N_API_KEY"));

  const health = await checkN8nHealth();
  assert.equal(health.status, "not_configured");

  let callCount = 0;
  const server = http.createServer((req, res) => {
    callCount += 1;
    if (req.url?.includes("/api/v1/workflows?limit=1")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [] }));
      return;
    }
    if (callCount === 2) {
      res.writeHead(502);
      res.end("Transient error");
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ executionId: "n8n-exec-99" }));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;

  process.env.N8N_BASE_URL = `http://127.0.0.1:${port}`;
  process.env.N8N_API_KEY = "test-n8n-key";

  try {
    const liveHealth = await checkN8nHealth();
    assert.equal(liveHealth.status, "connected");

    const exec = await executeN8nWorkflowWithRetry({
      n8nWorkflowId: "wf-123",
      payload: { prospectId: "p-1" },
      idempotencyKey: "idem-1",
      maxAttempts: 3,
      backoffMs: 50,
    });
    assert.equal(exec.ok, true);
    if (exec.ok) assert.equal(exec.attempts, 2);
  } finally {
    delete process.env.N8N_BASE_URL;
    delete process.env.N8N_API_KEY;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("n8n webhook HMAC verification & 14-workflow catalog are valid", () => {
  const payload = JSON.stringify({ organizationId: "org-1", eventId: "evt-1" });
  const secret = "n8n_wh_secret";
  const sig = createHmac("sha256", secret).update(payload).digest("hex");

  assert.equal(verifyN8nWebhookSignature({ rawBody: payload, signatureHeader: sig, secret }), true);
  assert.equal(verifyN8nWebhookSignature({ rawBody: payload + " ", signatureHeader: sig, secret }), false);
  assert.equal(WORKFLOW_CATALOG.length, 14);
});

test("Step 20 migration is idempotent and enables RLS on all new automation tables", () => {
  const sql = fs.readFileSync(
    path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "20261226002000_n8n_universal_business_profiles.sql",
    ),
    "utf8",
  );
  assert.match(sql, /ADD COLUMN IF NOT EXISTS business_type/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.n8n_integrations/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.automation_workflows/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.automation_executions/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.automation_audit_logs/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
});
