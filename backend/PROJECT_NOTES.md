# IntelliBill — Project Status and Development Notes

This file is the working implementation record for the current IntelliBill codebase. It describes what is present in the repository, what still needs verification, and the operational details that matter when changing the project.

**Status rule:** “Implemented” means the feature exists in the codebase; it does not mean every workflow has passed end-to-end testing or is production-ready. Do not report a feature as verified unless the relevant tests or live workflow were actually run.

## 1. Product overview

IntelliBill is a GST-enabled billing and ERP application for wholesalers, distributors, retailers, supermarkets, medical stores, and other trading businesses.

The system combines:
- Sales invoices, payments, customer advances, and returns.
- Purchases, supplier payments, supplier credits, and OCR-assisted bill entry.
- A shared company product catalogue and inventory movement.
- Customers, suppliers, users, and role-based permissions.
- Expenses, ledgers, opening balances, dashboards, and reports.
- GST return preparation views.
- Demand forecasting and purchase recommendations.
- WhatsApp payment reminders and invoice-PDF delivery.

The backend is Node.js/Express with MongoDB/Mongoose. The frontend is Next.js App Router, React, and TypeScript.

## 2. Current implementation inventory

### Authentication, users, and permissions

**Implemented**
- JWT authentication and password hashing.
- Admin, Manager, and Staff roles.
- Admin-only user management.
- Create team accounts and update user roles.
- Deactivate and reactivate user accounts.
- Configurable permission sets for Manager and Staff, grouped by module/action in User Management.
- Custom Manager/Staff permissions are stored in the MongoDB `RolePermissions` collection and are loaded by the authorization layer.
- Admin always receives the complete permission set; Admin permissions cannot be edited through the role-permission screen.
- New role-permission settings are created when the administrator first saves custom permissions; no schema migration is required.

**Still requires verification**
- Test permissions against every protected API and corresponding navigation/page.
- Verify behavior when a user is deactivated while they still have an active session.
- Complete a security review of account creation, role changes, and permission changes.

### Company settings

**Implemented**
- Company settings API and Mongoose model are present.
- GST return preparation reads the configured filing frequency.

**Still requires verification**
- Complete the settings-page walkthrough for company, GST, bank, UPI, invoice, and business-preference fields.
- Confirm all settings are reflected consistently in invoice, PDF, and report output.

### Product catalogue and inventory

**Implemented**
- Product CRUD and category support.
- Product pricing, MRP, GST rate, HSN, stock quantity, and reorder-level fields.
- Product catalogue is company-wide rather than owned by an individual employee.
- The product ownership maintenance script removes legacy `user` fields from existing Product documents.
- Purchase creation increases stock; sales reduce stock; return workflows have backend stock-adjustment logic.
- Low-stock and out-of-stock indicators and inventory search.
- Predictive Procurement reads the company product catalogue.

**Operational note**
- Run `npm run migrate:products-company-wide` from `backend/` only when upgrading a database that may contain legacy Product documents with a `user` field. The script is intended to be idempotent. Back up important data before running maintenance scripts.

### Customers and suppliers

**Implemented**
- Customer and supplier CRUD and contact/GST details.
- Customer/supplier summaries and outstanding-balance information.
- Customer advances and supplier credits are supported by backend workflows.
- Supplier payment history and purchase-linked balances are represented in purchase data.

**Still requires verification**
- Confirm customer statement and supplier ledger/report screens meet the intended detail level.
- Test advance/credit application against partial payments, returns, and edge cases.

### Master record lifecycle

**Implemented**
- Products, customers, and suppliers use an `isActive` lifecycle flag; existing records without the flag are treated as active.
- Directory actions deactivate/reactivate records instead of permanently deleting them. Existing invoice, purchase, payment, and reporting references remain intact.
- Deactivating a customer disables the associated WhatsApp reminder and invoice-delivery consent records.
- New invoice creation rejects inactive customers and products. Purchase creation and OCR purchase confirmation reject inactive suppliers and products.
- The legacy DELETE endpoints for these three master records now set `isActive: false`; they no longer remove documents.

