const express = require("express");
const router = express.Router();
const { createPurchaseReturn } = require("../controllers/purchaseReturnController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.post("/", protect, authorize(P.RETURNS_CREATE), createPurchaseReturn);
module.exports = router;