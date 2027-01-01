/**
 * Decimal-safe monetary calculations using integer minor units (cents/paise).
 * Avoids IEEE-754 floating-point drift on subtotals, discounts, taxes, and recurring totals.
 */

export type BillingCycle = "one_time" | "monthly" | "annual";

export interface ProposalLineItemInput {
  billingCycle: BillingCycle;
  quantity: number | string;
  unitPrice: number | string;
  discountPercent: number | string;
  taxRatePercent: number | string;
}

export interface ComputedLineItem {
  subtotalMinor: number;
  discountMinor: number;
  taxableMinor: number;
  taxMinor: number;
  totalMinor: number;
}

export interface ProposalTotals {
  subtotalOneTime: string;
  subtotalMonthly: string;
  subtotalAnnual: string;
  discountTotal: string;
  taxTotal: string;
  oneTimeTotal: string;
  monthlyRecurringTotal: string;
  annualRecurringTotal: string;
  /** Sum of one-time + first monthly + annual when applicable (for display reference only) */
  grandTotal: string;
  maxDiscountPercent: number;
}

/**
 * Convert a decimal number or string (e.g. "1234.56") to integer minor units (123456).
 */
export function toMinorUnits(value: number | string): number {
  const s = String(value ?? 0).trim();
  if (!s || s === "0") return 0;
  const negative = s.startsWith("-");
  const clean = negative ? s.slice(1) : s;
  const [wholePart = "0", fracPart = ""] = clean.split(".");
  const paddedFrac = (fracPart + "00").slice(0, 2);
  const thirdDigit = Number(fracPart[2] ?? "0");
  let minor = Number(wholePart) * 100 + Number(paddedFrac);
  if (!Number.isFinite(minor)) return 0;
  if (thirdDigit >= 5) minor += 1;
  return negative ? -minor : minor;
}

/**
 * Convert integer minor units (123456) to fixed 2-decimal string ("1234.56").
 */
