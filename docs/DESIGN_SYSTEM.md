# EMRALD CAS Design System

## Brand Direction

Luxury Monochrome / Modern Enterprise SaaS.

## Palette

| Token | Light | Dark | Purpose |
|---|---|---|---|
| Obsidian | `#050505` | `#050505` | Dark background |
| Graphite | `#171717` | `#171717` | Strong foreground or surface |
| Silver | `#777777` | `#777777` | Ring and secondary contrast |
| Platinum | `#D9D9D9` | `#D9D9D9` | Primary dark-theme foreground |
| White | `#FFFFFF` | `#FFFFFF` | Light foreground |

Green is reserved for an existing brand mark and is not a general UI accent.

## Tokens

- Background: `--background`
- Foreground: `--foreground`
- Surface: `--surface`
- Elevated surface: `--surface-elevated`
- Card: `--card`
- Border and divider: `--border`, `--divider`
- Muted text and surface: `--muted`, `--muted-foreground`
- Primary, secondary, destructive, success, and warning tokens are CSS variables.
- Focus uses `--ring` with the shadcn ring utility.
- Shadows: `--shadow-sm`, `--shadow-md`, `--shadow-lg`.

## Typography

Geist Sans provides the application hierarchy. Use semantic headings, concise labels, and muted supporting copy. Avoid display-scale typography in operational interfaces.

## Spacing and Radius

Use Tailwind 4 spacing utilities. The base radius is `0.5rem`; compact controls use smaller radii and major containers use the existing radius scale. Avoid excessive rounding.

## States

- Hover: restrained surface or foreground shift.
- Focus: visible ring, never removed.
- Disabled: pointer blocked and opacity reduced.
- Invalid: destructive border and ring.
- Loading: layout-matching skeletons.
- Empty: clear copy and no fabricated records.
- Error: concise, actionable copy with no internal details.

## Breakpoints

Use Tailwind responsive breakpoints. Desktop navigation is fixed from `md`; mobile uses the left sheet drawer. Main content expands to a `1440px` maximum width.
