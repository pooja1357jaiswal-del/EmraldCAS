# Revenue Intelligence & Forecasting

- **Won Deal Value** (`deals.final_agreed_value ?? deals.estimated_value`) is kept strictly separate from **Invoiced Amount** (`invoices.total_amount`), **Cash Collected** (`invoices.amount_paid`), **Outstanding Receivables** (`invoices.outstanding_balance`), and **Refunded** (`payment_refunds.amount` where `status = 'processed'`).
- **Currency Isolation**: All revenue and forecast totals are grouped by `currency` (INR, USD, etc.) and are **never summed across mixed currencies**.
- **Forecasting**: Weighted pipeline estimates use `estimated_value * probability / 100` in integer minor units and are explicitly labeled as estimates, not guaranteed revenue.
