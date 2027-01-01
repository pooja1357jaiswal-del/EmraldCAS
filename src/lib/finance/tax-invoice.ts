import { fromMinorUnits, toMinorUnits } from "../deals/money";

export type TaxMode = "exclusive" | "inclusive" | "exempt";

export interface GstInvoiceLineInput {
  quantity: number | string;
  unitPrice: number | string;
  discountPercent: number | string;
  taxRatePercent: number | string;
}

export interface ComputedGstInvoiceTotals {
  subtotal: string;
  discountTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  taxTotal: string;
  totalAmount: string;
  lineTotals: string[];
}

function mulBps(minor: number, percent: number | string): number {
  const bps = Math.round(Number(percent || 0) * 100);
  if (!Number.isFinite(bps) || bps <= 0) return 0;
  return Math.floor((minor * bps + 5000) / 10_000);
}

function mulQty(minor: number, qty: number | string): number {
  const hundredths = Math.round(Number(qty || 0) * 100);
  if (!Number.isFinite(hundredths) || hundredths <= 0) return 0;
  return Math.floor((minor * hundredths + 50) / 100);
}

/**
 * Decimal-safe GST invoice calculation using integer minor units (paise/cents).
 * Supports tax-exclusive, tax-inclusive, and exempt/zero-rated modes.
 * Splits tax into CGST + SGST (intra-state) or IGST (inter-state).
 */
export function computeGstInvoiceTotals(params: {
  items: GstInvoiceLineInput[];
  taxMode: TaxMode;
  isInterState: boolean;
}): ComputedGstInvoiceTotals {
  let subtotalMinor = 0;
  let discountMinor = 0;
  let cgstMinor = 0;
  let sgstMinor = 0;
  let igstMinor = 0;
  let totalMinor = 0;
  const lineTotals: string[] = [];

  for (const item of params.items) {
    const gross = mulQty(toMinorUnits(item.unitPrice), item.quantity);
    const disc = mulBps(gross, item.discountPercent);
    const net = Math.max(0, gross - disc);
    const rate = params.taxMode === "exempt" ? 0 : Number(item.taxRatePercent || 0);

    let lineTax = 0;
    let lineFinal = net;

    if (params.taxMode === "inclusive" && rate > 0) {
      // taxable = net * 100 / (100 + rate)
      const denom = Math.round((100 + rate) * 100);
      const taxable = Math.floor((net * 10_000 + Math.floor(denom / 2)) / denom);
      lineTax = net - taxable;
      lineFinal = net;
      subtotalMinor += taxable + disc;
    } else if (params.taxMode === "exclusive" && rate > 0) {
      lineTax = mulBps(net, rate);
      lineFinal = net + lineTax;
      subtotalMinor += gross;
    } else {
      subtotalMinor += gross;
    }

    discountMinor += disc;

    if (params.isInterState) {
      igstMinor += lineTax;
    } else {
      const half = Math.floor(lineTax / 2);
      cgstMinor += half;
      sgstMinor += lineTax - half; // avoids 1-paisa rounding loss
    }

    totalMinor += lineFinal;
    lineTotals.push(fromMinorUnits(lineFinal));
  }

  const taxMinor = cgstMinor + sgstMinor + igstMinor;

  return {
    subtotal: fromMinorUnits(subtotalMinor),
    discountTotal: fromMinorUnits(discountMinor),
    cgstTotal: fromMinorUnits(cgstMinor),
    sgstTotal: fromMinorUnits(sgstMinor),
    igstTotal: fromMinorUnits(igstMinor),
    taxTotal: fromMinorUnits(taxMinor),
    totalAmount: fromMinorUnits(totalMinor),
    lineTotals,
  };
}

export interface FinanceCurrencySummary {
  currency: string;
  totalInvoiced: string;
  totalCollected: string;
  outstandingReceivables: string;
  overdueAmount: string;
  refundedTotal: string;
}

/**
 * Aggregates real invoice/payment records strictly grouped by currency.
 * Never sums mixed currencies into one total.
 */
export function computeFinanceSummaryByCurrency(params: {
  invoices: Array<{
    currency: string;
    status: string;
    total_amount: number | string;
    amount_paid: number | string;
    outstanding_balance: number | string;
  }>;
  refunds?: Array<{ currency: string; amount: number | string; status: string }>;
}): FinanceCurrencySummary[] {
  const map = new Map<
    string,
    { invoiced: number; collected: number; outstanding: number; overdue: number; refunded: number }
  >();

  for (const inv of params.invoices) {
    if (inv.status === "cancelled" || inv.status === "void" || inv.status === "draft") continue;
    const cur = (inv.currency || "INR").toUpperCase();
    const b = map.get(cur) ?? { invoiced: 0, collected: 0, outstanding: 0, overdue: 0, refunded: 0 };
    b.invoiced += toMinorUnits(inv.total_amount);
    b.collected += toMinorUnits(inv.amount_paid);
    b.outstanding += toMinorUnits(inv.outstanding_balance);
    if (inv.status === "overdue") {
      b.overdue += toMinorUnits(inv.outstanding_balance);
    }
    map.set(cur, b);
  }

  for (const ref of params.refunds ?? []) {
    if (ref.status !== "processed") continue;
    const cur = (ref.currency || "INR").toUpperCase();
    const b = map.get(cur) ?? { invoiced: 0, collected: 0, outstanding: 0, overdue: 0, refunded: 0 };
    b.refunded += toMinorUnits(ref.amount);
    map.set(cur, b);
  }

  return Array.from(map.entries()).map(([currency, b]) => ({
    currency,
    totalInvoiced: fromMinorUnits(b.invoiced),
    totalCollected: fromMinorUnits(b.collected),
    outstandingReceivables: fromMinorUnits(b.outstanding),
    overdueAmount: fromMinorUnits(b.overdue),
    refundedTotal: fromMinorUnits(b.refunded),
  }));
}

export function computeReminderDate(dueDateIso: string, offsetDays: number): string {
  const d = new Date(`${dueDateIso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}
