# EMRALD CAS Development Standards

## TypeScript

- Strict mode is required
- Prefer explicit domain types over `any`
- Use `unknown` for untrusted values until validated
- Keep browser-facing code free of server-only secrets

## React and Next.js

- Use Server Components by default
- Add `"use client"` only for components requiring client behavior
- Keep route files focused on composition and loading concerns
- Keep reusable UI under `src/components`
- Keep feature behavior under `src/features`

## Naming

- Use lower-kebab-case route segments and directory names
- Use PascalCase for React components and exported component types
- Use camelCase for functions and variables
- Use descriptive repository methods such as `findByWorkspaceId`

## Data and Validation

- Database access belongs to server repositories and services
- Validate external input using Zod or an equivalent schema before use
- Use environment variables for configuration
- Never place service-role credentials or private API keys in client code

## Errors and Logging

- Return typed application errors from services
- Map errors to safe HTTP responses in route handlers
- Use structured, contextual logging
- Do not log credentials, authorization headers, or sensitive personal data

## Testing

- Unit tests cover domain and utility behavior
- Integration tests cover server services and route boundaries
- End-to-end tests cover critical user journeys
- Security tests cover authorization and untrusted input

## Dependency and Change Discipline

- Do not add dependencies without a clear need
- Keep the foundational milestone free of fake modules and demo data
- Update directly related documentation with architectural changes
