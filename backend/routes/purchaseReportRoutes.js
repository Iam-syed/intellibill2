const express = require("express");
const router = express.Router();
const { getPurchaseReport } = require("../controllers/reports/purchaseReportController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");
router.get("/purchases", protect, authorize(P.REPORTS_VIEW), getPurchaseReport);
module.exports = router;