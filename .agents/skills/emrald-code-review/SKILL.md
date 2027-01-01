---
name: emrald-code-review
description: Review EMRALD CAS changes systematically for correctness, security, TypeScript, performance, accessibility, maintainability, testing, and regressions.
---

# EMRALD Code Review

Use this skill for a read-only or implementation-assisted review before completion.

## Review Process

1. Identify the intended behavior and affected architecture boundaries.
2. Inspect the full change and nearby existing patterns.
3. Separate confirmed defects from speculative improvements.
4. Report high-confidence findings first with a concrete file and behavior.
5. Validate reported findings with targeted tests or commands.

## Checklist

- Correctness: data flow, route behavior, state transitions, and edge cases.
- Security: authorization, validation, secret exposure, tenant isolation, unsafe HTML, and sensitive logging.
- TypeScript: strict types, narrowing, null handling, and unnecessary assertions.
- Performance: bundle size, server/client boundaries, rerenders, queries, and loading behavior.
- Accessibility: semantics, labels, keyboard operation, focus, contrast, and responsive behavior.
- Maintainability: feature boundaries, naming, duplication, business logic placement, and dependency discipline.
- Testing: meaningful unit, integration, end-to-end, or security coverage.
- Regressions: lint, typecheck, build, navigation, themes, and existing behavior.
