const express = require("express");
const router = express.Router();
const { getGSTR1Preparation } = require("../controllers/gstr1Controller");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.get("/gstr1", protect, authorize(P.REPORTS_VIEW), getGSTR1Preparation);

module.exports = router;
