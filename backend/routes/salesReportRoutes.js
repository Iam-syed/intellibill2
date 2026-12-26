const express = require("express");
const router = express.Router();
const { getSalesReport } = require("../controllers/reports/salesReportController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");
router.get("/sales", protect, authorize(P.REPORTS_VIEW), getSalesReport);
module.exports = router;