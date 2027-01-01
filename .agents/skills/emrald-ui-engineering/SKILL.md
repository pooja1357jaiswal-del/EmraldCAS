---
name: emrald-ui-engineering
description: Implement accessible EMRALD CAS interfaces using the monochrome design system, shadcn primitives, responsive layouts, and honest loading, empty, and error states.
---

# EMRALD UI Engineering

Use this skill for React UI, design-system, Tailwind CSS, shadcn/ui, responsive layout, and accessibility work.

## Design Tokens

- Obsidian `#050505`, Graphite `#171717`, Silver `#777777`, Platinum `#D9D9D9`, and White `#FFFFFF`.
- Use green only for an existing brand mark, never as a general UI accent.
- Use CSS variables for light and dark backgrounds, surfaces, borders, muted text, primary actions, destructive states, validation states, and focus rings.
- Prefer restrained borders, moderate radii, and subtle elevation over gradients or decorative effects.

## Component Standards

- Keep reusable primitives in `src/components/ui`.
- Keep layout primitives in `src/components/layout`.
- Keep feature components in `src/features/<feature>`.
- Compose shadcn components rather than rewriting them.
- Use Lucide icons and preserve the `@/*` alias.
- Use strict TypeScript and avoid `any`.

## Implementation

- Use Server Components unless browser state or event handling is required.
- Keep business logic out of presentation components.
- Implement real interactions and meaningful navigation; do not add dead buttons.
- Use typed props and avoid unsafe type assertions.
- Keep controls keyboard accessible and expose clear labels.
- Provide visible focus states, disabled states, and validation states.

## States and Responsiveness

- Define loading, skeleton, empty, error, and success states explicitly.
- Empty states must explain unavailable data without fabricated records or metrics.
- Skeletons should represent the actual layout and not imply completed data.
- Handle desktop, tablet, and mobile widths; use the sheet drawer below `md`.
- Do not invent success notifications or optimistic claims.
