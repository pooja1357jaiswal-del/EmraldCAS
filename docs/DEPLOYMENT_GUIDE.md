# Deployment Guide

Recommended deployment target:

- Next.js on a platform with server route support, environment secrets, and cron scheduling.

Required configuration:

- Supabase production URL and publishable key
- Supabase service-role key on server-only routes
- Cron secret
- AI/provider credentials
- OAuth redirect URLs
- Webhook URLs
- HTTPS domain

Before deploy:

1. Apply reviewed migrations.
2. Configure RLS and authentication.
3. Set environment variables.
4. Run CI and tests.
5. Verify `/api/health`.
6. Verify provider webhooks.
7. Run external integration tests with explicit authorization.
