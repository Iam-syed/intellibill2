# IntelliBill ERP - Master Roadmap

## Project Vision

IntelliBill is a GST-enabled ERP system for wholesalers, distributors, retailers, supermarkets, medical stores, and trading businesses.

The goal is to provide billing, inventory, accounting, purchase management, customer management, supplier management, reporting, PDF generation, OCR automation, communication, and business analytics in a single system.

---

# STATUS LEGEND

- ✅ Completed
- 🟡 In Progress
- ⏳ Pending
- 🔮 Future / Planned

---

# PHASE 1 - FOUNDATION

## Authentication & Authorization

- User Registration
- Login
- JWT Authentication
- Password Security

Status: ✅ Completed

> Note: Full Admin/Staff role permissions are part of Phase 6.

---

## Company Settings

- Company Information
- GST Details
- Bank Details
- UPI Details
- Invoice Settings
- Business Preferences

Status: 🟡 Frontend verification pending

---

## Product Management

- Add Product
- Update Product
- Delete Product
- Product Categories
- GST Rate
- HSN Code
- Reorder Level
- Stock Quantity
- Supplier Information

Status: ✅ Completed

---

## Customer Management

- Customer Details
- GST Number
- Customer Search
- Customer CRUD
- Customer Summary
- Customer Outstanding

Status: ✅ Core Management Completed

---

# PHASE 2 - SALES MANAGEMENT

## Invoice Management

- GST Invoice Creation
- Multiple Items
- Product Selection
- Manual Item Support
- MRP Including GST
- GST Calculation
- Partial Payments
- Multiple Payment Methods
- Outstanding Tracking
- Grand Total Override
- Invoice Editing

Status: ✅ Completed

---

## Invoice Payment Management

- Invoice Payment API
- Multiple Payments
- Outstanding Adjustment
- Payment Status Tracking
- Payment Method Tracking
- Ledger Integration

Status: ✅ Completed

---

## Customer Outstanding

- Customer Due Amount
- Customer Statement
- Payment History
- Outstanding Tracking

Status: 🟡 Customer summary completed; dedicated statement/history UI pending

---

## Customer Advances

- Advance Collection
- Advance Adjustment
- Advance History
- Remaining Advance Balance
- Auto Advance Consumption

Status: ✅ Completed

---

## Sales Returns

- Return Against Invoice
- Partial Item Returns
- Stock Restoration
- Outstanding Adjustment
- Return Validation
- Ledger Adjustment

Status: 🟡 Backend Completed; Frontend Pending

---

## Quotations

- Create Quotation
- Unlimited Items
- Manual Item Entry
- Convert To Invoice
- Validity Date
- PDF Export

Status: ⏳ Pending

---

# PHASE 3 - PURCHASE MANAGEMENT

## Supplier Management

- Supplier Details
- GST Number
- Credit Days
- Contact Details
- Supplier CRUD
- Supplier Summary

Status: ✅ Completed

---

## Purchase Management

- Purchase Bills
- Supplier Selection
- Product Selection
- Multiple Items
- Purchase Rate
- GST Calculation
- Supplier Payments
- Partial Payments
- Multiple Payment Methods
- Outstanding Balance
- Due Date Tracking
- Purchase History
- Purchase Details

Status: 🟡 Frontend Styling & Full Testing In Progress

---

## Purchase Payment Management

- Multiple Purchase Payments
- Outstanding Adjustment
- Payment Status Tracking
- Payment Method Tracking
- Ledger Integration

Status: ✅ Backend Completed

---

## Supplier Outstanding Report

- Total Purchases
- Total Paid
- Outstanding Balance
- Supplier Summary
- Supplier Purchase Account

Status: ✅ Completed

---

## Supplier Credits

- Credit Creation From Purchase Returns
- Remaining Credit Tracking
- Auto Credit Consumption
- Supplier Credit History

Status: ✅ Completed

---

## Purchase Returns

- Return To Supplier
- Partial Purchase Returns
- Stock Deduction
- Outstanding Adjustment
- Credit Creation
- Ledger Adjustment

