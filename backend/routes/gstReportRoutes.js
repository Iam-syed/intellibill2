const express = require("express");
const router = express.Router();
const { getGSTSummary } = require("../controllers/reports/gstReportController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");
router.get("/gst", protect, authorize(P.REPORTS_VIEW), getGSTSummary);
module.exports = router;