**Still requires verification**
- Exercise deactivate/reactivate flows and verify inactive records are rejected by every new transaction entry path, including invoice edits, returns, OCR, and background integrations.
- Sales and purchase selectors filter inactive customers, suppliers, and products out of new transaction workflows; server-side validation remains authoritative.

### Sales and invoicing

**Implemented**
- GST invoice creation with multiple items.
- Saved customers and walk-in sales.
- Invoice editing.
- Partial and full payments, payment methods, payment history, and outstanding balance tracking.
- Customer advance collection and automatic adjustment.
- Sales reporting and dashboard invoice activity.
- Sales History date filters: All Time (default), This Month, and Custom start/end dates. The date filter combines with the All Sales/Pending payment-status filter and uses the invoice date, falling back to creation date when needed. A Clear filters action resets the date preset, both custom dates, and payment-status filter together.
- Custom ranges require both dates and prevent an end date earlier than the start date; filtering is applied to the full invoice collection loaded by the page.

**Still requires verification**
- Run end-to-end scenarios for invoice creation, editing, partial payment, full payment, customer advance use, and return adjustments.
- Confirm PDF output and GST calculations against representative test invoices.

### Purchases and supplier payments

**Implemented**
- Purchase creation and purchase history/details.
- Supplier and product selection, multiple items, purchase rates, discounts, GST/HSN fields, additional charges, and due dates.
- Initial and additional supplier payments.
- Partial-payment tracking, payment history, payment methods, and outstanding balance.
- Supplier credit application.
- Purchase payment UI prefills the current outstanding amount when opened; the amount remains editable for partial payment.
- After a successful additional payment and list refresh, the Purchase Details modal closes. On failure, it remains open and displays the error.
- Purchase creation updates product stock and records payment ledger entries.

**Still requires verification**
- Test full and partial payments, overpayment rejection, supplier-credit application, stock increase, and ledger entries together.
- Confirm purchase detail totals and payment history after refreshing the page.

### Returns

**Implemented in backend**
- Sales return creation endpoint at `POST /api/sales-returns`.
- Purchase return creation endpoint at `POST /api/purchase-returns`.
- Return controllers and models are present; GST return preparation includes return records.

**Still requires verification**
- Confirm the current frontend entry points and full user journey for sales and purchase returns.
- Test partial returns, stock restoration/deduction, outstanding adjustments, supplier-credit creation, and ledger effects.
- Do not mark the returns UI complete based only on the existence of backend routes.

### Accounting, expenses, and opening balances

**Implemented**
- Expense creation and expense ledger integration.
- Ledger APIs and transaction entries for supported sales, purchases, payments, and advances/credits.
- Opening-balance functionality for supported account/stock balances.
- Cash, UPI, and bank ledger views are part of the accounting module.

**Still requires verification**
- Reconcile ledger totals against source transactions for each payment method.
- Verify opening balances and subsequent transactions together.
- Owner withdrawals/deposits and a dedicated owner transaction workflow remain future work unless separately implemented.

### Reports and GST

**Implemented**
- Dashboard sales/purchase/inventory metrics and recent activity.
- Sales and purchase report APIs and frontend report views.
- GST summary/reporting.
- GSTR-1 and GSTR-3B preparation APIs and views.
- GSTR-1 preparation includes sales invoices and sales returns in the selected period.
- GSTR-3B preparation includes sales, purchases, sales returns, and purchase returns in the selected period.

**Still requires verification**
- Compare report totals with source invoices, purchases, returns, payments, and ledger entries.
- Validate GST treatment and statutory classification with representative cases.
- Expense, profit, customer, and supplier reports should be treated as pending unless their complete page/API workflow is confirmed in the current branch.
- These screens are preparation/review tools; they do not certify that a return is ready to file.

### Purchase OCR

**Implemented**
- Purchase API exposes bill scan and OCR confirmation endpoints.
- OCR service extracts document text and attempts to normalize supplier, bill number/date, item, tax, and total fields.
- Extracted supplier/product matches and confidence/review information are returned to the frontend.
- OCR confirmation validates reviewed line items and totals before creating the purchase.
- Multiple CGST, SGST, and IGST amount rows are accumulated rather than allowing later rows to overwrite earlier amounts.
- OCR review is not automatic approval: extracted fields must be checked against the original bill.

