# n8n Integration Setup

## Environment Variables (Server-Side Only)
Add to `.env.local` (never expose to browser or commit to Git):

```env
N8N_BASE_URL=https://your-n8n-instance.example.com
N8N_API_KEY=your_n8n_api_key
N8N_WEBHOOK_SECRET=your_random_hmac_secret
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key   # Required for inbound /api/automation/webhooks/n8n logging
```

## Endpoints
- `GET /api/automation/health` — Returns current configuration status without leaking secrets.
- `POST /api/automation/health` — Performs live authenticated `GET /api/v1/workflows?limit=1` against n8n.
- `GET /api/automation/workflows` — Lists organization-scoped workflow catalog entries.
- `POST /api/automation/execute` — Executes a mapped `n8n_workflow_id` with idempotency key and exponential backoff.
- `POST /api/automation/retry` — Retries a failed execution record.
- `POST /api/automation/webhooks/n8n` — Verifies `x-n8n-signature` HMAC-SHA256 before recording audit events.

## Disconnected State
If `N8N_BASE_URL` or `N8N_API_KEY` are unset, `/automation` displays **Disconnected (Server credentials not configured)** and never simulates successful connections or executions.