export function fromMinorUnits(minor: number): string {
  const rounded = Math.round(minor);
  const negative = rounded < 0;
  const abs = Math.abs(rounded);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${frac}`;
}

/**
 * Multiply minor units by a basis-point rate (e.g. 10.5% -> 1050 bps) with half-up rounding.
 */
function multiplyByPercent(minor: number, percent: number | string): number {
  const bps = Math.round(Number(percent || 0) * 100);
  if (!Number.isFinite(bps) || bps <= 0) return 0;
  return Math.floor((minor * bps + 5000) / 10_000);
}

/**
 * Multiply unit price minor units by a quantity (up to 2 decimal places) with half-up rounding.
 */
function multiplyByQuantity(unitPriceMinor: number, quantity: number | string): number {
  const qtyHundredths = Math.round(Number(quantity || 0) * 100);
  if (!Number.isFinite(qtyHundredths) || qtyHundredths <= 0) return 0;
  return Math.floor((unitPriceMinor * qtyHundredths + 50) / 100);
}

export function computeLineItem(item: ProposalLineItemInput): ComputedLineItem {
  const unitMinor = toMinorUnits(item.unitPrice);
  const subtotalMinor = multiplyByQuantity(unitMinor, item.quantity);
  const discountMinor = multiplyByPercent(subtotalMinor, item.discountPercent);
  const taxableMinor = Math.max(0, subtotalMinor - discountMinor);
  const taxMinor = multiplyByPercent(taxableMinor, item.taxRatePercent);
  return {
    subtotalMinor,
    discountMinor,
    taxableMinor,
    taxMinor,
    totalMinor: taxableMinor + taxMinor,
  };
}

export function computeProposalTotals(items: ProposalLineItemInput[]): ProposalTotals {
  let subtotalOneTime = 0;
  let subtotalMonthly = 0;
  let subtotalAnnual = 0;
  let discountTotal = 0;
  let taxTotal = 0;
  let oneTimeTotal = 0;
  let monthlyRecurringTotal = 0;
  let annualRecurringTotal = 0;
  let maxDiscountPercent = 0;

  for (const item of items) {
    const computed = computeLineItem(item);
    discountTotal += computed.discountMinor;
    taxTotal += computed.taxMinor;
    const pct = Number(item.discountPercent || 0);
    if (Number.isFinite(pct) && pct > maxDiscountPercent) {
      maxDiscountPercent = pct;
    }

    if (item.billingCycle === "monthly") {
      subtotalMonthly += computed.subtotalMinor;
      monthlyRecurringTotal += computed.totalMinor;
    } else if (item.billingCycle === "annual") {
      subtotalAnnual += computed.subtotalMinor;
      annualRecurringTotal += computed.totalMinor;
    } else {
      subtotalOneTime += computed.subtotalMinor;
      oneTimeTotal += computed.totalMinor;
    }
  }

  return {
    subtotalOneTime: fromMinorUnits(subtotalOneTime),
    subtotalMonthly: fromMinorUnits(subtotalMonthly),
    subtotalAnnual: fromMinorUnits(subtotalAnnual),
    discountTotal: fromMinorUnits(discountTotal),
    taxTotal: fromMinorUnits(taxTotal),
    oneTimeTotal: fromMinorUnits(oneTimeTotal),
    monthlyRecurringTotal: fromMinorUnits(monthlyRecurringTotal),
    annualRecurringTotal: fromMinorUnits(annualRecurringTotal),
    grandTotal: fromMinorUnits(oneTimeTotal + monthlyRecurringTotal + annualRecurringTotal),
    maxDiscountPercent,
  };
}

export function computeWeightedDealValue(
  estimatedValue: number | string | null | undefined,
  probabilityPercent: number,
): string {
  if (estimatedValue == null || estimatedValue === "") return "0.00";
  const minor = toMinorUnits(estimatedValue);
  const clampedProb = Math.max(0, Math.min(100, probabilityPercent));
  return fromMinorUnits(multiplyByPercent(minor, clampedProb));
}

export function requiredDiscountApprovalRole(params: {
  discountPercent: number;
  salesMaxPercent: number;
  managerMaxPercent: number;
}): "none" | "manager" | "owner" {
  if (params.discountPercent <= params.salesMaxPercent) return "none";
  if (params.discountPercent <= params.managerMaxPercent) return "manager";
  return "owner";
}

export function formatCurrency(amount: string | number, currency: string): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return `${currency} 0.00`;
  try {
    return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}

export interface CurrencyForecastBucket {
  currency: string;
  openCount: number;
  wonCount: number;
  lostCount: number;
  totalPipelineValue: string;
  weightedPipelineValue: string;
  wonValue: string;
  winRatePercent: number;
}

/**
 * Group pipeline metrics strictly by currency so values are NEVER summed across currencies.
 */
export function computeForecastByCurrency(
  deals: Array<{
    currency: string;
    status: string;
    estimated_value: number | string | null;
    final_agreed_value?: number | string | null;
    probability: number;
  }>,
): CurrencyForecastBucket[] {
  const map = new Map<
    string,
    {
      openCount: number;
      wonCount: number;
      lostCount: number;
      totalMinor: number;
      weightedMinor: number;
      wonMinor: number;
    }
  >();

  for (const deal of deals) {
    const cur = (deal.currency || "INR").toUpperCase();
    const bucket = map.get(cur) ?? {
      openCount: 0,
      wonCount: 0,
      lostCount: 0,
      totalMinor: 0,
      weightedMinor: 0,
      wonMinor: 0,
    };

    const estMinor = toMinorUnits(deal.estimated_value ?? 0);
    if (deal.status === "won") {
      bucket.wonCount += 1;
      bucket.wonMinor += toMinorUnits(deal.final_agreed_value ?? deal.estimated_value ?? 0);
    } else if (deal.status === "lost") {
      bucket.lostCount += 1;
    } else {
      bucket.openCount += 1;
      bucket.totalMinor += estMinor;
      bucket.weightedMinor += multiplyByPercent(estMinor, Math.max(0, Math.min(100, deal.probability ?? 0)));
    }
    map.set(cur, bucket);
  }

  return Array.from(map.entries()).map(([currency, b]) => {
    const closed = b.wonCount + b.lostCount;
    return {
      currency,
      openCount: b.openCount,
      wonCount: b.wonCount,
      lostCount: b.lostCount,
      totalPipelineValue: fromMinorUnits(b.totalMinor),
      weightedPipelineValue: fromMinorUnits(b.weightedMinor),
      wonValue: fromMinorUnits(b.wonMinor),
      winRatePercent: closed > 0 ? Math.round((b.wonCount / closed) * 100) : 0,
    };
  });
}
