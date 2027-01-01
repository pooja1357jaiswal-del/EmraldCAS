# EMRALD CAS Product Architecture

## Module Model

Feature modules live under `src/features`. A module owns its feature-specific components and domain-facing entry points. Shared UI and infrastructure remain under `src/components` and `src/lib`.

## Module Responsibilities

- `dashboard`: workspace summary composition
- `workspaces`: workspace membership and tenant context
- `campaigns`: campaign configuration and lifecycle
- `prospects` and `discovery`: prospect records and discovery flows
- `research`: evidence and enrichment workflows
- `qualification`: scoring and qualification rules
- `outreach`: message and sequence coordination
- `approvals`: human review and authorization
- `communications`: email, WhatsApp, and interaction records
- `crm`, `deals`, `tasks`, `meetings`, `proposals`, `clients`: customer relationship operations
- `ai-assistant`: user-facing AI interactions
- `knowledge`: workspace knowledge and retrieval
- `automation`: workflow orchestration
- `analytics`: reporting and derived metrics
- `team`: team identity and roles
- `settings`: workspace and account configuration

## Presentation Boundaries

React Server Components are the default. Client Components are limited to components that require browser state or interactions. Presentation components receive typed inputs and do not access database clients, secrets, or repositories directly.

## Server Boundaries

`src/server` contains services, repositories, AI adapters, integrations, workflows, jobs, and security concerns. Database access and secret-bearing operations must remain server-side.
