import { z } from "zod";

export const DATE_PRESETS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last_7_days", label: "Last 7 days" },
  { value: "last_30_days", label: "Last 30 days" },
  { value: "last_90_days", label: "Last 90 days" },
  { value: "this_month", label: "This month" },
  { value: "previous_month", label: "Previous month" },
  { value: "this_quarter", label: "This quarter" },
  { value: "this_year", label: "This year" },
  { value: "custom", label: "Custom range" },
] as const;

export type DatePreset = (typeof DATE_PRESETS)[number]["value"];

export const analyticsFilterSchema = z.object({
  preset: z
    .enum([
      "today",
      "yesterday",
      "last_7_days",
      "last_30_days",
      "last_90_days",
      "this_month",
      "previous_month",
      "this_quarter",
      "this_year",
      "custom",
    ])
    .default("last_30_days"),
  from: z.string().optional().default(""),
  to: z.string().optional().default(""),
  scope: z.enum(["organization", "business_profile"]).default("organization"),
  businessProfileId: z.string().optional().default(""),
  industry: z.string().optional().default(""),
  salespersonId: z.string().optional().default(""),
  source: z.string().optional().default(""),
  channel: z.string().optional().default(""),
  leadStatus: z.string().optional().default(""),
  dealStatus: z.string().optional().default(""),
});

export type AnalyticsFilters = z.infer<typeof analyticsFilterSchema>;

export function resolveDateBounds(
  filters: Pick<AnalyticsFilters, "preset" | "from" | "to">,
  now = new Date(),
): { startIso: string; endIso: string } {
  const utcYear = now.getUTCFullYear();
  const utcMonth = now.getUTCMonth();
  const utcDate = now.getUTCDate();

  const startOfToday = new Date(Date.UTC(utcYear, utcMonth, utcDate, 0, 0, 0, 0));
  const endOfToday = new Date(Date.UTC(utcYear, utcMonth, utcDate, 23, 59, 59, 999));

  switch (filters.preset) {
    case "today":
      return { startIso: startOfToday.toISOString(), endIso: endOfToday.toISOString() };
    case "yesterday": {
      const yStart = new Date(startOfToday.getTime() - 86_400_000);
      const yEnd = new Date(endOfToday.getTime() - 86_400_000);
      return { startIso: yStart.toISOString(), endIso: yEnd.toISOString() };
    }
    case "last_7_days":
      return {
        startIso: new Date(startOfToday.getTime() - 6 * 86_400_000).toISOString(),
        endIso: endOfToday.toISOString(),
      };
    case "last_30_days":
      return {
        startIso: new Date(startOfToday.getTime() - 29 * 86_400_000).toISOString(),
        endIso: endOfToday.toISOString(),
      };
    case "last_90_days":
      return {
        startIso: new Date(startOfToday.getTime() - 89 * 86_400_000).toISOString(),
        endIso: endOfToday.toISOString(),
      };
    case "this_month":
      return {
        startIso: new Date(Date.UTC(utcYear, utcMonth, 1, 0, 0, 0, 0)).toISOString(),
        endIso: endOfToday.toISOString(),
      };
    case "previous_month": {
      const pStart = new Date(Date.UTC(utcYear, utcMonth - 1, 1, 0, 0, 0, 0));
      const pEnd = new Date(Date.UTC(utcYear, utcMonth, 0, 23, 59, 59, 999));
      return { startIso: pStart.toISOString(), endIso: pEnd.toISOString() };
    }
    case "this_quarter": {
      const qMonth = Math.floor(utcMonth / 3) * 3;
      return {
        startIso: new Date(Date.UTC(utcYear, qMonth, 1, 0, 0, 0, 0)).toISOString(),
        endIso: endOfToday.toISOString(),
      };
    }
    case "this_year":
      return {
        startIso: new Date(Date.UTC(utcYear, 0, 1, 0, 0, 0, 0)).toISOString(),
        endIso: endOfToday.toISOString(),
      };
    case "custom": {
      const parsedFrom = filters.from ? new Date(`${filters.from}T00:00:00.000Z`) : null;
      const parsedTo = filters.to ? new Date(`${filters.to}T23:59:59.999Z`) : null;
      const start =
        parsedFrom && !Number.isNaN(parsedFrom.getTime())
          ? parsedFrom
          : new Date(startOfToday.getTime() - 29 * 86_400_000);
      const end =
        parsedTo && !Number.isNaN(parsedTo.getTime()) ? parsedTo : endOfToday;
      return { startIso: start.toISOString(), endIso: end.toISOString() };
    }
  }
}

export function isWithinBounds(iso: string | null | undefined, startIso: string, endIso: string): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return false;
  return t >= new Date(startIso).getTime() && t <= new Date(endIso).getTime();
}
