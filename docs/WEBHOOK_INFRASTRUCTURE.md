# Webhook Infrastructure

- **Endpoint**: `POST /api/integrations/webhooks/[provider]`
- **Verification**: `verifyHmacWebhook()` checks HMAC-SHA256 signature (`timingSafeEqual`) and rejects timestamps older than 300 seconds.
- **Idempotency**: `integration_webhook_events` enforces `UNIQUE (provider_key, provider_event_id)` to prevent duplicate processing.
- **Manual Replay**: Owners/admins can replay failed/dead-letter events via `POST /api/integrations/webhooks/[provider]?replay=true`.
