# EMRALD CAS Persistent Engineering Rules

- Use strict TypeScript; do not use `any` or unsafe type assertions.
- Preserve the feature-based modular architecture under `src/features`.
- Keep reusable UI in `src/components` and feature-specific UI in `src/features`.
- Use React Server Components by default.
- Use Client Components only for browser state, events, or interaction.
- Keep business logic out of presentation components.
- Keep database access, credentials, and service-role operations server-side.
- Validate external input with Zod or an equivalent typed schema before use.
- Enforce server-side authorization and permissions for every protected operation.
- Never expose secrets or private environment variables to browser code.
- Never invent backend data, sample metrics, or fake success responses.
- Never create fake success notifications or success-shaped fallbacks.
- Never implement a control without its intended, working behavior.
- Preserve existing application architecture and configuration.
- Test every meaningful change with the smallest relevant validation suite.
- Review accessibility, responsive behavior, error states, loading states, and empty states for every UI change.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
