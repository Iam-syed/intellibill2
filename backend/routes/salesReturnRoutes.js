const express = require("express");
const router = express.Router();
const { createSalesReturn } = require("../controllers/salesReturnController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");
router.post("/", protect, authorize(P.RETURNS_CREATE), createSalesReturn);
module.exports = router;