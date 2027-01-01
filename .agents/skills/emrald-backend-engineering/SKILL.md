---
name: emrald-backend-engineering
description: Implement secure EMRALD CAS server APIs, services, repositories, authorization, Supabase boundaries, workflows, jobs, audit logs, and validation without inventing schemas or credentials.
---

# EMRALD Backend Engineering

Use this skill for Next.js route handlers, server actions, server services, repositories, Supabase integration, authorization, background work, and security boundaries.

## Architecture

- Keep route handlers thin and delegate domain behavior to server services.
- Separate repositories from services: repositories access persistence, services enforce domain rules.
- Keep database clients and secret-bearing credentials under `src/server`.
- Never import server-only modules into Client Components.
- Preserve workspace and tenant boundaries.

## External Input

- Validate parameters, request bodies, headers, and external payloads with Zod.
- Use `unknown` before validation and never rely on unchecked casts.
- Return typed application errors and safe public messages.
- Validate environment variables at the server configuration boundary.

## Authorization

- Enforce permissions on every server-side operation.
- Apply workspace membership and object ownership checks before reads or writes.
- Add Supabase RLS requirements when Supabase is implemented.
- Test denied access, cross-workspace access, and escalation attempts.
- Do not trust client-provided role or workspace identifiers.
