# EMRALD CAS Database Architecture

## Overview

EMRALD CAS uses one shared Supabase PostgreSQL database for all organizations and business units. Organizations provide the top-level tenant boundary. Business units provide configurable operational boundaries within an organization.

The schema is migration-controlled under `supabase/migrations`. It does not create production data, separate databases for business units, or authentication identities.

## Implemented Tables

| Table | Purpose |
|---|---|
| `organizations` | Top-level tenant and organization configuration |
| `profiles` | Application profile linked to `auth.users` |
| `organization_members` | Organization membership, role, and status |
| `business_units` | Configurable service groups within an organization |
| `services` | Products and services offered by a business unit |
| `offers` | Packages and commercial offers associated with services |
| `prospects` | Business prospect records and CRM data |
| `contacts` | Decision-makers and people linked to prospects |
| `campaigns` | Prospecting and outreach campaign configuration |
| `campaign_prospects` | Campaign-to-prospect membership |
| `pipeline_stages` | Configurable CRM sales stages |
| `deals` | Revenue opportunities linked to prospects and services |
| `activities` | CRM timeline and interaction history |
| `prospect_preferences` | Consent, source, opt-out, suppression, and verification metadata |

## Entity Relationships

- One organization has many organization members and business units.
- One profile belongs to one Supabase Auth user.
- One business unit has many services, prospects, campaigns, pipeline stages, and deals.
- A prospect has many contacts and deals.
- A campaign has many prospects through `campaign_prospects`.
- A deal belongs to one prospect and one pipeline stage.
- Activities may reference a prospect, contact, deal, or campaign consistently within the same organization and business unit.
- Prospect preferences belong one-to-one with a prospect.

Composite foreign keys ensure organization and business-unit identifiers remain aligned for services, offers, prospects, contacts, campaigns, stages, and deals.

## Mermaid ER Diagram

```mermaid
erDiagram
  organizations ||--o{ organization_members : has
  organizations ||--o{ business_units : owns
  organizations ||--o{ prospects : owns
  auth_users ||--o| profiles : maps_to
  auth_users ||--o{ organization_members : belongs_to
  business_units ||--o{ services : offers
  services ||--o{ offers : packages
  business_units ||--o{ prospects : discovers
  prospects ||--o{ contacts : has
  business_units ||--o{ campaigns : runs
  campaigns ||--o{ campaign_prospects : includes
  prospects ||--o{ campaign_prospects : enrolled_in
  business_units ||--o{ pipeline_stages : defines
  prospects ||--o{ deals : receives
  pipeline_stages ||--o{ deals : contains
  prospects ||--o| prospect_preferences : has
  prospects ||--o{ activities : has
  deals ||--o{ activities : has
  contacts ||--o{ activities : has
  campaigns ||--o{ activities : has
```

## Organization and Business-Unit Isolation

All organization-protected CRM tables contain `organization_id`. Tables scoped below a business unit also contain `business_unit_id`.

Database triggers and composite foreign keys reject mismatched tenant relationships. RLS provides the final read and write boundary using authenticated membership checks.

Anonymous users receive no grants or policies for private organization data.

## RLS and Helper Functions

The migration enables RLS on every organization-protected table.

Security-definer helper functions:

- `is_org_member(organization_id)` verifies active membership.
- `has_org_role(organization_id, roles[])` verifies an active membership and allowed role.
- `profile_is_visible(profile_id)` allows a user to view their profile or profiles shared by an organization.
- `create_organization(...)` bootstraps an organization and adds the creator as owner.

Helper functions use an explicit `search_path` and execute only as `authenticated`. They are revoked from `PUBLIC`.

## Role-Permission Matrix

| Operation | Owner | Admin | Manager | Sales | Researcher | Viewer |
|---|---|---|---|---|---|---|
| View organization records | Yes | Yes | Yes | Yes | Yes | Yes |
| Update organization | Yes | Yes | No | No | No | No |
| Delete organization | Yes | No | No | No | No | No |
| Manage organization members | Yes | Yes | No | No | No | No |
| Configure business units, services, offers, stages | Yes | Yes | Yes | No | No | No |
| Create/update prospects and contacts | Yes | Yes | Yes | Yes | Yes | No |
| Delete prospects or contacts | Yes | Yes | Yes | No | No | No |
| Manage campaigns | Yes | Yes | Yes | Yes | Yes | No |
| Create/update deals | Yes | Yes | Yes | Yes | No | No |
| Delete deals | Yes | Yes | Yes | No | No | No |
| Insert activities | Yes | Yes | Yes | Yes | Yes | No |
| Update/delete activities | Yes | Yes | Yes | No | No | No |
| Manage prospect preferences | Yes | Yes | Yes | Yes | Yes | No |

Profiles are visible to the owner and to users sharing at least one organization. A user can update only their own profile.

## Prospect Data Governance

The `prospects` table separates source traceability and verification status from CRM assumptions. `prospect_preferences` stores communication permission, channel preferences, opt-out, suppression, source, and verification metadata.

These fields do not grant permission to contact a person. Outreach implementations must enforce consent and suppression before sending.

## Migration Workflow

The migrations are chronological SQL files in `supabase/migrations`.

Supabase CLI is not installed in the current environment. There is no local Supabase Docker environment confirmed.

After installing or making the Supabase CLI available, initialize or link the project:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push
```

Do not use the service-role key in the Next.js environment or browser. Remote migrations should be reviewed and explicitly approved before execution.

## Verify Database Setup

After migrations are applied:

```sql
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_name in (
    'organizations',
    'profiles',
    'organization_members',
    'business_units',
    'services',
    'offers',
    'prospects',
    'contacts',
    'campaigns',
    'campaign_prospects',
    'pipeline_stages',
    'deals',
    'activities',
    'prospect_preferences'
  )
order by table_name;

select tablename, rowsecurity
from pg_tables
where schemaname = 'public';
```

## Generate Supabase Types

Types were not fabricated. After migrations and project linking are complete, generate actual types:

```bash
npx supabase gen types typescript --linked --schema public > src/types/database.ts
```

## Known Limitations

- Authentication and invitation flows are not implemented.
- No remote migration was applied.
- RLS has not been executed against multiple authenticated users.
- No test database or local Docker stack was confirmed.
- No pipeline stage seed data is inserted because stage records belong to an organization and business unit.
- No AI, scraping, outreach, or automation modules are implemented.
