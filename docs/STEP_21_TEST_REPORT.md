# Step 21 Test Report

## Automated Tests (`tests/step21-analytics.test.ts`)
1. Executive KPI calculation, draft-vs-sent separation, and multi-currency isolation.
2. Business profile scope isolation (`scope=business_profile`) and `null` handling when metrics lack sufficient data.
3. UTC date preset bounds (`today`, etc.) and RFC-4180 CSV escaping.
4. Non-destructive index verification in `20261226002100_analytics_indexes.sql`.

## Known Limitations
- `20261226002100_analytics_indexes.sql` has not yet been applied on the remote Supabase instance (`obmtbhmkwmsijjfhberg`).
- Advertising spend / CPL is omitted unless real spend records exist (no fabricated CPL).
