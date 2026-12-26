const express = require("express");
const router = express.Router();
const { createOpeningBalance, getOpeningBalance } = require("../controllers/openingBalanceController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");
router.get("/", protect, authorize(P.LEDGER_VIEW), getOpeningBalance);
router.post("/", protect, authorize(P.LEDGER_MANAGE), createOpeningBalance);
module.exports = router;