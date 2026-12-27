# Course application editing

- Admin corrections update only validated application content; the database trigger preserves the first pre-edit original and marked manual inserts require admin RLS, so original submissions and student/billing records remain intact.
- Admin edit/add uses `src/lib/courseSelection.ts` for the same 2027 parent catalog, discounts, payment plan and generated summary; student contact autofill changes only application content, never student or billing records.
