const express = require("express");
const router = express.Router();

const {
  updateInvoice,
} = require("../controllers/invoiceEditController");

const { protect } = require("../middleware/authMiddleware");

router.put("/:id", protect, updateInvoice);

module.exports = router;