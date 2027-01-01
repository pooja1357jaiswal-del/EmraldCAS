# EMRALD CAS Frontend Architecture

## Rendering Model

React Server Components are the default. Client Components are used only for event handling and browser state.

The App Router entry renders through `src/app/page.tsx`. The application shell is isolated in `src/components/layout/app-shell.tsx`.

## Boundaries

- `src/app`: route composition and layouts
- `src/components/ui`: reusable shadcn primitives
- `src/components/layout`: application layout compositions
- `src/components/navigation`: navigation compositions
- `src/features`: domain-owned UI and behavior
- `src/lib`: framework-neutral utilities and validation contracts
- `src/hooks`: reusable client hooks

## State

Use URL state for navigation where practical and local state only for transient UI state. Server state and persistence remain server-side.

## Styling

Tailwind CSS 4 consumes shadcn CSS variables. Theme switching uses the `.dark` class and `next-themes`. No emerald green general accent is used.

## Shell Behavior

The shell switches operational areas through query state and renders honest empty states. Authentication and workspace data are not implemented.
