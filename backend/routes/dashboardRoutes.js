const express = require("express");
const router = express.Router();
const { getDashboard } = require("../controllers/dashboardController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");
router.get("/", protect, authorize(P.DASHBOARD_VIEW), getDashboard);
module.exports = router;