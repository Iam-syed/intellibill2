const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const productRoutes = require("./routes/productRoutes");
const customerRoutes = require("./routes/customerRoutes");
const companySettingsRoutes = require("./routes/companySettingsRoutes");
const invoiceRoutes = require("./routes/invoiceRoutes");
const expenseRoutes = require("./routes/expenseRoutes");
const supplierRoutes = require("./routes/supplierRoutes");
const purchaseRoutes = require("./routes/purchaseRoutes");
const invoiceEditRoutes = require("./routes/invoiceEditRoutes");
const ledgerRoutes = require("./routes/ledgerRoutes");
const openingBalanceRoutes = require("./routes/openingBalanceRoutes");
const customerAdvanceRoutes = require("./routes/customerAdvanceRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const salesReturnRoutes = require("./routes/salesReturnRoutes");
const purchaseReturnRoutes = require("./routes/purchaseReturnRoutes");
const supplierCreditRoutes = require("./routes/supplierCreditRoutes");
const gstReportRoutes = require("./routes/gstReportRoutes");
const salesReportRoutes = require("./routes/salesReportRoutes");
const purchaseReportRoutes = require("./routes/purchaseReportRoutes");
const gstr1Routes = require("./routes/gstr1Routes");
const gstr3bRoutes = require("./routes/gstr3bRoutes");

dotenv.config();

if (!process.env.JWT_SECRET || Buffer.byteLength(process.env.JWT_SECRET, "utf8") < 32) {
  throw new Error("JWT_SECRET must be set to a random secret of at least 32 bytes before starting the API.");
}
if (!process.env.MONGODB_URI) {
  throw new Error("MONGODB_URI must be configured before starting the API.");
}

const databaseReady = connectDB();
const app = express();
const { createRateLimiter, securityHeaders, getAllowedOrigins } = require("./middleware/securityMiddleware");
const allowedOrigins = getAllowedOrigins();

app.disable("x-powered-by");
app.use(securityHeaders);
app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    return callback(null, allowedOrigins.has(origin));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
  maxAge: 600,
}));
app.use("/api", createRateLimiter({ max: 300, windowMs: 15 * 60 * 1000 }));

const whatsapp = require("./routes/whatsappRoutes");
app.use("/api/whatsapp/webhook", whatsapp.webhookRouter);
const invoiceDelivery = require("./routes/whatsappInvoiceDeliveryRoutes");
app.use("/api/whatsapp-invoice-delivery/webhook", invoiceDelivery.webhookRouter);
app.use(express.json({ limit: "1mb" }));
app.use("/api/procurement", require("./procurement/routes").router);
app.use("/api/whatsapp-diagnostic", require("./routes/whatsappDiagnosticRoutes").router);
app.use("/api/whatsapp-invoice-delivery", invoiceDelivery.router);
app.use("/api/whatsapp", whatsapp.router);
// Uploaded purchase bills are processed server-side; do not expose the upload directory publicly.

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/products", productRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/settings", companySettingsRoutes);
app.use("/api/invoices", invoiceRoutes);
app.use("/api/expenses", expenseRoutes);
app.use("/api/suppliers", supplierRoutes);
app.use("/api/purchases", purchaseRoutes);
app.use("/api/invoice-edit", invoiceEditRoutes);
app.use("/api/ledger", ledgerRoutes);
app.use("/api/opening-balance", openingBalanceRoutes);
app.use("/api/customer-advances", customerAdvanceRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/sales-returns", salesReturnRoutes);
app.use("/api/purchase-returns", purchaseReturnRoutes);
app.use("/api/supplier-credits", supplierCreditRoutes);
app.use("/api/reports", gstReportRoutes);
app.use("/api/reports", salesReportRoutes);
app.use("/api/reports", purchaseReportRoutes);
app.use("/api/gst-returns", gstr1Routes);
app.use("/api/gst-returns", gstr3bRoutes);

app.get("/", (_req, res) => res.json({ success: true, message: "IntelliBill Backend Running" }));

app.use((_req, res) => res.status(404).json({ success: false, message: "API route not found" }));

app.use((error, _req, res, _next) => {
  if (res.headersSent) return;
  const status = error?.type === "entity.too.large" || error?.code === "LIMIT_FILE_SIZE"
    ? 413
    : error instanceof SyntaxError && error.status === 400
      ? 400
      : 500;
  if (status === 500) console.error("Unhandled API error:", error);
  return res.status(status).json({
    success: false,
    message: status === 413 ? "Request is too large" : status === 400 ? "Invalid request body" : "Internal server error",
  });
});

const PORT = process.env.PORT || 5001;
app.listen(PORT, () => console.log("Server running on port " + PORT));

// Start background services only after the database is ready.
databaseReady.then(async () => {
  await require("./middleware/whatsappMiddleware").initializeWhatsApp();
  require("./services/whatsappScheduler").startWhatsAppScheduler();
}).catch(() => console.error("WhatsApp initialization failed; scheduler was not started."));

databaseReady.then(async () => {
  await require("./middleware/whatsappInvoiceDeliveryMiddleware").initializeInvoiceDelivery();
  require("./services/whatsappInvoiceDeliveryWorker").startInvoiceDeliveryWorker();
}).catch(() => console.error("Invoice delivery worker could not initialize."));
