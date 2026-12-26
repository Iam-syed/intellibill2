const express = require("express");
const router = express.Router();
const { getLedgerEntries, getLedgerSummary } = require("../controllers/ledgerController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { PERMISSIONS: P } = require("../config/permissions");
router.use(protect, authorize(P.LEDGER_VIEW));
router.get("/", getLedgerEntries);
router.get("/summary", getLedgerSummary);
module.exports = router;