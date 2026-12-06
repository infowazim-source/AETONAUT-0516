# Task: month tab bar (Jan-26 … Dec-26) on 9 sections

Shared: `src/web/components/ui/month-tabs.tsx` — `useMonthFilter()`, `MonthTabs`, `monthParams()`, `inMonth()`.
Default = current month, auto-rolls (60s tick + focus). Year stepper keeps history reachable.
Placement: first child of each section's content container, above filters/table.

| # | Section | File | Status |
|---|---------|------|--------|
| 1 | Purchase Order Register | pages/purchase-orders.tsx | wired (client filter on issueDate) |
| 2 | Invoices | pages/invoices.tsx | wired (client filter on issueDate) |
| 3 | Ledger (Account) | components/ledger/account-ledger-tab.tsx | todo (query params) |
| 4 | Master Ledger | pages/master-ledger.tsx | todo (query params) |
| 5 | IATA BSP Stock Register | components/ledger/bsp-stock-tab.tsx | todo |
| 6 | Due Payments Report | components/ledger/due-payments-tab.tsx | todo (dueDate) |
| 7 | Segment Counter | components/ledger/segment-counter-tab.tsx | todo |
| 8 | Payments & Receipts | pages/receipts.tsx | todo (paymentDate) |
| 9 | Daily Cash Flow & Cash Register | pages/cash-flow.tsx | todo |

Query-param sections: intersect month with user From/To via `monthParams()` so summaries + exports match the month.

Verify: tsc, HMR, mb browser checks per route, `bun run build`, deliver.
