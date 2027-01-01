export const INVOICE_STATUSES = [
  "draft",
  "pending_approval",
  "approved",
  "issued",
  "partially_paid",
  "paid",
  "overdue",
  "cancelled",
  "void",
] as const;

export const PAYMENT_STATUSES = [
  "pending",
  "processing",
  "successful",
  "failed",
  "cancelled",
  "refunded",
  "partially_refunded",
] as const;

export const PAYMENT_METHODS = [
  { value: "bank_transfer", label: "Bank Transfer (NEFT/RTGS/IMPS)" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "cash", label: "Cash" },
  { value: "razorpay", label: "Razorpay" },
  { value: "stripe", label: "Stripe" },
  { value: "other", label: "Other" },
] as const;

export const ONBOARDING_STAGES = [
  { value: "client_converted", label: "Client Converted" },
  { value: "agreement_confirmed", label: "Agreement & Commercial Confirmation" },
  { value: "advance_payment", label: "Advance Payment" },
  { value: "requirements_collection", label: "Requirements Collection" },
  { value: "internal_handover", label: "Internal Handover" },
  { value: "project_kickoff", label: "Project Kickoff" },
  { value: "work_in_progress", label: "Work In Progress" },
  { value: "delivery_review", label: "Delivery & Review" },
  { value: "completed", label: "Completed" },
] as const;

export const DEFAULT_REMINDER_OFFSETS = [-3, 0, 3, 7] as const;

export const BU_ONBOARDING_CHECKLISTS: Record<string, string[]> = {
  "EMERALD TECHNOLOGIES": [
    "Collect business requirements",
    "Collect branding assets",
    "Obtain domain and hosting access through secure methods",
    "Confirm project scope",
    "Confirm technical specifications",
    "Assign development team",
    "Schedule kickoff",
    "Confirm milestones",
  ],
  SOLARCONNECT: [
    "Collect business details",
    "Confirm voice agent requirements",
    "Confirm call workflows",
    "Confirm integrations",
    "Configure approved provider accounts",
    "Test call flows",
    "Obtain required permissions",
    "Schedule deployment",
  ],
  AUTOCLINIC: [
    "Collect clinic information",
    "Confirm services and departments",
    "Collect approved business content",
    "Configure enquiry workflows",
    "Configure appointment workflows",
    "Verify integrations",
    "Test receptionist workflows",
    "Schedule launch",
  ],
};

export function getOnboardingChecklistForBusinessUnit(buName: string): string[] {
  const upper = buName.trim().toUpperCase();
  if (upper.includes("SOLAR")) return BU_ONBOARDING_CHECKLISTS.SOLARCONNECT;
  if (upper.includes("CLINIC") || upper.includes("AUTO")) return BU_ONBOARDING_CHECKLISTS.AUTOCLINIC;
  return BU_ONBOARDING_CHECKLISTS["EMERALD TECHNOLOGIES"];
}

export function getCurrentFinancialYear(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1; // 1-12
  const startYear = m >= 4 ? y : y - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}
