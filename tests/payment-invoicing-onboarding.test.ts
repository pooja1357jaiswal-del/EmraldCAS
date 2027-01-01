import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  computeFinanceSummaryByCurrency,
  computeGstInvoiceTotals,
  computeReminderDate,
} from "../src/lib/finance/tax-invoice";
import {
  listPaymentGatewayStatuses,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  verifyStripeWebhookSignature,
} from "../src/lib/finance/gateways";
import {
  getCurrentFinancialYear,
  getOnboardingChecklistForBusinessUnit,
} from "../src/lib/finance/types";

test("GST invoice engine handles exclusive, inclusive, exempt, CGST/SGST and IGST accurately", () => {
  // Intra-state exclusive 18% GST on 100000.00
  const intra = computeGstInvoiceTotals({
    items: [{ quantity: 1, unitPrice: "100000.00", discountPercent: 0, taxRatePercent: 18 }],
    taxMode: "exclusive",
    isInterState: false,
  });
  assert.equal(intra.subtotal, "100000.00");
  assert.equal(intra.cgstTotal, "9000.00");
  assert.equal(intra.sgstTotal, "9000.00");
  assert.equal(intra.igstTotal, "0.00");
  assert.equal(intra.totalAmount, "118000.00");

  // Inter-state exclusive 18% GST -> full IGST
  const inter = computeGstInvoiceTotals({
    items: [{ quantity: 1, unitPrice: "50000.00", discountPercent: 10, taxRatePercent: 18 }],
    taxMode: "exclusive",
    isInterState: true,
  });
  assert.equal(inter.discountTotal, "5000.00");
  assert.equal(inter.igstTotal, "8100.00");
  assert.equal(inter.totalAmount, "53100.00");

  // Tax-inclusive 18% on 118000.00 -> taxable 100000.00 + tax 18000.00
  const incl = computeGstInvoiceTotals({
    items: [{ quantity: 1, unitPrice: "118000.00", discountPercent: 0, taxRatePercent: 18 }],
    taxMode: "inclusive",
    isInterState: true,
  });
  assert.equal(incl.subtotal, "100000.00");
  assert.equal(incl.igstTotal, "18000.00");
  assert.equal(incl.totalAmount, "118000.00");

  // Exempt
  const exempt = computeGstInvoiceTotals({
    items: [{ quantity: 2, unitPrice: "1000.00", discountPercent: 0, taxRatePercent: 18 }],
    taxMode: "exempt",
    isInterState: false,
  });
  assert.equal(exempt.taxTotal, "0.00");
  assert.equal(exempt.totalAmount, "2000.00");
});

test("finance summary isolates currencies and excludes drafts/cancelled invoices", () => {
  const summary = computeFinanceSummaryByCurrency({
    invoices: [
      { currency: "INR", status: "paid", total_amount: 10000, amount_paid: 10000, outstanding_balance: 0 },
      { currency: "INR", status: "overdue", total_amount: 5000, amount_paid: 2000, outstanding_balance: 3000 },
      { currency: "INR", status: "draft", total_amount: 99999, amount_paid: 0, outstanding_balance: 99999 },
      { currency: "USD", status: "issued", total_amount: 1000, amount_paid: 0, outstanding_balance: 1000 },
    ],
    refunds: [{ currency: "INR", amount: 500, status: "processed" }],
  });

  const inr = summary.find((s) => s.currency === "INR")!;
  const usd = summary.find((s) => s.currency === "USD")!;
  assert.equal(inr.totalInvoiced, "15000.00");
  assert.equal(inr.totalCollected, "12000.00");
  assert.equal(inr.outstandingReceivables, "3000.00");
  assert.equal(inr.overdueAmount, "3000.00");
  assert.equal(inr.refundedTotal, "500.00");
  assert.equal(usd.totalInvoiced, "1000.00");
});

test("Razorpay & Stripe HMAC signature verification validates genuine payloads and rejects tampering", () => {
  const body = JSON.stringify({ id: "evt_123", event: "payment.captured" });
  const rzpSecret = "rzp_test_secret";
  const rzpSig = createHmac("sha256", rzpSecret).update(body).digest("hex");
  assert.equal(verifyRazorpayWebhookSignature({ rawBody: body, signatureHeader: rzpSig, secret: rzpSecret }), true);
  assert.equal(verifyRazorpayWebhookSignature({ rawBody: body + "x", signatureHeader: rzpSig, secret: rzpSecret }), false);

  const paySig = createHmac("sha256", rzpSecret).update("order_1|pay_1").digest("hex");
  assert.equal(verifyRazorpayPaymentSignature({ orderId: "order_1", paymentId: "pay_1", signature: paySig, secret: rzpSecret }), true);

  const stripeSecret = "whsec_test";
  const t = "1700000000";
  const v1 = createHmac("sha256", stripeSecret).update(`${t}.${body}`).digest("hex");
  assert.equal(verifyStripeWebhookSignature({ rawBody: body, signatureHeader: `t=${t},v1=${v1}`, secret: stripeSecret }), true);
  assert.equal(verifyStripeWebhookSignature({ rawBody: body, signatureHeader: `t=${t},v1=bad`, secret: stripeSecret }), false);

  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.STRIPE_SECRET_KEY;
  assert.equal(listPaymentGatewayStatuses().every((g) => !g.configured), true);
});

test("onboarding checklists, reminder date offsets, and financial year helpers work accurately", () => {
  assert.ok(getOnboardingChecklistForBusinessUnit("EMERALD TECHNOLOGIES").length >= 6);
  assert.ok(getOnboardingChecklistForBusinessUnit("SOLARCONNECT").some((t) => t.toLowerCase().includes("voice")));
  assert.ok(getOnboardingChecklistForBusinessUnit("AUTOCLINIC").some((t) => t.toLowerCase().includes("clinic")));
  assert.equal(computeReminderDate("2026-12-30", -3), "2026-12-27");
  assert.equal(computeReminderDate("2026-12-30", 7), "2027-01-06");
  assert.equal(getCurrentFinancialYear(new Date("2026-12-30T00:00:00Z")), "2026-27");
  assert.equal(getCurrentFinancialYear(new Date("2026-02-15T00:00:00Z")), "2025-26");
});

test("Step 19 migration enforces immutable payment_events, issued invoice guard, and RLS", () => {
  const sql = fs.readFileSync(
    path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "20261226001800_payment_invoicing_onboarding_schema.sql",
    ),
    "utf8",
  );
  assert.match(sql, /prevent_issued_invoice_mutation/i);
  assert.match(sql, /prevent_payment_event_mutation/i);
  assert.match(sql, /next_invoice_number/i);
  assert.match(sql, /client-documents/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
});
