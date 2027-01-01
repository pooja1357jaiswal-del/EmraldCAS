# Environment Configuration

Keep real secrets only in hosting-provider secret settings or ignored `.env.local`.

Required for application startup:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

Feature-specific variables:

- AI: `AI_PROVIDER_API_KEY`, `AI_PROVIDER_BASE_URL`, `AI_PROVIDER_MODEL`
- Embeddings: `AI_EMBEDDING_API_KEY`, `AI_EMBEDDING_BASE_URL`, `AI_EMBEDDING_MODEL`
- Google Places: `GOOGLE_MAPS_API_KEY`
- Outreach: provider credentials and webhook secrets
- Calendars: OAuth client credentials
- Payments: provider secret and webhook secret
- n8n: `N8N_BASE_URL`, `N8N_API_KEY`, `N8N_WEBHOOK_SECRET`
- Scheduler: `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`
- Credential encryption: `INTEGRATION_ENCRYPTION_KEY`
