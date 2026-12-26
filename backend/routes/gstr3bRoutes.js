const express = require("express");
const router = express.Router();
const { getGSTR3BPreparation } = require("../controllers/gstr3bController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.get("/gstr3b", protect, authorize(P.REPORTS_VIEW), getGSTR3BPreparation);

module.exports = router;