Status: 🟡 Backend Completed; Frontend Pending

---

## Supplier Advances

- Advance Payment To Supplier
- Advance Adjustment
- Advance History
- Remaining Advance Balance

Status: ⏳ Pending

---

# PHASE 4 - INVENTORY MANAGEMENT

## Stock Management

- Stock Increase On Purchase
- Stock Decrease On Sale
- Stock Restoration On Sales Return
- Stock Reduction On Purchase Return
- Opening Stock

Status: 🟡 Core Stock Management Completed; Opening Stock UI Verification Pending

---

## Inventory Features

- Low Stock Alert
- Reorder Alert
- Stock Alerts
- Reorder Level
- Inventory Search
- Inventory CRUD

Status: ✅ Core Features Completed

---

## Advanced Inventory

- Expiry Tracking
- Batch Tracking
- Batch-wise Stock
- Expiry Alerts

Status: 🔮 Future

---

# PHASE 5 - ACCOUNTING

## Ledger System

- Ledger Schema
- Ledger APIs
- Sales Entries
- Purchase Entries
- Expense Entries
- Payment Tracking
- Customer Advance Entries
- Supplier Payment Entries
- Return Entries

Status: ✅ Core Ledger Completed

---

## Opening Balance

- Opening Cash
- Opening UPI
- Opening Bank
- Opening Stock
- Opening Customer Due
- Opening Supplier Due

Status: 🟡 Core Opening Balance Completed; Additional opening-balance flows need verification

---

## Cash Ledger

- Cash In
- Cash Out
- Cash Balance
- Payment Tracking

Status: ✅ Completed

---

## UPI Ledger

- UPI In
- UPI Out
- UPI Balance
- Payment Tracking

Status: ✅ Completed

---

## Bank Ledger

- Bank In
- Bank Out
- Bank Balance
- Payment Tracking

Status: ✅ Completed

---

## Owner Transactions

- Owner Withdrawal
- Owner Deposit
- Net Owner Balance

Status: ⏳ Pending

---

# PHASE 6 - STAFF MANAGEMENT

## Roles & Permissions

- Admin
- Staff
- Role Based Access
- Module Permissions
- Action Permissions

Status: ⏳ Pending

---

## Activity Logs

- Invoice Created By
- Purchase Created By
- Expense Added By
- Payment Recorded By
- Return Created By
- Login History

Status: ⏳ Pending

---

## Employee Signatures

- Digital Signature Upload
- Auto Signature On Invoice
- Employee-wise Signature

Status: ⏳ Pending

---

# PHASE 7 - EXPENSE MANAGEMENT

## Business Expenses

- Delivery Charges
- Fuel
- Salary
- Rent
- Electricity
- Internet
- Maintenance
- Purchase Expense
- Miscellaneous Expenses
- Expense Categories
- Expense Ledger Integration

Status: ✅ Completed

---

## Personal Transactions

- Owner Withdrawals
- Owner Deposits
- Personal Transaction Tracking

Status: ⏳ Pending Upgrade

---

# PHASE 8 - OCR & AUTOMATION

## Purchase OCR

- Scan GST Bills
- Scan Non-GST Bills
- Handwritten Bills
- OCR Verification Screen
- Extract Supplier Details
- Extract Invoice/Bill Number
- Extract Product Details
- Extract Quantity
- Extract Rate
- Extract GST
- Auto Product Creation

Status: ⏳ Pending

---

## Inventory OCR

- Add Stock From OCR
- Add Stock Manually
- OCR Verification
- Automatic Stock Update

Status: ⏳ Pending

---

## Predictive Procurement

- Sales-based demand analysis
- Inventory-based recommendations
- Reorder suggestions
- Purchase recommendations

Status: ⏳ Pending

---

# PHASE 9 - REPORTS & DASHBOARD

## Dashboard

