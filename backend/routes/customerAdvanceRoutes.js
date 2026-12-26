const express = require("express");
const router = express.Router();

const {
  createAdvance,
  getAdvances,
  getCustomerAdvanceSummary,
} = require("../controllers/customerAdvanceController");

const { protect } = require("../middleware/authMiddleware");

router.post("/", protect, createAdvance);
router.get("/", protect, getAdvances);
router.get("/customer/:id", protect, getCustomerAdvanceSummary);

module.exports = router;