**Still requires verification**
- Test clear scans, low-quality scans, PDF documents, multiple tax rates, discounts, additional charges, and mismatched totals.
- Verify temporary upload cleanup and file-access controls.
- OCR extraction is heuristic and can be wrong; never describe it as guaranteed or fully automated accounting.

### Predictive Procurement

**Implemented current rules**
- The frontend requests forecasts for the complete company product catalogue in sequential batches of up to 20 products, matching the backend request limit.
- **25 or more usable consecutive weekly buckets:** Ridge Regression. It is evaluated on a chronological holdout, then refitted using all usable weeks for the forecast.
- **8–24 usable consecutive weekly buckets:** Weighted Moving Average. This is an estimate; it does not claim ML validation accuracy.
- **Fewer than 8 usable consecutive weeks:** `INSUFFICIENT_DATA`; no forecast or purchase recommendation is generated.
- Only the latest uninterrupted run of usable weekly observations is used. Missing, partial, or invalid weeks reset the run. Missing demand is not filled with zero.
- The latest full weekly bucket must contain recorded sales; otherwise the product remains insufficient.
- The UI can show only forecast-ready products or the full catalogue.
- Validation WAPE is shown for Ridge Regression validation; Weighted Moving Average does not fabricate a validation score.
- Forecast horizons supported by the API are 7, 15, 30, and 60 days.
- Forecast recommendations are informational. They do not create purchase orders or modify stock.

**Demo history**
- `ProcurementDemoDemand` stores explicitly labelled demonstration observations separately from invoices and financial records.
- Run `npm run seed:procurement-forecast-demo` from `backend/` to create/replace the isolated forecast demo fixtures.
- The demo seed must not alter invoices, GST, payments, purchases, inventory, customers, or ledger entries.
- Demo-history contribution is surfaced in forecast results so it is not mistaken for genuine invoice history.

**Known forecasting limitations**
- Stockout days, supplier lead times, and incoming purchase orders are not included in the current calculation.
- Forecasts and suggested quantities require human review before ordering.

### Shared shop data model

**Implemented**
- IntelliBill is a single-shop, multi-user application. Authorized Admin, Manager, and Staff accounts share the same customers, suppliers, products, invoices, purchases, inventory, payments, reports, and ledgers.
- Staff identity is used for authentication and role-based permissions, not to partition business records. Invoice, purchase, and supplier `createdBy` fields retain creator attribution without restricting visibility.
- New invoices, purchases, and suppliers are not assigned to the staff member who created them. Legacy `user` ownership fields are migrated to `createdBy` where supported, then removed by the shared-shop migration.
- WhatsApp connection, settings, customer consent, reminder history, and invoice-PDF delivery use one reserved shop workspace identifier, not a staff account ID.
- The shared-shop migration consolidates old per-user WhatsApp data. A later opt-out is preserved over an earlier opt-in.

**Operational note**
- Back up MongoDB, then run `npm run migrate:shared-shop-workspace` from `backend/` once after pulling this change. The migration is repeatable and does not delete invoices, purchases, payments, customers, suppliers, products, reminder history, or delivery history.
- Existing Baileys sessions remain in their old staff-specific directories. Pair the shop WhatsApp connection again after migration.

### WhatsApp

**Demo seed behavior**
- `seedMetroTechDemo.js` creates shared demo business records; no staff email or user ID is required.
- Every seeded customer receives a unique synthetic phone/WhatsApp placeholder beginning with `DEMO-`. These values are deliberately invalid for Indian WhatsApp number normalization, so demo data cannot accidentally message real people.
- The seed creates outstanding invoice records for reminder-list testing, but does not create WhatsApp contacts or consent. Those invoices appear as outstanding and ineligible until a valid customer number and explicit consent are recorded.
- Run from `backend/` with `node .\\seedMetroTechDemo.js`. Re-running refreshes the synthetic customer placeholders; no real WhatsApp number or consent is generated.

