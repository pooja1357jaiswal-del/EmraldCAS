# EMRALD CAS — Analytics Data Dictionary

| Metric | Data Source | Definition |
| --- | --- | --- |
| Total / New / Qualified / Contacted / Unqualified Leads | `public.prospects` | Count of prospects created within the selected date bounds, grouped by `qualification_status`. |
| Outreach Drafted / Approved / Sent / Delivered / Replied | `public.outreach_messages` (`direction = 'outbound'`) | Drafts are never counted as sent; sent/delivered/replied require explicit timestamps or statuses. |
| 4Cs Funnel | `outreach_messages`, `prospects`, `conversations`, `meetings`, `deals` | Maps Connection → Consumption → Conversation → Conversion using real stage/event records. |
| Follow-up Completion Rate | `public.follow_up_tasks` | `completed / total * 100`, or `null` ("Insufficient data") when 0 tasks exist. |
| Avg Sales Cycle (Days) | `public.deals` (`status = 'won'`) | Mean `(actual_close_date - created_at)` in days for won deals with `actual_close_date`; `null` otherwise. |
| Automation Executions & Retries | `public.automation_executions` | Counts real execution rows and `sum(max(0, attempt_count - 1))`. |