- Today's Sales
- Today's Purchases
- Cash Balance
- UPI Balance
- Bank Balance
- Outstanding Customers
- Outstanding Suppliers
- Low Stock Products
- Stock Alerts
- Recent Invoices
- Sales Overview

Status: ✅ Completed

---

## Reports

### Sales Report

- Sales Summary
- Invoice Count
- Taxable Amount
- GST
- Grand Total
- Paid Amount
- Outstanding
- Payment Status

Status: ✅ Completed

---

### Purchase Report

- Purchase Summary
- Purchase Count
- Taxable Amount
- GST
- Grand Total
- Paid Amount
- Outstanding
- Payment Status

Status: ✅ Completed

---

### GST Report

- Sales GST
- Purchase GST
- CGST
- SGST
- IGST
- Total Tax
- Net GST

Status: ✅ Completed

---

### Expense Report

- Expense Summary
- Expense Categories
- Payment Methods
- Total Expenses

Status: ⏳ Pending

---

### Profit Report

- Sales
- Purchases
- Expenses
- Gross Profit
- Net Profit

Status: ⏳ Pending

---

### Customer Report

- Customer Sales
- Customer Payments
- Customer Outstanding
- Customer Statement

Status: ⏳ Pending

---

### Supplier Report

- Supplier Purchases
- Supplier Payments
- Supplier Outstanding
- Supplier Ledger

Status: 🟡 Supplier Summary Completed; Dedicated Report Pending

---

# PHASE 10 - COMMUNICATION & DOCUMENTS

## PDF Generation

### Invoice PDF

- GST Invoice
- Business Information
- Customer Information
- Invoice Number
- Invoice Date
- Item Details
- HSN
- Quantity
- MRP
- Taxable Amount
- CGST
- SGST
- IGST
- Grand Total
- Paid Amount
- Balance
- Payment Method
- Amount In Words

Status: ⏳ Pending

---

### Purchase PDF

- Purchase Bill
- Supplier Information
- Bill Number
- Purchase Date
- Item Details
- HSN
- Quantity
- Purchase Rate
- GST
- Grand Total
- Paid Amount
- Outstanding

Status: ⏳ Pending

---

### Reports PDF

- Sales Report PDF
- Purchase Report PDF
- GST Report PDF
- Expense Report PDF
- Profit Report PDF
- Customer Report PDF
- Supplier Report PDF

Status: ⏳ Pending

---

### Quotation PDF

- Quotation Details
- Customer Details
- Items
- Validity Date
- Terms & Conditions
- PDF Export

Status: ⏳ Pending

---

## WhatsApp Integration

- Send Invoice
- Send Quotation
- Outstanding Reminders
- Credit Follow-up
- Payment Confirmation

Status: ⏳ Pending

---

# PHASE 11 - USER EXPERIENCE & POLISH

## UI/UX

- Warm Ledger-inspired Design
- Responsive Layout
- Sidebar Navigation
- Top Navigation
- Dashboard UI
- Light Mode
- Dark Mode
- KPI Cards
- Tables
- Modals
- Forms
- Search
- Empty States
- Loading States
- Error States

Status: 🟡 Core UI Completed; Continuous Module Polish

---

## Mobile Responsiveness

- Desktop Layout
- Tablet Layout
- Mobile Layout
- Responsive Tables
- Responsive Forms
- Responsive Modals

Status: 🟡 Core Responsive Support Completed; Final Testing Pending

---

# PHASE 12 - FINAL TESTING & PRODUCTION

## Integration Testing

- Sales → Inventory
- Purchase → Inventory
- Sales → Customer Outstanding
- Purchase → Supplier Outstanding
- Sales Payment → Ledger
- Purchase Payment → Ledger
- Customer Advance → Invoice
- Supplier Credit → Purchase
- Sales Return → Inventory
- Purchase Return → Inventory
- Expense → Ledger
- Opening Balance → Ledger
- Reports → Transaction Data

Status: ⏳ Pending

---

## Security Testing

- JWT Authentication
- Protected Routes
- Authorization
- Input Validation
- API Error Handling
- Payment Validation
- Stock Validation
- Overpayment Prevention

