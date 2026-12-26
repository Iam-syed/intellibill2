const express = require("express");
const router = express.Router();
const {
  createInvoice, addInvoicePayment, getInvoiceById, getInvoices,
} = require("../controllers/invoiceController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.use(protect);
router.post("/", authorize(P.INVOICES_CREATE), createInvoice);
router.get("/", authorize(P.INVOICES_VIEW), getInvoices);
router.get("/:id", authorize(P.INVOICES_VIEW), getInvoiceById);
router.post("/:id/payment", authorize(P.INVOICES_PAYMENT), addInvoicePayment);
module.exports = router;