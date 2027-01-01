# Analytics API Reference

## `GET /api/analytics/overview`
- **Auth**: Requires active organization membership (`requireOrganizationMembership`). Organization ID is derived server-side from session membership — browser-submitted org IDs are never trusted.
- **Query Params**: `preset` (`today`, `yesterday`, `last_7_days`, `last_30_days`, `last_90_days`, `this_month`, `previous_month`, `this_quarter`, `this_year`, `custom`), `from`, `to`, `scope` (`organization` | `business_profile`), `businessProfileId`, `industry`, `salespersonId`, `source`, `channel`, `leadStatus`, `dealStatus`.

## `GET /api/analytics/export`
- **Auth**: Requires `owner`, `admin`, `manager`, `sales`, or `researcher`.
- **Query Params**: Same filters + `section` (`leads` | `outreach` | `deals` | `revenue` | `team` | `automation`).
- **Response**: `text/csv; charset=utf-8` attachment with RFC-4180 CSV escaping.
