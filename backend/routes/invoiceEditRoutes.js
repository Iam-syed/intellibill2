const express = require("express");
const router = express.Router();
const { updateInvoice } = require("../controllers/invoiceEditController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.put("/:id", protect, authorize(P.INVOICES_UPDATE), updateInvoice);
module.exports = router;