**Implemented**
- One shop-level Baileys connection shared by all authorized staff accounts.
- Shared payment reminder settings, manual reminders, reminder history, and optional weekly scheduling.
- Shared customer consent and opt-out handling for payment reminders.
- Separate invoice-PDF delivery routes, worker, and consent workflow.
- Backend initializes WhatsApp reminder and invoice-delivery services after the database connection is ready.
- Dry-run mode is distinguishable from a real message attempt.

**Deployment and safety checks**
- Live pairing and message delivery have to be tested on the actual deployment host.
- Verify session persistence, reconnect behavior, scheduler behavior, worker behavior, and logs.
- Keep reminder consent and invoice-PDF consent separate. Do not send to customers without the relevant explicit consent.
- A provider accepting a message is not proof that the recipient received or read it. Use the recorded delivery status appropriately.
- Do not enable live sending until the target environment has been tested.

### User experience and shared components

**Implemented**
- Shared application shell and sidebar navigation.
- Responsive core pages and light/dark themes.
- Reusable action menus.
- Contextual topbar search on Customers, Suppliers, Inventory, and Purchases only.
- Search filters the active page's collection; clearing the query restores the unfiltered list.
- Search is hidden on pages without a supported contextual list.
- Ctrl/Cmd+K focuses the contextual search when it is available.
- Native browser form validation focuses and smoothly scrolls to the first invalid required field, including within scrollable modal/panel containers.
- Create Sale product search supports category filtering.
- User Management password visibility toggle.
- Dashboard stock-alert Inventory action opens the inventory list rather than the Add Product form.
- Purchase Details payment amount defaults to the outstanding balance and the modal closes after successful payment.

**Still requires verification**
- Check keyboard navigation, screen-reader labels, mobile layouts, and modal behavior across the main workflows.
- Search uses a custom event between the shared topbar and supported pages; verify route changes, first-character typing, clear behavior, and page filtering in a live browser.

## 3. API route groups

The backend mounts these main route groups under `/api`:

| Route group | Purpose |
|---|---|
| `/auth` | Authentication |
| `/users` | Team users, account status, and role permissions |
| `/settings` | Company settings |
| `/products`, `/customers`, `/suppliers` | Master data |
| `/invoices`, `/invoice-edit` | Sales invoices and editing |
| `/purchases` | Purchase bills, payments, OCR scan, and OCR confirmation |
| `/sales-returns`, `/purchase-returns` | Return creation |
| `/customer-advances`, `/supplier-credits` | Customer advances and supplier credits |
| `/expenses`, `/ledger`, `/opening-balance` | Accounting |
| `/dashboard`, `/reports` | Dashboard and reports |
| `/gst-returns` | GSTR-1 and GSTR-3B preparation |
| `/procurement` | Demand history and forecasting |
| `/whatsapp` | WhatsApp payment reminders |
| `/whatsapp-invoice-delivery` | Invoice PDF delivery |
| `/whatsapp-diagnostic` | WhatsApp diagnostics |

Protected endpoints require a bearer token. See the route and middleware files for the exact permission requirements and payload contracts.

## 4. Local setup and commands

### Backend environment

Create `backend/.env`:

```env
PORT=5001
MONGODB_URI=mongodb://127.0.0.1:27017/intellibill
JWT_SECRET=replace-with-a-random-secret-at-least-32-bytes-long
```

The server requires `MONGODB_URI` and a `JWT_SECRET` of at least 32 bytes.

### Frontend environment

Create `frontend/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:5001/api
```

### Commands

Run backend commands from `backend/`:

| Command | Purpose |
|---|---|
| `npm run dev` | Start backend with nodemon |
| `npm start` | Start backend |
| `npm test` | Run backend Node test suite |
| `npm run seed` | Seed demo data |
| `npm run seed:reset` | Run the demo seed script |
| `npm run migrate:products-company-wide` | Remove legacy Product user ownership |
| `npm run migrate:shared-shop-workspace` | Remove legacy business ownership and consolidate WhatsApp data into the shared shop workspace |
| `npm run seed:procurement-forecast-demo` | Seed isolated procurement demo history |

