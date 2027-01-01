export type ExternalCalendarProviderStatus = {
  provider: "google_calendar" | "outlook_calendar";
  displayName: string;
  configured: boolean;
  connectionStatus: "not_configured" | "configured";
  missingEnvVars: string[];
  notes: string;
};

export function listCalendarProviderStatuses(): ExternalCalendarProviderStatus[] {
  const googleClientId = process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim();
  const googleSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim();
  const googleMissing: string[] = [];
  if (!googleClientId) googleMissing.push("GOOGLE_CALENDAR_CLIENT_ID");
  if (!googleSecret) googleMissing.push("GOOGLE_CALENDAR_CLIENT_SECRET");

  const outlookClientId = process.env.OUTLOOK_CALENDAR_CLIENT_ID?.trim();
  const outlookSecret = process.env.OUTLOOK_CALENDAR_CLIENT_SECRET?.trim();
  const outlookMissing: string[] = [];
  if (!outlookClientId) outlookMissing.push("OUTLOOK_CALENDAR_CLIENT_ID");
  if (!outlookSecret) outlookMissing.push("OUTLOOK_CALENDAR_CLIENT_SECRET");

  return [
    {
      provider: "google_calendar",
      displayName: "Google Calendar & Meet",
      configured: googleMissing.length === 0,
      connectionStatus: googleMissing.length === 0 ? "configured" : "not_configured",
      missingEnvVars: googleMissing,
      notes:
        googleMissing.length === 0
          ? "OAuth credentials present server-side. Complete user OAuth authorization to enable live sync."
          : "Using internal EMRALD CAS calendar until Google Calendar OAuth credentials are configured server-side.",
    },
    {
      provider: "outlook_calendar",
      displayName: "Microsoft Outlook Calendar",
      configured: outlookMissing.length === 0,
      connectionStatus: outlookMissing.length === 0 ? "configured" : "not_configured",
      missingEnvVars: outlookMissing,
      notes:
        outlookMissing.length === 0
          ? "OAuth credentials present server-side. Complete user OAuth authorization to enable live sync."
          : "Using internal EMRALD CAS calendar until Microsoft Outlook OAuth credentials are configured server-side.",
    },
  ];
}