Status: 🟡 Core Authentication & Protected APIs Completed; Final Security Review Pending

---

## Production Readiness

- Environment Variables
- Database Configuration
- API Configuration
- Error Logging
- Database Backup Strategy
- Deployment
- Production Build
- Final Testing

Status: ⏳ Pending

---

# CURRENT BACKEND STATUS

## Completed Backend Modules

- ✅ Authentication
- ✅ Products
- ✅ Customers
- ✅ Suppliers
- ✅ Purchases
- ✅ Purchase Payments
- ✅ Sales Invoices
- ✅ Invoice Payments
- ✅ Customer Advances
- ✅ Supplier Credits
- ✅ Sales Returns
- ✅ Purchase Returns
- ✅ Invoice Editing
- ✅ Expenses
- ✅ Ledger
- ✅ Dashboard
- ✅ Opening Balances
- ✅ Sales Reports
- ✅ Purchase Reports
- ✅ GST Reports

### Backend Completion

**~90%+ Core ERP Backend**

Remaining backend work is mainly:

- Supplier Advances
- Owner Transactions
- Staff Roles & Permissions
- Activity Logs
- Employee Signatures
- Additional Reports
- OCR
- WhatsApp
- Quotations
- Final security/integration work

---

# CURRENT FRONTEND STATUS

## Completed

- ✅ Dashboard
- ✅ Sales / Billing
- ✅ Inventory
- ✅ Customers
- ✅ Suppliers
- ✅ Accounting
- ✅ Reports
- ✅ Shared App Layout
- ✅ Sidebar Navigation
- ✅ Dark Mode
- ✅ Responsive Core UI

## In Progress

- 🟡 Purchases

## Pending

- ⏳ Returns UI
- ⏳ Customer Statement UI
- ⏳ Supplier Ledger/Report UI
- ⏳ Settings UI Verification
- ⏳ PDF Generation
- ⏳ Quotations
- ⏳ Staff Management UI
- ⏳ Remaining Reports UI
- ⏳ OCR UI
- ⏳ WhatsApp UI

---

# CURRENT DEVELOPMENT PRIORITY

## Priority 1 — Finish Purchases

- Complete Purchases UI styling
- Test purchase creation
- Test stock increase
- Test supplier credit
- Test purchase payment
- Test ledger entry
- Test outstanding balance
- Test purchase details

Status: 🟡 CURRENT

---

## Priority 2 — PDF Generation

Build reusable document generation system:

1. Invoice PDF
2. Purchase PDF
3. Reports PDF
4. Quotation PDF

Status: ⏳ NEXT

---

## Priority 3 — Returns Frontend

- Sales Return UI
- Purchase Return UI
- Return history
- Return details
- Stock verification
- Ledger verification

Status: ⏳ NEXT

---

## Priority 4 — Statements & Reports

- Customer Statement
- Supplier Ledger
- Expense Report
- Profit Report
- Customer Report
- Supplier Report

Status: ⏳

---

## Priority 5 — Settings

- Company Information
- GST Details
- Bank Details
- UPI Details
- Invoice Settings
- Business Preferences

Status: 🟡 Verification / Frontend Completion

---

## Priority 6 — Staff Management

- Admin / Staff
- Roles
- Permissions
- Activity Logs
- Employee Signatures

Status: ⏳

---

## Priority 7 — Automation

- Purchase OCR
- Inventory OCR
- Predictive Procurement

Status: ⏳

---

## Priority 8 — Communication

- WhatsApp Invoice
- WhatsApp Quotation
- Outstanding Reminders
- Credit Follow-up

Status: ⏳

---

# INTELLIBILL CURRENT ROADMAP

