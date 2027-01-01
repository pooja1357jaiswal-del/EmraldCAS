# Prospect Discovery Setup

## Architecture

Prospect discovery uses a provider interface under `src/lib/discovery`. Server routes authenticate the user, verify organization and active business-unit access, invoke the provider, store only permitted discovery metadata, and create CRM prospects through a server-side import flow.

No browser code receives provider credentials.

## Provider

The initial provider is Google Places Text Search.

Set this server-only environment variable:

```bash
GOOGLE_MAPS_API_KEY=your_google_places_api_key
```

Do not prefix the key with `NEXT_PUBLIC_`.

Configure an HTTP API restriction and the Google Places API (New) in Google Cloud. Billing and provider quotas remain the project owner's responsibility.

The provider uses:

- `POST https://places.googleapis.com/v1/places:searchText`
- Field masks for selected place fields
- A 15-second timeout
- Provider-provided pagination tokens

## Database

Migration `20261226000900_discovery_schema.sql` creates:

- `discovery_searches`
- `discovery_results`

It adds organization and business-unit foreign keys, external-place uniqueness, indexes, RLS, role policies, and revoke rules for anonymous users.

The migration has not been applied remotely until Supabase CLI/credentials and explicit approval are available.

## Search Workflow

1. The user selects an active business unit.
2. The server validates search fields.
3. The server verifies owner/admin/manager/sales/researcher role permissions.
4. Google Places is queried only when `GOOGLE_MAPS_API_KEY` exists.
5. Search and result records are written under the organization and business unit.
6. The UI displays only provider-returned results.
7. No CRM prospect is created until the user confirms import.

## Import Workflow

The import route:

- Verifies authentication and role permissions.
- Verifies all result IDs belong to the active organization and business unit.
- Rechecks name, phone, and website/domain duplicates.
- Prevents already-imported result re-import.
- Creates actual CRM prospects only through Supabase inserts.
- Records source provenance and source external place ID.
- Creates a prospect-added activity.
- Returns imported, duplicate, and failed counts.

## Compliance

Public business information does not constitute marketing consent. Discovery does not send outreach or claims of verified contact permission. Future outreach must enforce opt-out and suppression rules.

Provider raw data retention should remain limited to permitted fields and provider terms. The migration stores provider JSON as evidence, while UI and CRM do not treat provider assumptions as verified facts.

## CSV

The existing `/crm/import` route provides file validation and preview only. Server-side CSV import confirmation is not claimed in this module.

## Manual Actions

- Add `GOOGLE_MAPS_API_KEY` to server environment.
- Enable Google Places API (New) and billing.
- Restrict the key appropriately.
- Apply Supabase migrations.
- Verify live RLS and authenticated role behavior.

## Current Limitation

Live discovery and CRM import are not claimed until:

- Supabase migrations are deployed.
- `GOOGLE_MAPS_API_KEY` is configured.
- A real provider request is tested.
- Live duplicate and RLS tests execute. No fake provider results are used.
