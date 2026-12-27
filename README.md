# IntelliBill

IntelliBill is a GST-enabled billing and ERP application for wholesalers, distributors, retailers, supermarkets, medical stores, and other trading businesses. It brings sales, purchases, inventory, customer and supplier management, accounting, reporting, purchase-bill OCR, demand forecasting, and WhatsApp workflows into one application.

> **Development status:** Active development. The main ERP workflows and several automation modules are implemented. Some workflows still require end-to-end testing, environment-specific integration checks, and production hardening. This repository is not presented as production-certified accounting or GST-filing software.

## Main features

### Dashboard
- Business overview with sales, purchase, invoice, product, and low-stock information.
- Sales trends, recent activity, stock alerts, and quick actions.

### Sales and invoicing
- GST invoices with multiple products and line items.
- Saved customers and walk-in sales.
- Partial and full invoice payments with payment history.
- Multiple payment methods, including cash, UPI, bank transfer, and card.
- Customer advances and automatic advance adjustment.
- Invoice editing, outstanding tracking, and sales-return backend support.
- Sales history filters for All Time, This Month, and custom date ranges, combinable with the All Sales/Pending status filter.

### Purchases and suppliers
- Purchase bills linked to suppliers and the shared product catalogue.
- Multiple line items, item discounts, GST/HSN details, and additional charges.
- Initial and subsequent supplier payments, including partial payments.
- Supplier credits and purchase-return backend support.
- Purchase-bill scanning and an OCR review/confirmation workflow.

### Inventory
- Shared company product catalogue with categories, MRP, GST rate, HSN code, stock, and reorder levels.
- Stock movement from purchases, sales, and return workflows.
- Low-stock indicators and product search.

### Customers, suppliers, and users
- Customer and supplier records, contact information, and transaction summaries.
- Outstanding balances and payment tracking.
- Admin-managed team accounts with Admin, Manager, and Staff roles.
- One shared business dataset for the shop: authorized staff see the same customers, suppliers, products, invoices, purchases, stock, payments, and reports; role permissions control actions rather than record ownership.
- Configurable Manager and Staff module/action permissions; Admin retains full access.
- User account deactivation and reactivation.

### Accounting and reports
- Cash, UPI, bank, and card ledger activity.
- Opening balances and business expenses.
- Sales, purchase, and GST reporting.
- GSTR-1 and GSTR-3B preparation views. These are review/preparation outputs, not a substitute for checking statutory filing requirements.

### Predictive Procurement
- Demand history derived from recorded invoice quantities, with isolated demo observations available for demonstrations.
- Ridge Regression for products with at least 25 usable consecutive weeks.
- Weighted Moving Average for 8–24 usable consecutive weeks.
- Fewer than 8 usable weeks, or a broken/incomplete latest weekly history, produces an insufficient-data result rather than a fabricated forecast.
- Forecasts and suggested quantities do not create purchase orders or change stock.

### OCR
- Purchase-bill text extraction from supported document uploads.
- Extracted supplier, bill, item, tax, and total fields are presented for review before purchase confirmation.
- OCR output must be checked against the source bill; it is not guaranteed to be correct.

### WhatsApp
- QR-based WhatsApp Web device linking through Baileys, using one shop-level connection shared by authorized staff.
- Payment reminder settings, manual reminders, reminder history, and optional weekly scheduling.
- Separate customer consent handling for payment reminders and invoice-PDF delivery.
- Invoice-PDF delivery workflow and delivery history support.

**WhatsApp deployment note:** The integration is present in the codebase, but pairing, real-message delivery, worker operation, and deployment-specific configuration must be tested in the target environment before operational use. Use only with the customer's explicit consent. A dry run does not send a message.

## Technology stack

| Area | Technology |
|---|---|
| Frontend | Next.js 16 App Router, React 19, TypeScript |
| UI and styling | Tailwind CSS 4, custom CSS, lucide-react |
| Backend | Node.js, Express 5 |
| Database | MongoDB, Mongoose 9 |
| Authentication | JWT, bcryptjs |
| WhatsApp | Baileys |
| OCR and document parsing | Tesseract.js, pdf-parse |
| PDF generation | jsPDF and backend PDF utilities |

Node.js 20 or later is required by the backend package.

## Repository layout

```text
intellibill2/
├── backend/
│   ├── config/          # Database and permission configuration
│   ├── controllers/     # API request handlers
│   ├── middleware/      # Authentication, security, upload and WhatsApp middleware
│   ├── models/          # Mongoose models
│   ├── procurement/     # Demand history, forecasting and procurement routes
│   ├── routes/          # Express API routes
│   ├── scripts/         # Maintenance and data migration scripts
│   ├── services/        # OCR, GST, PDF, WhatsApp and business services
│   ├── tests/           # Backend automated tests
│   └── server.js        # Backend entry point
└── frontend/
    └── src/
        ├── app/         # Next.js pages and route segments
        ├── components/  # Shared interface components
        └── lib/         # Shared frontend utilities and tests
```

