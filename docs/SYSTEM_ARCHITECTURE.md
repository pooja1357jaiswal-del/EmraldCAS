# EMRALD CAS System Architecture

## Runtime

The application uses Next.js App Router, React Server Components, TypeScript, Tailwind CSS, and npm. Route groups separate authentication and dashboard experiences without creating unintended URL segments.

## Source Layout

- `src/app`: routes, layouts, pages, and API route handlers
- `src/components`: reusable UI and layout primitives
- `src/features`: domain-specific modules
- `src/lib`: framework-neutral validation, utilities, constants, permissions, and auth-facing contracts
- `src/server`: server-only services and infrastructure adapters
- `src/hooks`: reusable client hooks
- `src/config`: environment and application configuration
- `src/types`: shared domain and infrastructure types

## Future Integration Points

- Supabase persistence will be introduced through server repositories
- Authentication will use server-only session handling and route protection
- AI providers will be exposed through adapters under `src/server/ai`
- Email and WhatsApp providers will use integration adapters
- Long-running work will use jobs and workers
- External input will be validated at route and service boundaries

## Error and Logging Conventions

Use typed application errors at service boundaries. Do not leak secrets or internal database details to clients. Log structured context with request/workflow identifiers and never log credentials or sensitive personal data. HTTP route handlers should translate application errors into stable status codes and safe public messages.
