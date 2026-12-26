const express = require("express");
const router = express.Router();
const { createAdvance, getAdvances, getCustomerAdvanceSummary } = require("../controllers/customerAdvanceController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.use(protect);
router.post("/", authorize(P.ADVANCES_MANAGE), createAdvance);
router.get("/", authorize(P.ADVANCES_VIEW), getAdvances);
router.get("/customer/:id", authorize(P.ADVANCES_VIEW), getCustomerAdvanceSummary);
module.exports = router;