Runtime uploads, local environment files, and WhatsApp session credentials must not be committed.

## Getting started

### Prerequisites
- Node.js 20 or later
- npm
- MongoDB, either local or MongoDB Atlas

### 1. Clone the repository

```bash
git clone https://github.com/Iam-syed/intellibill2.git
cd intellibill2
git checkout feature/baileys-whatsapp-agent
```

The checkout command selects the WhatsApp-agent development branch. Omit it if you intentionally want to work on the repository's default branch.

### 2. Install and configure the backend

```bash
cd backend
npm ci
```

Create `backend/.env`:

```env
PORT=5001
MONGODB_URI=mongodb://127.0.0.1:27017/intellibill
JWT_SECRET=replace-with-a-random-secret-at-least-32-bytes-long
```

Use your MongoDB Atlas connection string if you use Atlas. The server refuses to start unless `MONGODB_URI` is configured and `JWT_SECRET` contains at least 32 bytes. Keep real credentials out of Git.

Start the API:

```bash
npm run dev
```

The backend listens on port `5001` by default. Its API base path is `/api`.

### 3. Install and configure the frontend

Open a second terminal from the repository root:

```bash
cd frontend
npm ci
```

Create `frontend/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:5001/api
```

Start the frontend:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 4. Initial setup
1. Create or register the first account using the application's supported authentication flow.
2. Sign in and complete the company settings needed by the billing workflow.
3. Add products, customers, and suppliers before creating transactions.
4. Configure role permissions and optional integrations from the relevant application pages.

The exact initial-account and company-setup flow may depend on the current deployment configuration.

## Useful commands

Run commands from the relevant package directory.

### Backend

| Command | Purpose |
|---|---|
| `npm run dev` | Start the API with nodemon |
| `npm start` | Start the API with Node.js |
| `npm test` | Run backend tests |
| `npm run seed` | Run the demo seed script |
| `npm run seed:reset` | Run the demo seed script |
| `npm run migrate:products-company-wide` | Remove legacy per-user ownership fields from Product documents |
| `npm run migrate:shared-shop-workspace` | Remove legacy business ownership and consolidate WhatsApp data into the shared shop workspace |
| `npm run seed:procurement-forecast-demo` | Seed isolated Predictive Procurement demo history |

The product ownership script changes existing Product documents. Review its purpose and back up important data before running it. The shared-shop migration updates legacy business records and WhatsApp data; back up MongoDB before running it. The MetroTech demo seed creates shared records and does not require a staff account ID. The procurement demo seed manages its own fixture collection and is separate from invoice/payment records.

### Frontend

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Next.js development server |
| `npm run lint` | Run ESLint |
| `npm test` | Run frontend utility tests |
| `npm run build` | Create a production build |
| `npm start` | Serve the production build |

## API overview

The backend exposes authenticated REST APIs under `/api`. Current route groups include:

- `/auth`, `/users`, `/settings`
- `/products`, `/customers`, `/suppliers`
- `/invoices`, `/invoice-edit`, `/expenses`, `/purchases`
- `/sales-returns`, `/purchase-returns`, `/customer-advances`, `/supplier-credits`
- `/ledger`, `/opening-balance`, `/dashboard`, `/reports`
- `/gst-returns`, `/procurement`
- `/whatsapp`, `/whatsapp-invoice-delivery`, `/whatsapp-diagnostic`

Exact endpoints, validation rules, and payloads are defined in `backend/routes/` and `backend/procurement/routes.js`.

Protected endpoints use a bearer token:

```http
Authorization: Bearer <token>
```

## Important development and safety notes

- Never commit `.env`, `.env.local`, database credentials, customer documents, uploaded bills, or WhatsApp session files.
- Configure allowed frontend origins and deployment secrets for the environment where the backend is hosted.
- Test WhatsApp QR pairing, consent enforcement, real delivery, and background workers in a controlled environment before enabling live use.
- Treat OCR results as suggestions that require human review.
- Treat procurement forecasts as estimates. The model does not account for stockout days, supplier lead times, or incoming purchase orders.
- Review GST figures and statutory requirements before filing. The application does not certify return correctness.
- Review authentication, permissions, input validation, backups, logging, and deployment configuration before exposing the system publicly.

## Project documentation

See [backend/PROJECT_NOTES.md](backend/PROJECT_NOTES.md) for the current implementation inventory, known verification gaps, operational scripts, and recent development history.

