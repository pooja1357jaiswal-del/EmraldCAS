import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  computeForecastByCurrency,
  computeProposalTotals,
  computeWeightedDealValue,
  requiredDiscountApprovalRole,
} from "../src/lib/deals/money";
import { generateProposalShareToken, hashProposalShareToken } from "../src/lib/deals/share-token";
import { publicProposalAcceptanceSchema } from "../src/lib/deals/schemas";

test("decimal-safe proposal totals separate one-time, monthly, and annual fees without float drift", () => {
  const totals = computeProposalTotals([
    {
      billingCycle: "one_time",
      quantity: 1,
      unitPrice: "100000.10",
      discountPercent: 10,
      taxRatePercent: 18,
    },
    {
      billingCycle: "monthly",
      quantity: 2,
      unitPrice: "15000.25",
      discountPercent: 0,
      taxRatePercent: 18,
    },
    {
      billingCycle: "annual",
      quantity: 1,
      unitPrice: "50000.00",
      discountPercent: 5,
      taxRatePercent: 18,
    },
  ]);

  // One-time: 100000.10 - 10% (10000.01) = 90000.09 + 18% (16200.02) = 106200.11
  assert.equal(totals.subtotalOneTime, "100000.10");
  assert.equal(totals.oneTimeTotal, "106200.11");
  // Monthly: 30000.50 + 18% (5400.09) = 35400.59
  assert.equal(totals.subtotalMonthly, "30000.50");
  assert.equal(totals.monthlyRecurringTotal, "35400.59");
  // Annual: 50000.00 - 5% (2500.00) = 47500.00 + 18% (8550.00) = 56050.00
  assert.equal(totals.annualRecurringTotal, "56050.00");
  assert.equal(totals.maxDiscountPercent, 10);
});

test("weighted deal value and currency-isolated forecasting never sum across currencies", () => {
  assert.equal(computeWeightedDealValue("250000.00", 40), "100000.00");

  const buckets = computeForecastByCurrency([
    { currency: "INR", status: "open", estimated_value: 100000, probability: 50 },
    { currency: "USD", status: "open", estimated_value: 2000, probability: 25 },
    { currency: "INR", status: "won", estimated_value: 80000, final_agreed_value: 75000, probability: 100 },
    { currency: "INR", status: "lost", estimated_value: 40000, probability: 0 },
  ]);

  assert.equal(buckets.length, 2);
  const inr = buckets.find((b) => b.currency === "INR")!;
  const usd = buckets.find((b) => b.currency === "USD")!;
  assert.equal(inr.totalPipelineValue, "100000.00");
  assert.equal(inr.weightedPipelineValue, "50000.00");
  assert.equal(inr.wonValue, "75000.00");
  assert.equal(inr.winRatePercent, 50);
  assert.equal(usd.totalPipelineValue, "2000.00");
  assert.equal(usd.weightedPipelineValue, "500.00");
});

test("discount approval thresholds enforce sales / manager / owner tiers", () => {
  assert.equal(
    requiredDiscountApprovalRole({ discountPercent: 5, salesMaxPercent: 5, managerMaxPercent: 15 }),
    "none",
  );
  assert.equal(
    requiredDiscountApprovalRole({ discountPercent: 10, salesMaxPercent: 5, managerMaxPercent: 15 }),
    "manager",
  );
  assert.equal(
    requiredDiscountApprovalRole({ discountPercent: 20, salesMaxPercent: 5, managerMaxPercent: 15 }),
    "owner",
  );
});

test("proposal share tokens hash deterministically and public acceptance validates input", () => {
  const { rawToken, tokenHash } = generateProposalShareToken();
  assert.ok(rawToken.length >= 24);
  assert.equal(hashProposalShareToken(rawToken), tokenHash);

  assert.equal(
    publicProposalAcceptanceSchema.safeParse({
      token: rawToken,
      action: "accept",
      name: "Priya Mehta",
      email: "priya@client.example",
    }).success,
    true,
  );
  assert.equal(
    publicProposalAcceptanceSchema.safeParse({
      token: "short",
      action: "accept",
      name: "Priya",
      email: "bad-email",
    }).success,
    false,
  );
});

test("Step 18 migration enables RLS across all new deal/proposal/negotiation tables", () => {
  const sql = fs.readFileSync(
    path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "20261226001700_deal_proposal_management_schema.sql",
    ),
    "utf8",
  );
  for (const tbl of [
    "deal_stage_history",
    "deal_notes",
    "proposals",
    "proposal_versions",
    "proposal_items",
    "proposal_approvals",
    "proposal_share_links",
    "negotiation_records",
    "discount_approvals",
  ]) {
    assert.match(sql, new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY`, "i"));
  }
});
