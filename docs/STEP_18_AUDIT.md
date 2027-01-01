# EMRALD CAS — Step 18 Audit Report
**Date:** 2026-12-29  
**Scope:** Deal Pipeline, AI Proposal Generation & Negotiation Management

## 1. Existing Implementation & Reusable Assets
| Area | Status | Notes |
| --- | --- | --- |
| Auth & Org Authorization | Implemented (local) | `requireOrganizationMembership`, `requireOrganizationRole`, `getActiveBusinessUnitContext`. |
| Core CRM Tables | Exists in migrations (`000100`–`000200`) | `prospects`, `contacts`, `services`, `offers`, `pipeline_stages`, `deals`, `activities`. |
| Services Catalogue UI (`/services`) | Partially Implemented | Read-only card grid; lacks admin configuration for one-time / monthly / annual / usage fees, taxes, and delivery timelines. |
| Outreach / Follow-Ups / Conversations / Meetings (Steps 13–17) | Implemented & tested locally | All 14/14 automated tests pass; `tsc`, `eslint`, `next build` green. |
| Notifications (`follow_up_notifications`) | Implemented in migration `001400`–`001600` | Reusable for deal won/lost, proposal approval, acceptance, and discount approval alerts. |

## 2. Schema Mismatch Caught & Fixed
In `20261226000200_crm_schema.sql`:
- `public.pipeline_stages` uses column **`position`** (not `sort_order`), **`slug`**, **`is_closed`**, and **`outcome_type`** (`won`, `lost`, `nurture`).
- `public.deals` uses **`pipeline_stage_id`** (not `stage_id`), **`estimated_value`**, **`assigned_to`** (not `owner_id`), **`actual_close_date`**, **`loss_reason`**, **`primary_contact_id`**, **`service_id`**.
- Step 17's `convertMeetingToDealAction` in `src/app/(dashboard)/meeting-actions.ts` referenced `stage_id`, `sort_order`, `owner_id`, and `status: "open"`. This will be fixed in Step 18 to match the real `public.deals` and `public.pipeline_stages` schema.

## 3. Missing Structures (To Add in `20261226001700_deal_proposal_management_schema.sql`)
- Extended columns on `public.deals` (campaign/meeting/conversation/accepted proposal links, weighted value helper, competitors, decision maker, budget info, next action, source, status, final agreed value, closed lost competitor/notes, AI intelligence JSON).
- Extended columns on `public.services` (one-time fee, monthly recurring fee, annual recurring fee, usage-based fee, tax rate %, delivery timeline, optional add-ons JSON).
- New RLS-protected tables:
  1. `deal_stage_history`
  2. `deal_notes`
  3. `deal_contacts`
  4. `proposal_templates`
  5. `proposals`
  6. `proposal_versions`
  7. `proposal_items`
  8. `proposal_approvals`
  9. `proposal_share_links`
  10. `proposal_events`
  11. `negotiation_records`
  12. `discount_approvals`
  13. `discount_approval_policies`

## 4. Environment Blockers
- `.env.local` only has `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- No local Docker/Podman, no `SUPABASE_ACCESS_TOKEN`, and sandbox blocks DNS to remote Supabase.
- No `AI_PROVIDER_*`, `SUPABASE_SERVICE_ROLE_KEY`, or e-signature provider keys configured.
- All remote migrations (`000100`–`001700`) and live multi-user Postgres RLS verification remain **BLOCKED** in this sandbox and must be executed by the operator.