Run frontend commands from `frontend/`:

| Command | Purpose |
|---|---|
| `npm run dev` | Start Next.js development server |
| `npm run lint` | Run ESLint |
| `npm test` | Run frontend utility tests |
| `npm run build` | Create production build |

Do not run a production build after every small UI change. Use browser refresh for ordinary visual changes; run lint/tests/build when the scope of a change warrants them, especially for routing, TypeScript, dependency, or cross-page changes.

## 5. Data and maintenance notes

- MongoDB is used; there is no Prisma-style schema migration workflow.
- The product ownership script updates legacy Product documents and should be treated as a data migration.
- The shared-shop migration removes legacy `user` fields from Invoice, Purchase, Supplier, and Product documents, and consolidates WhatsApp settings, consents, reminders, and invoice deliveries. Back up MongoDB before running it.
- The procurement demo seed writes only its dedicated fixture collection.
- Do not use demo data to claim real forecasting performance.
- Do not commit local environment files, database exports, customer documents, uploaded bills, or WhatsApp credentials.
- Back up important databases before running scripts that modify existing records.

## 6. Current verification checklist

These are verification tasks, not claims that tests have passed:

1. Run backend tests after backend/controller/model/service changes.
2. Run frontend lint and relevant frontend tests after UI/logic changes.
3. Run a frontend production build when TypeScript, routing, dependencies, or broad frontend integration changes warrant it.
4. Test sales and purchase creation with stock, payment, outstanding, and ledger effects.
5. Test partial/full invoice and purchase payments, including rejection of invalid/over-limit amounts.
6. Test customer advances and supplier credits with partial payments and returns.
7. Verify return UI entry points and the complete stock/ledger/balance lifecycle.
8. Reconcile sales, purchase, GST, and dashboard totals against source records.
9. Test OCR against representative PDFs/scans and manually compare extracted fields with the source.
10. Test procurement with Ridge Regression, Weighted Moving Average, insufficient history, missing weeks, and demo fixtures.
11. Test WhatsApp dry-run, consent/opt-out, QR pairing, real delivery, session recovery, scheduler, and invoice-PDF delivery in a controlled environment. Confirm seeded outstanding invoices appear for every authorized staff account and remain ineligible until real contact details and explicit consent are supplied.
12. Complete deployment security, backup, logging, and recovery checks.

Never update a checklist item to “passed” unless it has actually been run and its result recorded.

## 7. Recent development history

Entries below summarize material changes recorded on the current development branch. “Verification pending” means the change was committed but the corresponding local/live verification was not recorded at the time.

### 2026-12-27 — Master record deactivation
- Replaced permanent deletion behavior for products, customers, and suppliers with inactive status updates; the legacy DELETE endpoints now deactivate rather than remove documents.
- Added `isActive` defaults to Product and Customer; Supplier already had this field. Existing documents without the flag remain active.
- Added directory actions to deactivate/reactivate and visible active/inactive status. Deactivating a customer disables WhatsApp consents.
- New invoice creation rejects inactive customers/products. Purchase creation and OCR purchase confirmation reject inactive suppliers/products.
- No MongoDB migration or bulk data rewrite is required. Regression tests and frontend lint/build remain pending.

### 2026-12-27 — Contextual search stability
- Search is limited to Customers, Suppliers, Inventory, and Purchases.
- Removed duplicate in-page text search fields; retained each page's own filter logic.
- Clearing the topbar query clears the active page filter.
- Route changes reset the search after the destination page can register its listener; typing cancels a pending reset to protect the first character.
- Added an explicit clear control and scheduled list filtering as a React transition.
- Frontend lint/build and live browser verification were not recorded as completed.

### 2026-12-27 — Purchase payment flow
- Purchase Details prefills the payment amount with the current outstanding balance while allowing partial payment edits.
- Successful payment closes the details modal after the refreshed list is loaded; failure leaves the modal open.
- Uses the existing purchase payment API. No database schema change.

