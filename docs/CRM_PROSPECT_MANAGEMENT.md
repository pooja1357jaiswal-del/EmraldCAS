# CRM and Prospect Management

## Architecture

CRM data is stored in the existing Supabase tables `prospects`, `contacts`, `activities`, `campaigns`, `campaign_prospects`, `deals`, `pipeline_stages`, `organization_members`, and `profiles`.

All CRM routes are server-rendered and scope reads and writes by the authenticated organization and selected active business unit.

## Prospect Model

The `prospects` table stores verified business facts and AI-neutral CRM fields separately from prospect preferences and notes. The `verification_status` field must not be changed to verified without evidence.

The `qualification_status` field represents prospect qualification. Deal pipeline stages remain separate.

## Contacts

A prospect can have multiple contacts. One primary contact is enforced by a partial unique index. Contacts are stored as separate records linked through organization, business-unit, and prospect composite relationships.

## Activities

Activities are append-style CRM history records for notes, calls, emails, WhatsApp, Instagram, follow-ups, meetings, research, and status changes. Manual activity entry never claims an external action was sent.

## Follow-ups

Prospects store `next_follow_up_at`. Follow-up completion records an activity and allows the next date to be replaced.

## Assignment

Managers and admins assign prospects only to active organization members. Assignment changes record CRM activity.

## CSV Export

The CSV route exports up to 5,000 authorized, non-archived prospects for the active business unit and applies search, qualification, and source filters. Cell values beginning with spreadsheet formula prefixes are prefixed with `'`.

## CSV Import

The browser currently previews CSV structure and size locally. Server-side batch import, column mapping confirmation, duplicate review, and partial-failure reporting require a later implementation after the database operations are finalized.

No CSV records are imported from this UI.

## Duplicate Detection

Prospect creation compares normalized business name, exact normalized email, and normalized phone within the active organization and business unit. Strong duplicates prevent creation until reviewed. Name matching is intentionally exact rather than fuzzy.

## RLS and Permissions

Prospects, contacts, activities, and related CRM tables use organization membership and role policies. Viewer users are read-only. Sales and researchers can operate CRM records except deal-sensitive restrictions remain enforced.

All server actions verify active organization membership and active business-unit scope. RLS remains the final database boundary.

## Migration

`20261226000700_crm_extensions.sql` adds only archive and search indexes.

No migration was applied remotely.

## Known Limitations

- Prospect editing has no dedicated update form in this milestone.
- CSV import confirmation is not connected to Supabase.
- My Prospects filtering requires a dedicated UI control.
- Deal and campaign linking are not exposed in CRM screens.
- No automated discovery or outreach is implemented.
