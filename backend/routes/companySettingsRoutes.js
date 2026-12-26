const express = require("express");
const router = express.Router();
const { saveSettings, getSettings } = require("../controllers/companySettingsController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");

router.use(protect);
router.post("/", authorize(P.SETTINGS_MANAGE), saveSettings);
router.get("/", authorize(P.SETTINGS_VIEW), getSettings);
module.exports = router;