const express = require("express");

const router = express.Router();

const {
  getPurchaseReport,
} = require("../controllers/reports/purchaseReportController");

const { protect } = require("../middleware/authMiddleware");

router.get("/purchases", protect, getPurchaseReport);

module.exports = router;