const express = require("express");
const router = express.Router();

const {
  getSupplierCredits,
  getSupplierCreditSummary,
} = require("../controllers/supplierCreditController");

const { protect } = require("../middleware/authMiddleware");

router.use(protect);

router.get("/", getSupplierCredits);
router.get("/supplier/:id", getSupplierCreditSummary);

module.exports = router;