### 2026-12-27 — Form validation navigation
- Shared app-shell handling scrolls and focuses the first invalid native required field.
- Scrolling stays within the nearest scrollable modal/panel when applicable.
- Custom JavaScript-only validation still needs its own invalid-field handling.

### 2026-12-27 — User management
- Added Show/Hide control for the temporary password field.
- Added configurable Manager and Staff role permissions; Admin retains all permissions.
- Added account deactivation/reactivation.
- Role permission settings are stored in MongoDB and created on first save; no schema migration was added for this feature.

### 2026-12-27 — Dashboard stock alert navigation
- The Inventory action in the dashboard Stock alerts card opens `/inventory`.
- The separate Add Product quick action remains responsible for opening the product form.

### 2026-12-27 — Create Sale category filter
- Added a category selector to the product-search dropdown.
- Product name, SKU, and barcode search combine with the selected category.

### 2026-12-27 — Sales history and invoice navigation
- Added All sales and Pending filters; Pending includes partially paid invoices with an outstanding balance.
- Added All Time and This Month presets plus always-visible From/To fields using the shared DatePicker component; selecting both dates applies a custom range without a Custom option in the dropdown. Date and payment-status filters combine.
- Kept the Sales filter row overflow visible with a stacking context so the shared calendar popovers are not clipped by a horizontal scroll container.
- Added a Clear filters button at the end of the filter row; it resets All Time, From/To dates, and All sales together. Reduced control heights, widths, padding, and spacing to keep the controls compact on desktop, with wrapping on narrow screens.
- Kept the Sales sidebar item active on invoice detail routes and added a sticky Back to sales action.

### 2026-12-27 — Predictive Procurement
- Consolidated forecasting to two methods: Ridge Regression for at least 25 usable consecutive weeks and Weighted Moving Average for 8–24 weeks.
- Fewer than 8 usable consecutive weeks produces insufficient data with no forecast/recommendation.
- Removed Simple Moving Average and recent-average fallback methods.
- The complete company catalogue is forecast in sequential batches of up to 20 products.
- Demo observations remain isolated from invoices and financial records.

### 2026-12-27 — Company-wide product catalogue
- Product records are shared across the company rather than restricted to the employee who created them.
- Added `npm run migrate:products-company-wide` to remove legacy `user` ownership fields.
- Procurement history uses company invoice data and shared products.

### 2026-12-26 — OCR extraction corrections
- Added coverage for multiple IGST tax rows and discounted invoice lines where the line amount differs from quantity multiplied by rate.
- OCR service accumulates multiple CGST, SGST, and IGST amount rows rather than overwriting earlier values.
- Extracted values still require review before purchase confirmation.

### 2026-12-27 — Single-shop shared workspace\n- Removed staff ownership assignments from new invoices, purchases, suppliers, and MetroTech demo records.\n- Changed WhatsApp reminders, consent, settings, invoice-PDF delivery, and Baileys sessions to use one reserved shop workspace ID. All authorized staff use the same shop WhatsApp connection and see the same reminder/history data.\n- Added `npm run migrate:shared-shop-workspace` to remove legacy business `user` fields and consolidate existing per-user WhatsApp settings, consents, reminders, and delivery records. A later opt-out wins over an earlier opt-in.\n- MetroTech seed no longer requires `DEMO_USER_EMAIL` or `DEMO_USER_ID`.\n- Existing Baileys sessions are not automatically transferred; reconnect the shop WhatsApp session after running the migration. Backend tests and live WhatsApp verification remain pending.\n\n## 8. Development rules for future changes

- Inspect the latest branch version of every file before editing it.
- Keep frontend and backend behavior consistent; do not document a UI as complete just because an API exists.
- Commit meaningful code changes and update this file when feature behavior, setup, data handling, or verification status changes.
- For changes to existing database records, add/document a repeatable maintenance script and record whether it was actually executed.
- State explicitly whether a change affects API behavior, database data/schema, migrations, or seed data.
- Do not claim tests, builds, live WhatsApp delivery, or end-to-end workflows passed unless they were run.
- Keep this file as a current implementation guide plus a concise material change history; remove superseded roadmap statements rather than appending contradictory status claims.
