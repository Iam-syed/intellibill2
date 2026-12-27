# IntelliBill

A GST-enabled billing and ERP application for wholesalers, distributors, retailers, supermarkets, medical stores, and other trading businesses. IntelliBill brings sales, purchases, inventory, customer and supplier management, accounting, GST reporting, and business communication into one application.

> **Project status:** Actively developed. Core workflows are implemented; integration testing and production hardening are ongoing.

## Features

### Dashboard
- Business overview with sales, invoice, product, and low-stock metrics.
- Sales trend chart and recent invoice activity.
- Quick actions for creating invoices, purchases, and products. The **New Purchase** shortcut opens the Create Purchase modal directly.

### Sales and invoicing
- GST invoices with multiple line items.
- Saved customers and walk-in sales.
- Partial and full payment recording with payment history.
- Multiple payment methods, including cash, UPI, bank transfer, and card.
- Customer advances and automatic advance application.
- Sales returns and invoice status tracking.

### Purchases and suppliers
- Purchase bills linked to suppliers and inventory products.
- Per-item discounts, GST, HSN details, and additional charges.
- Initial and subsequent supplier payments.
- Supplier credits and purchase returns.
- Purchase creation through a modal, with bill scanning/review support.

### Inventory
- Product management, categories, MRP, GST rate, HSN code, and reorder levels.
- Stock updates from sales, purchases, and returns.
- Low-stock and out-of-stock indicators.

### Customers and suppliers
- Customer and supplier records, contact details, and transaction summaries.
- Outstanding balance and payment tracking.

### Accounting and reports
- Cash, UPI, bank, and card ledger entries.
- Opening balances and business expenses.
- Sales, purchase, and GST reports with date filters.

### GST
- Separate GSTR-1 and GSTR-3B views under one GST section.
- GST return data presentation and report export options.

### WhatsApp
- WhatsApp connection flow using the Baileys library and QR-based device linking.
- Customer payment-reminder and invoice-PDF delivery workflows.
- Consent and opt-out handling, send history, and owner-specific session storage.

**WhatsApp readiness note:** The integration is implemented, but live device pairing and real-message delivery must be tested in the deployment environment before enabling operational use. Only message customers who have explicitly consented to receive the relevant messages. Reminder consent and invoice-PDF consent are treated separately.

### User interface
- Responsive dashboard and module pages.
- Light and dark themes.
- Sidebar navigation and reusable action menus.
- Invoice and purchase workflows with modal-based forms.

---

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 App Router, React 19, TypeScript |
| Styling and UI | Tailwind CSS 4, custom CSS, lucide-react |
| Backend | Node.js, Express 5 |
| Database | MongoDB with Mongoose 9 |
| Authentication | JWT and bcryptjs |
| WhatsApp integration | Baileys |
| Bill scanning | Tesseract.js and PDF parsing |
| PDF generation | jsPDF and backend PDF utilities |

---

## Repository structure

```text
.
├── backend/
│   ├── config/                 # Database and service configuration
│   ├── controllers/            # API request handlers
│   ├── middleware/             # Authentication and request middleware
│   ├── models/                 # Mongoose models
│   ├── routes/                 # Express API routes
│   ├── services/               # WhatsApp, PDF, OCR and business services
│   ├── tests/                  # Backend automated tests
│   ├── uploads/                # Runtime uploads and session data
│   └── server.js               # Backend entry point
└── frontend/
    └── src/
        ├── app/                # Next.js routes and pages
        ├── components/         # Shared UI and feature components
        └── lib/                # Shared frontend utilities and tests
```

Runtime uploads, environment files, and WhatsApp session credentials should not be committed to source control.

---

## Getting started

### Prerequisites
- Node.js 20 or later.
- npm.
- A MongoDB database, local or MongoDB Atlas.

### 1. Clone the repository

```bash
git clone https://github.com/Iam-syed/intellibill2.git
cd intellibill2
```

If you are working on the WhatsApp agent development branch:

```bash
git checkout feature/baileys-whatsapp-agent
```

### 2. Configure and start the backend

```bash
cd backend
npm ci
```

Create a `.env` file inside `backend/`:

```env
PORT=5001
MONGODB_URI=mongodb://127.0.0.1:27017/intellibill
JWT_SECRET=replace-with-a-long-random-secret
```

Use your MongoDB Atlas connection string instead of the local URI when using Atlas. Keep real credentials out of Git.

Start the backend:

```bash
npm run dev
```

The API is available at `http://localhost:5001` (API base path: `/api`).

### 3. Configure and start the frontend

Open a second terminal:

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

### 4. Initial application setup

1. Register an account through the application or the authentication API.
2. Sign in to the application.
3. Complete the company/business settings required by the billing workflow.
4. Add products, customers, and suppliers before creating transactions.

Exact configuration requirements may vary as the application evolves.

---

## Useful commands

Run each command from its corresponding directory.

### Backend

| Command | Description |
|---|---|
| `npm run dev` | Start the backend with nodemon |
| `npm start` | Start the backend with Node.js |
| `npm test` | Run backend automated tests |

### Frontend

| Command | Description |
|---|---|
| `npm run dev` | Start the Next.js development server |
| `npm run lint` | Run ESLint |
| `npm test` | Run frontend utility tests |
| `npm run build` | Create a production build |
| `npm start` | Serve the production build |

---

## API

The backend exposes REST endpoints under the `/api` base path. Main API areas include:

- Authentication and user accounts
- Products, customers, and suppliers
- Company settings
- Sales invoices, invoice payments, and invoice editing
- Purchases and supplier payments
- Sales returns and purchase returns
- Customer advances and supplier credits
- Expenses, ledger, and opening balances
- Dashboard and business reports
- WhatsApp connection, consent, reminders, invoice delivery, and message history

For exact route definitions and request payloads, refer to the route files in `backend/routes/`.

Protected endpoints require an authorization header:

```http
Authorization: Bearer <token>
```

---

## Development and safety notes

- Do not commit `.env`, `.env.local`, database credentials, uploaded customer documents, or WhatsApp session credentials.
- Test WhatsApp pairing and delivery with a consenting test customer before operational use.
- Keep automated reminder scheduling disabled until the connection, consent checks, and manual sending workflow have been verified in the target environment.
- Review authentication, authorization, validation, logging, and deployment configuration before exposing the application publicly.
- GST return screens and exports are intended to support review and preparation; verify figures and statutory requirements before filing.

---

## Project status

The project is under active development. Feature behavior, API contracts, and setup requirements may change as modules are refined. Automated tests are available in both the backend and frontend packages; run them before submitting changes.

