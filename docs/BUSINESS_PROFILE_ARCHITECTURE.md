# Universal Business Profile Architecture

## Platform Organization vs. Business Profile
- **Platform Organization (`public.organizations`)**: Owns the EMRALD CAS workspace, team members (`organization_members`), roles, permissions, and billing.
- **Business Profile (`public.business_units` extended in `20261226002000`)**: Represents any brand, business, agency, clinic, or individual marketed inside an organization.

Extending `public.business_units` preserves 100% foreign-key compatibility with Steps 1–19 (`prospects`, `services`, `knowledge_documents`, `outreach_campaigns`, `follow_up_tasks`, `conversations`, `meetings`, `deals`, `proposals`, `clients`, `invoices`).

## Central Business Context Engine
`getBusinessContextForAi()` (`src/lib/business-profiles/context-engine.ts`) returns:
- Profile identity, business type, industry, niche, timezone, currency
- Target market, customer type, ICP summary & pain points
- Active services & offers from the catalogue
- Brand voice, USPs, sales objectives, qualification criteria
- `ai_instructions`, `approved_claims`, and `prohibited_claims`
- Optional scoped prospect context

Every query filters by both `organization_id` and `business_unit_id`.
