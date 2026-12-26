const express = require("express");
const router = express.Router();

const {
  createSalesReturn,
} = require("../controllers/salesReturnController");

const { protect } = require("../middleware/authMiddleware");

router.post("/", protect, createSalesReturn);

module.exports = router;