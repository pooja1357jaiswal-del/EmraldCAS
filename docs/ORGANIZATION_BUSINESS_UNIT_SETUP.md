# Organization and Business Unit Setup

## Organization Architecture

Each Supabase account belongs to an organization through `organization_members`. Organizations own business units, services, offers, prospects, campaigns, deals, and activities.

Organization settings are available at `/settings/organization`. Owner and admin roles can update organization details.

## Business Units

Business units are organization-scoped records in `public.business_units`.

Owner and admin roles can create, edit, and deactivate business units. Existing CRM data is preserved when a business unit is changed to `inactive` or `archived`; the application does not perform destructive deletion.

The page at `/business-units`:

- Loads units dynamically from Supabase.
- Filters visible units locally.
- Allows active-unit switching.
- Shows honest empty states.
- Uses server-side membership and organization checks.

## Business Unit Context

The active business unit is stored in an HTTP-only `emrald-active-business-unit` cookie.

The cookie is not trusted as authorization. Every switch and server operation verifies that:

1. The user is authenticated.
2. The business unit belongs to the user's active organization.
3. The business unit is active.
4. The user's role permits the operation.

RLS remains the final database boundary.

## Settings

The migration `20261226000600_organization_business_unit_settings.sql` adds organization and business-unit contact/address fields without replacing existing records.

Business-unit flexible configuration is retained in the existing JSONB `settings` column. Structured CRM and catalogue fields remain relational.

## Service Catalogue

`/services` reads the active business unit's services through the organization and business-unit keys.

Server actions validate service and offer input with Zod and verify that referenced services belong to the same organization and business unit.

## Team

`/team` reads organization membership records and role/status values. Names and email addresses are not fabricated. Full profile joins and invitation workflows remain future work.

## Permissions

- Owner/Admin: organization settings and business-unit management.
- Manager: service management and organization visibility.
- Sales: authorized CRM operations and active-unit switching.
- Researcher: authorized research operations and active-unit switching.
- Viewer: read-only access.

Frontend controls are not the only security boundary. RLS and server-side role checks enforce permissions.

## Storage

Organization and business-unit logo fields accept verified URLs. Supabase Storage bucket creation and signed/private upload functionality are not implemented in this step.

Before enabling uploads, create an explicitly authorized storage bucket and policies, validate MIME type and file size, and use unique object names.

## RLS and Migration

The existing RLS policies restrict organization-owned records to active organization members. The additive migration adds fields only and does not disable RLS.

No remote migration was applied. Apply reviewed migrations through Supabase CLI or the dashboard after explicit authorization.

## Known Limitations

- The business-unit detail and editing UI is not split into separate routes.
- Invitation delivery is not implemented.
- Supabase Storage uploads are not implemented.
- Service and offer creation actions exist server-side but need dedicated UI forms.
- Live database operations require migrations and authenticated test users.
