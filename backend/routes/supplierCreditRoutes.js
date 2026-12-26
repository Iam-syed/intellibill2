const express = require("express");
const router = express.Router();
const { getSupplierCredits, getSupplierCreditSummary } = require("../controllers/supplierCreditController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");
router.use(protect, authorize(P.ADVANCES_VIEW));
router.get("/", getSupplierCredits);
router.get("/supplier/:id", getSupplierCreditSummary);
module.exports = router;