```text
PHASE 1   Foundation              🟢 Mostly Completed
PHASE 2   Sales                   🟢 Core Completed
PHASE 3   Purchases               🟡 In Progress
PHASE 4   Inventory               🟢 Core Completed
PHASE 5   Accounting              🟢 Core Completed
PHASE 6   Staff Management        🔴 Pending
PHASE 7   Expenses                🟢 Core Completed
PHASE 8   OCR & Automation        🔴 Pending
PHASE 9   Reports & Dashboard     🟢 Core Completed
PHASE 10  PDF & Communication     🔴 Pending
PHASE 11  UI/UX Polish            🟡 In Progress
PHASE 12  Testing & Production    🔴 Pending

---

## 2026-12-27 — Single-company product and procurement ownership correction

- Products are shared company catalogue records; `Product.user` has been removed from the Mongoose schema and product creation no longer assigns an employee as owner.
- Procurement product listing and demand history now use the shared product catalogue and all company invoices, regardless of which employee created an invoice.
- Authentication and `PRODUCTS_VIEW` authorization remain required; employee roles and permissions are unchanged.
- MetroTech demo seeding no longer assigns product ownership to the oldest active user.
- Added `npm run migrate:products-company-wide` to unset legacy `user` fields from existing Product documents. This migration is idempotent and does not modify invoices, stock, or other collections.
- Added/updated unit and optional MongoDB integration coverage for company-wide product visibility and invoice history. Tests have not yet been executed in the live application environment.

## 2026-12-27 — Predictive Procurement processes the full product catalogue

- Updated the Predictive Procurement frontend to request forecasts for every product returned by the company-wide catalogue endpoint.
- Product IDs are sent in sequential batches of up to 20, preserving the backend's existing per-request safety limit and avoiding concurrent forecast aggregation load.
- Forecast results from each batch are combined before rendering; a failed batch surfaces an error instead of silently showing partial results.
- Updated the Products Analysed KPI caption to report the full company catalogue count rather than saying only the first 20 are analysed.
- Frontend lint/build and live UI verification are pending.


## 2026-12-27 — Hybrid Predictive Procurement and safe demo dataset

- Added per-product forecasting tiers: 25+ consecutive usable weekly buckets use Ridge Regression compared with a moving-average baseline on a chronological holdout; 8–24 weeks use weighted moving average; 3–7 weeks use a low-confidence recent average; fewer than 3 weeks remain `INSUFFICIENT_DATA`.
- Statistical fallback paths do not claim ML validation accuracy. The UI shows the selected method, usable-week count, confidence and whether synthetic demo history contributed.
- Weekly series use only the latest uninterrupted run of observed weeks. Empty, partial or invalid weeks reset the run; older runs are discarded rather than bridged. The latest full bucket must contain recorded sales or the product remains insufficient. Missing demand is never zero-filled.
- Added `ProcurementDemoDemand`, an isolated collection used only by Predictive Procurement. The history service combines these explicitly labelled fixtures with genuine invoice quantities while preserving invoice counts and financial records.
- Added `npm run seed:procurement-forecast-demo`. It creates 25 weeks for 5 products, 16 weeks for 8 products and 5 weeks for 5 products, aligned to the default 180-day forecast range. It replaces only its own fixture records and does not alter invoices, GST, payments, stock, purchases, customers or ledger entries.
- Added unit coverage for each forecast tier, missing-week handling, pre-sales gaps and isolated demo fixture handling.
- Code and docs committed; local backend tests, frontend lint/build and execution of the dedicated demo seed remain pending.


## 2026-12-27 — Predictive Procurement simplified to two methods

- Replaced the former three-tier/fallback logic with exactly two forecasting methods: Ridge Regression for 25+ usable consecutive weeks and Weighted Moving Average for 8–24 weeks.
- Products with fewer than 8 usable consecutive weeks now return `INSUFFICIENT_DATA`; no recent-average estimate or purchase recommendation is generated.
- Removed Simple Moving Average as a competing validation baseline. Ridge Regression is independently evaluated on a chronological holdout, then refitted on all usable weeks for its forecast.
- Kept Weighted Moving Average as the sole statistical forecasting method.
- Updated Procurement UI method labels and KPI counts. Ridge Regression is displayed in green; Weighted Moving Average is displayed in blue.
- Updated demo seed output, backend tests and procurement documentation. Existing 5-week demo fixtures now intentionally demonstrate the insufficient-data state.
- No database migration or reseeding is required; existing isolated demo observations remain valid and untouched.
- Local backend tests, frontend lint and production build must be run after pulling.


## 2026-12-27 — Create Sale product category filter

- Added a category selector to the product-search dropdown in Create Sale.
- Category options are derived from the loaded products; products without a category appear under Uncategorized.
- Product name, SKU and barcode search now combines with the selected category. The default remains All categories.
- Product selection, keyboard navigation and invoice calculations are unchanged.
- No backend, API or database changes.
- Frontend lint and production build should be run after pulling.


## 2026-12-27 — Functional global search
- Replaced the decorative topbar search placeholder with a working global search dialog in the shared AppShell.
- Search loads permission-protected invoice, customer, product, supplier, and purchase collections using the existing authenticated list APIs; inaccessible collections are skipped.
- Added Ctrl/Cmd+K to open, Escape/outside click to close, live client-side matching, and up to 12 results.
- Invoice results open invoice details; customer, product, supplier, and purchase results navigate to their respective list pages with the search term prefilled.
- Added query-string initialization to Customers, Inventory, Suppliers, and Purchases list search fields.
- Frontend-only change. No database schema, migration, or seed changes.
- Verification pending: run frontend lint and production build locally; no automated test/build was run through the GitHub edit workflow.


## 2026-12-27 — Global search dropdown
- Replaced the full-screen global search modal with a compact, always-visible typable search field in the topbar and an anchored dropdown for matching invoices, customers, products, suppliers, and purchases.
- Preserved Ctrl/Cmd+K focus shortcut, outside-click/Escape dismissal, result navigation, and list-page search handoff.
- Frontend-only change; no database or migration changes.

## 2026-12-27 — Sales history payment filter
- Added a Sales History filter with All sales as the default and Pending as the alternative.
- Pending includes invoices with an outstanding balance, including partially paid invoices; fully paid invoices are excluded.
- Filtering is client-side over the already loaded invoice list. No API, backend, database, or migration changes.
- Frontend lint and production build verification are pending.

## 2026-12-27 — Invoice detail navigation and sticky back action
- Kept the Sales sidebar item active when viewing an invoice detail route (`/invoices/:id`).
- Moved the Back to sales action into its own sticky top row on invoice details, with an opaque theme-aware background and solid primary button styling so content does not show through while scrolling.
- No API, backend, database, or migration changes.
- Frontend lint/build verification is pending.


## 2026-12-27 — Editable Manager and Staff role permissions
- Added an admin-only Edit Permissions control in User Management with separate Manager and Staff permission tabs and grouped module/action checkboxes.
- Permission selections are stored in MongoDB and apply to every user with the selected role; changes take effect on subsequent API requests.
- Admin always receives the full permission set. The API rejects attempts to edit Admin permissions and only administrators can read or update role permissions.
- Existing Manager and Staff permission lists remain the defaults until an administrator saves custom role settings.
- No frontend build or database migration is required; the new MongoDB settings document is created on first save.
- Backend tests and frontend lint/build verification are pending.


## 2026-12-27 — Dashboard stock alert navigation
- Changed the Inventory link in the dashboard Stock alerts card to navigate to `/inventory` without the `add=1` query parameter.
- Clicking Inventory now opens the inventory list; the separate Add product quick action continues to open the Add Product flow.
- Frontend-only change. No API, backend, database, or migration changes.

## 2026-12-27 — Create User password visibility toggle
- Added a Show/Hide control beside the Temporary password field in the Add User dialog.
- The control switches the password input between masked and visible text without changing the entered value or submission behavior.
- Frontend-only change. No API, backend, database, or migration changes.

## 2026-12-27 — Record additional payments on purchases
- Added a Record Payment form to Purchase Details for purchases with an outstanding balance.
- The form validates a positive amount against the current outstanding balance and supports Cash, UPI, Bank transfer and Card, plus an optional payment reference.
- Added payment history showing payment date, method, reference and amount. Fully paid purchases no longer show the payment form.
- Uses the existing authenticated `POST /api/purchases/:id/payment` endpoint; the backend continues to update the purchase balance/status and create the corresponding ledger debit.
- No backend, database schema, migration or seed changes. Frontend lint/build and live payment verification are pending.


## 2026-12-27 — Scroll to invalid required form fields
- Added shared native form-validation handling in the authenticated app shell.
- When a form submission is blocked by required/invalid browser-validated fields, the first invalid field receives focus, is smoothly scrolled into view, and is briefly highlighted.
- Scrolling is confined to the nearest scrollable modal/panel when present, avoiding unnecessary background-page movement; regular page forms scroll the page.
- Applies across pages and modal forms using native HTML constraint validation. Forms that use only custom JavaScript validation without marking/focusing invalid fields may need field-specific validation wiring.
- Frontend-only change; no API, backend, database, migration, or seed changes. Frontend lint/build verification is pending.


## 2026-12-27 — Purchase payment default and modal close
- When Purchase Details opens, the additional payment amount is prefilled with the full current outstanding balance (formatted to two decimal places); users can still edit it to make a partial payment.
- After the payment API confirms success and the purchase list refresh completes, the Purchase Details modal closes automatically.
- Failed payments keep the modal open and display the existing error message.
- Frontend-only behavior change; no API, backend, database, migration or seed changes. Frontend lint/build verification is pending.


## 2026-12-27 — Context-aware topbar search
- The shared topbar search is now shown only on list pages with supported searchable collections: Customers, Suppliers, Inventory and Purchases.
- Its placeholder and accessible label now match the active page, and typing filters only that page's corresponding list instead of searching unrelated ERP modules.
- Removed the all-module record preloading and global result dropdown; this avoids fetching unrelated collections and keeps search behavior scoped to the current module.
- The Ctrl/Cmd+K shortcut focuses the contextual search when it is available. The topbar search is hidden on pages where it is not useful, including Dashboard, Sales, Reports, Accounting, Settings and detail/other pages.
- Added the topbar search event listener to Purchases; Customers, Suppliers and Inventory already support it. Existing in-page filters remain available.
- Frontend-only change; no API, backend, database, migration or seed changes. Frontend lint/build verification is pending.


## 2026-12-27 — Remove duplicate supplier directory search
- Removed the secondary search input beside the Supplier Directory heading.
- Supplier filtering now uses the contextual topbar search only; the existing list filter remains connected to that input, including clearing the query.
- No API, backend, database, migration or seed changes. Frontend lint/build verification is pending.


## 2026-12-27 — Consolidate page search into the contextual topbar
- Customers, Suppliers, Inventory and Purchases now use the shared topbar search as their only text-search input; removed the duplicate directory/table search fields from Customers, Inventory and Purchases (Supplier's duplicate was already removed).
- Fixed Customers and Inventory event listeners so an empty topbar query clears the active filter and restores the complete list. Suppliers and Purchases already accept empty queries.
- Existing page-specific filtering remains in place: customer contact/GST/address fields, supplier contact/GST fields, product fields combined with category/stock filters, and purchase bill/supplier/status fields.
- No backend/API/database/migration/seed changes. Frontend lint/build and interactive browser verification are pending.


## 2026-12-27 — Stabilize contextual topbar search clearing and typing
- The topbar now clears the active page filter when the route changes, after the destination page has mounted and registered its search listener; typing before that reset cancels the pending reset to avoid dropping the first keystroke.
- Added an explicit clear control that immediately clears both the input and the page filter, then returns focus to the search field.
- Page-list filtering updates are scheduled as React transitions so the input remains responsive while larger result lists update.
- Added a small hover/focus-friendly visual treatment for the clear control. Search matching remains case-insensitive and uses the complete current query, including the first typed character.
- No backend/API/database/migration/seed changes. Frontend lint/build and live browser verification are pending.
