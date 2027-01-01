# Integration Architecture

EMRALD CAS uses isolated server-side adapters unified through `listUnifiedProviderAdapters()`:
- **Outreach Channels** (`src/lib/outreach/providers/*`): Email, WhatsApp Business, Instagram (Meta API), LinkedIn (Authorized / Manual-Assisted), AI Voice (Twilio / Vapi).
- **Calendars** (`src/lib/meetings/calendar-providers.ts`): Google Calendar & Microsoft Outlook.
- **Payments** (`src/lib/finance/gateways.ts`): Razorpay & Stripe.
- **Automation** (`src/lib/n8n/client.ts`): n8n workflow orchestration.
- **CRM Data**: Built-in CSV import/export (`/crm/import`).
