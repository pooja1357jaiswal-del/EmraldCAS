import { createHmac, timingSafeEqual } from "node:crypto";

export type PaymentGatewayStatus = {
  provider: "razorpay" | "stripe";
  displayName: string;
  configured: boolean;
  connectionStatus: "not_configured" | "configured";
  missingEnvVars: string[];
  notes: string;
};

export function listPaymentGatewayStatuses(): PaymentGatewayStatus[] {
  const rzpKey = process.env.RAZORPAY_KEY_ID?.trim();
  const rzpSecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  const rzpWebhook = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  const rzpMissing: string[] = [];
  if (!rzpKey) rzpMissing.push("RAZORPAY_KEY_ID");
  if (!rzpSecret) rzpMissing.push("RAZORPAY_KEY_SECRET");
  if (!rzpWebhook) rzpMissing.push("RAZORPAY_WEBHOOK_SECRET");

  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  const stripeWebhook = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const stripeMissing: string[] = [];
  if (!stripeKey) stripeMissing.push("STRIPE_SECRET_KEY");
  if (!stripeWebhook) stripeMissing.push("STRIPE_WEBHOOK_SECRET");

  return [
    {
      provider: "razorpay",
      displayName: "Razorpay (India Priority)",
      configured: rzpMissing.length === 0,
      connectionStatus: rzpMissing.length === 0 ? "configured" : "not_configured",
      missingEnvVars: rzpMissing,
      notes:
        rzpMissing.length === 0
          ? "Server-side credentials configured. Use signed webhooks to verify payment status."
          : "Manual bank transfer / UPI recording active until Razorpay credentials are set.",
    },
    {
      provider: "stripe",
      displayName: "Stripe (International)",
      configured: stripeMissing.length === 0,
      connectionStatus: stripeMissing.length === 0 ? "configured" : "not_configured",
      missingEnvVars: stripeMissing,
      notes:
        stripeMissing.length === 0
          ? "Server-side credentials configured. Use signed webhooks to verify payment status."
          : "Manual recording active until Stripe credentials are set.",
    },
  ];
}

export function verifyRazorpayWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null;
  secret: string;
}): boolean {
  if (!params.signatureHeader || !params.secret) return false;
  const expected = createHmac("sha256", params.secret)
    .update(params.rawBody)
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(params.signatureHeader.trim(), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  secret: string;
}): boolean {
  if (!params.orderId || !params.paymentId || !params.signature || !params.secret) return false;
  const expected = createHmac("sha256", params.secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(params.signature.trim(), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function verifyStripeWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null;
  secret: string;
}): boolean {
  if (!params.signatureHeader || !params.secret) return false;
  const parts = Object.fromEntries(
    params.signatureHeader.split(",").map((pair) => {
      const [k, v] = pair.split("=");
      return [k?.trim(), v?.trim()];
    }),
  );
  const timestamp = parts.t;
  const v1 = parts.v1;
  if (!timestamp || !v1) return false;
  const expected = createHmac("sha256", params.secret)
    .update(`${timestamp}.${params.rawBody}`)
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(v1, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
