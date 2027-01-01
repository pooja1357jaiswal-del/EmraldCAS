# EMRALD CAS — Meeting Management & AI Appointment Scheduling Setup (Step 17)

## Architecture

Step 17 extends EMRALD CAS with an integrated meeting management and appointment scheduling module under `/meetings` and a safe public booking page under `/book/[slug]`.

- **Reused modules**: Auth & org membership (`requireOrganizationMembership`, `requireOrganizationRole`), active business-unit context, CRM (`prospects`, `contacts`, `activities`, `deals`, `pipeline_stages`), Research reports, Knowledge Base approved docs, Conversation objections, Step 14 Outreach Approval Queue (`saveOutreachDraft`), Step 15 Follow-up tasks & Notification Centre (`follow_up_notifications`).
- **Database migration**: `supabase/migrations/20261226001600_meeting_management_schema.sql` (12 RLS-protected tables + PostgreSQL trigger `prevent_meeting_double_booking`).
- **Services**:
  - `src/lib/meetings/availability-service.ts` — timezone-safe slot computation (working hours, buffers, holidays, blocked ranges, min notice, max advance days, max meetings/day).
  - `src/lib/meetings/calendar-providers.ts` — OAuth credential status detection for Google Calendar and Microsoft Outlook Calendar.
  - `src/lib/meetings/ai-service.ts` — AI Meeting Preparation (`generateMeetingBriefing`) and AI Meeting Summary (`generateMeetingSummaryFromNotes`) with strict separation between verified facts and hypotheses.
  - `src/lib/meetings/reminder-service.ts` — idempotent reminder scheduling (`24h`, `1h`, `15m`) and deduplicated due-reminder processing.
- **API routes**:
  - `POST /api/meetings/prepare` — generate & save AI meeting briefing.
  - `POST /api/meetings/summarize` — summarize real meeting notes or consented transcript.
  - `POST /api/meetings/reminders` — process due reminders (`Authorization: Bearer $CRON_SECRET` or authenticated manager/admin).
  - `GET /api/meetings/public-booking?slug=...&date=YYYY-MM-DD` — public available slot lookup (exposes zero CRM data).
  - `POST /api/meetings/public-booking` — public booking submission with honeypot spam check and server-side overlap validation.

## Required Environment Variables

```env
# Required for public booking pages (/book/[slug]) and cron reminder execution
SUPABASE_SERVICE_ROLE_KEY=your_server_only_service_role_key
CRON_SECRET=your_random_cron_secret

# Required for AI meeting briefings & summaries
AI_PROVIDER_API_KEY=your_ai_api_key
AI_PROVIDER_BASE_URL=https://api.openai.com/v1
AI_PROVIDER_MODEL=gpt-4o-mini

# Optional external calendar OAuth (internal calendar works without these)
GOOGLE_CALENDAR_CLIENT_ID=
GOOGLE_CALENDAR_CLIENT_SECRET=
OUTLOOK_CALENDAR_CLIENT_ID=
OUTLOOK_CALENDAR_CLIENT_SECRET=
```

## Security & Compliance

- `/book/[slug]` is intentionally excluded from auth middleware (`proxy.ts`) and never exposes internal CRM records, prospect lists, or private availability details.
- Double-booking is blocked both in server-side overlap validation and in the database trigger `prevent_meeting_double_booking`.
- Booking a meeting **never** marks a prospect as converted.
- Post-meeting email/WhatsApp actions always create drafts in the Step 14 Approval Queue (`outreach_messages`) and are never auto-sent.
- Transcript summarization requires explicit participant consent confirmation in the notes form.
- OAuth tokens and `SUPABASE_SERVICE_ROLE_KEY` are never exposed to client components.

## Scheduler Setup (Reminders)

Configure a server cron job (e.g., Vercel Cron or Supabase pg_cron + Edge Function) to call:

```bash
curl -X POST https://<your-domain>/api/meetings/reminders \
  -H "Authorization: Bearer $CRON_SECRET"
```

Managers/admins can also trigger due reminders manually from **Meetings → Calendar Integrations & Reminders**.

## Database Migration

Apply migrations in order on your target Supabase project:

```bash
supabase db push
```

Verify that `20261226001600_meeting_management_schema.sql` and earlier Step 13–16 migrations (`001100`–`001500`) are applied before using live features.

## Testing

```bash
node --import ./tests/ts-resolve-hook.mjs --test tests\meeting-management.test.ts
npx tsc --noEmit
npm run lint
npm run build
```

## Known Limitations

- Live Google Calendar / Microsoft Outlook OAuth flows require client IDs/secrets and redirect URI configuration; until configured, the internal EMRALD CAS calendar is active.
- Remote Supabase migrations (`001100`–`001600`) and live multi-user Postgres RLS verification cannot run inside an offline sandbox without `SUPABASE_ACCESS_TOKEN` / Docker.
