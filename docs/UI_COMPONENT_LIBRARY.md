# EMRALD CAS UI Component Library

## Source of Truth

Reusable shadcn primitives live in `src/components/ui`. Feature-specific compositions live under `src/features`.

## Installed Components

Button, Card, Input, Label, Textarea, Select, Dropdown Menu, Sheet, Tooltip, Separator, Avatar, Badge, Skeleton, Table, Tabs, Dialog, Command, and Sonner.

## Conventions

- Compose primitives instead of duplicating styles.
- Use existing variants before introducing custom component variants.
- Use Lucide icons and preserve accessible labels.
- Do not add fake controls or success notifications.
- Use the Card component only when grouped content has a meaningful container relationship.
- Use Skeleton components for layout-specific loading states.
- Use Sonner only for real, verified user outcomes.
- Use Dialog or Sheet for focused overlays and Command for global selection/search workflows.

## Application Shell

The shell contains a desktop sidebar, grouped collapsible navigation, top workspace placeholder, global search dialog, theme control, notification empty state, profile menu placeholder, breadcrumbs, content container, and mobile sheet navigation.
